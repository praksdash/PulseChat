-- PulseChat Phase 29.3 live verification.
-- Run after 202609190031_phase29_3_membership_requests.sql.

do $$
begin
  if to_regclass('public.community_join_codes') is null
     or to_regclass('public.community_membership_claims') is null then
    raise exception 'Phase 29.3 membership request tables are missing.';
  end if;

  if to_regprocedure('public.rotate_my_community_join_code(uuid)') is null
     or to_regprocedure('public.request_community_membership(text,text,text,text)') is null
     or to_regprocedure('public.list_my_community_requests(integer)') is null then
    raise exception 'Phase 29.3 membership request functions are missing.';
  end if;

  if not has_function_privilege(
       'authenticated', 'public.rotate_my_community_join_code(uuid)', 'EXECUTE'
     )
     or not has_function_privilege(
       'authenticated', 'public.request_community_membership(text,text,text,text)', 'EXECUTE'
     )
     or not has_function_privilege(
       'authenticated', 'public.list_my_community_requests(integer)', 'EXECUTE'
     )
     or has_function_privilege(
       'anon', 'public.rotate_my_community_join_code(uuid)', 'EXECUTE'
     )
     or has_function_privilege(
       'anon', 'public.request_community_membership(text,text,text,text)', 'EXECUTE'
     )
     or has_function_privilege(
       'anon', 'public.list_my_community_requests(integer)', 'EXECUTE'
     ) then
    raise exception 'Membership request functions have incorrect role privileges.';
  end if;

  if has_table_privilege('authenticated', 'public.community_join_codes', 'SELECT')
     or has_table_privilege('authenticated', 'public.community_join_codes', 'INSERT')
     or has_table_privilege('authenticated', 'public.community_membership_claims', 'SELECT')
     or has_table_privilege('authenticated', 'public.community_membership_claims', 'INSERT')
     or not (select relrowsecurity from pg_class where oid = 'public.community_join_codes'::regclass)
     or not (select relrowsecurity from pg_class where oid = 'public.community_membership_claims'::regclass) then
    raise exception 'Join codes must remain digest-only and server-readable.';
  end if;

  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'community_join_codes'
      and column_name in ('code', 'join_code', 'plain_code', 'plaintext_code')
  ) then
    raise exception 'Plaintext join-code storage is forbidden.';
  end if;

  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'community_membership_claims'
      and (
        column_name like '%phone%'
        or column_name like '%email%'
        or column_name like '%government%'
        or column_name like '%document%'
      )
  ) then
    raise exception 'Membership requests contain prohibited identity fields.';
  end if;

  if position('auth.uid()' in lower(pg_get_functiondef(
       'public.request_community_membership(text,text,text,text)'::regprocedure
     ))) = 0
     or position('community_join_request_minute' in lower(pg_get_functiondef(
       'public.request_community_membership(text,text,text,text)'::regprocedure
     ))) = 0
     or position('pending_count >= 10' in lower(pg_get_functiondef(
       'public.request_community_membership(text,text,text,text)'::regprocedure
     ))) = 0
     or position('''member'', ''pending''' in lower(pg_get_functiondef(
       'public.request_community_membership(text,text,text,text)'::regprocedure
     ))) = 0 then
    raise exception 'Membership request must remain auth-bound, pending-only and rate-limited.';
  end if;
end;
$$;

select
  to_regclass('public.community_join_codes') is not null
    as join_codes_table_exists,
  to_regclass('public.community_membership_claims') is not null
    as private_claims_table_exists,
  not has_table_privilege('authenticated', 'public.community_join_codes', 'SELECT')
    and not has_table_privilege('authenticated', 'public.community_membership_claims', 'SELECT')
    as private_tables_not_client_readable,
  has_function_privilege(
    'authenticated', 'public.request_community_membership(text,text,text,text)', 'EXECUTE'
  ) and not has_function_privilege(
    'anon', 'public.request_community_membership(text,text,text,text)', 'EXECUTE'
  ) as authenticated_request_rpc_only,
  position('sha256' in lower(pg_get_functiondef(
    'public.rotate_my_community_join_code(uuid)'::regprocedure
  ))) > 0 as join_code_digest_is_generated,
  position('membership.user_id = actor_user_id' in lower(pg_get_functiondef(
    'public.list_my_community_requests(integer)'::regprocedure
  ))) > 0 as requester_reads_only_own_status;
