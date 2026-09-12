-- Phase 27.11. Apply after 027; deploy and schedule reconcile-call-rooms.
begin;
-- Earlier RPCs convert now() to a UTC timestamp before assigning timestamptz.
-- Pin only those call functions to UTC so non-UTC sessions cannot move the
-- 45-second ring deadline hours into the past. New functions use now() directly.
do $$ declare f regprocedure; begin
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where (n.nspname='public' and p.proname in(
 'start_outgoing_voice_call','start_outgoing_video_call','cancel_my_outgoing_call',
 'get_my_incoming_voice_call','get_my_incoming_video_call','accept_my_incoming_voice_call',
 'accept_my_incoming_video_call','decline_my_incoming_voice_call','decline_my_incoming_video_call',
 'mark_my_voice_call_connected','mark_my_video_call_connected','end_my_voice_call','end_my_video_call'))
 or(n.nspname='pulsechat_private' and p.proname='validate_call_session')
 loop execute format('alter function %s set timezone to %L',f,'UTC'); end loop;
end;$$;
alter table public.call_sessions alter column created_at set default now(),
 alter column updated_at set default now(),alter column ring_expires_at set default(now()+interval '45 seconds');
alter table public.call_participants alter column created_at set default now();
alter table public.call_push_delivery_log alter column created_at set default now(),alter column updated_at set default now();
create table if not exists public.call_preferences(
 user_id uuid primary key references auth.users(id) on delete cascade,
 allow_incoming_calls boolean not null default true,show_caller_on_lock_screen boolean not null default false);
alter table public.call_preferences enable row level security;
revoke all on public.call_preferences from public,anon,authenticated;
grant select on public.call_preferences to service_role;
create or replace function public.get_my_call_preferences()
returns table(allow_incoming_calls boolean,show_caller_on_lock_screen boolean)
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception using errcode='42501',message='Authentication required.'; end if;
 return query select coalesce(p.allow_incoming_calls,true),coalesce(p.show_caller_on_lock_screen,false)
 from (select auth.uid() as id) u left join public.call_preferences p on p.user_id=u.id;
end;$$;
create or replace function public.update_my_call_preferences(allow_calls boolean,show_caller boolean)
returns table(allow_incoming_calls boolean,show_caller_on_lock_screen boolean)
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception using errcode='42501',message='Authentication required.'; end if;
 if allow_calls is null or show_caller is null then raise exception using errcode='22023',message='Both preferences are required.'; end if;
 insert into public.call_preferences values(auth.uid(),allow_calls,show_caller) on conflict(user_id) do update
 set allow_incoming_calls=excluded.allow_incoming_calls,show_caller_on_lock_screen=excluded.show_caller_on_lock_screen;
 if not allow_calls then update public.call_sessions cs set status='failed',ended_at=now(),ended_by_user_id=auth.uid()
 where cs.callee_user_id=auth.uid() and cs.status='ringing'; end if;
 return query select * from public.get_my_call_preferences();
