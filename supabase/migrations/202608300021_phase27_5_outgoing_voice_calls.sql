-- PulseChat Phase 27.5: caller-bound outgoing one-to-one voice calls.
-- Run AFTER 202608300020_phase27_2_one_to_one_calls.sql.
--
-- Authenticated clients still receive no direct INSERT/UPDATE grants. These
-- narrow SECURITY DEFINER RPCs derive the caller from auth.uid(), validate the
-- direct-chat relationship, serialize both parties, and expose voice only.

create or replace function public.start_outgoing_voice_call(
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
  operation_time timestamptz := timezone('utc'::text, now());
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

  -- Lock both user identities in deterministic order. This prevents two
  -- devices from creating concurrent calls involving either party, including
  -- calls in different conversations (call waiting is not in Prototype V1).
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

  -- Reconcile stale unanswered invitations before checking availability.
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
    'voice',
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

create or replace function public.cancel_my_outgoing_call(
  target_call_session_id uuid
)
returns table (
  call_session_id uuid,
  status text,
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
    and cs.caller_user_id = current_user_id
  for update;

  if not found then
    raise exception using errcode = '42501', message = 'Outgoing call unavailable.';
  end if;

  if target_call.status = 'ringing' then
    update public.call_sessions cs
    set status = case
          when cs.ring_expires_at <= operation_time then 'missed'
          else 'cancelled'
        end,
        ended_at = operation_time,
        ended_by_user_id = case
          when cs.ring_expires_at <= operation_time then null
          else current_user_id
        end
    where cs.id = target_call.id
    returning cs.* into target_call;
  elsif target_call.status not in ('declined', 'cancelled', 'missed', 'ended', 'failed') then
    raise exception using errcode = '55000', message = 'This call is no longer ringing.';
  end if;

  return query select
    target_call.id,
    target_call.status,
    target_call.ended_at,
    target_call.version;
end;
$$;

revoke all on function public.start_outgoing_voice_call(uuid)
  from public, anon, authenticated;
revoke all on function public.cancel_my_outgoing_call(uuid)
  from public, anon, authenticated;

grant execute on function public.start_outgoing_voice_call(uuid) to authenticated;
grant execute on function public.cancel_my_outgoing_call(uuid) to authenticated;

comment on function public.start_outgoing_voice_call(uuid) is
  'Creates one auth-bound, blocked-user-aware, serialized outgoing voice invitation for an existing direct chat.';
comment on function public.cancel_my_outgoing_call(uuid) is
  'Idempotently cancels the authenticated caller own ringing invitation, or marks it missed after its deadline.';
