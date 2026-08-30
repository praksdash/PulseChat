-- PulseChat Phase 27.6 verification.
-- Run after 202608300023_phase27_6_incoming_call_signaling.sql.

do $$
begin
  if to_regprocedure('public.get_my_incoming_voice_call()') is null then
    raise exception 'Phase 27.6 incoming-call reconciliation RPC is missing.';
  end if;

  if not has_function_privilege(
    'authenticated', 'public.get_my_incoming_voice_call()', 'EXECUTE'
  ) then
    raise exception 'Authenticated users cannot reconcile their incoming call.';
  end if;

  if has_function_privilege(
    'anon', 'public.get_my_incoming_voice_call()', 'EXECUTE'
  ) then
    raise exception 'Anonymous users must not read incoming calls.';
  end if;

  if not exists (
    select 1
    from pg_trigger trigger_row
    join pg_class table_row on table_row.oid = trigger_row.tgrelid
    join pg_namespace schema_row on schema_row.oid = table_row.relnamespace
    where schema_row.nspname = 'public'
      and table_row.relname = 'call_sessions'
      and trigger_row.tgname = 'broadcast_call_signal'
      and not trigger_row.tgisinternal
  ) then
    raise exception 'Phase 27.6 call-signal trigger is missing.';
  end if;

  if has_table_privilege('authenticated', 'public.call_sessions', 'INSERT')
     or has_table_privilege('authenticated', 'public.call_sessions', 'UPDATE')
     or has_table_privilege('authenticated', 'public.call_sessions', 'DELETE') then
    raise exception 'Phase 27.6 must retain the no-direct-call-write boundary.';
  end if;
end;
$$;

select
  has_function_privilege(
    'authenticated', 'public.get_my_incoming_voice_call()', 'EXECUTE'
  ) as authenticated_can_reconcile_incoming_call,
  not has_function_privilege(
    'anon', 'public.get_my_incoming_voice_call()', 'EXECUTE'
  ) as anonymous_cannot_read_incoming_calls,
  exists (
    select 1
    from pg_trigger trigger_row
    join pg_class table_row on table_row.oid = trigger_row.tgrelid
    join pg_namespace schema_row on schema_row.oid = table_row.relnamespace
    where schema_row.nspname = 'public'
      and table_row.relname = 'call_sessions'
      and trigger_row.tgname = 'broadcast_call_signal'
      and not trigger_row.tgisinternal
  ) as private_call_signal_trigger_exists,
  not has_table_privilege(
    'authenticated', 'public.call_sessions', 'UPDATE'
  ) as authenticated_still_cannot_update_calls_directly;

