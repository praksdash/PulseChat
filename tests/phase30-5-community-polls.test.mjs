import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { auditCommunityPolls } from '../scripts/phase30-5-community-poll-audit.mjs';
import {
  applyCommunityPollMigration,
  asCommunityUser,
  communityAlice,
  communityBob,
  communityCarol,
  createCommunityDatabase,
} from './helpers/community-database.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migration = fs.readFileSync(
  path.join(projectRoot, 'supabase/migrations/202609200039_phase30_5_community_polls.sql'),
  'utf8',
).toLowerCase();
const verification = fs.readFileSync(
  path.join(projectRoot, 'supabase/phase30_5_verify.sql'),
  'utf8',
).toLowerCase();

async function createFixture(context) {
  const database = await createCommunityDatabase();
  context.after(() => database.close());
  await applyCommunityPollMigration(database);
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

async function createPoll(database, communityId, question = 'Which date works best?') {
  return (await database.query(
    'select public.create_community_poll($1, $2, $3) as id',
    [communityId, question, ['Saturday', 'Sunday']],
  )).rows[0].id;
}

async function listPolls(database, communityId, limit = 20, cursor = null) {
  return (await database.query(
    'select * from public.list_community_polls($1, $2, $3, $4)',
    [communityId, cursor?.created_at ?? null, cursor?.poll_id ?? null, limit],
  )).rows;
}

test('Phase 30.5 source audit has no static findings', () => {
  assert.deepEqual(auditCommunityPolls(projectRoot), []);
});

test('Phase 30.5 poll contract is bounded, private and server-authorized', () => {
  assert.match(migration, /is_community_admin\(target_community_id\)/);
  assert.match(migration, /is_approved_community_member\(target_community_id\)/);
  assert.match(migration, /primary key \(poll_id, user_id\)/);
  assert.match(migration, /foreign key \(poll_id, option_id\)/);
  assert.match(migration, /community_poll_create_minute', 5, 60/);
  assert.match(migration, /community_poll_vote_minute', 20, 60/);
  assert.match(verification, /list_columns is distinct from array\[/);
  assert.doesNotMatch(verification, /position\('user_id' in list_result\)/);
});

test('Phase 30.5 administrators create bounded polls and approved members list aggregate rows', async (context) => {
  const { database, communityId } = await createFixture(context);
  await asCommunityUser(database, communityAlice);
  const pollId = await createPoll(database, communityId);
  assert.match(pollId, /^[0-9a-f-]{36}$/);

  await asCommunityUser(database, communityBob);
  const rows = await listPolls(database, communityId);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].poll_id, pollId);
  assert.deepEqual(rows.map((row) => row.option_label), ['Saturday', 'Sunday']);
  assert.deepEqual(Object.keys(rows[0]).sort(), [
    'created_at', 'created_by_user_id', 'creator_display_name', 'my_option_id',
    'option_id', 'option_label', 'option_position', 'poll_id', 'question',
    'total_votes', 'vote_count',
  ]);
  assert.equal(rows[0].total_votes, 0);
  assert.equal(rows[0].my_option_id, null);
});

test('Phase 30.5 creation is admin-only and pending residents cannot list or vote', async (context) => {
  const { database, communityId } = await createFixture(context);
  await asCommunityUser(database, communityAlice);
  const pollId = await createPoll(database, communityId);
  const optionId = (await listPolls(database, communityId))[0].option_id;

  await asCommunityUser(database, communityBob);
  await assert.rejects(createPoll(database, communityId, 'Can Bob create this?'), /administrator access required/i);

  await asCommunityUser(database, communityCarol);
  await assert.rejects(listPolls(database, communityId), /approved community membership required/i);
  await assert.rejects(
    database.query('select * from public.vote_in_community_poll($1, $2, $3)', [communityId, pollId, optionId]),
    /approved community membership required/i,
  );
});

test('Phase 30.5 records one immutable vote and reveals only the caller own selection', async (context) => {
  const { database, communityId } = await createFixture(context);
  await asCommunityUser(database, communityAlice);
  const pollId = await createPoll(database, communityId);
  const initial = await listPolls(database, communityId);
  const saturdayId = initial[0].option_id;
  const sundayId = initial[1].option_id;

  await asCommunityUser(database, communityBob);
  const recorded = (await database.query(
    'select * from public.vote_in_community_poll($1, $2, $3)',
    [communityId, pollId, saturdayId],
  )).rows[0];
  assert.equal(recorded.result_code, 'recorded');
  assert.equal(recorded.selected_option_id, saturdayId);

  const secondAttempt = (await database.query(
    'select * from public.vote_in_community_poll($1, $2, $3)',
    [communityId, pollId, sundayId],
  )).rows[0];
  assert.equal(secondAttempt.result_code, 'already_voted');
  assert.equal(secondAttempt.selected_option_id, saturdayId);

  const memberRows = await listPolls(database, communityId);
  assert.equal(memberRows[0].my_option_id, saturdayId);
  assert.equal(memberRows[0].vote_count, 1);
  assert.equal(memberRows[0].total_votes, 1);

  await asCommunityUser(database, communityAlice);
  const adminRows = await listPolls(database, communityId);
  assert.equal(adminRows[0].my_option_id, null);
  assert.equal(adminRows[0].total_votes, 1);
  assert.equal(Object.keys(adminRows[0]).includes('user_id'), false);
});

test('Phase 30.5 rejects invalid options and direct authenticated table access', async (context) => {
  const { database, communityId } = await createFixture(context);
  await asCommunityUser(database, communityAlice);
  await assert.rejects(
    database.query('select public.create_community_poll($1, $2, $3)', [communityId, 'Okay?', ['Same', 'same']]),
    /poll options must be unique/i,
  );
  await assert.rejects(
    database.query('select public.create_community_poll($1, $2, $3)', [communityId, 'Okay?', ['Only one']]),
    /polls require 2 to 6 options/i,
  );
  const pollId = await createPoll(database, communityId);
  await asCommunityUser(database, communityBob);
  await assert.rejects(
    database.query('select * from public.community_poll_votes where poll_id = $1', [pollId]),
    /permission denied/i,
  );
  await assert.rejects(
    database.query(
      'insert into public.community_poll_votes (poll_id, user_id, option_id) values ($1, $2, $3)',
      [pollId, communityBob, '50000000-0000-4000-8000-000000000001'],
    ),
    /permission denied/i,
  );
});

test('Phase 30.5 pagination stays poll-complete and realtime exposes metadata only', async (context) => {
  const { database, communityId } = await createFixture(context);
  await asCommunityUser(database, communityAlice);
  const firstPollId = await createPoll(database, communityId, 'Which day should gardening happen?');
  await database.exec("select pg_sleep(0.01)");
  const secondPollId = await createPoll(database, communityId, 'Which entrance needs attention first?');

  const newestRows = await listPolls(database, communityId, 1);
  assert.equal(newestRows.length, 2);
  assert.equal(newestRows[0].poll_id, secondPollId);
  const olderRows = await listPolls(database, communityId, 1, newestRows[0]);
  assert.equal(olderRows.length, 2);
  assert.equal(olderRows[0].poll_id, firstPollId);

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
  await database.query("delete from realtime.test_events where event_name like 'community_poll_%'");
  await asCommunityUser(database, communityBob);
  await database.query(
    'select * from public.vote_in_community_poll($1, $2, $3)',
    [communityId, secondPollId, newestRows[0].option_id],
  );
  await database.exec('reset role');
  const events = (await database.query(
    `select payload, topic, is_private from realtime.test_events
     where event_name = 'community_poll_vote_recorded' order by topic`,
  )).rows;
  assert.equal(events.length, 3);
  assert.deepEqual(events.map((event) => event.topic), [
    `user:${communityAlice}`,
    `user:${communityBob}`,
    `user:${communityCarol}`,
  ]);
  for (const event of events) {
    assert.equal(event.is_private, true);
    assert.deepEqual(Object.keys(event.payload).sort(), ['changed_at', 'community_id', 'poll_id']);
    assert.equal(JSON.stringify(event.payload).includes('entrance'), false);
    assert.equal(JSON.stringify(event.payload).includes(communityBob), false);
  }
});
