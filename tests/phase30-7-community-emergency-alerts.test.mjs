import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { auditCommunityEmergencyAlerts } from '../scripts/phase30-7-community-emergency-alert-audit.mjs';
import {
  applyCommunityEmergencyAlertMigration,
  asCommunityUser,
  communityAlice,
  communityBob,
  communityCarol,
  createCommunityDatabase,
} from './helpers/community-database.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migration = fs.readFileSync(
  path.join(projectRoot, 'supabase/migrations/202609210041_phase30_7_community_emergency_alerts.sql'),
  'utf8',
).toLowerCase();
const verification = fs.readFileSync(
  path.join(projectRoot, 'supabase/phase30_7_verify.sql'),
  'utf8',
).toLowerCase();

async function createFixture(context) {
  const database = await createCommunityDatabase();
  context.after(() => database.close());
  await applyCommunityEmergencyAlertMigration(database);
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

async function publishAlert(
  database,
  communityId,
  title = 'Water supply interruption',
  instructions = 'Store essential water now and avoid using the main line until further notice.',
) {
  return (await database.query(
    'select public.publish_community_emergency_alert($1, $2, $3) as id',
    [communityId, title, instructions],
  )).rows[0].id;
}

async function listAlerts(database, communityId, limit = 20, cursor = null) {
  return (await database.query(
    'select * from public.list_community_emergency_alerts($1, $2, $3, $4)',
    [communityId, cursor?.published_at ?? null, cursor?.alert_id ?? null, limit],
  )).rows;
}

test('Phase 30.7 source audit has no static findings', () => {
  assert.deepEqual(auditCommunityEmergencyAlerts(projectRoot), []);
});

test('Phase 30.7 alert contract is expiring, immutable and server-authorized', () => {
  assert.match(migration, /is_community_admin\(target_community_id\)/);
  assert.match(migration, /is_approved_community_member\(target_community_id\)/);
  assert.match(migration, /alert_published_at \+ interval '24 hours'/);
  assert.match(migration, /community_emergency_alert_minute', 2, 60/);
  assert.match(migration, /community_emergency_alert_day', 10, 86400/);
  assert.match(verification, /list_columns is distinct from array\[/);
  assert.match(verification, /position\('interval ''24 hours''' in publish_definition\)/);
  assert.doesNotMatch(verification, /position\("interval '24 hours'"/);
  assert.doesNotMatch(migration, /create or replace function public\.(update|delete|acknowledge)_community_emergency_alert/);
});

test('Phase 30.7 administrators publish 24-hour alerts and approved members read the exact shape', async (context) => {
  const { database, communityId } = await createFixture(context);
  await asCommunityUser(database, communityAlice);
  const alertId = await publishAlert(database, communityId);
  assert.match(alertId, /^[0-9a-f-]{36}$/);

  await asCommunityUser(database, communityBob);
  const rows = await listAlerts(database, communityId);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].alert_id, alertId);
  assert.equal(rows[0].title, 'Water supply interruption');
  assert.equal(rows[0].creator_display_name, 'Alice Admin');
  const duration = new Date(rows[0].expires_at).getTime() - new Date(rows[0].published_at).getTime();
  assert.equal(duration, 24 * 60 * 60 * 1000);
  assert.deepEqual(Object.keys(rows[0]).sort(), [
    'alert_id', 'created_by_user_id', 'creator_display_name', 'expires_at',
    'instructions', 'published_at', 'title',
  ]);
});

test('Phase 30.7 publishing is administrator-only and pending residents cannot list alerts', async (context) => {
  const { database, communityId } = await createFixture(context);
  await asCommunityUser(database, communityBob);
  await assert.rejects(
    publishAlert(database, communityId),
    /administrator access required/i,
  );

  await asCommunityUser(database, communityCarol);
  await assert.rejects(
    listAlerts(database, communityId),
    /approved community membership required/i,
  );
});

test('Phase 30.7 rejects invalid content, excessive bursts and direct table access', async (context) => {
  const { database, communityId } = await createFixture(context);
  await asCommunityUser(database, communityAlice);
  await assert.rejects(
    publishAlert(database, communityId, 'A'),
    /title must contain 2 to 100/i,
  );
  await assert.rejects(
    publishAlert(database, communityId, 'Valid title', ''),
    /instructions must contain 1 to 1,000/i,
  );
  await publishAlert(database, communityId, 'First urgent notice');
  await publishAlert(database, communityId, 'Second urgent notice');
  await assert.rejects(
    publishAlert(database, communityId, 'Third urgent notice'),
    /too many requests/i,
  );

  await asCommunityUser(database, communityBob);
  await assert.rejects(
    database.query('select * from public.community_emergency_alerts'),
    /permission denied/i,
  );
  await assert.rejects(
    database.query(
      `insert into public.community_emergency_alerts (
         community_id, created_by_user_id, title, instructions, published_at, expires_at
       ) values ($1, $2, 'Bypass', 'Not allowed', now(), now() + interval '1 hour')`,
      [communityId, communityBob],
    ),
    /permission denied/i,
  );
});

test('Phase 30.7 listing excludes expired rows and uses descending keyset pagination', async (context) => {
  const { database, communityId } = await createFixture(context);
  await asCommunityUser(database, communityAlice);
  const firstId = await publishAlert(database, communityId, 'First active alert');
  await database.exec('select pg_sleep(0.01)');
  const secondId = await publishAlert(database, communityId, 'Second active alert');

  await database.exec('reset role');
  await database.query(
    `insert into public.community_emergency_alerts (
       community_id, created_by_user_id, title, instructions, published_at, expires_at
     ) values ($1, $2, 'Expired alert', 'No longer active', now() - interval '25 hours', now() - interval '1 hour')`,
    [communityId, communityAlice],
  );

  await asCommunityUser(database, communityBob);
  const firstPage = await listAlerts(database, communityId, 1);
  assert.equal(firstPage.length, 1);
  assert.equal(firstPage[0].alert_id, secondId);
  const secondPage = await listAlerts(database, communityId, 1, firstPage[0]);
  assert.equal(secondPage.length, 1);
  assert.equal(secondPage[0].alert_id, firstId);
  assert.equal((await listAlerts(database, communityId)).some((row) => row.title === 'Expired alert'), false);
});

test('Phase 30.7 realtime refresh reaches approved members with metadata only', async (context) => {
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
  await database.query(
    "delete from realtime.test_events where event_name = 'community_emergency_alert_created'",
  );

  await asCommunityUser(database, communityAlice);
  const alertId = await publishAlert(
    database,
    communityId,
    'Private emergency title',
    'Private resident instructions',
  );
  await database.exec('reset role');
  const events = (await database.query(
    `select payload, topic, is_private from realtime.test_events
     where event_name = 'community_emergency_alert_created' order by topic`,
  )).rows;
  assert.equal(events.length, 3);
  assert.deepEqual(events.map((event) => event.topic), [
    `user:${communityAlice}`,
    `user:${communityBob}`,
    `user:${communityCarol}`,
  ]);
  for (const event of events) {
    assert.equal(event.is_private, true);
    assert.deepEqual(Object.keys(event.payload).sort(), [
      'alert_id', 'community_id', 'expires_at', 'published_at',
    ]);
    assert.equal(event.payload.alert_id, alertId);
    assert.equal(JSON.stringify(event.payload).includes('Private'), false);
    assert.equal(JSON.stringify(event.payload).includes(communityAlice), false);
  }
});
