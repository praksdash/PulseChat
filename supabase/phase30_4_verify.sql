-- PulseChat Phase 30.4 live verification.
-- Run after 202609200038_phase30_4_community_request_status.sql.

do $$
declare
  status_definition text;
  list_result text;
begin
  if to_regprocedure('public.set_community_service_request_status(uuid,uuid,integer,text)') is null
     or to_regprocedure('public.list_community_service_requests(uuid,timestamptz,uuid,integer)') is null then
    raise exception 'Phase 30.4 request-status functions are missing.';
  end if;

  if not has_function_privilege(
       'authenticated',
       'public.set_community_service_request_status(uuid,uuid,integer,text)',
       'EXECUTE'
     )
     or has_function_privilege(
       'anon',
       'public.set_community_service_request_status(uuid,uuid,integer,text)',
       'EXECUTE'
     ) then
    raise exception 'Community request status function has incorrect role privileges.';
  end if;

  status_definition := lower(pg_get_functiondef(
    'public.set_community_service_request_status(uuid,uuid,integer,text)'::regprocedure
  ));
  list_result := lower(pg_get_function_result(
    'public.list_community_service_requests(uuid,timestamptz,uuid,integer)'::regprocedure
  ));

  if position('is_community_admin(target_community_id)' in status_definition) = 0
     or position('for update' in status_definition) = 0
     or position('status_version <> expected_status_version' in status_definition) = 0 then
    raise exception 'Community request status authorization or concurrency boundary is missing.';
  end if;
  if position('community_request_status_minute' in status_definition) = 0
     or position('community_request_status_day' in status_definition) = 0 then
    raise exception 'Community request status changes are not rate limited.';
  end if;
  if position('status text' in list_result) = 0
     or position('status_version integer' in list_result) = 0
     or position('status_changed_at timestamp with time zone' in list_result) = 0 then
    raise exception 'Community request listing does not expose bounded status state.';
  end if;
  if position('email' in list_result) > 0 or position('phone' in list_result) > 0 then
    raise exception 'Community request status projection exposes private contact fields.';
  end if;
  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.community_service_requests'::regclass
      and tgname = 'validate_community_service_request_status'
      and not tgisinternal
      and tgenabled <> 'D'
  ) then
    raise exception 'Community request status validation trigger is missing or disabled.';
  end if;
  if has_table_privilege('authenticated', 'public.community_service_requests', 'SELECT')
     or has_table_privilege('authenticated', 'public.community_service_requests', 'INSERT')
     or has_table_privilege('authenticated', 'public.community_service_requests', 'UPDATE')
     or has_table_privilege('authenticated', 'public.community_service_requests', 'DELETE') then
    raise exception 'Community request access must remain RPC-only.';
  end if;
end;
$$;

select
  has_function_privilege(
    'authenticated',
    'public.set_community_service_request_status(uuid,uuid,integer,text)',
    'EXECUTE'
  ) and not has_function_privilege(
    'anon',
    'public.set_community_service_request_status(uuid,uuid,integer,text)',
    'EXECUTE'
  ) as status_change_is_authenticated_only,
  position('is_community_admin(target_community_id)' in lower(pg_get_functiondef(
    'public.set_community_service_request_status(uuid,uuid,integer,text)'::regprocedure
  ))) > 0 as status_change_is_admin_bound,
  position('for update' in lower(pg_get_functiondef(
    'public.set_community_service_request_status(uuid,uuid,integer,text)'::regprocedure
  ))) > 0 as status_change_is_locked,
  position('status_version <> expected_status_version' in lower(pg_get_functiondef(
    'public.set_community_service_request_status(uuid,uuid,integer,text)'::regprocedure
  ))) > 0 as status_change_is_version_checked,
  exists (
    select 1 from pg_trigger
    where tgrelid = 'public.community_service_requests'::regclass
      and tgname = 'validate_community_service_request_status'
      and not tgisinternal
      and tgenabled <> 'D'
  ) as status_trigger_is_enabled,
  not has_table_privilege('authenticated', 'public.community_service_requests', 'SELECT')
    and not has_table_privilege('authenticated', 'public.community_service_requests', 'INSERT')
    and not has_table_privilege('authenticated', 'public.community_service_requests', 'UPDATE')
    and not has_table_privilege('authenticated', 'public.community_service_requests', 'DELETE')
    as direct_community_request_access_is_denied;
