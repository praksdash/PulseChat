-- PulseChat Phase 27.7 verification.
-- Run after 202609010024_phase27_7_voice_call_controls.sql.

do $$
declare
  routine_name text;
begin
  foreach routine_name in array array[
    'public.accept_my_incoming_voice_call(uuid)',
    'public.decline_my_incoming_voice_call(uuid)',
    'public.mark_my_voice_call_connected(uuid)',
    'public.end_my_voice_call(uuid)'
  ] loop
    if to_regprocedure(routine_name) is null then
      raise exception 'Phase 27.7 RPC is missing: %', routine_name;
    end if;
    if not has_function_privilege('authenticated', routine_name, 'EXECUTE') then
      raise exception 'Authenticated users cannot execute: %', routine_name;
    end if;
    if has_function_privilege('anon', routine_name, 'EXECUTE') then
      raise exception 'Anonymous users must not execute: %', routine_name;
    end if;
  end loop;

  if has_table_privilege('authenticated', 'public.call_sessions', 'INSERT')
     or has_table_privilege('authenticated', 'public.call_sessions', 'UPDATE')
     or has_table_privilege('authenticated', 'public.call_sessions', 'DELETE')
     or has_table_privilege('authenticated', 'public.call_participants', 'INSERT')
     or has_table_privilege('authenticated', 'public.call_participants', 'UPDATE')
     or has_table_privilege('authenticated', 'public.call_participants', 'DELETE') then
    raise exception 'Phase 27.7 must retain the no-direct-call-write boundary.';
  end if;

  if pg_get_functiondef(
       'public.accept_my_incoming_voice_call(uuid)'::regprocedure
     ) !~ 'callee_user_id = current_user_id' then
    raise exception 'The accept action is not bound to the authenticated callee.';
  end if;

  if pg_get_functiondef(
       'public.mark_my_voice_call_connected(uuid)'::regprocedure
     ) !~ 'joined_party_count = 2' then
    raise exception 'The active state does not require both call parties.';
  end if;
end;
$$;

select
  has_function_privilege(
    'authenticated', 'public.accept_my_incoming_voice_call(uuid)', 'EXECUTE'
  ) as authenticated_callee_can_accept,
  has_function_privilege(
    'authenticated', 'public.decline_my_incoming_voice_call(uuid)', 'EXECUTE'
  ) as authenticated_callee_can_decline,
  has_function_privilege(
    'authenticated', 'public.mark_my_voice_call_connected(uuid)', 'EXECUTE'
  ) as authenticated_party_can_mark_connected,
  has_function_privilege(
    'authenticated', 'public.end_my_voice_call(uuid)', 'EXECUTE'
  ) as authenticated_party_can_end,
  not has_function_privilege(
    'anon', 'public.accept_my_incoming_voice_call(uuid)', 'EXECUTE'
  ) as anonymous_cannot_accept,
  not has_table_privilege(
    'authenticated', 'public.call_sessions', 'UPDATE'
  ) as authenticated_still_cannot_update_calls_directly;
