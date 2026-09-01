-- PulseChat Phase 27.7: authenticated voice-call actions and lifecycle.
-- Run AFTER 202608300023_phase27_6_incoming_call_signaling.sql.
--
-- All mutations remain behind narrow auth-bound SECURITY DEFINER RPCs.
-- Authenticated clients receive no direct write permission on call tables.

create or replace function public.accept_my_incoming_voice_call(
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
  operation_time timestamptz := timezone('utc'::text, now());
  target_call public.call_sessions%rowtype;
begin
  if current_user_id is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  select cs.* into target_call
  from public.call_sessions cs
  where cs.id = target_call_session_id
    and cs.callee_user_id = current_user_id
    and cs.call_type = 'voice'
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

create or replace function public.decline_my_incoming_voice_call(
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
  operation_time timestamptz := timezone('utc'::text, now());
  target_call public.call_sessions%rowtype;
begin
  if current_user_id is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  select cs.* into target_call
  from public.call_sessions cs
  where cs.id = target_call_session_id
    and cs.callee_user_id = current_user_id
    and cs.call_type = 'voice'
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

create or replace function public.mark_my_voice_call_connected(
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
  operation_time timestamptz := timezone('utc'::text, now());
  target_call public.call_sessions%rowtype;
  joined_party_count integer;
begin
  if current_user_id is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  select cs.* into target_call
  from public.call_sessions cs
  where cs.id = target_call_session_id
    and cs.call_type = 'voice'
    and current_user_id in (cs.caller_user_id, cs.callee_user_id)
  for update;

  if not found then
    raise exception using errcode = '42501', message = 'Voice call unavailable.';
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

create or replace function public.end_my_voice_call(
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
  operation_time timestamptz := timezone('utc'::text, now());
  target_call public.call_sessions%rowtype;
begin
  if current_user_id is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  select cs.* into target_call
  from public.call_sessions cs
  where cs.id = target_call_session_id
    and cs.call_type = 'voice'
    and current_user_id in (cs.caller_user_id, cs.callee_user_id)
  for update;

  if not found then
    raise exception using errcode = '42501', message = 'Voice call unavailable.';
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

revoke all on function public.accept_my_incoming_voice_call(uuid)
  from public, anon, authenticated;
revoke all on function public.decline_my_incoming_voice_call(uuid)
  from public, anon, authenticated;
revoke all on function public.mark_my_voice_call_connected(uuid)
  from public, anon, authenticated;
revoke all on function public.end_my_voice_call(uuid)
  from public, anon, authenticated;

grant execute on function public.accept_my_incoming_voice_call(uuid) to authenticated;
grant execute on function public.decline_my_incoming_voice_call(uuid) to authenticated;
grant execute on function public.mark_my_voice_call_connected(uuid) to authenticated;
grant execute on function public.end_my_voice_call(uuid) to authenticated;

comment on function public.accept_my_incoming_voice_call(uuid) is
  'Accepts only the authenticated callee current unexpired one-to-one voice call.';
comment on function public.decline_my_incoming_voice_call(uuid) is
  'Declines only the authenticated callee own ringing one-to-one voice call.';
comment on function public.mark_my_voice_call_connected(uuid) is
  'Records an authenticated call party media-room join and activates the call after both join.';
comment on function public.end_my_voice_call(uuid) is
  'Ends, cancels, or declines an authenticated call party own one-to-one voice call according to its state.';
