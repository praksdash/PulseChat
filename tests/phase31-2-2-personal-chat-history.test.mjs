import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createDirectMessageRequestDatabase, asRequestUser, requestAlice as alice, requestBob as bob, requestCarol as carol, establishedConversation as conv } from './helpers/direct-message-request-database.mjs';
import { loadTypeScript } from './helpers/load-typescript.mjs';

const migration = await fs.readFile(new URL('../supabase/migrations/202610080044_phase31_2_2_personal_chat_history.sql', import.meta.url), 'utf8');
const oldId = '60000000-0000-4000-8000-000000000001';
const group = '20000000-0000-4000-8000-000000000002';
async function setup() {
  const db = await createDirectMessageRequestDatabase();
  await db.exec(`
    grant usage on schema pulsechat_private to authenticated;
    create table public.message_receipts(message_id uuid,user_id uuid,delivered_at timestamptz,read_at timestamptz);
    create table public.attachments(id uuid,message_id uuid,storage_bucket text,storage_path text,mime_type text,
      file_name text,file_size bigint,width integer,height integer,duration_ms integer,created_at timestamptz);
    create table realtime.test_events(payload jsonb,event_name text,topic text,is_private boolean);
    create or replace function realtime.send(jsonb,text,text,boolean) returns void language sql
      as $$insert into realtime.test_events values($1,$2,$3,$4);$$;
    insert into public.messages(id,conversation_id,sender_id,client_message_id,body,created_at)
      values('${oldId}','${conv}','${bob}',gen_random_uuid(),'Secret old history','2026-01-01');
    insert into public.message_receipts values('${oldId}','${alice}',null,null);
    insert into public.attachments values(gen_random_uuid(),'${oldId}','chat-media','old.jpg','image/jpeg',null,12,1,1,null,now());
    insert into public.conversations(id,kind,title,created_by) values('${group}','group','Residents General','${alice}');
    insert into public.conversation_members values('${group}','${alice}','owner',now()),('${group}','${bob}','member',now());
    insert into public.messages(conversation_id,sender_id,client_message_id,body,created_at)
      values('${group}','${bob}',gen_random_uuid(),'Group old history','2026-01-01');
    create policy messages_read on public.messages for select to authenticated
      using(pulsechat_private.is_conversation_member(conversation_id));
    alter table public.attachments enable row level security;
    grant select on public.attachments to authenticated;
  `);
  await db.exec(migration);
  await db.exec(await fs.readFile(new URL('../supabase/phase31_2_2_verify.sql', import.meta.url),'utf8'));
  await db.exec(`create policy attachments_read on public.attachments for select to authenticated
    using(pulsechat_private.can_access_message(message_id));`);
  return db;
}
const rows = async (db, query, args = []) => (await db.query(query, args)).rows;
const clear = async (db, deleted = false, id = conv) => (await rows(db, 'select public.set_my_chat_history($1,$2) as state', [id, deleted]))[0].state;
async function insertNew(db, id = conv, reply = null) {
  await db.exec('reset role');
  const [{ id: messageId }] = await rows(db, `insert into public.messages(conversation_id,sender_id,client_message_id,body,reply_to_message_id,created_at)
    values($1,$2,gen_random_uuid(),'Fresh reply history',$3,'2000-01-01') returning id`, [id, bob, reply]);
  await db.query('insert into public.message_receipts values($1,$2,null,null)', [messageId, alice]);
  return messageId;
}

