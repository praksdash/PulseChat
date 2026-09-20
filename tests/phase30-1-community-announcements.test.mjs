import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { auditCommunityAnnouncements } from '../scripts/phase30-1-community-announcement-audit.mjs';
import {
  applyCommunityAnnouncementMigration,
  asCommunityUser,
  communityAlice,
  communityBob,
  communityCarol,
  createCommunityDatabase,
} from './helpers/community-database.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migration = fs.readFileSync(
  path.join(projectRoot, 'supabase/migrations/202609200035_phase30_1_community_announcements.sql'),
  'utf8',
).toLowerCase();

async function createFixture(context) {
  const database = await createCommunityDatabase();
  context.after(() => database.close());
  await applyCommunityAnnouncementMigration(database);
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

test('Phase 30.1 source audit has no static findings', () => {
  assert.deepEqual(auditCommunityAnnouncements(projectRoot), []);
});

test('Phase 30.1 announcement contracts are narrow and server-authorized', () => {
  assert.match(migration, /is_approved_community_member\(target_community_id\)/);
  assert.match(migration, /is_community_admin\(target_community_id\)/);
  assert.match(migration, /community_announcement_minute', 10, 60/);
  assert.match(migration, /community_announcement_day', 100, 86400/);
  assert.doesNotMatch(
    migration.split('create table if not exists public.community_announcements')[1].split(');')[0],
    /email|phone|attachment|comment|reaction/,
  );
});

test('Phase 30.1 approved members read while only admins publish', async (context) => {
  const { database, communityId } = await createFixture(context);

  await asCommunityUser(database, communityAlice);
  const announcementId = (await database.query(
    "select public.publish_community_announcement($1, ' Water supply update ', ' Supply returns at 6 PM. ') as id",
    [communityId],
  )).rows[0].id;
  assert.match(announcementId, /^[0-9a-f-]{36}$/);

  await asCommunityUser(database, communityBob);
  const feed = (await database.query(
    'select * from public.list_community_announcements($1, null, null, 30)',
    [communityId],
  )).rows;
  assert.equal(feed.length, 1);
  assert.equal(feed[0].title, 'Water supply update');
  assert.equal(feed[0].body, 'Supply returns at 6 PM.');
  assert.equal(feed[0].author_user_id, communityAlice);
  assert.equal(feed[0].author_display_name, 'Alice Admin');
  assert.deepEqual(Object.keys(feed[0]).sort(), [
    'announcement_id', 'author_avatar_path', 'author_display_name', 'author_user_id',
    'body', 'published_at', 'title',
  ]);

  await assert.rejects(
    database.query(
      "select public.publish_community_announcement($1, 'Resident post', 'Not allowed')",
      [communityId],
    ),
    /administrator access required/i,
  );

  await asCommunityUser(database, communityCarol);
  await assert.rejects(
    database.query('select * from public.list_community_announcements($1, null, null, 30)', [communityId]),
    /approved community membership required/i,
  );
});

test('Phase 30.1 direct access and invalid input remain denied', async (context) => {
  const { database, communityId } = await createFixture(context);
  await asCommunityUser(database, communityAlice);
  await assert.rejects(
    database.query("select public.publish_community_announcement($1, ' ', 'Body')", [communityId]),
    /title must contain 2 to 120/i,
  );
  await assert.rejects(
    database.query("select public.publish_community_announcement($1, 'Valid title', '')", [communityId]),
    /body must contain 1 to 2000/i,
  );
  await assert.rejects(
    database.query('select * from public.list_community_announcements($1, now(), null, 30)', [communityId]),
    /complete cursor/i,
  );
  await assert.rejects(
    database.query('select * from public.list_community_announcements($1, null, null, 51)', [communityId]),
    /limit must be between 1 and 50/i,
  );
  await assert.rejects(
    database.query('select * from public.community_announcements'),
    /permission denied/i,
  );
  await assert.rejects(
    database.query(
      "insert into public.community_announcements (community_id, title, body) values ($1, 'Bypass', 'Denied')",
      [communityId],
    ),
    /permission denied/i,
  );
});

test('Phase 30.1 feed uses stable keyset pagination', async (context) => {
  const { database, communityId } = await createFixture(context);
  await asCommunityUser(database, communityAlice);
  await database.query(
    "select public.publish_community_announcement($1, 'First update', 'First body')",
    [communityId],
  );
  await new Promise((resolve) => setTimeout(resolve, 2));
  await database.query(
    "select public.publish_community_announcement($1, 'Second update', 'Second body')",
    [communityId],
  );
  const newest = (await database.query(
    'select * from public.list_community_announcements($1, null, null, 1)',
    [communityId],
  )).rows[0];
  assert.equal(newest.title, 'Second update');
  const older = (await database.query(
    'select * from public.list_community_announcements($1, $2, $3, 1)',
    [communityId, newest.published_at, newest.announcement_id],
  )).rows[0];
  assert.equal(older.title, 'First update');
});

test('Phase 30.1 realtime refresh events are private metadata only', async (context) => {
  const { database, communityId } = await createFixture(context);
  await asCommunityUser(database, communityAlice);
  await database.query(
    "select public.publish_community_announcement($1, 'Private body', 'Never broadcast this content')",
    [communityId],
  );
  await database.exec('reset role');
  const events = (await database.query(
    "select payload, event_name, topic, is_private from realtime.test_events where event_name = 'community_announcement_created' order by topic",
  )).rows;
  assert.equal(events.length, 2);
  assert.deepEqual(events.map((event) => event.topic), [
    `user:${communityAlice}`,
    `user:${communityBob}`,
  ]);
  for (const event of events) {
    assert.equal(event.is_private, true);
    assert.deepEqual(Object.keys(event.payload).sort(), [
      'announcement_id', 'community_id', 'published_at',
    ]);
    assert.equal(JSON.stringify(event.payload).includes('Never broadcast'), false);
    assert.equal(JSON.stringify(event.payload).includes('Private body'), false);
  }
});
