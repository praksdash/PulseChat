import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { auditCommunityMembershipRequests } from '../scripts/phase29-3-membership-request-audit.mjs';
import {
  applyCommunityMembershipRequestMigration,
  asCommunityUser,
  communityAlice,
  communityBob,
  communityCarol,
  createCommunityDatabase,
} from './helpers/community-database.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migration = fs.readFileSync(
  path.join(
    projectRoot,
    'supabase/migrations/202609190031_phase29_3_membership_requests.sql',
  ),
  'utf8',
).toLowerCase();

async function requestMembership(database, code, building = 'Tower A', unit = 'A-204', relation = 'tenant') {
  const result = await database.query(
    'select * from public.request_community_membership($1, $2, $3, $4)',
    [code, building, unit, relation],
  );
  return result.rows[0];
}

test('Phase 29.3 source audit has no static findings', () => {
  assert.deepEqual(auditCommunityMembershipRequests(projectRoot), []);
});

test('Phase 29.3 request path is auth-bound and cannot self-approve', () => {
  const argumentsSource = /request_community_membership\(([\s\S]*?)\n\)\nreturns table/.exec(migration)?.[1] ?? '';
  assert.match(migration, /actor_user_id uuid := \(select auth\.uid\(\)\)/);
  assert.doesNotMatch(argumentsSource, /(?:user_id|actor_user_id|role|status) uuid/);
  assert.match(migration, /'member', 'pending'/);
  assert.doesNotMatch(migration, /insert into public\.community_memberships[\s\S]{0,500}'approved'/);
  assert.match(migration, /sha256\(convert_to\(raw_code, 'utf8'\)\)/);
  assert.match(migration, /community_join_request_minute', 5, 60/);
  assert.match(migration, /pending_count >= 10/);
});

test('Phase 29.3 PostgreSQL join-code and membership-request authorization', async (context) => {
  const database = await createCommunityDatabase();
  context.after(() => database.close());
  await applyCommunityMembershipRequestMigration(database);

  let communityId;
  let firstCode;

  await context.test('anonymous callers cannot use request or code RPCs', async () => {
    await asCommunityUser(database, null, 'anon');
    await assert.rejects(
      requestMembership(database, 'ABCD-EFGH-IJKL-MNOP'),
      /permission denied/,
    );
    await assert.rejects(
      database.query('select public.rotate_my_community_join_code($1)', [communityAlice]),
      /permission denied/,
    );
  });

  await context.test('owner creates a one-time-view code while only its digest is stored', async () => {
    await asCommunityUser(database, communityAlice);
    communityId = (await database.query(
      "select public.create_my_community('Lake View Residency', null, 'Bhubaneswar') as id",
    )).rows[0].id;
    firstCode = (await database.query(
      'select public.rotate_my_community_join_code($1) as code',
      [communityId],
    )).rows[0].code;
    assert.match(firstCode, /^[A-F0-9]{4}(?:-[A-F0-9]{4}){3}$/);

    await database.exec('reset role');
    const stored = (await database.query(
      'select code_digest from public.community_join_codes where community_id = $1',
      [communityId],
    )).rows[0].code_digest;
    assert.match(stored, /^[a-f0-9]{64}$/);
    assert.notEqual(stored, firstCode.replaceAll('-', ''));
  });

  await context.test('outsider submits a pending request and can read only their own status', async () => {
    await asCommunityUser(database, communityBob);
    const requested = await requestMembership(database, firstCode);
    assert.equal(requested.community_id, communityId);
    assert.equal(requested.community_name, 'Lake View Residency');
    assert.equal(requested.request_status, 'pending');
    assert.equal(requested.result_code, 'submitted');

    const ownRequests = await database.query('select * from public.list_my_community_requests(20)');
    assert.equal(ownRequests.rows.length, 1);
    assert.equal(ownRequests.rows[0].building_label, 'Tower A');
    assert.equal(ownRequests.rows[0].unit_label, 'A-204');
    assert.equal(ownRequests.rows[0].resident_relationship, 'tenant');

    assert.equal((await database.query('select * from public.list_my_communities(20)')).rows.length, 0);
    assert.equal((await database.query(
      'select * from public.get_my_community_profile($1)',
      [communityId],
    )).rows.length, 0);
  });

  await context.test('repeating a request updates the private claim without duplicate membership', async () => {
    await asCommunityUser(database, communityBob);
    const repeated = await requestMembership(database, firstCode, 'Tower B', 'B-301', 'owner');
    assert.equal(repeated.result_code, 'already_pending');

    await database.exec('reset role');
    assert.equal((await database.query(
      'select count(*)::integer as count from public.community_memberships where community_id = $1 and user_id = $2',
      [communityId, communityBob],
    )).rows[0].count, 1);
    const claim = (await database.query(
      'select building_label, unit_label, resident_relationship from public.community_membership_claims where community_id = $1 and user_id = $2',
      [communityId, communityBob],
    )).rows[0];
    assert.deepEqual(claim, {
      building_label: 'Tower B',
      unit_label: 'B-301',
      resident_relationship: 'owner',
    });
  });

  let replacementCode;
  await context.test('pending residents cannot rotate codes and owner rotation invalidates the prior code', async () => {
    await asCommunityUser(database, communityBob);
    await assert.rejects(
      database.query('select public.rotate_my_community_join_code($1)', [communityId]),
      /administrator access required/,
    );

    await asCommunityUser(database, communityAlice);
    replacementCode = (await database.query(
      'select public.rotate_my_community_join_code($1) as code',
      [communityId],
    )).rows[0].code;
    assert.notEqual(replacementCode, firstCode);

    await asCommunityUser(database, communityCarol);
    assert.equal((await requestMembership(database, firstCode)).result_code, 'invalid_code');
    assert.equal((await requestMembership(database, replacementCode)).result_code, 'submitted');
  });

  await context.test('failed code guesses persist and become rate-limited', async () => {
    await database.exec('reset role');
    await database.query(
      `delete from pulsechat_private.rate_limit_state
       where actor_user_id = $1 and action_key like 'community_join_request_%'`,
      [communityCarol],
    );
    await asCommunityUser(database, communityCarol);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      assert.equal((await requestMembership(database, `BAD${attempt}`)).result_code, 'invalid_code');
    }
    await assert.rejects(
      requestMembership(database, 'BAD-LAST'),
      /Too many requests/,
    );
  });

  await context.test('authenticated clients cannot directly read or mutate private request tables', async () => {
    await asCommunityUser(database, communityBob);
    await assert.rejects(
      database.query('select * from public.community_join_codes'),
      /permission denied/,
    );
    await assert.rejects(
      database.query('select * from public.community_membership_claims'),
      /permission denied/,
    );
    await assert.rejects(
      database.query(
        `update public.community_memberships set status = 'approved'
         where community_id = $1 and user_id = $2`,
        [communityId, communityBob],
      ),
      /permission denied/,
    );
  });
});
