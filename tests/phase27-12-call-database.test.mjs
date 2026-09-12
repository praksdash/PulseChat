import assert from 'node:assert/strict';
import test from 'node:test';
import {alice,bob,carol,conversation,createCallDatabase,asUser,resetCalls,startCall} from './helpers/call-database.mjs';
test('Phase 27.12 PostgreSQL call migrations and authorization',async t=>{
 const db=await createCallDatabase();t.after(()=>db.close());t.beforeEach(()=>resetCalls(db));
 await t.test('anonymous users cannot read history or issue tokens',async()=>{
  await asUser(db,null,'anon');
  for(const sql of ['select * from list_my_call_history()','select * from get_my_call_preferences()',`select * from authorize_my_call_token('${conversation}')`])await assert.rejects(db.query(sql),/permission denied/);
 });
 await t.test('RLS exposes only two parties and disallows direct writes',async()=>{
  await asUser(db,alice);const id=await startCall(db);assert.equal((await db.query('select * from call_participants')).rows.length,2);
  await assert.rejects(db.query("update call_sessions set status='failed'"),/permission denied/);
  await asUser(db,carol);assert.equal((await db.query('select * from call_sessions')).rows.length,0);assert.equal((await db.query('select * from call_participants')).rows.length,0);
  await assert.rejects(db.query('select * from authorize_my_call_token($1)',[id]),/Call unavailable/);
 });
 await t.test('callee must answer before receiving a token; outsider cannot answer',async()=>{
  await asUser(db,alice);const id=await startCall(db,'video');await asUser(db,carol);
  await assert.rejects(db.query('select * from accept_my_incoming_video_call($1)',[id]),/unavailable/);
  await asUser(db,bob);await assert.rejects(db.query('select * from authorize_my_call_token($1)',[id]),/Call unavailable/);
  await db.query('select * from accept_my_incoming_video_call($1)',[id]);assert.equal((await db.query('select * from authorize_my_call_token($1)',[id])).rows[0].call_type,'video');
 });
 await t.test('two joined parties start duration; duplicate end is safe',async()=>{
  await asUser(db,alice);const id=await startCall(db);await db.query('select * from mark_my_voice_call_connected($1)',[id]);
  await asUser(db,bob);await db.query('select * from accept_my_incoming_voice_call($1)',[id]);assert.equal((await db.query('select connected_at from call_sessions')).rows[0].connected_at,null);
  await db.query('select * from mark_my_voice_call_connected($1)',[id]);await db.query('select * from end_my_voice_call($1)',[id]);await db.query('select * from end_my_voice_call($1)',[id]);
  const row=(await db.query('select * from list_my_call_history()')).rows[0];assert.equal(row.status,'ended');assert.equal(row.direction,'incoming');assert.equal(row.peer_display_name,'Alice');assert.ok(row.duration_seconds>=0);
  await assert.rejects(db.query('select * from authorize_my_call_token($1)',[id]),/Call unavailable/);await db.exec('reset role');assert.equal((await db.query('select * from call_room_cleanup_queue')).rows.length,1);
 });
 await t.test('recipient privacy hides names by default and disables voice/video starts',async()=>{
  await asUser(db,bob);assert.deepEqual((await db.query('select * from get_my_call_preferences()')).rows[0],{allow_incoming_calls:true,show_caller_on_lock_screen:false});
  await db.query('select * from update_my_call_preferences(false,false)');await asUser(db,alice);
  for(const kind of ['voice','video'])await assert.rejects(startCall(db,kind),/Calling is unavailable/);
 });
 await t.test('disabling calls cancels invitations and prevents token issuance',async()=>{
  await asUser(db,alice);const id=await startCall(db);await asUser(db,bob);await db.query('select * from update_my_call_preferences(false,false)');
  assert.equal((await db.query('select status from call_sessions')).rows[0].status,'failed');await asUser(db,alice);await assert.rejects(db.query('select * from authorize_my_call_token($1)',[id]),/Call unavailable/);
 });
 await t.test('blocking during an answered call stops it and queues revocation',async()=>{
  await asUser(db,alice);const id=await startCall(db);await asUser(db,bob);await db.query('select * from accept_my_incoming_voice_call($1)',[id]);
  await db.exec('reset role');await db.query('insert into blocked_users values($1,$2)',[bob,alice]);assert.equal((await db.query('select status from call_sessions')).rows[0].status,'failed');
  assert.equal((await db.query('select * from call_room_cleanup_queue')).rows.length,1);await asUser(db,alice);await assert.rejects(db.query('select * from authorize_my_call_token($1)',[id]),/Call unavailable/);await assert.rejects(startCall(db),/Calling is unavailable/);
  await asUser(db,bob);await assert.rejects(startCall(db),/Calling is unavailable/);
 });
 await t.test('keyset pagination preserves equal-time rows and history privacy',async()=>{
  await db.query(`insert into call_sessions(conversation_id,caller_user_id,callee_user_id,status,created_at,ring_expires_at,ended_at)
   select $1,$2,$3,'missed',now()-interval '2 minutes',now()-interval '75 seconds',now()-interval '75 seconds' from generate_series(1,4)`,[conversation,alice,bob]);
  await asUser(db,alice);const first=(await db.query('select * from list_my_call_history(2)')).rows;
  const stamp=(await db.query('select created_at::text as stamp from call_sessions where id=$1',[first[1].call_session_id])).rows[0].stamp;
  const second=(await db.query('select * from list_my_call_history(2,$1,$2)',[stamp,first[1].call_session_id])).rows;
  assert.equal(new Set([...first,...second].map(r=>r.call_session_id)).size,4);assert.ok([...first,...second].every(r=>r.duration_seconds===null));
  await assert.rejects(db.query('select * from list_my_call_history(51)'),/Invalid history/);await assert.rejects(db.query('select * from list_my_call_history(2,now(),null)'),/Invalid history/);
  await asUser(db,carol);assert.equal((await db.query('select * from list_my_call_history()')).rows.length,0);
 });
 await t.test('call starts are capped at five per fixed minute',async()=>{
  await asUser(db,alice);for(let i=0;i<5;i++){const id=await startCall(db);await db.query('select * from cancel_my_outgoing_call($1)',[id]);}
  await assert.rejects(startCall(db),/Too many call attempts/);
 });
 await t.test('tokens are limited and admin APIs remain inaccessible to app users',async()=>{
  await asUser(db,alice);const id=await startCall(db);for(let i=0;i<10;i++)await db.query('select * from authorize_my_call_token($1)',[id]);
  await assert.rejects(db.query('select * from authorize_my_call_token($1)',[id]),/Too many call attempts/);
  for(const sql of ['select sweep_expired_call_sessions()','select * from claim_call_room_cleanups()','select * from list_call_provider_checks()','select * from call_room_cleanup_queue'])await assert.rejects(db.query(sql),/permission denied/);
 });
 await t.test('push claims are idempotent and blocked calls receive no alert',async()=>{
  await asUser(db,alice);const id=await startCall(db);await db.exec('reset role');await db.query("insert into push_tokens values($1,'fixture-device','android',true)",[bob]);
  await asUser(db,null,'service_role');assert.equal((await db.query('select * from claim_call_push_deliveries($1)',[id])).rows.length,1);assert.equal((await db.query('select * from claim_call_push_deliveries($1)',[id])).rows.length,0);
  await db.exec('reset role');await db.query('insert into blocked_users values($1,$2)',[alice,bob]);await asUser(db,null,'service_role');assert.equal((await db.query('select * from claim_call_push_deliveries($1)',[id])).rows.length,0);
 });
 await t.test('sweeper expires abandoned ringing; cleanup claims have leases',async()=>{
  await db.query("insert into call_sessions(conversation_id,caller_user_id,callee_user_id,created_at,ring_expires_at) values($1,$2,$3,now()-interval '2 minutes',now()-interval '75 seconds')",[conversation,alice,bob]);
  await asUser(db,null,'service_role');assert.equal((await db.query('select sweep_expired_call_sessions() as n')).rows[0].n,1);
  assert.equal((await db.query('select * from claim_call_room_cleanups()')).rows.length,1);assert.equal((await db.query('select * from claim_call_room_cleanups()')).rows.length,0);
  await asUser(db,bob);assert.equal((await db.query('select * from list_my_call_history()')).rows[0].status,'missed');
 });
 await t.test('provider absence grace recovers on reconnect and ends abandoned active calls',async()=>{
  await asUser(db,alice);const id=await startCall(db);await db.query('select * from mark_my_voice_call_connected($1)',[id]);await asUser(db,bob);await db.query('select * from accept_my_incoming_voice_call($1)',[id]);await db.query('select * from mark_my_voice_call_connected($1)',[id]);
  await asUser(db,null,'service_role');await db.query('select record_call_provider_check($1,false)',[id]);assert.equal((await db.query('select status from call_sessions')).rows[0].status,'active');
  await db.query('select record_call_provider_check($1,true)',[id]);await db.exec('reset role');assert.equal((await db.query('select missing_since from pulsechat_private.call_provider_checks')).rows[0].missing_since,null);
  await db.query("update pulsechat_private.call_provider_checks set missing_since=now()-interval '100 seconds'");await asUser(db,null,'service_role');await db.query('select record_call_provider_check($1,false)',[id]);assert.equal((await db.query('select status from call_sessions')).rows[0].status,'failed');
 });
 await t.test('ring deadline stays 45 seconds ahead in a non-UTC database session',async()=>{
  await db.exec("set timezone='Asia/Kolkata'");await asUser(db,alice);const id=await startCall(db);
  const row=(await db.query('select extract(epoch from ring_expires_at-now()) as remaining from call_sessions where id=$1',[id])).rows[0];
  assert.ok(Number(row.remaining)>40 && Number(row.remaining)<=45);
  assert.equal((await db.query('select * from authorize_my_call_token($1)',[id])).rows.length,1);
 });
 await t.test('membership removal ends an active call and history deletion preserves provider cleanup',async()=>{
  await asUser(db,alice);const id=await startCall(db);await asUser(db,bob);await db.query('select * from accept_my_incoming_voice_call($1)',[id]);
  await db.exec('reset role');await db.query('delete from conversation_members where conversation_id=$1 and user_id=$2',[conversation,bob]);
  assert.equal((await db.query('select status from call_sessions')).rows[0].status,'failed');
  await db.query('delete from call_sessions where id=$1',[id]);await asUser(db,null,'service_role');
  const row=(await db.query('select * from claim_call_room_cleanups()')).rows[0];assert.equal(row.call_session_id,id);assert.equal(row.caller_user_id,alice);
 });
});
