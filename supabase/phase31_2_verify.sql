-- PulseChat Phase 31.2 live verification.
-- Run after 202609210043_phase31_2_member_suspension.sql.

do $$
declare
  list_definition text;
  change_definition text;
  list_result text;
begin
  if to_regprocedure('public.list_community_member_access(uuid,integer)') is null
     or to_regprocedure('public.set_community_member_suspension(uuid,uuid,bigint,boolean)') is null then
    raise exception 'Phase 31.2 member-access functions are missing.';
  end if;

  if not has_function_privilege('authenticated', 'public.list_community_member_access(uuid,integer)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.set_community_member_suspension(uuid,uuid,bigint,boolean)', 'EXECUTE')
     or has_function_privilege('anon', 'public.list_community_member_access(uuid,integer)', 'EXECUTE')
     or has_function_privilege('anon', 'public.set_community_member_suspension(uuid,uuid,bigint,boolean)', 'EXECUTE') then
    raise exception 'Member suspension functions have incorrect role privileges.';
  end if;

  list_definition := lower(pg_get_functiondef(
    'public.list_community_member_access(uuid,integer)'::regprocedure
  ));
  change_definition := lower(pg_get_functiondef(
    'public.set_community_member_suspension(uuid,uuid,bigint,boolean)'::regprocedure
  ));
  list_result := lower(pg_get_function_result(
    'public.list_community_member_access(uuid,integer)'::regprocedure
  ));

  if position('is_community_admin(target_community_id)' in list_definition) = 0
     or position($needle$membership.role = 'member'$needle$ in list_definition) = 0
     or position($needle$membership.status in ('approved', 'suspended')$needle$ in list_definition) = 0 then
    raise exception 'Member-access listing is not admin-bound and ordinary-member-only.';
  end if;
  if position('is_community_admin(target_community_id)' in change_definition) = 0
     or position($needle$target_membership_role is distinct from 'member'$needle$ in change_definition) = 0
     or position('target_user_id = actor_user_id' in change_definition) = 0
     or position('target_membership_version <> expected_membership_version' in change_definition) = 0
     or position('for update' in change_definition) = 0 then
    raise exception 'Suspension mutation is not role-protected, non-self and version-checked.';
  end if;
  if position('community_member_suspend_minute' in change_definition) = 0
     or position('community_member_suspend_day' in change_definition) = 0
     or position('safe_community_membership_event' in change_definition) = 0 then
    raise exception 'Suspension mutation lacks rate limits or private reconciliation.';
  end if;
  if position('membership_status text' in list_result) = 0
     or position('membership_version bigint' in list_result) = 0
     or position('status_changed_by_user_id' in list_result) > 0 then
    raise exception 'Member-access listing exposes incorrect fields.';
  end if;
  if has_table_privilege('authenticated', 'public.community_memberships', 'UPDATE')
     or has_table_privilege('authenticated', 'public.community_memberships', 'DELETE') then
    raise exception 'Membership rows must remain RPC-only for mutations.';
  end if;
end;
$$;

select
  has_function_privilege('authenticated', 'public.list_community_member_access(uuid,integer)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.list_community_member_access(uuid,integer)', 'EXECUTE')
    as member_access_listing_is_authenticated_only,
  has_function_privilege('authenticated', 'public.set_community_member_suspension(uuid,uuid,bigint,boolean)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.set_community_member_suspension(uuid,uuid,bigint,boolean)', 'EXECUTE')
    as member_suspension_is_authenticated_only,
  position('is_community_admin(target_community_id)' in lower(pg_get_functiondef(
    'public.set_community_member_suspension(uuid,uuid,bigint,boolean)'::regprocedure
  ))) > 0 as member_suspension_is_admin_bound,
  position($needle$target_membership_role is distinct from 'member'$needle$ in lower(pg_get_functiondef(
    'public.set_community_member_suspension(uuid,uuid,bigint,boolean)'::regprocedure
  ))) > 0 as privileged_roles_are_protected,
  not has_table_privilege('authenticated', 'public.community_memberships', 'UPDATE')
    and not has_table_privilege('authenticated', 'public.community_memberships', 'DELETE')
    as direct_membership_mutation_is_denied;
