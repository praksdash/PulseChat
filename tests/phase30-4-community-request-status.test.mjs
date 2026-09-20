import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { auditCommunityRequestStatus } from '../scripts/phase30-4-community-request-status-audit.mjs';
import {
  applyCommunityServiceRequestStatusMigration,
  asCommunityUser,
  communityAlice,
  communityBob,
  communityCarol,
  createCommunityDatabase,
} from './helpers/community-database.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migration = fs.readFileSync(
  path.join(projectRoot, 'supabase/migrations/202609200038_phase30_4_community_request_status.sql'),
  'utf8',
).toLowerCase();

async function createFixture(context) {
  const database = await createCommunityDatabase();
  context.after(() => database.close());
  await applyCommunityServiceRequestStatusMigration(database);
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
       ($1, $4, 'member', 'pending', null, $4)`,
    [communityId, communityBob, communityAlice, communityCarol],
  );
  await asCommunityUser(database, communityBob);
  const requestId = (await database.query(
    `select public.submit_community_service_request(
      $1, 'complaint', 'maintenance', 'Lift not working', 'Block A lift stopped this morning.'
    ) as id`,
    [communityId],
  )).rows[0].id;
  return { database, communityId, requestId };
}

async function setStatus(database, communityId, requestId, version, status) {
  return (await database.query(
    'select * from public.set_community_service_request_status($1, $2, $3, $4)',
    [communityId, requestId, version, status],
  )).rows[0];
}

test('Phase 30.4 source audit has no static findings', () => {
  assert.deepEqual(auditCommunityRequestStatus(projectRoot), []);
});

test('Phase 30.4 status lifecycle is bounded, monotonic and version-safe', () => {
  assert.match(migration, /status in \('submitted', 'acknowledged', 'in_progress', 'resolved'\)/);
  assert.match(migration, /for update/);
  assert.match(migration, /status_version <> expected_status_version/);
  assert.match(migration, /old\.status = 'in_progress' and new\.status = 'resolved'/);
  assert.match(migration, /community_request_status_minute', 30, 60/);
  assert.match(migration, /community_request_status_day', 300, 86400/);
});

test('Phase 30.4 submissions start at versioned Submitted state', async (context) => {
  const { database, communityId, requestId } = await createFixture(context);
  const rows = (await database.query(
    'select * from public.list_community_service_requests($1, null, null, 30)',
    [communityId],
  )).rows;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].request_id, requestId);
  assert.equal(rows[0].status, 'submitted');
  assert.equal(rows[0].status_version, 1);
  assert.equal(new Date(rows[0].status_changed_at).getTime(), new Date(rows[0].created_at).getTime());
  assert.deepEqual(Object.keys(rows[0]).sort(), [
    'category', 'created_at', 'details', 'is_mine', 'request_id', 'request_kind',
    'status', 'status_changed_at', 'status_version', 'submitted_by_user_id',
    'submitter_avatar_path', 'submitter_display_name', 'title',
  ]);
});

test('Phase 30.4 only administrators advance status and stale updates cannot overwrite', async (context) => {
  const { database, communityId, requestId } = await createFixture(context);
  await assert.rejects(
    setStatus(database, communityId, requestId, 1, 'acknowledged'),
    /administrator access required/i,
  );

  await asCommunityUser(database, communityAlice);
  const acknowledged = await setStatus(database, communityId, requestId, 1, 'acknowledged');
  assert.equal(acknowledged.status, 'acknowledged');
  assert.equal(acknowledged.status_version, 2);
  assert.equal(acknowledged.result_code, 'updated');

  const stale = await setStatus(database, communityId, requestId, 1, 'in_progress');
  assert.equal(stale.result_code, 'stale');
  assert.equal(stale.status, 'acknowledged');
  assert.equal(stale.status_version, 2);

  const inProgress = await setStatus(database, communityId, requestId, 2, 'in_progress');
  assert.equal(inProgress.status, 'in_progress');
  assert.equal(inProgress.status_version, 3);
  const resolved = await setStatus(database, communityId, requestId, 3, 'resolved');
  assert.equal(resolved.status, 'resolved');
  assert.equal(resolved.status_version, 4);

  await asCommunityUser(database, communityBob);
  const own = (await database.query(
    'select * from public.list_community_service_requests($1, null, null, 30)',
    [communityId],
  )).rows[0];
  assert.equal(own.status, 'resolved');
  assert.equal(own.status_version, 4);
});

test('Phase 30.4 rejects backward transitions, invalid state and direct writes', async (context) => {
  const { database, communityId, requestId } = await createFixture(context);
  await asCommunityUser(database, communityAlice);
  await setStatus(database, communityId, requestId, 1, 'in_progress');
  await assert.rejects(
    setStatus(database, communityId, requestId, 2, 'acknowledged'),
    /invalid community request status transition/i,
  );
  await assert.rejects(
    setStatus(database, communityId, requestId, 2, 'submitted'),
    /requested status must be acknowledged, in_progress or resolved/i,
  );

  await asCommunityUser(database, communityBob);
  await assert.rejects(
    database.query(
      `update public.community_service_requests
       set status = 'resolved', status_version = 3 where id = $1`,
      [requestId],
    ),
    /permission denied/i,
  );
});

test('Phase 30.4 status realtime reaches only submitter and admins with metadata', async (context) => {
  const { database, communityId, requestId } = await createFixture(context);
  await database.exec('reset role');
  await database.query(
    `update public.community_memberships
     set status = 'approved',
         approved_at = status_changed_at + interval '1 second',
         status_changed_at = status_changed_at + interval '1 second',
         status_changed_by_user_id = $1
     where community_id = $2 and user_id = $3`,
    [communityAlice, communityId, communityCarol],
  );
  await database.query(
    "delete from realtime.test_events where event_name = 'community_service_request_created'",
  );
  await asCommunityUser(database, communityAlice);
  await setStatus(database, communityId, requestId, 1, 'acknowledged');
  await database.exec('reset role');
  const events = (await database.query(
    `select payload, topic, is_private
     from realtime.test_events
     where event_name = 'community_service_request_status_changed'
     order by topic`,
  )).rows;
  assert.equal(events.length, 2);
  assert.deepEqual(events.map((event) => event.topic), [
    `user:${communityAlice}`,
    `user:${communityBob}`,
  ]);
  for (const event of events) {
    assert.equal(event.is_private, true);
    assert.deepEqual(Object.keys(event.payload).sort(), [
      'changed_at', 'community_id', 'request_id', 'status', 'status_version',
    ]);
    assert.equal(event.payload.status, 'acknowledged');
    assert.equal(event.payload.status_version, 2);
    assert.equal(JSON.stringify(event.payload).includes('Lift not working'), false);
    assert.equal(JSON.stringify(event.payload).includes('Block A'), false);
  }
});
