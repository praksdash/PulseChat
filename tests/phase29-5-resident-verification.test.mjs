import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { auditCommunityResidentVerification } from '../scripts/phase29-5-resident-verification-audit.mjs';
import {
  applyCommunityResidentVerificationMigration,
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
    'supabase/migrations/202609190033_phase29_5_resident_verification.sql',
  ),
  'utf8',
).toLowerCase();

async function requestMembership(database, code, building, unit, relationship) {
  return (await database.query(
    'select * from public.request_community_membership($1, $2, $3, $4)',
    [code, building, unit, relationship],
  )).rows[0];
}

async function decideMembership(database, communityId, userId, version, decision = 'approve') {
  return (await database.query(
    'select * from public.decide_community_membership_request($1, $2, $3, $4)',
    [communityId, userId, version, decision],
  )).rows[0];
}

async function setVerification(database, communityId, userId, version, verified) {
  return (await database.query(
    'select * from public.set_community_member_verification($1, $2, $3, $4)',
    [communityId, userId, version, verified],
  )).rows[0];
}

test('Phase 29.5 source audit has no static findings', () => {
  assert.deepEqual(auditCommunityResidentVerification(projectRoot), []);
});

test('Phase 29.5 verification is admin-bound, non-self and version-checked', () => {
  const decisionArguments = /set_community_member_verification\(([\s\S]*?)\n\)\nreturns table/.exec(migration)?.[1] ?? '';
  assert.match(migration, /actor_user_id uuid := \(select auth\.uid\(\)\)/);
  assert.doesNotMatch(decisionArguments, /actor_user_id|administrator_user_id/);
  assert.match(migration, /is_community_admin\(target_community_id\)/);
  assert.match(migration, /target_user_id = actor_user_id/);
  assert.match(migration, /current_version <> expected_verification_version/);
  assert.match(migration, /for update/);
});