end;$$;
create or replace function pulsechat_private.call_parties_allowed(conv uuid,caller uuid,callee uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select caller<>callee and not pulsechat_private.users_are_blocked(caller,callee)
 and exists(select 1 from public.conversations c where c.id=conv and c.kind='direct')
 and (select count(*)=2 and count(*) filter(where cm.user_id in(caller,callee))=2 from public.conversation_members cm where cm.conversation_id=conv);
$$;
create table if not exists pulsechat_private.call_rate_buckets(
 user_id uuid not null references auth.users(id) on delete cascade,action text not null,bucket bigint not null,attempts integer not null,
 created_at timestamptz not null default now(),primary key(user_id,action,bucket));
revoke all on pulsechat_private.call_rate_buckets from public,anon,authenticated;
create or replace function pulsechat_private.consume_call_budget(actor uuid,action_name text,window_seconds integer,max_attempts integer)
returns void language plpgsql security definer set search_path='' as $$
declare counted integer; bucket_id bigint:=floor(extract(epoch from now())/window_seconds);
begin
 insert into pulsechat_private.call_rate_buckets as b(user_id,action,bucket,attempts) values(actor,action_name,bucket_id,1)
 on conflict(user_id,action,bucket) do update set attempts=b.attempts+1 where b.attempts<max_attempts returning attempts into counted;
 if counted is null then raise exception using errcode='P0001',message='Too many call attempts. Please wait and try again.'; end if;
end;$$;
create or replace function pulsechat_private.guard_call_access()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status in('ringing','accepted','active') then
  if not pulsechat_private.call_parties_allowed(new.conversation_id,new.caller_user_id,new.callee_user_id)
   or (new.status in('ringing','accepted') and not coalesce((select p.allow_incoming_calls from public.call_preferences p where p.user_id=new.callee_user_id),true))
  then raise exception using errcode='42501',message='Calling is unavailable for this contact.'; end if;
 end if;
 if tg_op='INSERT' then
  perform pulsechat_private.consume_call_budget(new.caller_user_id,'start_minute',60,5);
  perform pulsechat_private.consume_call_budget(new.caller_user_id,'start_hour',3600,30);
 end if;
 return new;
end;$$;
drop trigger if exists guard_call_access on public.call_sessions;
create trigger guard_call_access before insert or update on public.call_sessions for each row execute function pulsechat_private.guard_call_access();
create or replace function public.authorize_my_call_token(target_call_session_id uuid)
returns table(id uuid,caller_user_id uuid,callee_user_id uuid,call_type text,status text,ring_expires_at timestamptz)
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); cs public.call_sessions%rowtype;
begin
 if actor is null then raise exception using errcode='42501',message='Authentication required.'; end if;
 select c.* into cs from public.call_sessions c where c.id=target_call_session_id and actor in(c.caller_user_id,c.callee_user_id) for update;
 if not found or not pulsechat_private.call_parties_allowed(cs.conversation_id,cs.caller_user_id,cs.callee_user_id)
  or not(cs.status in('accepted','active') or(cs.status='ringing' and actor=cs.caller_user_id and cs.ring_expires_at>now()))
  or(cs.status in('ringing','accepted') and not coalesce((select p.allow_incoming_calls from public.call_preferences p where p.user_id=cs.callee_user_id),true))
 then raise exception using errcode='42501',message='Call unavailable.'; end if;
 perform pulsechat_private.consume_call_budget(actor,'token_minute',60,10);
 perform pulsechat_private.consume_call_budget(actor,'token_hour',3600,120);
 return query select cs.id,cs.caller_user_id,cs.callee_user_id,cs.call_type,cs.status,cs.ring_expires_at;
end;$$;
create or replace function pulsechat_private.stop_blocked_calls()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 update public.call_sessions cs set status='failed',ended_at=now(),ended_by_user_id=new.blocker_id where cs.status in('ringing','accepted','active')
 and ((cs.caller_user_id=new.blocker_id and cs.callee_user_id=new.blocked_user_id) or(cs.callee_user_id=new.blocker_id and cs.caller_user_id=new.blocked_user_id));
 return new;
end;$$;
drop trigger if exists stop_blocked_calls on public.blocked_users;
create trigger stop_blocked_calls after insert on public.blocked_users for each row execute function pulsechat_private.stop_blocked_calls();
create table if not exists public.call_room_cleanup_queue(
 -- No FK: deleting a call/account must not delete pending provider revocation.
 call_session_id uuid primary key,caller_user_id uuid not null,callee_user_id uuid not null,ended_at timestamptz not null,
 created_at timestamptz not null default now(),completed_at timestamptz,attempts integer not null default 0,last_error_code text,leased_until timestamptz);
alter table public.call_room_cleanup_queue enable row level security;
revoke all on public.call_room_cleanup_queue from public,anon,authenticated;
grant select,update on public.call_room_cleanup_queue to service_role;
grant select on public.call_sessions to service_role;
create or replace function pulsechat_private.queue_terminal_call_cleanup()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='DELETE' then
  insert into public.call_room_cleanup_queue(call_session_id,caller_user_id,callee_user_id,ended_at)
   values(old.id,old.caller_user_id,old.callee_user_id,coalesce(old.ended_at,now())) on conflict do nothing;
  return old;
 end if;
 if new.status in('declined','cancelled','missed','ended','failed') and old.status is distinct from new.status then
  insert into public.call_room_cleanup_queue(call_session_id,caller_user_id,callee_user_id,ended_at)
   values(new.id,new.caller_user_id,new.callee_user_id,new.ended_at) on conflict do nothing;
  update public.call_participants cp set left_at=greatest(coalesce(cp.joined_at,cp.created_at),new.ended_at) where cp.call_session_id=new.id and cp.left_at is null;
 end if;
 return new;
end;$$;
drop trigger if exists queue_terminal_call_cleanup on public.call_sessions;
create trigger queue_terminal_call_cleanup after update or delete on public.call_sessions for each row execute function pulsechat_private.queue_terminal_call_cleanup();
create or replace function public.claim_call_room_cleanups()
returns table(call_session_id uuid,caller_user_id uuid,callee_user_id uuid,ended_at timestamptz)
language sql volatile security definer set search_path='' as $$
 with pending as(select q.call_session_id from public.call_room_cleanup_queue q where q.completed_at is null and(q.leased_until is null or q.leased_until<now())
 order by q.created_at limit 5 for update skip locked), claimed as(
 update public.call_room_cleanup_queue q set leased_until=now()+interval '2 minutes',attempts=q.attempts+1 from pending p where q.call_session_id=p.call_session_id returning q.*)
 select q.call_session_id,q.caller_user_id,q.callee_user_id,q.ended_at from claimed q;
