import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { auditDirectMessageRequests } from '../scripts/phase29-6-direct-message-request-audit.mjs';
import {
  asRequestUser,
  createDirectMessageRequestDatabase,
  establishedConversation,
  requestAlice,
  requestBob,
  requestCarol,
  requestDave,
  requestEve,
} from './helpers/direct-message-request-database.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migration = fs.readFileSync(path.join(root,
  'supabase/migrations/202609190034_phase29_6_direct_message_requests.sql'), 'utf8').toLowerCase();

test('Phase 29.6 source audit has no findings', () => {
  assert.deepEqual(auditDirectMessageRequests(root), []);
});

test('Phase 29.6 keeps request storage private and events metadata-only', () => {
  assert.match(migration, /revoke all on table public\.direct_message_requests from public, anon, authenticated/);
  const payload = /jsonb_build_object\(([\s\S]*?)\),\s*'direct_message_request_changed'/.exec(migration)?.[1] ?? '';
  assert.match(payload, /conversation_id/);
  assert.match(payload, /status/);
  assert.match(payload, /version/);
  assert.doesNotMatch(payload, /body|message|phone|email/);
});

test('Phase 29.6 PostgreSQL request lifecycle and enforcement', async (context) => {
  const database = await createDirectMessageRequestDatabase();
  context.after(() => database.close());

  await context.test('existing direct chats are backfilled accepted', async () => {
    await asRequestUser(database, requestAlice);
    const state = (await database.query(
      'select * from public.get_my_direct_message_request_state($1)', [establishedConversation],
    )).rows[0];
    assert.equal(state.status, 'accepted');
    assert.equal(state.remaining_intro_messages, 5);
  });

  let conversationId;
  await context.test('new direct chat starts as recipient-bound pending request', async () => {
    await asRequestUser(database, requestAlice);
    conversationId = (await database.query(
      'select public.create_or_get_direct_conversation($1) as id', [requestCarol],
    )).rows[0].id;
    const state = (await database.query(
      'select * from public.get_my_direct_message_request_state($1)', [conversationId],
    )).rows[0];
    assert.equal(state.status, 'pending');
    assert.equal(state.is_requester, true);
    assert.equal(state.remaining_intro_messages, 5);
  });

  await context.test('requester gets five short text-only introductions', async () => {
    await asRequestUser(database, requestAlice);
    for (let index = 0; index < 5; index += 1) {
      await database.query(
        `insert into public.messages(conversation_id,sender_id,client_message_id,message_type,body)
         values($1,$2,$3,'text',$4)`,
        [conversationId, requestAlice, crypto.randomUUID(), `Hello ${index + 1}`],
      );
    }
    await assert.rejects(
      database.query(
        `insert into public.messages(conversation_id,sender_id,client_message_id,message_type,body)
         values($1,$2,$3,'text','Sixth')`,
        [conversationId, requestAlice, crypto.randomUUID()],
      ), /five introductions|row-level security/i,
    );
    await assert.rejects(
      database.query(
        `insert into public.messages(conversation_id,sender_id,client_message_id,message_type,body)
         values($1,$2,$3,'image',null)`,
        [conversationId, requestAlice, crypto.randomUUID()],
      ), /plain text|row-level security/i,
    );
  });

  await context.test('recipient cannot reply before accepting', async () => {
    await asRequestUser(database, requestCarol);
    await assert.rejects(
      database.query(
        `insert into public.messages(conversation_id,sender_id,client_message_id,message_type,body)
         values($1,$2,$3,'text','Who are you?')`,
        [conversationId, requestCarol, crypto.randomUUID()],
      ), /accept this message request|row-level security/i,
    );
  });

  await context.test('only recipient can accept and acceptance unlocks normal chat', async () => {
    await asRequestUser(database, requestAlice);
    const senderState = (await database.query(
      'select * from public.get_my_direct_message_request_state($1)', [conversationId],
    )).rows[0];
    await assert.rejects(
      database.query('select * from public.decide_direct_message_request($1,$2,$3)',
        [conversationId, senderState.version, 'accept']),
      /only the recipient/i,
    );

    await asRequestUser(database, requestCarol);
    const recipientState = (await database.query(
      'select * from public.get_my_direct_message_request_state($1)', [conversationId],
    )).rows[0];
    const accepted = (await database.query(
      'select * from public.decide_direct_message_request($1,$2,$3)',
      [conversationId, recipientState.version, 'accept'],
    )).rows[0];
    assert.equal(accepted.result_code, 'updated');
    assert.equal(accepted.status, 'accepted');
    await database.query(
      `insert into public.messages(conversation_id,sender_id,client_message_id,message_type,body)
       values($1,$2,$3,'text',$4)`,
      [conversationId, requestCarol, crypto.randomUUID(), 'Accepted reply'],
    );
    await database.exec('reset role');
    const allowed = (await database.query(
      'select pulsechat_private.call_parties_allowed($1,$2,$3) as allowed',
      [conversationId, requestAlice, requestCarol],
    )).rows[0].allowed;
    assert.equal(allowed, true);
  });

  await context.test('decline closes only the request and does not block the pair', async () => {
    await asRequestUser(database, requestBob);
    const declinedConversation = (await database.query(
      'select public.create_or_get_direct_conversation($1) as id', [requestCarol],
    )).rows[0].id;
    await asRequestUser(database, requestCarol);
    const state = (await database.query(
      'select * from public.get_my_direct_message_request_state($1)', [declinedConversation],
    )).rows[0];
    const stale = (await database.query(
      'select * from public.decide_direct_message_request($1,$2,$3)',
      [declinedConversation, state.version + 1, 'decline'],
    )).rows[0];
    assert.equal(stale.result_code, 'stale');
    const declined = (await database.query(
      'select * from public.decide_direct_message_request($1,$2,$3)',
      [declinedConversation, state.version, 'decline'],
    )).rows[0];
    assert.equal(declined.status, 'declined');
    await database.exec('reset role');
    const blocked = (await database.query(
      'select count(*)::integer as count from public.blocked_users where blocker_id in ($1,$2) and blocked_user_id in ($1,$2)',
      [requestBob, requestCarol],
    )).rows[0].count;
    assert.equal(blocked, 0);
  });

  await context.test('block decision closes the request and creates the existing block', async () => {
    await asRequestUser(database, requestDave);
    const blockedConversation = (await database.query(
      'select public.create_or_get_direct_conversation($1) as id', [requestEve],
    )).rows[0].id;
    await asRequestUser(database, requestEve);
    const state = (await database.query(
      'select * from public.get_my_direct_message_request_state($1)', [blockedConversation],
    )).rows[0];
    const result = (await database.query(
      'select * from public.decide_direct_message_request($1,$2,$3)',
      [blockedConversation, state.version, 'block'],
    )).rows[0];
    assert.equal(result.status, 'blocked');
    await database.exec('reset role');
    const block = (await database.query(
      'select blocker_id,blocked_user_id from public.blocked_users where blocker_id=$1 and blocked_user_id=$2',
      [requestEve, requestDave],
    )).rows[0];
    assert.deepEqual(block, { blocker_id: requestEve, blocked_user_id: requestDave });
  });
});
