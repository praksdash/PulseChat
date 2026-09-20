-- PulseChat Phase 30.3 live verification.
-- Run after 202609200037_phase30_3_community_service_requests.sql.

do $$
declare
  list_definition text;
  submit_definition text;
  list_result text;
begin
  if to_regclass('public.community_service_requests') is null
     or to_regprocedure('public.list_community_service_requests(uuid,timestamptz,uuid,integer)') is null
     or to_regprocedure('public.submit_community_service_request(uuid,text,text,text,text)') is null then
    raise exception 'Phase 30.3 community request objects are missing.';
  end if;

  if not has_function_privilege(
       'authenticated',
       'public.list_community_service_requests(uuid,timestamptz,uuid,integer)',
       'EXECUTE'
     )
     or not has_function_privilege(
       'authenticated',
       'public.submit_community_service_request(uuid,text,text,text,text)',
       'EXECUTE'
     )
     or has_function_privilege(
       'anon',
       'public.list_community_service_requests(uuid,timestamptz,uuid,integer)',
       'EXECUTE'
     )
     or has_function_privilege(
       'anon',
       'public.submit_community_service_request(uuid,text,text,text,text)',
       'EXECUTE'
     ) then
    raise exception 'Community request functions have incorrect role privileges.';
  end if;

  list_definition := lower(pg_get_functiondef(
    'public.list_community_service_requests(uuid,timestamptz,uuid,integer)'::regprocedure
  ));
  submit_definition := lower(pg_get_functiondef(
    'public.submit_community_service_request(uuid,text,text,text,text)'::regprocedure
  ));
  list_result := lower(pg_get_function_result(
    'public.list_community_service_requests(uuid,timestamptz,uuid,integer)'::regprocedure
  ));

  if position('is_approved_community_member(target_community_id)' in list_definition) = 0
     or position('is_approved_community_member(target_community_id)' in submit_definition) = 0
     or position('is_community_admin(target_community_id)' in list_definition) = 0
     or position('submitted_by_user_id = actor_user_id' in list_definition) = 0 then
    raise exception 'Community request member and private-inbox boundaries are missing.';
  end if;
  if position('community_service_request_minute' in submit_definition) = 0
     or position('community_service_request_day' in submit_definition) = 0 then
    raise exception 'Community request submission is not rate limited.';
  end if;
  if position('email' in list_result) > 0 or position('phone' in list_result) > 0 then
    raise exception 'Community request projection exposes private contact fields.';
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
  to_regclass('public.community_service_requests') is not null
    as community_request_table_exists,
  has_function_privilege(
    'authenticated',
    'public.list_community_service_requests(uuid,timestamptz,uuid,integer)',
    'EXECUTE'
  ) and not has_function_privilege(
    'anon',
    'public.list_community_service_requests(uuid,timestamptz,uuid,integer)',
    'EXECUTE'
  ) as listing_is_authenticated_only,
  has_function_privilege(
    'authenticated',
    'public.submit_community_service_request(uuid,text,text,text,text)',
    'EXECUTE'
  ) and not has_function_privilege(
    'anon',
    'public.submit_community_service_request(uuid,text,text,text,text)',
    'EXECUTE'
  ) as submission_is_authenticated_only,
  position('is_approved_community_member(target_community_id)' in lower(pg_get_functiondef(
    'public.submit_community_service_request(uuid,text,text,text,text)'::regprocedure
  ))) > 0 as submission_is_member_bound,
  position('is_community_admin(target_community_id)' in lower(pg_get_functiondef(
    'public.list_community_service_requests(uuid,timestamptz,uuid,integer)'::regprocedure
  ))) > 0 as listing_is_role_scoped,
  position('community_service_request_day' in lower(pg_get_functiondef(
    'public.submit_community_service_request(uuid,text,text,text,text)'::regprocedure
  ))) > 0 as submission_is_rate_limited,
  not has_table_privilege('authenticated', 'public.community_service_requests', 'SELECT')
    and not has_table_privilege('authenticated', 'public.community_service_requests', 'INSERT')
    and not has_table_privilege('authenticated', 'public.community_service_requests', 'UPDATE')
    and not has_table_privilege('authenticated', 'public.community_service_requests', 'DELETE')
    as direct_community_request_access_is_denied;