$$;
create or replace function public.sweep_expired_call_sessions()
returns integer language plpgsql security definer set search_path='' as $$
declare swept integer;
begin
 update public.call_sessions cs set status=case when cs.status='ringing' then 'missed' else 'failed' end,ended_at=now(),ended_by_user_id=null
 where cs.id in(select c.id from public.call_sessions c where c.status in('ringing','accepted','active') and(
 (c.status='ringing' and c.ring_expires_at<=now()) or(c.status='accepted' and c.answered_at<now()-interval '2 minutes') or c.created_at<now()-interval '2 hours')
 order by c.created_at limit 100 for update skip locked);
 get diagnostics swept=row_count;
 delete from pulsechat_private.call_rate_buckets where(user_id,action,bucket) in(select user_id,action,bucket from pulsechat_private.call_rate_buckets where created_at<now()-interval '2 days' limit 500);
 delete from public.call_push_delivery_log where id in(select id from public.call_push_delivery_log where created_at<now()-interval '7 days' limit 500);
 delete from public.call_room_cleanup_queue where call_session_id in(select call_session_id from public.call_room_cleanup_queue where completed_at<now()-interval '7 days' limit 500);
 delete from public.call_sessions where id in(select id from public.call_sessions where ended_at<now()-interval '90 days' limit 500);
 return swept;
end;$$;
create table if not exists pulsechat_private.call_provider_checks(call_session_id uuid primary key references public.call_sessions(id) on delete cascade,checked_at timestamptz not null default now(),missing_since timestamptz);
revoke all on pulsechat_private.call_provider_checks from public,anon,authenticated;
create or replace function public.list_call_provider_checks()
returns table(call_session_id uuid,caller_user_id uuid,callee_user_id uuid)
language sql stable security definer set search_path='' as $$
 select c.id,c.caller_user_id,c.callee_user_id from public.call_sessions c left join pulsechat_private.call_provider_checks p on p.call_session_id=c.id
 where c.status='active' and(p.checked_at is null or p.checked_at<now()-interval '45 seconds') order by p.checked_at nulls first,c.created_at limit 10;
$$;
create or replace function public.record_call_provider_check(target_call_session_id uuid,both_present boolean)
returns void language plpgsql security definer set search_path='' as $$
declare missing timestamptz;
begin
 if both_present is null then raise exception using errcode='22023',message='Provider snapshot is required.'; end if;
 perform 1 from public.call_sessions c where c.id=target_call_session_id and c.status='active' for update;
 if not found then return; end if;
 insert into pulsechat_private.call_provider_checks as p(call_session_id,checked_at,missing_since) values(target_call_session_id,now(),case when both_present then null else now() end)
 on conflict(call_session_id) do update set checked_at=now(),missing_since=case when both_present then null else coalesce(p.missing_since,now()) end returning missing_since into missing;
 if missing<now()-interval '90 seconds' then update public.call_sessions set status='failed',ended_at=now(),ended_by_user_id=null where id=target_call_session_id; end if;
end;$$;
create or replace function public.claim_call_push_deliveries(target_call_session_id uuid)
returns table(user_id uuid,expo_push_token text) language sql volatile security definer set search_path='' as $$
 with target_call as(select cs.* from public.call_sessions cs where cs.id=target_call_session_id and cs.status='ringing' and cs.ring_expires_at>now()
 and pulsechat_private.call_parties_allowed(cs.conversation_id,cs.caller_user_id,cs.callee_user_id)
 and coalesce((select p.allow_incoming_calls from public.call_preferences p where p.user_id=cs.callee_user_id),true)), inserted as(
 insert into public.call_push_delivery_log(call_session_id,user_id,expo_push_token,status)
 select tc.id,tc.callee_user_id,pt.expo_push_token,'claimed' from target_call tc join public.push_tokens pt on pt.user_id=tc.callee_user_id and pt.enabled=true and pt.platform='android'
 on conflict on constraint call_push_delivery_log_unique_call_token do nothing returning call_push_delivery_log.user_id,call_push_delivery_log.expo_push_token)
 select inserted.user_id,inserted.expo_push_token from inserted;
