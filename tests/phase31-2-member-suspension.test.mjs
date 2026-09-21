import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { auditCommunityMemberSuspension } from '../scripts/phase31-2-member-suspension-audit.mjs';
import {
  applyCommunityMemberSuspensionMigration,
  asCommunityUser,
  communityAlice,
  communityBob,
  communityCarol,
  createCommunityDatabase,
} from './helpers/community-database.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migration = fs.readFileSync(
  path.join(projectRoot, 'supabase/migrations/202609210043_phase31_2_member_suspension.sql'),
  'utf8',
).toLowerCase();
const verification = fs.readFileSync(
  path.join(projectRoot, 'supabase/phase31_2_verify.sql'),
  'utf8',
);

async function setSuspension(database, communityId, userId, version, suspended) {
  return (await database.query(
    'select * from public.set_community_member_suspension($1, $2, $3, $4)',
    [communityId, userId, version, suspended],
  )).rows[0];
}

async function prepareCommunity(database) {
  await asCommunityUser(database, communityAlice);
  const communityId = (await database.query(
    "select public.create_my_community('Lake View Residency', null, 'Bhubaneswar') as id",
  )).rows[0].id;
  await database.exec('reset role');
  await database.query(
    `insert into public.community_memberships (
       community_id, user_id, role, status, approved_at, status_changed_by_user_id
     ) values
       ($1, $2, 'member', 'approved', now(), $3),
       ($1, $4, 'admin', 'approved', now(), $3)`,
    [communityId, communityBob, communityAlice, communityCarol],
  );
  await database.query(
    `insert into public.community_membership_claims (
       community_id, user_id, building_label, unit_label, resident_relationship
     ) values
       ($1, $2, 'Tower A', 'A-204', 'tenant'),
       ($1, $3, 'Tower B', 'B-301', 'owner')`,
    [communityId, communityBob, communityCarol],
  );
  await database.query(
    `insert into public.community_member_verifications (
       community_id, user_id, verification_status, verified_at, verified_by_user_id
     ) values ($1, $2, 'verified', now(), $3)`,
    [communityId, communityBob, communityAlice],
  );
  return communityId;
}

test('Phase 31.2 source audit has no static findings', () => {
  assert.deepEqual(auditCommunityMemberSuspension(projectRoot), []);
});

test('Phase 31.2 suspension contract is admin-bound, role-protected and version-checked', () => {
  assert.match(migration, /is_community_admin\(target_community_id\)/);
  assert.match(migration, /target_membership_role is distinct from 'member'/);
  assert.match(migration, /target_user_id = actor_user_id/);
  assert.match(migration, /target_membership_version <> expected_membership_version/);
  assert.match(migration, /for update/);
  assert.match(migration, /community_member_suspend_minute/);
  assert.match(migration, /community_member_suspend_day/);
});

test('Phase 31.2 live verifier executes after the migration', async (context) => {
  const database = await createCommunityDatabase();
  context.after(() => database.close());
  await applyCommunityMemberSuspensionMigration(database);
  await database.exec('reset role');
  await database.exec(verification);
});

