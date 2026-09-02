-- PulseChat Phase 27.8: foreground one-to-one video calls.
-- Run AFTER 202609010024_phase27_7_voice_call_controls.sql.
--
-- Voice RPCs are intentionally unchanged. Video uses parallel auth-bound
-- RPCs so the verified Phase 27.7 voice path remains independently testable.

create or replace function public.start_outgoing_video_call(
  target_conversation_id uuid
)
returns table (
  call_session_id uuid,
  conversation_id uuid,
  caller_user_id uuid,
  callee_user_id uuid,
  call_type text,
  status text,
  ring_expires_at timestamptz,
  created_at timestamptz,
  version bigint
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  peer_user_id uuid;
  conversation_kind text;
  conversation_member_count integer;
  operation_time timestamptz := now();
  created_call public.call_sessions%rowtype;
begin
  if current_user_id is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  if target_conversation_id is null then
    raise exception using errcode = '22023', message = 'A direct conversation is required.';
  end if;

  select c.kind, count(cm.user_id)::integer
    into conversation_kind, conversation_member_count
  from public.conversations c
  left join public.conversation_members cm on cm.conversation_id = c.id
  where c.id = target_conversation_id
  group by c.kind;

  if conversation_kind is distinct from 'direct'
     or conversation_member_count <> 2
     or not exists (
       select 1
       from public.conversation_members self_member
       where self_member.conversation_id = target_conversation_id
         and self_member.user_id = current_user_id
     ) then
    raise exception using errcode = '42501', message = 'Direct conversation unavailable.';
  end if;

  select peer_member.user_id
    into peer_user_id
  from public.conversation_members peer_member
  where peer_member.conversation_id = target_conversation_id
    and peer_member.user_id <> current_user_id;

  if peer_user_id is null then
    raise exception using errcode = '42501', message = 'Call recipient unavailable.';
  end if;

  if pulsechat_private.users_are_blocked(current_user_id, peer_user_id) then
    raise exception using errcode = '42501', message = 'Calling is unavailable for this contact.';
  end if;

  if current_user_id::text < peer_user_id::text then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('pulsechat-call-user:' || current_user_id::text, 0)
    );
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('pulsechat-call-user:' || peer_user_id::text, 0)
    );
  else
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('pulsechat-call-user:' || peer_user_id::text, 0)
    );
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('pulsechat-call-user:' || current_user_id::text, 0)
    );
  end if;

  update public.call_sessions cs
  set status = 'missed',
      ended_at = operation_time,
      ended_by_user_id = null
  where cs.status = 'ringing'
    and cs.ring_expires_at <= operation_time
    and (
      cs.caller_user_id in (current_user_id, peer_user_id)
      or cs.callee_user_id in (current_user_id, peer_user_id)
    );

  if exists (
    select 1
    from public.call_sessions cs
    where cs.status in ('ringing', 'accepted', 'active')
      and (
        cs.caller_user_id in (current_user_id, peer_user_id)
        or cs.callee_user_id in (current_user_id, peer_user_id)
      )
  ) then
    raise exception using errcode = '55000',
      message = 'You or this contact is already in a call.';
  end if;

  insert into public.call_sessions (
    conversation_id,
    caller_user_id,
    callee_user_id,
    call_type,
    status,
    ring_expires_at,
    created_at,
    updated_at
  ) values (
    target_conversation_id,
    current_user_id,
    peer_user_id,
    'video',
    'ringing',
    operation_time + interval '45 seconds',
    operation_time,
    operation_time
  )
  returning * into created_call;

  return query select
    created_call.id,
    created_call.conversation_id,
    created_call.caller_user_id,
    created_call.callee_user_id,
    created_call.call_type,
    created_call.status,
    created_call.ring_expires_at,
    created_call.created_at,
    created_call.version;
end;
$$;

