-- PulseChat Phase 29.2 live verification.
-- Run after 202609190030_phase29_2_community_creation.sql.

do $$
declare
  create_definition text;
  list_definition text;
  profile_definition text;
  create_arguments text;
begin
  if to_regprocedure('public.create_my_community(text,text,text)') is null
     or to_regprocedure('public.list_my_communities(integer)') is null
     or to_regprocedure('public.get_my_community_profile(uuid)') is null then
    raise exception 'Phase 29.2 community functions are missing.';
  end if;

  if not has_function_privilege(
    'authenticated', 'public.create_my_community(text,text,text)', 'EXECUTE'
  ) or not has_function_privilege(
    'authenticated', 'public.list_my_communities(integer)', 'EXECUTE'
  ) or not has_function_privilege(
    'authenticated', 'public.get_my_community_profile(uuid)', 'EXECUTE'
  ) or has_function_privilege(
    'anon', 'public.create_my_community(text,text,text)', 'EXECUTE'
  ) or has_function_privilege(
    'anon', 'public.list_my_communities(integer)', 'EXECUTE'
  ) or has_function_privilege(
    'anon', 'public.get_my_community_profile(uuid)', 'EXECUTE'
  ) then
    raise exception 'Community creation functions have incorrect role privileges.';
  end if;

  select lower(pg_get_functiondef('public.create_my_community(text,text,text)'::regprocedure))
    into create_definition;
  select lower(pg_get_functiondef('public.list_my_communities(integer)'::regprocedure))
    into list_definition;
  select lower(pg_get_functiondef('public.get_my_community_profile(uuid)'::regprocedure))
    into profile_definition;
  select lower(pg_get_function_arguments('public.create_my_community(text,text,text)'::regprocedure))
    into create_arguments;

  if position('(select auth.uid())' in create_definition) = 0
     or position('pulsechat_private.enforce_rate_limit' in create_definition) = 0
     or position('community_create_minute' in create_definition) = 0
     or position('community_create_day' in create_definition) = 0
     or position('owned_active_count >= 5' in create_definition) = 0 then
    raise exception 'Community creation must remain auth-bound and rate-limited.';
  end if;

  if create_arguments ~ '(^|, )[a-z_]*(user_id|owner_id) uuid' then
    raise exception 'Community creation must not accept a client-supplied actor ID.';
  end if;

  if position('insert into public.communities' in create_definition) = 0
     or position('insert into public.community_memberships' in create_definition) = 0
     or position('''owner''' in create_definition) = 0
     or position('''approved''' in create_definition) = 0 then
    raise exception 'Community creation must atomically establish the approved owner.';
  end if;

  if position('membership.user_id = actor_user_id' in list_definition) = 0
     or position('membership.status = ''approved''' in list_definition) = 0
     or position('membership.user_id = actor_user_id' in profile_definition) = 0
     or position('membership.status = ''approved''' in profile_definition) = 0 then
    raise exception 'Community projections must remain approved-member scoped.';
  end if;

  if has_table_privilege('authenticated', 'public.communities', 'INSERT')
     or has_table_privilege('authenticated', 'public.communities', 'UPDATE')
     or has_table_privilege('authenticated', 'public.communities', 'DELETE')
     or has_table_privilege('authenticated', 'public.community_memberships', 'INSERT')
     or has_table_privilege('authenticated', 'public.community_memberships', 'UPDATE')
     or has_table_privilege('authenticated', 'public.community_memberships', 'DELETE') then
    raise exception 'Direct authenticated community writes must remain revoked.';
  end if;
end;
$$;

select
  to_regprocedure('public.create_my_community(text,text,text)') is not null
    as creation_rpc_exists,
  has_function_privilege(
    'authenticated', 'public.create_my_community(text,text,text)', 'EXECUTE'
  ) as authenticated_can_create,
  not has_function_privilege(
    'anon', 'public.create_my_community(text,text,text)', 'EXECUTE'
  ) as anonymous_cannot_create,
  has_function_privilege(
    'authenticated', 'public.list_my_communities(integer)', 'EXECUTE'
  ) as authenticated_can_list_approved,
  has_function_privilege(
    'authenticated', 'public.get_my_community_profile(uuid)', 'EXECUTE'
  ) as authenticated_can_open_approved_profile,
  not has_table_privilege('authenticated', 'public.communities', 'INSERT')
    and not has_table_privilege(
      'authenticated', 'public.community_memberships', 'INSERT'
    ) as direct_writes_remain_revoked;
