import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createDirectMessageRequestDatabase,asRequestUser,requestAlice as alice,requestBob as bob,requestCarol as carol} from './helpers/direct-message-request-database.mjs';
import {applyCommunityMemberSuspensionMigration} from './helpers/community-database.mjs';
import {loadTypeScript} from './helpers/load-typescript.mjs';
const read=name=>fs.readFile(new URL('../supabase/'+name,import.meta.url),'utf8');
const rows=async(db,sql,args=[]) => (await db.query(sql,args)).rows;
async function setup(){
 const db=await createDirectMessageRequestDatabase();
 await db.exec(await read('migrations/202609190029_phase29_1_community_foundation.sql'));
 await applyCommunityMemberSuspensionMigration(db);
 await db.exec(`grant usage on schema pulsechat_private to authenticated;
 create table public.message_receipts(message_id uuid references public.messages(id) on delete cascade,user_id uuid,delivered_at timestamptz,read_at timestamptz);
 create table public.attachments(id uuid,message_id uuid references public.messages(id) on delete cascade,storage_bucket text,storage_path text,mime_type text,file_name text,file_size bigint,width integer,height integer,duration_ms integer,created_at timestamptz);
 create policy messages_read on public.messages for select to authenticated using(pulsechat_private.is_conversation_member(conversation_id));`);
 const groups=await read('migrations/202608150012_phase14_group_chats.sql');
 for(const name of ['group_role','group_member_count','safe_group_event','create_group_conversation','list_group_members','can_manage_group_avatar','add_group_members','remove_group_member','set_group_member_role','transfer_group_ownership','leave_group_conversation','update_group_profile']) {
  const fn=groups.match(new RegExp('create or replace function (?:public|pulsechat_private)\\.'+name+'\\([\\s\\S]*?\\n\\$\\$;'));
  assert.ok(fn,name);await db.exec(fn[0]);
 }
 await db.exec(await read('migrations/202610080044_phase31_2_2_personal_chat_history.sql'));
 await asRequestUser(db,alice);
 const community=(await rows(db,"select public.create_my_community('Lake View Residency') as id"))[0].id;
 await db.exec('reset role');
 await db.query(`insert into public.community_memberships(community_id,user_id,role,status,approved_at,status_changed_by_user_id) values($1,$2,'member','approved',now(),$3),($1,$4,'member','pending',null,$4)`,[community,bob,alice,carol]);
 await db.exec(await read('migrations/202610080045_phase31_2_3_community_general.sql'));
 const general=(await rows(db,'select conversation_id from public.community_general_conversations where community_id=$1',[community]))[0].conversation_id;
 return {db,community,general};
}
async function send(db,general,user,body='Discussion'){
 await db.exec('reset role');
 return (await rows(db,'insert into public.messages(conversation_id,sender_id,client_message_id,body) values($1,$2,gen_random_uuid(),$3) returning id',[general,user,body]))[0].id;
}
test('General backfills approved members, rejects outsiders and auto-creates for new communities',async()=>{
 const {db,community,general}=await setup();try{
 await db.exec(await read('phase31_2_3_verify.sql'));
 assert.deepEqual((await rows(db,'select role from public.conversation_members where conversation_id=$1',[general])).map(x=>x.role),['member','member']);
 await asRequestUser(db,bob);
 assert.equal((await rows(db,'select public.get_my_community_general_conversation($1) as x',[community]))[0].x.conversation_id,general);
 await asRequestUser(db,carol);
 assert.equal((await rows(db,'select public.get_my_community_general_conversation($1) as x',[community]))[0].x,null);
 const fresh=(await rows(db,"select public.create_my_community('New community') as id"))[0].id;
 assert.ok((await rows(db,'select public.get_my_community_general_conversation($1) as x',[fresh]))[0].x.conversation_id);
 await asRequestUser(db,null,'anon');
 await assert.rejects(db.query('select public.get_my_community_general_conversation($1)',[community]),/permission denied/);
 }finally{await db.close();}
});
test('Suspension removes reads and sends; restoration keeps the same conversation and personal cutoff',async()=>{
 const {db,community,general}=await setup();try{
 const old=await send(db,general,alice);
 await asRequestUser(db,bob);
 await rows(db,'select public.set_my_chat_history($1,false)',[general]);
 await asRequestUser(db,alice);
 const result=(await rows(db,'select * from public.set_community_member_suspension($1,$2,1,true)',[community,bob]))[0];
 assert.equal(result.result_code,'updated');
 await asRequestUser(db,bob);
 for(const [sql,args] of [['select * from public.list_conversation_messages($1)',[general]],['select * from public.get_message_detail($1)',[old]],['select * from public.get_message_window($1)',[old]],['select * from public.messages where conversation_id=$1',[general]],['select * from public.list_my_conversations() where conversation_id=$1',[general]]])assert.equal((await rows(db,sql,args)).length,0,sql);
 assert.equal((await rows(db,'select * from public.list_my_community_discussion_access()'))[0].list_my_community_discussion_access.allowed,false);
 await assert.rejects(send(db,general,bob),/Approved community membership/);
 const fresh=await send(db,general,alice,'While suspended');
 await asRequestUser(db,alice);
 await rows(db,'select * from public.set_community_member_suspension($1,$2,$3,false)',[community,bob,result.membership_version]);
 await asRequestUser(db,bob);
 assert.deepEqual((await rows(db,'select * from public.list_conversation_messages($1)',[general])).map(m=>m.id),[fresh]);
 assert.equal((await rows(db,'select public.get_my_chat_history_state($1) as x',[general]))[0].x.version,1);
 assert.equal((await rows(db,'select public.get_my_community_general_conversation($1) as x',[community]))[0].x.conversation_id,general);
 }finally{await db.close();}
});
test('Generic administration cannot change General; archive, rename and deletion track the community',async()=>{
 const {db,community,general}=await setup();try{
 await asRequestUser(db,alice);
 for(const [sql,args] of [
 ['select public.add_group_members($1,$2)',[general,[carol]]],['select public.remove_group_member($1,$2)',[general,bob]],
 ['select public.set_group_member_role($1,$2,$3)',[general,bob,'admin']],['select public.transfer_group_ownership($1,$2)',[general,bob]],
 ['select public.leave_group_conversation($1)',[general]],['select public.update_group_profile($1,$2,$3)',[general,'Hijacked',null]]])await assert.rejects(db.query(sql,args),/managed through the community/);
 const friends=(await rows(db,"select public.create_group_conversation('Friends',$1) as id",[[bob]]))[0].id;
 assert.equal((await rows(db,'select public.add_group_members($1,$2) as n',[friends,[carol]]))[0].n,1);
 await rows(db,'select public.update_group_profile($1,$2,$3)',[friends,'Friends renamed',null]);
 await db.exec('reset role');
 await db.query("update public.communities set status='archived' where id=$1",[community]);
 assert.equal((await rows(db,'select * from public.conversation_members where conversation_id=$1',[general])).length,0);
 await assert.rejects(send(db,general,alice),/Approved community membership/);
 await db.query("update public.communities set status='active',name=$2 where id=$1",[community,'A'.repeat(100)]);
 assert.equal((await rows(db,'select title from public.conversations where id=$1',[general]))[0].title.length,100);
 assert.equal((await rows(db,'select * from public.conversation_members where conversation_id=$1',[general])).length,2);
 await db.query('delete from public.communities where id=$1',[community]);
 assert.equal((await rows(db,'select * from public.conversations where id=$1',[general])).length,0);
 }finally{await db.close();}
});
test('Durable access blocks stale writes and revisions, keeps account isolation and personal history',async()=>{
 const vault=new Map();
 const cache=loadTypeScript('src/services/offline-cache-service.ts',{
 '@/services/local-vault-service':{localVaultGet:async k=>vault.get(k)??null,localVaultSet:async(k,v)=>{vault.set(k,v);},localVaultGetAllKeys:async()=>[...vault.keys()],localVaultMultiRemove:async keys=>keys.forEach(k=>vault.delete(k))},
 '@/services/personal-chat-history-events':loadTypeScript('src/services/personal-chat-history-events.ts')});
 const row={id:'old',conversation_id:'general',created_at:'2026-01-01T00:00:00Z'};
 await cache.cacheConversationMessages(alice,'general',[row]);await cache.cacheConversationMessages(bob,'general',[row]);
 const denied={conversation_id:'general',allowed:false,changed_at:'2026-12-17T00:00:00.000002Z'};
 assert.equal(await cache.applyCommunityDiscussionAccessCache(alice,denied),true);
 await cache.cacheConversationMessages(alice,'general',[row]);
 assert.equal(await cache.loadCachedConversationMessages(alice,'general'),null);
 assert.equal((await cache.loadCachedConversationMessages(bob,'general')).data.length,1);
 assert.equal(await cache.applyCommunityDiscussionAccessCache(alice,{...denied,allowed:true,changed_at:'2026-12-17T00:00:00.000001Z'}),false);
 await cache.applyPersonalChatHistoryCache(alice,{conversation_id:'general',cleared_at:'2026-01-02T00:00:00Z',hidden:false,version:1});
 await cache.applyCommunityDiscussionAccessCache(alice,{...denied,allowed:true,changed_at:'2026-12-17T00:00:00.000003Z'});
 await cache.cacheConversationMessages(alice,'general',[row,{...row,id:'new',created_at:'2026-01-03T00:00:00Z'}]);
 assert.equal((await cache.loadCachedConversationMessages(alice,'general')).data[0].id,'new');
});