$$;
revoke all on function public.get_my_call_preferences(),public.update_my_call_preferences(boolean,boolean),public.authorize_my_call_token(uuid) from public,anon;
grant execute on function public.get_my_call_preferences(),public.update_my_call_preferences(boolean,boolean),public.authorize_my_call_token(uuid) to authenticated;
revoke all on function public.claim_call_room_cleanups(),public.sweep_expired_call_sessions(),public.list_call_provider_checks(),public.record_call_provider_check(uuid,boolean),public.claim_call_push_deliveries(uuid) from public,anon,authenticated;
grant execute on function public.claim_call_room_cleanups(),public.sweep_expired_call_sessions(),public.list_call_provider_checks(),public.record_call_provider_check(uuid,boolean),public.claim_call_push_deliveries(uuid) to service_role;
revoke all on function pulsechat_private.call_parties_allowed(uuid,uuid,uuid),pulsechat_private.consume_call_budget(uuid,text,integer,integer),pulsechat_private.guard_call_access(),pulsechat_private.stop_blocked_calls(),pulsechat_private.queue_terminal_call_cleanup() from public,anon,authenticated;
create or replace function pulsechat_private.validate_call_session()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_kind text;
  total_member_count integer;
  matching_member_count integer;
  transition_allowed boolean := true;
begin
  -- Membership can disappear during account/chat cleanup. Still allow closing
  -- the call, while keeping all identity and state-transition checks below.
  if tg_op='INSERT' or new.status in ('ringing','accepted','active') then
  select c.kind into target_kind
  from public.conversations c
  where c.id = new.conversation_id;

  if target_kind is distinct from 'direct' then
    raise exception using errcode = '22023',
      message = 'Calls require an existing direct conversation.';
  end if;

  select
    count(*),
    count(*) filter (
      where cm.user_id = new.caller_user_id
         or cm.user_id = new.callee_user_id
    )
    into total_member_count, matching_member_count
  from public.conversation_members cm
  where cm.conversation_id = new.conversation_id;

  if total_member_count <> 2 or matching_member_count <> 2 then
    raise exception using errcode = '42501',
      message = 'Call parties must be the two current direct-chat members.';
  end if;

  end if;

  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id
       or new.conversation_id is distinct from old.conversation_id
       or new.caller_user_id is distinct from old.caller_user_id
       or new.callee_user_id is distinct from old.callee_user_id
       or new.call_type is distinct from old.call_type
       or new.created_at is distinct from old.created_at
       or new.ring_expires_at is distinct from old.ring_expires_at then
      raise exception using errcode = '22023',
        message = 'Call identity and ring deadline are immutable.';
    end if;

    if old.status in ('declined', 'cancelled', 'missed', 'ended', 'failed') then
      raise exception using errcode = '22023',
        message = 'A terminal call session is immutable.';
    end if;

    if new.status is distinct from old.status then
      transition_allowed := case old.status
        when 'ringing' then new.status in (
          'accepted', 'declined', 'cancelled', 'missed', 'failed'
        )
        when 'accepted' then new.status in ('active', 'ended', 'failed')
        when 'active' then new.status in ('ended', 'failed')
        else false
      end;

      if not transition_allowed then
        raise exception using errcode = '22023',
          message = 'Invalid call state transition.';
      end if;
    end if;

    if old.answered_at is not null
       and new.answered_at is distinct from old.answered_at then
      raise exception using errcode = '22023',
        message = 'The answered timestamp is immutable once recorded.';
    end if;
    if old.connected_at is not null
       and new.connected_at is distinct from old.connected_at then
      raise exception using errcode = '22023',
        message = 'The connected timestamp is immutable once recorded.';
    end if;
    if old.ended_at is not null
       and new.ended_at is distinct from old.ended_at then
      raise exception using errcode = '22023',
        message = 'The ended timestamp is immutable once recorded.';
    end if;

    new.version := old.version + 1;
    new.updated_at := now();
  else
    new.version := 1;
    new.updated_at := new.created_at;
  end if;

  return new;
end;
$$;


create or replace function pulsechat_private.stop_calls_after_member_removal()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 update public.call_sessions cs set status='failed',ended_at=now(),ended_by_user_id=null
 where cs.conversation_id=old.conversation_id and old.user_id in(cs.caller_user_id,cs.callee_user_id)
 and cs.status in('ringing','accepted','active');
 return old;
end;$$;
drop trigger if exists stop_calls_after_member_removal on public.conversation_members;
create trigger stop_calls_after_member_removal after delete on public.conversation_members
 for each row execute function pulsechat_private.stop_calls_after_member_removal();
revoke all on function pulsechat_private.stop_calls_after_member_removal() from public,anon,authenticated;

commit;
