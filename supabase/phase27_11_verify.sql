-- Read-only verification. This does not exercise a phone or contact LiveKit.
do $$ declare signature text; begin
 foreach signature in array array[
  'public.get_my_call_preferences()', 'public.update_my_call_preferences(boolean,boolean)',
  'public.authorize_my_call_token(uuid)'
 ] loop
  if to_regprocedure(signature) is null then raise exception 'Missing RPC: %',signature; end if;
  if not has_function_privilege('authenticated',signature,'EXECUTE') or has_function_privilege('anon',signature,'EXECUTE') then
   raise exception 'Incorrect authenticated RPC grants: %',signature;
  end if;
 end loop;
 foreach signature in array array[
  'public.claim_call_room_cleanups()', 'public.sweep_expired_call_sessions()',
  'public.list_call_provider_checks()', 'public.record_call_provider_check(uuid,boolean)',
  'public.claim_call_push_deliveries(uuid)'
 ] loop
  if to_regprocedure(signature) is null then raise exception 'Missing worker RPC: %',signature; end if;
  if not has_function_privilege('service_role',signature,'EXECUTE')
   or has_function_privilege('anon',signature,'EXECUTE') or has_function_privilege('authenticated',signature,'EXECUTE') then
   raise exception 'Worker RPC must be service-role only: %',signature;
  end if;
 end loop;
 if (select count(*) from pg_trigger where not tgisinternal and tgenabled in('O','A')
  and(tgrelid='public.call_sessions'::regclass and tgname in('guard_call_access','queue_terminal_call_cleanup')
   or tgrelid='public.blocked_users'::regclass and tgname='stop_blocked_calls'
   or tgrelid='public.conversation_members'::regclass and tgname='stop_calls_after_member_removal'))<>4 then
  raise exception 'A call security trigger is missing or disabled.';
 end if;
 foreach signature in array array['public.call_preferences','public.call_room_cleanup_queue'] loop
  if not(select relrowsecurity from pg_class where oid=signature::regclass)
   or has_table_privilege('authenticated',signature,'SELECT,INSERT,UPDATE,DELETE')
   or has_table_privilege('anon',signature,'SELECT,INSERT,UPDATE,DELETE') then
   raise exception 'Unexpected client table access: %',signature;
  end if;
 end loop;
end;$$;
select 'PASS: call privacy, token authorization, cleanup grants and security triggers exist.' as result;
select count(*) filter(where completed_at is null) as cleanup_pending,
 count(*) filter(where completed_at is null and created_at<now()-interval '5 minutes') as cleanup_overdue,
 count(*) filter(where last_error_code is not null and completed_at is null) as cleanup_retrying
from public.call_room_cleanup_queue;