test('Clear affects only caller; pages, search, raw reads, media and unread obey the cutoff', async () => {
  const db = await setup();
  try {
    await asRequestUser(db, alice);
    assert.equal((await rows(db, 'select * from public.list_conversation_messages($1)', [conv])).length, 1);
    assert.equal((await rows(db, 'select public.get_my_total_unread_count() as n'))[0].n, 1);
    const state = await clear(db);
    assert.equal(state.hidden, false);
    for (const sql of [
      'select * from public.list_conversation_messages($1)',
      'select * from public.get_message_detail($2)',
      'select * from public.get_message_window($2)',
      "select * from public.search_my_messages('history') where conversation_id=$1",
      'select * from public.messages where conversation_id=$1',
      'select * from public.attachments where message_id=$2',
    ]) {
      // Bind only referenced placeholders (Postgres rejects unused bind types).
      const query = sql.replaceAll('$2', '$1');
      const arg = sql.includes('$2') ? oldId : conv;
      assert.equal((await rows(db, query, [arg])).length, 0, sql);
    }
    const chat = (await rows(db, 'select * from public.list_my_conversations() where conversation_id=$1', [conv]))[0];
    assert.equal((await rows(db, "select pulsechat_private.can_read_chat_media_object('old.jpg') as allowed"))[0].allowed,false);
    assert.equal(chat.last_message_preview, null);
    assert.equal(chat.unread_count, 0);
    assert.equal((await rows(db, 'select public.get_my_total_unread_count() as n'))[0].n, 0);
    assert.equal((await rows(db, "select * from public.search_my_conversations('Bob') where conversation_id=$1", [conv]))[0].last_message_preview, null);
    await asRequestUser(db, bob);
    assert.equal((await rows(db, 'select * from public.list_conversation_messages($1)', [conv]))[0].body, 'Secret old history');
    assert.equal((await rows(db, 'select * from public.attachments where message_id=$1', [oldId])).length, 1);
    await db.exec('reset role');
    assert.equal((await rows(db, 'select * from public.personal_chat_history')).length, 1);
    const events = await rows(db, 'select * from realtime.test_events');
    assert.equal(events.at(-1).topic, `user:${alice}`);
    assert.equal(events.at(-1).is_private, true);
    await asRequestUser(db,null,'service_role');
    assert.equal((await rows(db,'select * from public.get_push_unread_counts($1)',[[alice]]))[0].unread_count,0);
  } finally { await db.close(); }
});

test('Delete hides list/search, then a new message resurfaces without exposing old reply history', async () => {
  const db = await setup();
  try {
    await asRequestUser(db, alice);
    const state = await clear(db, true);
    assert.equal(state.hidden, true);
    assert.equal((await rows(db, 'select * from public.list_my_conversations() where conversation_id=$1', [conv])).length, 0);
    assert.equal((await rows(db, "select * from public.search_my_conversations('Bob') where conversation_id=$1", [conv])).length, 0);
    const fresh = await insertNew(db, conv, oldId);
    await asRequestUser(db, alice);
    const page = await rows(db, 'select * from public.list_conversation_messages($1)', [conv]);
    assert.equal(page.length, 1);
    assert.equal(page[0].id, fresh);
    assert.equal(page[0].reply_body, null);
    assert.equal(page[0].reply_message_type, null);
    assert.equal((await rows(db, 'select * from public.get_message_window($1)', [fresh])).length, 1);
    assert.equal((await rows(db, 'select * from public.list_my_conversations() where conversation_id=$1', [conv])).length, 1);
    assert.equal((await rows(db, 'select public.get_my_total_unread_count() as n'))[0].n, 1);
    const next = await clear(db);
    assert.ok(next.version > state.version);
    assert.equal((await rows(db, 'select * from public.list_conversation_messages($1)', [conv])).length, 0);
  } finally { await db.close(); }
});

test('Group deletion keeps membership/role; reopening direct chat preserves personal cutoff', async () => {
  const db = await setup();
  try {
    await asRequestUser(db, alice);
    await clear(db, true, group);
    await asRequestUser(db, bob);
    assert.equal((await rows(db, 'select * from public.list_conversation_messages($1)', [group])).length, 1);
    await db.exec('reset role');
    assert.equal((await rows(db, 'select role from public.conversation_members where conversation_id=$1 and user_id=$2', [group, alice]))[0].role, 'owner');
    await asRequestUser(db, alice);
    await clear(db, true);
    assert.equal((await rows(db, 'select public.create_or_get_direct_conversation($1) as id', [bob]))[0].id, conv);
    assert.equal((await rows(db, 'select * from public.list_my_conversations() where conversation_id=$1', [conv])).length, 1);
    assert.equal((await rows(db, 'select * from public.list_conversation_messages($1)', [conv])).length, 0);
  } finally { await db.close(); }
});

test('Outsider/anonymous cannot mutate history; direct table writes and private helpers are denied', async () => {
  const db = await setup();
  try {
    await asRequestUser(db, carol);
    await assert.rejects(clear(db), /unavailable/);
    assert.equal((await rows(db, 'select public.get_my_chat_history_state($1) as state', [conv]))[0].state, null);
    assert.equal((await rows(db, 'select * from public.list_my_chat_history_states()')).length, 0);
    await asRequestUser(db, alice);
    await assert.rejects(db.query('insert into public.personal_chat_history values($1,$2,now(),false,1)', [conv, alice]), /permission denied/);
    await assert.rejects(db.query('select pulsechat_private.serialize_personal_chat_message()'), /permission denied/);
    await asRequestUser(db, null, 'anon');
    await assert.rejects(clear(db), /permission denied/);
  } finally { await db.close(); }
});