test('Phase 31.2 PostgreSQL member suspension and restoration', async (context) => {
  const database = await createCommunityDatabase();
  context.after(() => database.close());
  await applyCommunityMemberSuspensionMigration(database);
  const communityId = await prepareCommunity(database);

  let bobVersion;
  await context.test('only administrators see ordinary members and no audit actor is exposed', async () => {
    await asCommunityUser(database, communityBob);
    await assert.rejects(
      database.query('select * from public.list_community_member_access($1, 50)', [communityId]),
      /administrator access required/,
    );

    await asCommunityUser(database, communityAlice);
    const members = (await database.query(
      'select * from public.list_community_member_access($1, 50)',
      [communityId],
    )).rows;
    assert.equal(members.length, 1);
    assert.equal(members[0].member_user_id, communityBob);
    assert.equal(members[0].membership_status, 'approved');
    assert.equal(members[0].is_verified, true);
    assert.equal(members[0].building_label, 'Tower A');
    assert.equal(members[0].unit_label, 'A-204');
    assert.equal('status_changed_by_user_id' in members[0], false);
    bobVersion = members[0].membership_version;
  });

  await context.test('ordinary members cannot suspend and privileged roles are protected', async () => {
    await asCommunityUser(database, communityBob);
    await assert.rejects(
      setSuspension(database, communityId, communityBob, bobVersion, true),
      /cannot suspend themselves|administrator access required/,
    );

    await database.exec('reset role');
    const ownerVersion = (await database.query(
      `select version from public.community_memberships
       where community_id = $1 and user_id = $2`,
      [communityId, communityAlice],
    )).rows[0].version;
    const adminVersion = (await database.query(
      `select version from public.community_memberships
       where community_id = $1 and user_id = $2`,
      [communityId, communityCarol],
    )).rows[0].version;
    await asCommunityUser(database, communityAlice);
    await assert.rejects(
      setSuspension(database, communityId, communityAlice, ownerVersion, true),
      /cannot suspend themselves/,
    );
    assert.equal((await setSuspension(
      database, communityId, communityCarol, adminVersion, true,
    )).result_code, 'unavailable');
  });

  let suspendedVersion;
  await context.test('suspension revokes access, clears verification and privately reconciles', async () => {
    await asCommunityUser(database, communityAlice);
    const result = await setSuspension(database, communityId, communityBob, bobVersion, true);
    assert.equal(result.result_code, 'updated');
    assert.equal(result.membership_status, 'suspended');
    assert.ok(result.membership_version > bobVersion);
    suspendedVersion = result.membership_version;

    await database.exec('reset role');
    const membership = (await database.query(
      `select status, role, status_changed_by_user_id
       from public.community_memberships where community_id = $1 and user_id = $2`,
      [communityId, communityBob],
    )).rows[0];
    assert.deepEqual(membership, {
      status: 'suspended',
      role: 'member',
      status_changed_by_user_id: communityAlice,
    });
    assert.equal((await database.query(
      `select verification_status from public.community_member_verifications
       where community_id = $1 and user_id = $2`,
      [communityId, communityBob],
    )).rows[0].verification_status, 'unverified');
    const event = (await database.query(
      `select payload, event_name, topic, is_private
       from realtime.test_events where topic = $1 order by ctid desc limit 1`,
      [`user:${communityBob}`],
    )).rows[0];
    assert.equal(event.event_name, 'community_membership_changed');
    assert.equal(event.is_private, true);
    assert.deepEqual(Object.keys(event.payload).sort(), ['community_id', 'status', 'version']);
    assert.equal(event.payload.status, 'suspended');

    await asCommunityUser(database, communityBob);
    assert.equal((await database.query('select * from public.list_my_communities(20)')).rows.length, 0);
    await assert.rejects(
      database.query('select * from public.list_community_documents($1, null, null, 30)', [communityId]),
      /approved community membership required/i,
    );
  });

  await context.test('stale restoration cannot mutate and valid restoration preserves unverified state', async () => {
    await asCommunityUser(database, communityAlice);
    const stale = await setSuspension(
      database, communityId, communityBob, suspendedVersion + 99, false,
    );
    assert.equal(stale.result_code, 'stale');
    assert.equal(stale.membership_status, 'suspended');

    const restored = await setSuspension(
      database, communityId, communityBob, suspendedVersion, false,
    );
    assert.equal(restored.result_code, 'updated');
    assert.equal(restored.membership_status, 'approved');

    await asCommunityUser(database, communityBob);
    assert.equal((await database.query('select * from public.list_my_communities(20)')).rows.length, 1);
    const identity = (await database.query(
      'select * from public.get_my_community_identity($1)',
      [communityId],
    )).rows[0];
    assert.equal(identity.is_verified, false);
  });

  await context.test('authenticated clients cannot directly mutate membership rows', async () => {
    await asCommunityUser(database, communityBob);
    await assert.rejects(
      database.query(
        `update public.community_memberships set status = 'suspended'
         where community_id = $1 and user_id = $2`,
        [communityId, communityBob],
      ),
      /permission denied/,
    );
  });
});
