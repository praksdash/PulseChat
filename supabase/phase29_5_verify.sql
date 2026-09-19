-- PulseChat Phase 29.5 live verification.
-- Run after 202609190033_phase29_5_resident_verification.sql.

do $$
declare
  list_definition text;
  decision_definition text;
  own_definition text;
  list_result text;
begin
  if to_regclass('public.community_member_verifications') is null
     or to_regprocedure('public.get_my_community_identity(uuid)') is null
     or to_regprocedure('public.list_community_member_verifications(uuid,integer)') is null
     or to_regprocedure('public.set_community_member_verification(uuid,uuid,bigint,boolean)') is null then
    raise exception 'Phase 29.5 resident verification objects are missing.';
  end if;

  if not has_function_privilege('authenticated', 'public.get_my_community_identity(uuid)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.list_community_member_verifications(uuid,integer)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.set_community_member_verification(uuid,uuid,bigint,boolean)', 'EXECUTE')
     or has_function_privilege('anon', 'public.get_my_community_identity(uuid)', 'EXECUTE')
     or has_function_privilege('anon', 'public.list_community_member_verifications(uuid,integer)', 'EXECUTE')
     or has_function_privilege('anon', 'public.set_community_member_verification(uuid,uuid,bigint,boolean)', 'EXECUTE') then
    raise exception 'Resident verification functions have incorrect role privileges.';
  end if;

  own_definition := lower(pg_get_functiondef('public.get_my_community_identity(uuid)'::regprocedure));
  list_definition := lower(pg_get_functiondef('public.list_community_member_verifications(uuid,integer)'::regprocedure));
  decision_definition := lower(pg_get_functiondef('public.set_community_member_verification(uuid,uuid,bigint,boolean)'::regprocedure));
  list_result := lower(pg_get_function_result('public.list_community_member_verifications(uuid,integer)'::regprocedure));

  if position('membership.user_id = actor_user_id' in own_definition) = 0
     or position('membership.status = ''approved''' in own_definition) = 0 then
    raise exception 'Own identity projection must remain approved-member and auth-bound.';
  end if;
  if position('is_community_admin(target_community_id)' in list_definition) = 0
     or position('is_community_admin(target_community_id)' in decision_definition) = 0
     or position('target_user_id = actor_user_id' in decision_definition) = 0
     or position('current_version <> expected_verification_version' in decision_definition) = 0
     or position('for update' in decision_definition) = 0 then
    raise exception 'Verification decisions must remain admin-bound, non-self and version-checked.';
  end if;
  if position('community_member_verify_minute' in decision_definition) = 0
     or position('community_member_verify_day' in decision_definition) = 0 then
    raise exception 'Verification decisions must remain rate-limited.';
  end if;
  if position('email' in list_result) > 0
     or position('phone' in list_result) > 0
     or position('note' in list_result) > 0
     or position('document' in list_result) > 0
     or position('government' in list_result) > 0 then
    raise exception 'Verification projection exposes prohibited private fields.';
  end if;
  if has_table_privilege('authenticated', 'public.community_member_verifications', 'SELECT')
     or has_table_privilege('authenticated', 'public.community_member_verifications', 'INSERT')
     or has_table_privilege('authenticated', 'public.community_member_verifications', 'UPDATE')
     or has_table_privilege('authenticated', 'public.community_member_verifications', 'DELETE')
     or has_table_privilege('authenticated', 'public.community_membership_claims', 'SELECT') then
    raise exception 'Direct verification and private claim access must remain denied.';
  end if;
end;
$$;

select
  to_regclass('public.community_member_verifications') is not null
    as verification_table_exists,
  has_function_privilege('authenticated', 'public.get_my_community_identity(uuid)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.get_my_community_identity(uuid)', 'EXECUTE')
    as own_identity_is_authenticated_only,
  position('is_community_admin(target_community_id)' in lower(pg_get_functiondef(
    'public.set_community_member_verification(uuid,uuid,bigint,boolean)'::regprocedure
  ))) > 0 as decision_is_admin_bound,
  position('target_user_id = actor_user_id' in lower(pg_get_functiondef(
    'public.set_community_member_verification(uuid,uuid,bigint,boolean)'::regprocedure
  ))) > 0 as self_verification_is_rejected,
  position('current_version <> expected_verification_version' in lower(pg_get_functiondef(
    'public.set_community_member_verification(uuid,uuid,bigint,boolean)'::regprocedure
  ))) > 0 as decision_is_version_checked,
  not has_table_privilege('authenticated', 'public.community_member_verifications', 'SELECT')
    and not has_table_privilege('authenticated', 'public.community_member_verifications', 'UPDATE')
    and not has_table_privilege('authenticated', 'public.community_membership_claims', 'SELECT')
    as direct_private_access_remains_denied;
