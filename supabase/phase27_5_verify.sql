-- PulseChat Phase 27.5 verification.
-- Run after 202608300021_phase27_5_outgoing_voice_calls.sql.

do $$
begin
  if to_regprocedure('public.start_outgoing_voice_call(uuid)') is null
     or to_regprocedure('public.cancel_my_outgoing_call(uuid)') is null then
    raise exception 'Phase 27.5 outgoing-call RPCs are missing.';
  end if;

  if not has_function_privilege(
    'authenticated', 'public.start_outgoing_voice_call(uuid)', 'EXECUTE'
  ) or not has_function_privilege(
    'authenticated', 'public.cancel_my_outgoing_call(uuid)', 'EXECUTE'
  ) then
    raise exception 'Authenticated callers cannot execute the Phase 27.5 RPCs.';
  end if;

  if has_function_privilege('anon', 'public.start_outgoing_voice_call(uuid)', 'EXECUTE')
     or has_function_privilege('anon', 'public.cancel_my_outgoing_call(uuid)', 'EXECUTE') then
    raise exception 'Anonymous users must not execute outgoing-call RPCs.';
  end if;

  if has_table_privilege('authenticated', 'public.call_sessions', 'INSERT')
     or has_table_privilege('authenticated', 'public.call_sessions', 'UPDATE')
     or has_table_privilege('authenticated', 'public.call_sessions', 'DELETE') then
    raise exception 'Phase 27.5 must retain the no-direct-call-write boundary.';
  end if;

  if pg_get_functiondef('public.start_outgoing_voice_call(uuid)'::regprocedure)
       ~ '\mcurrent_time\M'
     or pg_get_functiondef('public.cancel_my_outgoing_call(uuid)'::regprocedure)
       ~ '\mcurrent_time\M'
     or pg_get_functiondef('public.start_outgoing_voice_call(uuid)'::regprocedure)
       !~ '\moperation_time\M'
     or pg_get_functiondef('public.cancel_my_outgoing_call(uuid)'::regprocedure)
       !~ '\moperation_time\M' then
    raise exception 'Phase 27.5 call RPC timestamp hotfix is not active.';
  end if;
end;
$$;

select
  has_function_privilege(
    'authenticated', 'public.start_outgoing_voice_call(uuid)', 'EXECUTE'
  ) as authenticated_can_start_voice_call,
  has_function_privilege(
    'authenticated', 'public.cancel_my_outgoing_call(uuid)', 'EXECUTE'
  ) as authenticated_can_cancel_own_outgoing_call,
  not has_function_privilege(
    'anon', 'public.start_outgoing_voice_call(uuid)', 'EXECUTE'
  ) as anonymous_cannot_start_calls,
  not has_table_privilege(
    'authenticated', 'public.call_sessions', 'INSERT'
  ) as authenticated_cannot_insert_calls_directly;