create or replace function public.get_my_incoming_video_call()
returns table (
  call_session_id uuid,
  conversation_id uuid,
  caller_user_id uuid,
  callee_user_id uuid,
  call_type text,
  status text,
  ring_expires_at timestamptz,
  created_at timestamptz,
  version bigint
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  operation_time timestamptz := now();
begin
  if current_user_id is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  update public.call_sessions cs
  set status = 'missed',
      ended_at = operation_time,
      ended_by_user_id = null
  where cs.status = 'ringing'
    and cs.ring_expires_at <= operation_time
    and (
      cs.caller_user_id = current_user_id
      or cs.callee_user_id = current_user_id
    );

  return query
  select
    cs.id,
    cs.conversation_id,
    cs.caller_user_id,
    cs.callee_user_id,
    cs.call_type,
    cs.status,
    cs.ring_expires_at,
    cs.created_at,
    cs.version
  from public.call_sessions cs
  where cs.callee_user_id = current_user_id
    and cs.call_type = 'video'
    and cs.status = 'ringing'
    and cs.ring_expires_at > operation_time
  order by cs.created_at desc, cs.id desc
  limit 1;
end;
$$;

create or replace function public.accept_my_incoming_video_call(
  target_call_session_id uuid
)
returns table (
  call_session_id uuid,
  status text,
  answered_at timestamptz,
  connected_at timestamptz,
  ended_at timestamptz,
  version bigint
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  operation_time timestamptz := now();
  target_call public.call_sessions%rowtype;
begin
  if current_user_id is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  select cs.* into target_call
  from public.call_sessions cs
  where cs.id = target_call_session_id
    and cs.callee_user_id = current_user_id
    and cs.call_type = 'video'
  for update;

  if not found then
    raise exception using errcode = '42501', message = 'Incoming call unavailable.';
  end if;

  if target_call.status = 'ringing' then
    if target_call.ring_expires_at <= operation_time then
      update public.call_sessions cs
      set status = 'missed',
          ended_at = operation_time,
          ended_by_user_id = null
      where cs.id = target_call.id
      returning cs.* into target_call;
    elsif pulsechat_private.users_are_blocked(
      target_call.caller_user_id,
      target_call.callee_user_id
    ) then
      update public.call_sessions cs
      set status = 'failed',
          ended_at = operation_time,
          ended_by_user_id = null
      where cs.id = target_call.id
      returning cs.* into target_call;
    else
      update public.call_sessions cs
      set status = 'accepted',
          answered_at = operation_time
      where cs.id = target_call.id
      returning cs.* into target_call;
    end if;
  end if;

  return query select
    target_call.id,
    target_call.status,
    target_call.answered_at,
    target_call.connected_at,
    target_call.ended_at,
    target_call.version;
end;
$$;

create or replace function public.decline_my_incoming_video_call(
  target_call_session_id uuid
)
returns table (
  call_session_id uuid,
  status text,
  answered_at timestamptz,
  connected_at timestamptz,
  ended_at timestamptz,
  version bigint
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  operation_time timestamptz := now();
  target_call public.call_sessions%rowtype;
begin
  if current_user_id is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  select cs.* into target_call
  from public.call_sessions cs
  where cs.id = target_call_session_id
    and cs.callee_user_id = current_user_id
    and cs.call_type = 'video'
  for update;

  if not found then
    raise exception using errcode = '42501', message = 'Incoming call unavailable.';
  end if;

  if target_call.status = 'ringing' then
    update public.call_sessions cs
    set status = case
          when cs.ring_expires_at <= operation_time then 'missed'
          else 'declined'
        end,
        ended_at = operation_time,
        ended_by_user_id = case
          when cs.ring_expires_at <= operation_time then null
          else current_user_id
        end
    where cs.id = target_call.id
    returning cs.* into target_call;
  elsif target_call.status in ('accepted', 'active') then
    raise exception using errcode = '55000', message = 'This call has already been answered.';
  end if;

  return query select
    target_call.id,
    target_call.status,
    target_call.answered_at,
    target_call.connected_at,
    target_call.ended_at,
    target_call.version;
end;
$$;

create or replace function public.mark_my_video_call_connected(
  target_call_session_id uuid
)
returns table (
  call_session_id uuid,
  status text,
  answered_at timestamptz,
  connected_at timestamptz,
  ended_at timestamptz,
  version bigint
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  operation_time timestamptz := now();
  target_call public.call_sessions%rowtype;
  joined_party_count integer;
begin
  if current_user_id is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  select cs.* into target_call
  from public.call_sessions cs
  where cs.id = target_call_session_id
    and cs.call_type = 'video'
    and current_user_id in (cs.caller_user_id, cs.callee_user_id)
  for update;

  if not found then
    raise exception using errcode = '42501', message = 'Video call unavailable.';
  end if;

  if target_call.status = 'ringing'
     and current_user_id <> target_call.caller_user_id then
    raise exception using errcode = '55000', message = 'Answer the call before joining.';
  end if;

  if target_call.status in ('ringing', 'accepted', 'active') then
    update public.call_participants cp
    set joined_at = coalesce(cp.joined_at, operation_time),
        left_at = null
    where cp.call_session_id = target_call.id
      and cp.user_id = current_user_id;

    select count(*)::integer into joined_party_count
    from public.call_participants cp
    where cp.call_session_id = target_call.id
      and cp.joined_at is not null
      and cp.left_at is null;

    if target_call.status = 'accepted' and joined_party_count = 2 then
      update public.call_sessions cs
      set status = 'active',
          connected_at = operation_time
      where cs.id = target_call.id
      returning cs.* into target_call;
    end if;
  end if;

  return query select
    target_call.id,
    target_call.status,
    target_call.answered_at,
    target_call.connected_at,
    target_call.ended_at,
    target_call.version;
end;
$$;

create or replace function public.end_my_video_call(
  target_call_session_id uuid
)
returns table (
  call_session_id uuid,
  status text,
  answered_at timestamptz,
  connected_at timestamptz,
  ended_at timestamptz,
  version bigint
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  operation_time timestamptz := now();
  target_call public.call_sessions%rowtype;
begin
  if current_user_id is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  select cs.* into target_call
  from public.call_sessions cs
  where cs.id = target_call_session_id
    and cs.call_type = 'video'
    and current_user_id in (cs.caller_user_id, cs.callee_user_id)
  for update;

  if not found then
    raise exception using errcode = '42501', message = 'Video call unavailable.';
  end if;

  if target_call.status = 'ringing' then
    update public.call_sessions cs
    set status = case
          when cs.ring_expires_at <= operation_time then 'missed'
          when current_user_id = cs.caller_user_id then 'cancelled'
          else 'declined'
        end,
        ended_at = operation_time,
        ended_by_user_id = case
          when cs.ring_expires_at <= operation_time then null
          else current_user_id
        end
    where cs.id = target_call.id
    returning cs.* into target_call;
  elsif target_call.status in ('accepted', 'active') then
    update public.call_sessions cs
    set status = 'ended',
        ended_at = operation_time,
        ended_by_user_id = current_user_id
    where cs.id = target_call.id
    returning cs.* into target_call;
  end if;

  if target_call.status in ('declined', 'cancelled', 'missed', 'ended', 'failed') then
    update public.call_participants cp
    set left_at = coalesce(cp.left_at, operation_time)
    where cp.call_session_id = target_call.id
      and cp.joined_at is not null;
  end if;

  return query select
    target_call.id,
    target_call.status,
    target_call.answered_at,
    target_call.connected_at,
    target_call.ended_at,
    target_call.version;
end;
$$;

revoke all on function public.start_outgoing_video_call(uuid)
  from public, anon, authenticated;
revoke all on function public.get_my_incoming_video_call()
  from public, anon, authenticated;
revoke all on function public.accept_my_incoming_video_call(uuid)
  from public, anon, authenticated;
revoke all on function public.decline_my_incoming_video_call(uuid)
  from public, anon, authenticated;
revoke all on function public.mark_my_video_call_connected(uuid)
  from public, anon, authenticated;
revoke all on function public.end_my_video_call(uuid)
  from public, anon, authenticated;

grant execute on function public.start_outgoing_video_call(uuid) to authenticated;
grant execute on function public.get_my_incoming_video_call() to authenticated;
grant execute on function public.accept_my_incoming_video_call(uuid) to authenticated;
grant execute on function public.decline_my_incoming_video_call(uuid) to authenticated;
grant execute on function public.mark_my_video_call_connected(uuid) to authenticated;
grant execute on function public.end_my_video_call(uuid) to authenticated;

comment on function public.start_outgoing_video_call(uuid) is
  'Creates one auth-bound foreground video invitation for an existing direct chat.';
comment on function public.get_my_incoming_video_call() is
  'Returns only the authenticated callee current unexpired video invitation.';
comment on function public.accept_my_incoming_video_call(uuid) is
  'Accepts only the authenticated callee own unexpired one-to-one video call.';
comment on function public.decline_my_incoming_video_call(uuid) is
  'Declines only the authenticated callee own ringing one-to-one video call.';
comment on function public.mark_my_video_call_connected(uuid) is
  'Records one authenticated video participant join and activates after both parties join.';
comment on function public.end_my_video_call(uuid) is
  'Ends an authenticated call party own one-to-one video call according to its state.';
