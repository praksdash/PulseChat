import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { auditPinnedCommunityNotices } from '../scripts/phase30-2-pinned-notice-audit.mjs';
import {
  applyPinnedCommunityNoticeMigration,
  asCommunityUser,
  communityAlice,
  communityBob,
  communityCarol,
  createCommunityDatabase,
} from './helpers/community-database.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migration = fs.readFileSync(
  path.join(projectRoot, 'supabase/migrations/202609200036_phase30_2_pinned_community_notices.sql'),
  'utf8',
).toLowerCase();

async function createFixture(context) {
  const database = await createCommunityDatabase();
  context.after(() => database.close());
  await applyPinnedCommunityNoticeMigration(database);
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

async function publish(database, communityId, number) {
  return (await database.query(
    'select public.publish_community_announcement($1, $2, $3) as id',
    [communityId, `Notice ${number}`, `Important body ${number}`],
  )).rows[0].id;
}

async function setPinned(database, communityId, announcementId, pinned) {
  return (await database.query(
    'select * from public.set_community_announcement_pinned($1, $2, $3)',
    [communityId, announcementId, pinned],
  )).rows[0];
}

test('Phase 30.2 source audit has no static findings', () => {
  assert.deepEqual(auditPinnedCommunityNotices(projectRoot), []);
});

test('Phase 30.2 pin contract is bounded, serialized and server-authorized', () => {
  assert.match(migration, /is_approved_community_member\(target_community_id\)/);
  assert.match(migration, /is_community_admin\(target_community_id\)/);
  assert.match(migration, /for update/);
  assert.match(migration, />= 3/);
  assert.match(migration, /community_announcement_pin_minute', 30, 60/);
  assert.match(migration, /community_announcement_pin_day', 300, 86400/);
});

test('Phase 30.2 approved members read pins while only admins change them', async (context) => {
  const { database, communityId } = await createFixture(context);
  await asCommunityUser(database, communityAlice);
  const announcementId = await publish(database, communityId, 1);
  const pinned = await setPinned(database, communityId, announcementId, true);
  assert.equal(pinned.is_pinned, true);
  assert.equal(pinned.result_code, 'updated');

  await asCommunityUser(database, communityBob);
  const list = (await database.query(
    'select * from public.list_pinned_community_announcements($1)',
    [communityId],
  )).rows;
  assert.equal(list.length, 1);
  assert.equal(list[0].announcement_id, announcementId);
  assert.equal(list[0].title, 'Notice 1');
  assert.deepEqual(Object.keys(list[0]).sort(), [
    'announcement_id', 'author_avatar_path', 'author_display_name', 'author_user_id',
    'body', 'pinned_at', 'published_at', 'title',
  ]);
  await assert.rejects(
    database.query(
      'select * from public.set_community_announcement_pinned($1, $2, false)',
      [communityId, announcementId],
    ),
    /administrator access required/i,
  );

  await asCommunityUser(database, communityCarol);
  await assert.rejects(
    database.query('select * from public.list_pinned_community_announcements($1)', [communityId]),
    /approved community membership required/i,
  );
});

test('Phase 30.2 pin changes are idempotent and capped at three', async (context) => {
  const { database, communityId } = await createFixture(context);
  await asCommunityUser(database, communityAlice);
  const ids = [];
  for (let number = 1; number <= 4; number += 1) {
    ids.push(await publish(database, communityId, number));
  }
  for (const id of ids.slice(0, 3)) {
    assert.equal((await setPinned(database, communityId, id, true)).result_code, 'updated');
  }
  assert.equal((await setPinned(database, communityId, ids[0], true)).result_code, 'unchanged');
  await assert.rejects(
    setPinned(database, communityId, ids[3], true),
    /at most 3 announcements/i,
  );
  assert.equal((await setPinned(database, communityId, ids[0], false)).is_pinned, false);
  assert.equal((await setPinned(database, communityId, ids[3], true)).is_pinned, true);
  const list = (await database.query(
    'select * from public.list_pinned_community_announcements($1)',
    [communityId],
  )).rows;
  assert.equal(list.length, 3);
  assert.equal(list.some((item) => item.announcement_id === ids[0]), false);
  assert.equal(list.some((item) => item.announcement_id === ids[3]), true);
});

test('Phase 30.2 cross-community and direct table bypasses are denied', async (context) => {
  const { database, communityId } = await createFixture(context);
  await asCommunityUser(database, communityAlice);
  const announcementId = await publish(database, communityId, 1);
  const otherCommunityId = (await database.query(
    "select public.create_my_community('Second Residency', null, null) as id",
  )).rows[0].id;
  await assert.rejects(
    setPinned(database, otherCommunityId, announcementId, true),
    /announcement is unavailable/i,
  );
  await asCommunityUser(database, communityBob);
  await assert.rejects(
    database.query('select * from public.community_pinned_announcements'),
    /permission denied/i,
  );
  await assert.rejects(
    database.query(
      'insert into public.community_pinned_announcements (community_id, announcement_id) values ($1, $2)',
      [communityId, announcementId],
    ),
    /permission denied/i,
  );
});

test('Phase 30.2 realtime pin refresh is private metadata only', async (context) => {
  const { database, communityId } = await createFixture(context);
  await asCommunityUser(database, communityAlice);
  const announcementId = await publish(database, communityId, 1);
  await setPinned(database, communityId, announcementId, true);
  await database.exec('reset role');
  const events = (await database.query(
    `select payload, event_name, topic, is_private
     from realtime.test_events
     where event_name = 'community_announcement_pin_changed'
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
      'announcement_id', 'changed_at', 'community_id', 'is_pinned',
    ]);
    assert.equal(event.payload.is_pinned, true);
    assert.equal(JSON.stringify(event.payload).includes('Important body'), false);
    assert.equal(JSON.stringify(event.payload).includes('Notice 1'), false);
  }
});
