import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { auditCommunityMembershipApproval } from '../scripts/phase29-4-membership-approval-audit.mjs';
import {
  applyCommunityMembershipApprovalMigration,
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
    'supabase/migrations/202609190032_phase29_4_membership_approval.sql',
  ),
  'utf8',
).toLowerCase();

async function requestMembership(database, code, building, unit, relationship) {
  return (await database.query(
    'select * from public.request_community_membership($1, $2, $3, $4)',
    [code, building, unit, relationship],
  )).rows[0];
}

async function decide(database, communityId, userId, version, decision) {
  return (await database.query(
    'select * from public.decide_community_membership_request($1, $2, $3, $4)',
    [communityId, userId, version, decision],
  )).rows[0];
}

test('Phase 29.4 source audit has no static findings', () => {
  assert.deepEqual(auditCommunityMembershipApproval(projectRoot), []);
});

test('Phase 29.4 approval remains administrator-bound, member-only and version-checked', () => {
  const decisionArguments = /decide_community_membership_request\(([\s\S]*?)\n\)\nreturns table/.exec(migration)?.[1] ?? '';
  assert.match(migration, /actor_user_id uuid := \(select auth\.uid\(\)\)/);
  assert.doesNotMatch(decisionArguments, /actor_user_id|administrator_user_id/);
  assert.match(migration, /is_community_admin\(target_community_id\)/);
  assert.match(migration, /current_version <> expected_membership_version/);
  assert.match(migration, /for update/);
  assert.match(migration, /role = 'member'/);
  assert.doesNotMatch(migration, /role = '(?:admin|owner)'/);
});

