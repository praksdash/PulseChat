import fs from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
export const alice='10000000-0000-4000-8000-000000000001',bob='10000000-0000-4000-8000-000000000002',carol='10000000-0000-4000-8000-000000000003',conversation='20000000-0000-4000-8000-000000000001';
export async function createCallDatabase(){
 const db=new PGlite();
 // Pre-call dependencies are fixtures; every call migration, trigger and RLS
 // policy is the real shipped SQL. No live Supabase data is accessed.
 await db.exec(`
 create role anon;create role authenticated;create role service_role bypassrls;
 create schema auth;create schema pulsechat_private;create schema realtime;
 grant usage on schema public,auth to anon,authenticated,service_role;
 alter default privileges in schema public grant all on tables to service_role;
 alter default privileges in schema public grant all on sequences to service_role;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid;$$;
 create table profiles(id uuid primary key references auth.users(id),display_name text);
 create table conversations(id uuid primary key,kind text not null);
 create table conversation_members(conversation_id uuid references conversations(id),user_id uuid references auth.users(id),primary key(conversation_id,user_id));
 create table blocked_users(blocker_id uuid references auth.users(id),blocked_user_id uuid references auth.users(id),primary key(blocker_id,blocked_user_id));
 create function pulsechat_private.users_are_blocked(a uuid,b uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.blocked_users u where(u.blocker_id=a and u.blocked_user_id=b)or(u.blocker_id=b and u.blocked_user_id=a));$$;
 create table push_tokens(user_id uuid,expo_push_token text,platform text,enabled boolean);
 create function realtime.send(jsonb,text,text,boolean) returns void language sql as $$select;$$;
 insert into auth.users values('${alice}'),('${bob}'),('${carol}');
 insert into profiles values('${alice}','Alice'),('${bob}','Bob'),('${carol}','Carol');
 insert into conversations values('${conversation}','direct');
 insert into conversation_members values('${conversation}','${alice}'),('${conversation}','${bob}');`);
 const directory=new URL('../../supabase/migrations/',import.meta.url);
 for(const file of (await fs.readdir(directory)).filter(f=>/(?:020|021|022|023|024|025|026|027|028)_/.test(f)).sort()){
  try{await db.exec(await fs.readFile(new URL(file,directory),'utf8'));}catch(error){throw new Error(`${file}: ${error.message}`,{cause:error});}
 }return db;
}
export async function asUser(db,id,role='authenticated'){
 await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id??'']);await db.exec(`set role ${role}`);
}
export async function resetCalls(db){await db.exec(`reset role;truncate public.call_sessions cascade;truncate public.call_preferences,public.blocked_users,pulsechat_private.call_rate_buckets,public.push_tokens,public.call_room_cleanup_queue;
 insert into conversation_members values('${conversation}','${alice}'),('${conversation}','${bob}') on conflict do nothing;`);}
export async function startCall(db,kind='voice'){return(await db.query(`select * from public.start_outgoing_${kind}_call($1)`,[conversation])).rows[0].call_session_id;}
