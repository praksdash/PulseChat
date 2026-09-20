import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { auditCommunityServiceRequests } from '../scripts/phase30-3-community-service-request-audit.mjs';
import {
  applyCommunityServiceRequestMigration,
  asCommunityUser,
  communityAlice,
  communityBob,
  communityCarol,
  createCommunityDatabase,
} from './helpers/community-database.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migration = fs.readFileSync(
  path.join(projectRoot, 'supabase/migrations/202609200037_phase30_3_community_service_requests.sql'),
  'utf8',
).toLowerCase();

async function createFixture(context) {
  const database = await createCommunityDatabase();
  context.after(() => database.close());
  await applyCommunityServiceRequestMigration(database);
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
  return { database, communityId };
}

async function submit(database, communityId, title = 'Lift not working') {
  return (await database.query(
    `select public.submit_community_service_request(
      $1, 'complaint', 'maintenance', $2, 'The lift near Block A stopped this morning.'
    ) as id`,
    [communityId, title],
  )).rows[0].id;
}

test('Phase 30.3 source audit has no static findings', () => {
  assert.deepEqual(auditCommunityServiceRequests(projectRoot), []);
});

test('Phase 30.3 request contract is bounded, private and server-authorized', () => {
  assert.match(migration, /is_approved_community_member\(target_community_id\)/);
  assert.match(migration, /is_community_admin\(target_community_id\)/);
  assert.match(migration, /community_service_request_minute', 5, 60/);
  assert.match(migration, /community_service_request_day', 30, 86400/);
  const definition = migration.split(
    'create table if not exists public.community_service_requests',
  )[1].split(');')[0];
  assert.doesNotMatch(definition, /email|phone|status|assigned_to|attachment/);
});

test('Phase 30.3 residents read only their submissions while administrators see the inbox', async (context) => {
  const { database, communityId } = await createFixture(context);
  await asCommunityUser(database, communityBob);
  const requestId = await submit(database, communityId);
  assert.match(requestId, /^[0-9a-f-]{36}$/);
  const own = (await database.query(
    'select * from public.list_community_service_requests($1, null, null, 30)',
    [communityId],
  )).rows;
  assert.equal(own.length, 1);
  assert.equal(own[0].title, 'Lift not working');
  assert.equal(own[0].is_mine, true);
  assert.deepEqual(Object.keys(own[0]).sort(), [
    'category', 'created_at', 'details', 'is_mine', 'request_id', 'request_kind',
    'submitted_by_user_id', 'submitter_avatar_path', 'submitter_display_name', 'title',
  ]);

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
  await asCommunityUser(database, communityCarol);
  const otherMemberView = (await database.query(
    'select * from public.list_community_service_requests($1, null, null, 30)',
    [communityId],
  )).rows;
  assert.equal(otherMemberView.length, 0);

  await asCommunityUser(database, communityAlice);
  const adminView = (await database.query(
    'select * from public.list_community_service_requests($1, null, null, 30)',
    [communityId],
  )).rows;
  assert.equal(adminView.length, 1);
  assert.equal(adminView[0].submitter_display_name, 'Bob Resident');
  assert.equal(adminView[0].is_mine, false);
});

test('Phase 30.3 pending members, invalid input and direct table bypasses are denied', async (context) => {
  const { database, communityId } = await createFixture(context);
  await asCommunityUser(database, communityCarol);
  await assert.rejects(submit(database, communityId), /approved community membership required/i);
  await assert.rejects(
    database.query('select * from public.list_community_service_requests($1, null, null, 30)', [communityId]),
    /approved community membership required/i,
  );

  await asCommunityUser(database, communityBob);
  await assert.rejects(
    database.query(
      "select public.submit_community_service_request($1, 'invalid', 'maintenance', 'Valid title', 'Details')",
      [communityId],
    ),
    /request kind must be complaint or service_request/i,
  );
  await assert.rejects(
    database.query(
      "select public.submit_community_service_request($1, 'complaint', 'maintenance', ' ', 'Details')",
      [communityId],
    ),
    /title must contain 2 to 120/i,
  );
  await assert.rejects(
    database.query('select * from public.list_community_service_requests($1, now(), null, 30)', [communityId]),
    /complete cursor/i,
  );
  await assert.rejects(database.query('select * from public.community_service_requests'), /permission denied/i);
  await assert.rejects(
    database.query(
      `insert into public.community_service_requests
       (community_id, request_kind, category, title, details)
       values ($1, 'complaint', 'other', 'Bypass', 'Denied')`,
      [communityId],
    ),
    /permission denied/i,
  );
});

test('Phase 30.3 request listing uses stable keyset pagination', async (context) => {
  const { database, communityId } = await createFixture(context);
  await asCommunityUser(database, communityBob);
  await submit(database, communityId, 'First request');
  await new Promise((resolve) => setTimeout(resolve, 2));
  await submit(database, communityId, 'Second request');
  const newest = (await database.query(
    'select * from public.list_community_service_requests($1, null, null, 1)',
    [communityId],
  )).rows[0];
  assert.equal(newest.title, 'Second request');
  const older = (await database.query(
    'select * from public.list_community_service_requests($1, $2, $3, 1)',
    [communityId, newest.created_at, newest.request_id],
  )).rows[0];
  assert.equal(older.title, 'First request');
});

test('Phase 30.3 realtime refresh reaches only submitter and administrators with metadata', async (context) => {
  const { database, communityId } = await createFixture(context);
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
  await asCommunityUser(database, communityBob);
  await submit(database, communityId, 'Private complaint title');
  await database.exec('reset role');
  const events = (await database.query(
    `select payload, event_name, topic, is_private
     from realtime.test_events
     where event_name = 'community_service_request_created'
     order by topic`,
  )).rows;
  assert.equal(events.length, 2);
  assert.deepEqual(events.map((event) => event.topic), [
    `user:${communityAlice}`,
    `user:${communityBob}`,
  ]);
  for (const event of events) {
    assert.equal(event.is_private, true);
    assert.deepEqual(Object.keys(event.payload).sort(), ['community_id', 'created_at', 'request_id']);
    assert.equal(JSON.stringify(event.payload).includes('Private complaint title'), false);
    assert.equal(JSON.stringify(event.payload).includes('Block A'), false);
  }
});