test('Cutoff keeps microsecond precision and durable caches reject stale writes and old versions', async () => {
  const events = loadTypeScript('src/services/personal-chat-history-events.ts');
  assert.equal(events.isAfterHistoryCutoff('2026-10-08T10:00:00.123457+00:00','2026-10-08T10:00:00.123456Z'),true);
  assert.equal(events.isAfterHistoryCutoff('2026-10-08T10:00:00.123456Z','2026-10-08T10:00:00.123456+00:00'),false);
  const vault = new Map();
  const cache = loadTypeScript('src/services/offline-cache-service.ts', {
    '@/services/local-vault-service': {
      localVaultGet: async key => vault.get(key) ?? null,
      localVaultSet: async (key,value) => { vault.set(key,value); },
      localVaultGetAllKeys: async () => [...vault.keys()],
      localVaultMultiRemove: async keys => keys.forEach(key => vault.delete(key)),
    },
    '@/services/personal-chat-history-events': events,
  });
  const row = { conversation_id: conv, id: oldId, created_at:'2026-01-01T00:00:00Z' };
  const chat = { conversation_id:conv,last_message_created_at:row.created_at,last_message_preview:'old',unread_count:1 };
  await cache.cacheConversationMessages(alice,conv,[row]);
  await cache.cacheConversationMessages(bob,conv,[row]);
  await cache.cacheConversationList(alice,[chat]);
  const state = { conversation_id:conv,cleared_at:'2026-10-08T10:00:00.123456Z',hidden:true,version:2 };
  assert.equal(await cache.applyPersonalChatHistoryCache(alice,state),true);
  await cache.cacheConversationMessages(alice,conv,[row]);
  await cache.cacheConversationList(alice,[chat]);
  assert.equal((await cache.loadCachedConversationMessages(alice,conv)).data.length,0);
  assert.equal((await cache.loadCachedConversationList(alice)).data.length,0);
  assert.equal((await cache.loadCachedConversationMessages(bob,conv)).data.length,1);
  assert.equal(await cache.applyPersonalChatHistoryCache(alice,{...state,version:1,hidden:false}),false);
  await cache.cacheConversationMessages(alice,conv,[{...row,created_at:'2026-10-08T10:00:00.123457Z'}]);
  assert.equal((await cache.loadCachedConversationMessages(alice,conv)).data.length,1);
});

test('Service blocks pending drafts and emits only after server success; reconciliation is account scoped', async () => {
  const calls = []; let pending = []; let rpcError = null; let changed = true;
  const state = { conversation_id:conv,cleared_at:'2026-10-08T10:00:00Z',hidden:true,version:1 };
  const service = loadTypeScript('src/services/personal-chat-history-service.ts', {
    '@/lib/supabase': { supabase:{ rpc:async (name,args) => {
      calls.push({name,args});
      return {data:state,error:rpcError};
    } } },
    '@/services/conversation-events': {emitConversationActivity:event => calls.push({activity:event})},
    '@/services/offline-cache-service': {applyPersonalChatHistoryCache:async (user,state) => {calls.push({cache:user,state});return changed;}},
    '@/services/offline-outbox-service': {listPendingTextMessages:async () => pending},
    '@/services/personal-chat-history-events': {emitPersonalChatHistory:event => calls.push({event})},
  });
  pending = [{}];
  await assert.rejects(service.changePersonalChatHistory(alice,conv,'delete'),/pending messages/);
  assert.equal(calls.length,0);
  pending = [];
  service.trackPendingChatMessages(alice,conv,true);
  await assert.rejects(service.changePersonalChatHistory(alice,conv,'clear'),/pending messages/);
  assert.equal(calls.length,0);
  service.trackPendingChatMessages(alice,conv,false);
  rpcError = {message:'Server denied action'};
  await assert.rejects(service.changePersonalChatHistory(alice,conv,'delete'),/Server denied/);
  assert.equal(calls.length,1);
  rpcError = null;
  await service.changePersonalChatHistory(alice,conv,'delete');
  assert.deepEqual(JSON.parse(JSON.stringify(calls[1])),{name:'set_my_chat_history',args:{target_conversation_id:conv,delete_chat:true}});
  assert.equal(calls[2].cache,alice);
  assert.equal(calls[3].event.userId,alice);
  const count = calls.length;
  changed = false;
  await service.applyPersonalChatHistory(alice,state);
  assert.equal(calls.length,count+1); // duplicate/delayed broadcasts do not reset the timeline
});