test('Phase 29.5 PostgreSQL resident verification authorization', async (context) => {
  const database = await createCommunityDatabase();
  context.after(() => database.close());
  await applyCommunityResidentVerificationMigration(database);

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

  await asCommunityUser(database, communityAlice);
  const pending = (await database.query(
    'select * from public.list_pending_community_membership_requests($1, 50)',
    [communityId],
  )).rows;
  await decideMembership(
    database,
    communityId,
    communityBob,
    pending.find((row) => row.requester_user_id === communityBob).membership_version,
  );
  await decideMembership(
    database,
    communityId,
    communityCarol,
    pending.find((row) => row.requester_user_id === communityCarol).membership_version,
  );

  await context.test('anonymous and ordinary members cannot enumerate or change verification', async () => {
    await asCommunityUser(database, null, 'anon');
    await assert.rejects(
      database.query('select * from public.list_community_member_verifications($1, 50)', [communityId]),
      /permission denied/,
    );
    await assert.rejects(
      setVerification(database, communityId, communityBob, 1, true),
      /permission denied/,
    );

    await asCommunityUser(database, communityBob);
    await assert.rejects(
      database.query('select * from public.list_community_member_verifications($1, 50)', [communityId]),
      /administrator access required/,
    );
    await assert.rejects(
      setVerification(database, communityId, communityCarol, 1, true),
      /administrator access required/,
    );
  });

  let bobVersion;
  let carolVersion;
  await context.test('owner sees only bounded approved-member identity claims', async () => {
    await asCommunityUser(database, communityAlice);
    const residents = (await database.query(
      'select * from public.list_community_member_verifications($1, 50)',
      [communityId],
    )).rows;
    assert.equal(residents.length, 2);
    const bob = residents.find((row) => row.member_user_id === communityBob);
    const carol = residents.find((row) => row.member_user_id === communityCarol);
    assert.deepEqual(Object.keys(bob).sort(), [
      'avatar_path', 'building_label', 'display_name', 'is_self', 'is_verified',
      'member_user_id', 'membership_role', 'resident_relationship', 'unit_label',
      'username', 'verification_version', 'verified_at',
    ].sort());
    assert.equal(bob.building_label, 'Tower A');
    assert.equal(bob.unit_label, 'A-204');
    assert.equal(bob.is_verified, false);
    assert.equal(bob.is_self, false);
    bobVersion = bob.verification_version;
    carolVersion = carol.verification_version;
  });

  await context.test('owner verification is attributed and signaled with metadata only', async () => {
    await asCommunityUser(database, communityAlice);
    const result = await setVerification(database, communityId, communityBob, bobVersion, true);
    assert.equal(result.result_code, 'updated');
    assert.equal(result.is_verified, true);
    assert.ok(result.verification_version > bobVersion);
    bobVersion = result.verification_version;

    await database.exec('reset role');
    const stored = (await database.query(
      `select verification_status, verified_at is not null as has_verified_at,
              verified_by_user_id
       from public.community_member_verifications
       where community_id = $1 and user_id = $2`,
      [communityId, communityBob],
    )).rows[0];
    assert.deepEqual(stored, {
      verification_status: 'verified',
      has_verified_at: true,
      verified_by_user_id: communityAlice,
    });
    const event = (await database.query(
      `select payload, event_name, topic, is_private
       from realtime.test_events where topic = $1 order by ctid desc limit 1`,
      [`user:${communityBob}`],
    )).rows[0];
    assert.equal(event.event_name, 'community_identity_verification_changed');
    assert.equal(event.is_private, true);
    assert.deepEqual(Object.keys(event.payload).sort(), ['community_id', 'status', 'version']);
  });

  await context.test('member sees only their own unit claim and verification state', async () => {
    await asCommunityUser(database, communityBob);
    const identity = (await database.query(
      'select * from public.get_my_community_identity($1)',
      [communityId],
    )).rows[0];
    assert.deepEqual(identity, {
      building_label: 'Tower A',
      unit_label: 'A-204',
      resident_relationship: 'tenant',
      is_verified: true,
      verified_at: identity.verified_at,
    });
    assert.ok(identity.verified_at);
  });

  await context.test('stale version cannot overwrite a newer verification decision', async () => {
    await asCommunityUser(database, communityAlice);
    const stale = await setVerification(database, communityId, communityBob, bobVersion - 1, false);
    assert.equal(stale.result_code, 'stale');
    assert.equal(stale.is_verified, true);
    const unchanged = await setVerification(database, communityId, communityBob, bobVersion, true);
    assert.equal(unchanged.result_code, 'unchanged');
    assert.equal(unchanged.verification_version, bobVersion);
  });

  await context.test('an administrator cannot verify their own resident claim', async () => {
    await database.exec('reset role');
    await database.query(
      `update public.community_memberships
       set role = 'admin', status_changed_at = clock_timestamp(), status_changed_by_user_id = $1
       where community_id = $2 and user_id = $1`,
      [communityBob, communityId],
    );
    await asCommunityUser(database, communityBob);
    await assert.rejects(
      setVerification(database, communityId, communityBob, bobVersion, false),
      /cannot verify their own resident claim/,
    );
  });

  await context.test('ending approved membership automatically invalidates verification', async () => {
    await asCommunityUser(database, communityAlice);
    const verified = await setVerification(database, communityId, communityCarol, carolVersion, true);
    assert.equal(verified.is_verified, true);

    await database.exec('reset role');
    await database.query(
      `update public.community_memberships
       set status = 'left', status_changed_at = clock_timestamp(), status_changed_by_user_id = $1
       where community_id = $2 and user_id = $3`,
      [communityCarol, communityId, communityCarol],
    );
    const stored = (await database.query(
      `select verification_status, verified_at, verified_by_user_id
       from public.community_member_verifications
       where community_id = $1 and user_id = $2`,
      [communityId, communityCarol],
    )).rows[0];
    assert.deepEqual(stored, {
      verification_status: 'unverified',
      verified_at: null,
      verified_by_user_id: null,
    });

    await asCommunityUser(database, communityCarol);
    assert.equal((await database.query(
      'select * from public.get_my_community_identity($1)',
      [communityId],
    )).rows.length, 0);
  });

  await context.test('authenticated clients cannot directly read or mutate verification rows', async () => {
    await asCommunityUser(database, communityBob);
    await assert.rejects(
      database.query('select * from public.community_member_verifications'),
      /permission denied/,
    );
    await assert.rejects(
      database.query(
        `update public.community_member_verifications set verification_status = 'verified'
         where community_id = $1 and user_id = $2`,
        [communityId, communityBob],
      ),
      /permission denied/,
    );
  });
});
