-- Read-only verification after migrations 027 and 028. Run as database owner.
do $$ begin
 if to_regprocedure('public.list_my_call_history(integer,timestamp with time zone,uuid)') is null then
  raise exception 'Apply 202609120027_phase27_10_call_history.sql first.';
 end if;
 if not has_function_privilege('authenticated','public.list_my_call_history(integer,timestamp with time zone,uuid)','EXECUTE')
 or has_function_privilege('anon','public.list_my_call_history(integer,timestamp with time zone,uuid)','EXECUTE') then
  raise exception 'Call history grants are incorrect.';
 end if;
 if has_table_privilege('authenticated','public.call_sessions','INSERT,UPDATE,DELETE') then
  raise exception 'Client roles must not directly modify call sessions.';
 end if;
 if not(select relrowsecurity from pg_class where oid='public.call_sessions'::regclass) then
  raise exception 'Call session RLS must remain enabled.';
 end if;
end;$$;
select 'PASS: call history RPC, grants and RLS exist. Device QA is still required.' as result;
