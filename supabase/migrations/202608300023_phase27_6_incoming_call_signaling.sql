-- PulseChat Phase 27.6: private foreground incoming-call signaling.
-- Run AFTER 202608300022_phase27_5_call_timestamp_fix.sql.
--
-- This migration adds only server-originated Realtime invitations/state
-- signals and one auth-bound reconciliation RPC. It does not add answer,
-- decline, media-join, background-call, lock-screen, or call-history writes.

-- Return the authenticated user's one currently ringing incoming voice call.
-- Expired invitations involving the user are reconciled before the read so a
-- missed Realtime event cannot leave a stale ringtone after app resume.
create or replace function public.get_my_incoming_voice_call()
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
  operation_time timestamptz := timezone('utc'::text, now());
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
    and cs.call_type = 'voice'
    and cs.status = 'ringing'
    and cs.ring_expires_at > operation_time
  order by cs.created_at desc, cs.id desc
  limit 1;
end;
$$;

revoke all on function public.get_my_incoming_voice_call()
  from public, anon, authenticated;
grant execute on function public.get_my_incoming_voice_call() to authenticated;

comment on function public.get_my_incoming_voice_call() is
  'Returns only the authenticated callee current unexpired voice invitation and reconciles expired invitations.';

-- Realtime is an availability hint only; call_sessions remains authoritative.
-- Delivery failures must never roll back a durable call state transition.
create or replace function pulsechat_private.safe_call_signal(
  target_user_id uuid,
  target_event text,
  target_call public.call_sessions
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if target_user_id is null
     or target_event not in ('incoming_call', 'call_state_changed') then
    return;
  end if;

  begin
    perform realtime.send(
      jsonb_build_object(
        'call_session_id', target_call.id,
        'conversation_id', target_call.conversation_id,
        'caller_user_id', target_call.caller_user_id,
        'callee_user_id', target_call.callee_user_id,
        'call_type', target_call.call_type,
        'status', target_call.status,
        'ring_expires_at', target_call.ring_expires_at,
        'version', target_call.version
      ),
      target_event,
      'user:' || target_user_id::text,
      true
    );
  exception when others then
    null;
  end;
end;
$$;

create or replace function pulsechat_private.broadcast_call_signal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform pulsechat_private.safe_call_signal(
      new.callee_user_id,
      'incoming_call',
      new
    );
  elsif new.status is distinct from old.status
        or new.version is distinct from old.version then
    perform pulsechat_private.safe_call_signal(
      new.caller_user_id,
      'call_state_changed',
      new
    );
    perform pulsechat_private.safe_call_signal(
      new.callee_user_id,
      'call_state_changed',
      new
    );
  end if;

  return null;
end;
$$;

drop trigger if exists broadcast_call_signal on public.call_sessions;
create trigger broadcast_call_signal
after insert or update on public.call_sessions
for each row execute function pulsechat_private.broadcast_call_signal();

revoke all on function pulsechat_private.safe_call_signal(
  uuid, text, public.call_sessions
) from public, anon, authenticated;
revoke all on function pulsechat_private.broadcast_call_signal()
  from public, anon, authenticated;

