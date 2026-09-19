import fs from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

export const requestAlice = '10000000-0000-4000-8000-000000000001';
export const requestBob = '10000000-0000-4000-8000-000000000002';
export const requestCarol = '10000000-0000-4000-8000-000000000003';
export const requestDave = '10000000-0000-4000-8000-000000000004';
export const requestEve = '10000000-0000-4000-8000-000000000005';
export const establishedConversation = '20000000-0000-4000-8000-000000000001';

export async function createDirectMessageRequestDatabase() {
  const database = new PGlite();
  await database.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create schema pulsechat_private;
    create schema realtime;
    grant usage on schema public, auth to anon, authenticated, service_role;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;$$;
    create table public.profiles(
      id uuid primary key references auth.users(id), display_name text, username text,
      avatar_path text
    );
    create table public.user_privacy_settings(
      user_id uuid primary key references auth.users(id),
      allow_new_direct_messages boolean not null default true,
      show_activity_status boolean not null default true
    );
    create table public.conversations(
      id uuid primary key default gen_random_uuid(),
      kind text not null check(kind in ('direct','group')),
      direct_key text, title text, avatar_path text,
      created_by uuid references auth.users(id),
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      last_message_at timestamptz not null default now()
    );
    create unique index conversations_direct_key_unique_idx
      on public.conversations(direct_key) where direct_key is not null;
    create table public.conversation_members(
      conversation_id uuid references public.conversations(id) on delete cascade,
      user_id uuid references auth.users(id) on delete cascade,
      role text not null default 'member', joined_at timestamptz not null default now(),
      primary key(conversation_id,user_id)
    );
    create table public.messages(
      id uuid primary key default gen_random_uuid(),
      conversation_id uuid not null references public.conversations(id) on delete cascade,
      sender_id uuid references auth.users(id), client_message_id uuid not null,
      message_type text not null default 'text', body text,
      reply_to_message_id uuid references public.messages(id),
      created_at timestamptz not null default now(), edited_at timestamptz, deleted_at timestamptz,
      unique(sender_id,client_message_id)
    );
    create table public.message_reactions(
      message_id uuid references public.messages(id) on delete cascade,
      user_id uuid references auth.users(id) on delete cascade,
      emoji text not null, primary key(message_id,user_id)
    );
    create table public.blocked_users(
      blocker_id uuid references auth.users(id) on delete cascade,
      blocked_user_id uuid references auth.users(id) on delete cascade,
      created_at timestamptz not null default now(),
      primary key(blocker_id,blocked_user_id)
    );
    create table pulsechat_private.rate_limit_state(
      actor_user_id uuid references auth.users(id), action_key text,
      window_seconds integer, window_started_at timestamptz,
      event_count integer, updated_at timestamptz, primary key(actor_user_id,action_key)
    );
    create function pulsechat_private.enforce_rate_limit(uuid,text,integer,integer)
      returns void language sql security definer set search_path='' as $$select;$$;
    create function pulsechat_private.direct_conversation_key(a uuid,b uuid)
      returns text language sql immutable strict set search_path=''
      as $$select case when a::text<b::text then a::text||':'||b::text else b::text||':'||a::text end;$$;
    create function pulsechat_private.is_conversation_member(target uuid)
      returns boolean language sql stable security definer set search_path=''
      as $$select exists(select 1 from public.conversation_members cm where cm.conversation_id=target and cm.user_id=auth.uid());$$;
    create function pulsechat_private.users_are_blocked(a uuid,b uuid)
      returns boolean language sql stable security definer set search_path=''
      as $$select exists(select 1 from public.blocked_users x where (x.blocker_id=a and x.blocked_user_id=b) or (x.blocker_id=b and x.blocked_user_id=a));$$;
    create function pulsechat_private.can_send_in_conversation(uuid,uuid)
      returns boolean language sql stable security definer set search_path='' as $$select true;$$;
    create function pulsechat_private.enforce_direct_block_before_message_insert()
      returns trigger language plpgsql security definer set search_path='' as $$begin return new;end;$$;
    create trigger enforce_direct_block_before_message_insert before insert on public.messages
      for each row execute function pulsechat_private.enforce_direct_block_before_message_insert();
    create function pulsechat_private.call_parties_allowed(uuid,uuid,uuid)
      returns boolean language sql stable security definer set search_path='' as $$select true;$$;
    create function public.create_or_get_direct_conversation(uuid) returns uuid language sql as $$select null::uuid;$$;
    create function public.get_user_relationship_state(uuid)
      returns table(blocked_by_me boolean,has_direct_conversation boolean,can_start_direct boolean,messaging_available boolean,can_view_activity boolean)
      language sql as $$select false,false,false,false,false;$$;
    create function pulsechat_private.can_receive_conversation_broadcast(text) returns boolean language sql as $$select false;$$;
    create function pulsechat_private.can_access_typing_topic(text) returns boolean language sql as $$select false;$$;
    create function realtime.send(jsonb,text,text,boolean) returns void language sql as $$select;$$;
    alter table public.messages enable row level security;
    grant select,insert,update,delete on public.messages,public.message_reactions to authenticated;
    grant execute on function pulsechat_private.is_conversation_member(uuid),
      pulsechat_private.users_are_blocked(uuid,uuid),
      pulsechat_private.can_send_in_conversation(uuid,uuid) to authenticated;
    insert into auth.users values('${requestAlice}'),('${requestBob}'),('${requestCarol}'),('${requestDave}'),('${requestEve}');
    insert into public.profiles values
      ('${requestAlice}','Alice','alice',null),
      ('${requestBob}','Bob','bob',null),
      ('${requestCarol}','Carol','carol',null),
      ('${requestDave}','Dave','dave',null),
      ('${requestEve}','Eve','eve',null);
    insert into public.user_privacy_settings(user_id) values
      ('${requestAlice}'),('${requestBob}'),('${requestCarol}'),('${requestDave}'),('${requestEve}');
    insert into public.conversations(id,kind,direct_key,created_by)
      values('${establishedConversation}','direct',pulsechat_private.direct_conversation_key('${requestAlice}','${requestBob}'),'${requestAlice}');
    insert into public.conversation_members values
      ('${establishedConversation}','${requestAlice}','member',now()),
      ('${establishedConversation}','${requestBob}','member',now());
  `);
  const migration = await fs.readFile(
    new URL('../../supabase/migrations/202609190034_phase29_6_direct_message_requests.sql', import.meta.url),
    'utf8',
  );
  await database.exec(migration);
  return database;
}

export async function asRequestUser(database, userId, role = 'authenticated') {
  await database.exec('reset role');
  await database.query("select set_config('request.jwt.claim.sub',$1,false)", [userId ?? '']);
  await database.exec(`set role ${role}`);
}