test('Phase 29.4 PostgreSQL membership review and decision authorization', async (context) => {
  const database = await createCommunityDatabase();
  context.after(() => database.close());
  await applyCommunityMembershipApprovalMigration(database);

  await asCommunityUser(database, communityAlice);
  const communityId = (await database.query(
    "select public.create_my_community('Lake View Residency', null, 'Bhubaneswar') as id",
  )).rows[0].id;
  const joinCode = (await database.query(
    'select public.rotate_my_community_join_code($1) as code',
    [communityId],
  )).rows[0].code;

  await asCommunityUser(database, communityBob);
  await requestMembership(database, joinCode, 'Tower A', 'A-204', 'tenant');
  await asCommunityUser(database, communityCarol);
  await requestMembership(database, joinCode, 'Tower B', 'B-301', 'owner');

  await context.test('anonymous and pending users cannot review or decide requests', async () => {
    await asCommunityUser(database, null, 'anon');
    await assert.rejects(
      database.query('select * from public.list_pending_community_membership_requests($1, 50)', [communityId]),
      /permission denied/,
    );
    await assert.rejects(
      decide(database, communityId, communityBob, 1, 'approve'),
      /permission denied/,
    );

    await asCommunityUser(database, communityBob);
    await assert.rejects(
      database.query('select * from public.list_pending_community_membership_requests($1, 50)', [communityId]),
      /administrator access required/,
    );
    await assert.rejects(
      decide(database, communityId, communityBob, 1, 'approve'),
      /administrator access required/,
    );
  });

  let bobVersion;
  let carolVersion;
  await context.test('owner sees bounded identity-minimal pending claims', async () => {
    await asCommunityUser(database, communityAlice);
    const pending = await database.query(
      'select * from public.list_pending_community_membership_requests($1, 50)',
      [communityId],
    );
    assert.equal(pending.rows.length, 2);
    const bob = pending.rows.find((row) => row.requester_user_id === communityBob);
    const carol = pending.rows.find((row) => row.requester_user_id === communityCarol);
    assert.deepEqual(
      Object.keys(bob).sort(),
      [
        'avatar_path', 'building_label', 'display_name', 'membership_version',
        'request_updated_at', 'requested_at', 'requester_user_id',
        'resident_relationship', 'unit_label', 'username',
      ].sort(),
    );
    assert.equal(bob.display_name, 'Bob Resident');
    assert.equal(bob.building_label, 'Tower A');
    assert.equal(bob.unit_label, 'A-204');
    assert.equal(bob.resident_relationship, 'tenant');
    assert.equal(carol.display_name, 'Carol Resident');
    bobVersion = bob.membership_version;
    carolVersion = carol.membership_version;
  });

  await context.test('owner approval grants only member access and signals only the requester', async () => {
    await asCommunityUser(database, communityAlice);
    const result = await decide(database, communityId, communityBob, bobVersion, 'approve');
    assert.equal(result.membership_status, 'approved');
    assert.equal(result.result_code, 'decided');
    assert.ok(result.membership_version > bobVersion);

    await database.exec('reset role');
    const membership = (await database.query(
      `select role, status, approved_at is not null as approved,
              status_changed_by_user_id
       from public.community_memberships
       where community_id = $1 and user_id = $2`,
      [communityId, communityBob],
    )).rows[0];
    assert.deepEqual(membership, {
      role: 'member',
      status: 'approved',
      approved: true,
      status_changed_by_user_id: communityAlice,
    });
    const event = (await database.query(
      `select payload, event_name, topic, is_private
       from realtime.test_events where topic = $1 order by ctid desc limit 1`,
      [`user:${communityBob}`],
    )).rows[0];
    assert.equal(event.event_name, 'community_membership_changed');
    assert.equal(event.topic, `user:${communityBob}`);
    assert.equal(event.is_private, true);
    assert.deepEqual(Object.keys(event.payload).sort(), ['community_id', 'status', 'version']);

    await asCommunityUser(database, communityBob);
    assert.equal((await database.query('select * from public.list_my_community_requests(20)')).rows.length, 0);
    assert.equal((await database.query('select * from public.list_my_communities(20)')).rows.length, 1);
  });

  await context.test('an approved ordinary member still cannot review another resident', async () => {
    await asCommunityUser(database, communityBob);
    await assert.rejects(
      database.query('select * from public.list_pending_community_membership_requests($1, 50)', [communityId]),
      /administrator access required/,
    );
    await assert.rejects(
      decide(database, communityId, communityCarol, carolVersion, 'approve'),
      /administrator access required/,
    );
  });

  await context.test('stale version cannot decide and owner rejection preserves private applicant status', async () => {
    await asCommunityUser(database, communityAlice);
    const stale = await decide(database, communityId, communityCarol, carolVersion + 99, 'approve');
    assert.equal(stale.result_code, 'stale');
    assert.equal(stale.membership_status, 'pending');

    const rejected = await decide(database, communityId, communityCarol, carolVersion, 'reject');
    assert.equal(rejected.result_code, 'decided');
    assert.equal(rejected.membership_status, 'rejected');

    await asCommunityUser(database, communityCarol);
    const own = await database.query('select * from public.list_my_community_requests(20)');
    assert.equal(own.rows.length, 1);
    assert.equal(own.rows[0].request_status, 'rejected');
    assert.equal((await database.query('select * from public.list_my_communities(20)')).rows.length, 0);
  });

  await context.test('decision attempts are bounded and stale attempts cannot mutate state', async () => {
    await asCommunityUser(database, communityCarol);
    await requestMembership(database, joinCode, 'Tower B', 'B-301', 'owner');

    await database.exec('reset role');
    await database.query(
      `delete from pulsechat_private.rate_limit_state
       where actor_user_id = $1 and action_key like 'community_membership_decision_%'`,
      [communityAlice],
    );
    await asCommunityUser(database, communityAlice);
    for (let attempt = 0; attempt < 30; attempt += 1) {
      assert.equal(
        (await decide(database, communityId, communityCarol, 1, 'approve')).result_code,
        'stale',
      );
    }
    await assert.rejects(
      decide(database, communityId, communityCarol, 1, 'approve'),
      /Too many requests/,
    );

    await database.exec('reset role');
    assert.equal((await database.query(
      `select status from public.community_memberships
       where community_id = $1 and user_id = $2`,
      [communityId, communityCarol],
    )).rows[0].status, 'pending');
  });

  await context.test('authenticated clients still cannot directly approve membership rows', async () => {
    await asCommunityUser(database, communityBob);
    await assert.rejects(
      database.query(
        `update public.community_memberships set role = 'admin', status = 'approved'
         where community_id = $1 and user_id = $2`,
        [communityId, communityCarol],
      ),
      /permission denied/,
    );
  });
});
