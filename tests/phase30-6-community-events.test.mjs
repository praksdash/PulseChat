import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { auditCommunityEvents } from '../scripts/phase30-6-community-event-audit.mjs';
import {
  applyCommunityEventMigration,
  asCommunityUser,
  communityAlice,
  communityBob,
  communityCarol,
  createCommunityDatabase,
} from './helpers/community-database.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migration = fs.readFileSync(
  path.join(projectRoot, 'supabase/migrations/202609200040_phase30_6_community_events.sql'),
  'utf8',
).toLowerCase();
const verification = fs.readFileSync(
  path.join(projectRoot, 'supabase/phase30_6_verify.sql'),
  'utf8',
).toLowerCase();

function hoursFromNow(hours) {
  return new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
}

async function createFixture(context) {
  const database = await createCommunityDatabase();
  context.after(() => database.close());
  await applyCommunityEventMigration(database);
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

async function createEvent(
  database,
  communityId,
  {
    title = 'Residents meeting',
    details = 'Review water supply maintenance and next steps.',
    location = 'Community hall',
    startsAt = hoursFromNow(24),
    endsAt = hoursFromNow(26),
  } = {},
) {
  return (await database.query(
    'select public.create_community_event($1, $2, $3, $4, $5, $6) as id',
    [communityId, title, details, location, startsAt, endsAt],
  )).rows[0].id;
}

async function listEvents(database, communityId, limit = 20, cursor = null) {
  return (await database.query(
    'select * from public.list_community_events($1, $2, $3, $4)',
    [communityId, cursor?.starts_at ?? null, cursor?.event_id ?? null, limit],
  )).rows;
}

test('Phase 30.6 source audit has no static findings', () => {
  assert.deepEqual(auditCommunityEvents(projectRoot), []);
});

test('Phase 30.6 event contract is bounded, immutable and server-authorized', () => {
  assert.match(migration, /is_community_admin\(target_community_id\)/);
  assert.match(migration, /is_approved_community_member\(target_community_id\)/);
  assert.match(migration, /event_starts_at > clock_timestamp\(\) \+ interval '366 days'/);
  assert.match(migration, /event_ends_at > event_starts_at \+ interval '7 days'/);
  assert.match(migration, /community_event_create_minute', 5, 60/);
  assert.match(migration, /community_event_create_day', 30, 86400/);
  assert.match(verification, /list_columns is distinct from array\[/);
  assert.doesNotMatch(migration, /create or replace function public\.(update|delete|cancel)_community_event/);
});

test('Phase 30.6 administrators create events and approved members read the exact result shape', async (context) => {
  const { database, communityId } = await createFixture(context);
  await asCommunityUser(database, communityAlice);
  const eventId = await createEvent(database, communityId);
  assert.match(eventId, /^[0-9a-f-]{36}$/);

  await asCommunityUser(database, communityBob);
  const rows = await listEvents(database, communityId);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].event_id, eventId);
  assert.equal(rows[0].title, 'Residents meeting');
  assert.equal(rows[0].location_label, 'Community hall');
  assert.equal(rows[0].creator_display_name, 'Alice Admin');
  assert.deepEqual(Object.keys(rows[0]).sort(), [
    'created_at', 'created_by_user_id', 'creator_display_name', 'details', 'ends_at',
    'event_id', 'location_label', 'starts_at', 'title',
  ]);
});

test('Phase 30.6 creation is administrator-only and pending residents cannot list events', async (context) => {
  const { database, communityId } = await createFixture(context);
  await asCommunityUser(database, communityBob);
  await assert.rejects(
    createEvent(database, communityId, { title: 'Member-created event' }),
    /administrator access required/i,
  );

  await asCommunityUser(database, communityCarol);
  await assert.rejects(
    listEvents(database, communityId),
    /approved community membership required/i,
  );
});

test('Phase 30.6 rejects invalid schedules, invalid content and direct table access', async (context) => {
  const { database, communityId } = await createFixture(context);
  await asCommunityUser(database, communityAlice);
  await assert.rejects(
    createEvent(database, communityId, { title: 'A' }),
    /title must contain 2 to 120/i,
  );
  await assert.rejects(
    createEvent(database, communityId, {
      startsAt: hoursFromNow(24),
      endsAt: hoursFromNow(23),
    }),
    /end must follow start within seven days/i,
  );
  await assert.rejects(
    createEvent(database, communityId, {
      startsAt: hoursFromNow(24),
      endsAt: hoursFromNow(24 + 24 * 8),
    }),
    /end must follow start within seven days/i,
  );
  await assert.rejects(
    createEvent(database, communityId, {
      startsAt: hoursFromNow(24 * 367),
      endsAt: hoursFromNow(24 * 367 + 1),
    }),
    /start must be within the next year/i,
  );

  await asCommunityUser(database, communityBob);
  await assert.rejects(
    database.query('select * from public.community_events'),
    /permission denied/i,
  );
  await assert.rejects(
    database.query(
      `insert into public.community_events (
         community_id, created_by_user_id, title, details, starts_at, ends_at
       ) values ($1, $2, 'Bypass', 'Not allowed', $3, $4)`,
      [communityId, communityBob, hoursFromNow(24), hoursFromNow(25)],
    ),
    /permission denied/i,
  );
});

test('Phase 30.6 listing uses stable ascending keyset pagination', async (context) => {
  const { database, communityId } = await createFixture(context);
  await asCommunityUser(database, communityAlice);
  const laterId = await createEvent(database, communityId, {
    title: 'Later meeting',
    startsAt: hoursFromNow(48),
    endsAt: hoursFromNow(50),
  });
  const soonerId = await createEvent(database, communityId, {
    title: 'Sooner meeting',
    startsAt: hoursFromNow(24),
    endsAt: hoursFromNow(26),
  });

  await asCommunityUser(database, communityBob);
  const firstPage = await listEvents(database, communityId, 1);
  assert.equal(firstPage.length, 1);
  assert.equal(firstPage[0].event_id, soonerId);
  const secondPage = await listEvents(database, communityId, 1, firstPage[0]);
  assert.equal(secondPage.length, 1);
  assert.equal(secondPage[0].event_id, laterId);
});

test('Phase 30.6 realtime refresh reaches approved members with metadata only', async (context) => {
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
  await database.query("delete from realtime.test_events where event_name = 'community_event_created'");

  await asCommunityUser(database, communityAlice);
  const eventId = await createEvent(database, communityId, {
    title: 'Private agenda title',
    details: 'Private event details',
    location: 'Private location',
  });
  await database.exec('reset role');
  const events = (await database.query(
    `select payload, topic, is_private from realtime.test_events
     where event_name = 'community_event_created' order by topic`,
  )).rows;
  assert.equal(events.length, 3);
  assert.deepEqual(events.map((event) => event.topic), [
    `user:${communityAlice}`,
    `user:${communityBob}`,
    `user:${communityCarol}`,
  ]);
  for (const event of events) {
    assert.equal(event.is_private, true);
    assert.deepEqual(Object.keys(event.payload).sort(), ['community_id', 'event_id', 'starts_at']);
    assert.equal(event.payload.event_id, eventId);
    assert.equal(JSON.stringify(event.payload).includes('Private'), false);
    assert.equal(JSON.stringify(event.payload).includes(communityAlice), false);
  }
});
