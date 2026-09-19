-- PulseChat Phase 29.4 live verification.
-- Run after 202609190032_phase29_4_membership_approval.sql.

do $$
declare
  list_definition text;
  decision_definition text;
  event_definition text;
  list_result text;
begin
  if to_regprocedure('public.list_pending_community_membership_requests(uuid,integer)') is null
     or to_regprocedure('public.decide_community_membership_request(uuid,uuid,bigint,text)') is null
     or to_regprocedure('pulsechat_private.safe_community_membership_event(uuid,uuid,text,bigint)') is null then
    raise exception 'Phase 29.4 membership approval functions are missing.';
  end if;

  if not has_function_privilege(
       'authenticated', 'public.list_pending_community_membership_requests(uuid,integer)', 'EXECUTE'
     )
     or not has_function_privilege(
       'authenticated', 'public.decide_community_membership_request(uuid,uuid,bigint,text)', 'EXECUTE'
     )
     or has_function_privilege(
       'anon', 'public.list_pending_community_membership_requests(uuid,integer)', 'EXECUTE'
     )
     or has_function_privilege(
       'anon', 'public.decide_community_membership_request(uuid,uuid,bigint,text)', 'EXECUTE'
     )
     or has_function_privilege(
       'authenticated', 'pulsechat_private.safe_community_membership_event(uuid,uuid,text,bigint)', 'EXECUTE'
     ) then
    raise exception 'Membership approval functions have incorrect role privileges.';
  end if;

  list_definition := lower(pg_get_functiondef(
    'public.list_pending_community_membership_requests(uuid,integer)'::regprocedure
  ));
  decision_definition := lower(pg_get_functiondef(
    'public.decide_community_membership_request(uuid,uuid,bigint,text)'::regprocedure
  ));
  event_definition := lower(pg_get_functiondef(
    'pulsechat_private.safe_community_membership_event(uuid,uuid,text,bigint)'::regprocedure
  ));
  list_result := lower(pg_get_function_result(
    'public.list_pending_community_membership_requests(uuid,integer)'::regprocedure
  ));

  if position('auth.uid()' in list_definition) = 0
     or position('is_community_admin(target_community_id)' in list_definition) = 0
     or position('is_community_admin(target_community_id)' in decision_definition) = 0
     or position('current_version <> expected_membership_version' in decision_definition) = 0
     or position('for update' in decision_definition) = 0
     or position('community_membership_decision_minute' in decision_definition) = 0 then
    raise exception 'Membership decisions must remain admin-bound and version-checked.';
  end if;

  if position('email' in list_result) > 0
     or position('phone' in list_result) > 0
     or position('note' in list_result) > 0
     or position('document' in list_result) > 0
     or position('government' in list_result) > 0 then
    raise exception 'Pending request projection exposes prohibited private fields.';
  end if;

  if position('community_membership_changed' in event_definition) = 0
     or position('''user:'' || target_user_id::text' in event_definition) = 0
     or position('exception' in event_definition) = 0 then
    raise exception 'Membership decision signaling is not private and failure tolerant.';
  end if;

  if has_table_privilege('authenticated', 'public.community_memberships', 'UPDATE')
     or has_table_privilege('authenticated', 'public.community_membership_claims', 'SELECT') then
    raise exception 'Phase 29.4 weakened direct membership or claim privileges.';
  end if;
end;
$$;

select
  to_regprocedure('public.list_pending_community_membership_requests(uuid,integer)') is not null
    as admin_pending_list_exists,
  to_regprocedure('public.decide_community_membership_request(uuid,uuid,bigint,text)') is not null
    as admin_decision_rpc_exists,
  has_function_privilege(
    'authenticated', 'public.decide_community_membership_request(uuid,uuid,bigint,text)', 'EXECUTE'
  ) and not has_function_privilege(
    'anon', 'public.decide_community_membership_request(uuid,uuid,bigint,text)', 'EXECUTE'
  ) as decision_rpc_is_authenticated_only,
  position('is_community_admin(target_community_id)' in lower(pg_get_functiondef(
    'public.decide_community_membership_request(uuid,uuid,bigint,text)'::regprocedure
  ))) > 0 as decision_is_community_admin_bound,
  position('current_version <> expected_membership_version' in lower(pg_get_functiondef(
    'public.decide_community_membership_request(uuid,uuid,bigint,text)'::regprocedure
  ))) > 0 as decision_is_version_checked,
  not has_table_privilege('authenticated', 'public.community_memberships', 'UPDATE')
    and not has_table_privilege('authenticated', 'public.community_membership_claims', 'SELECT')
    as direct_private_mutation_and_claim_read_remain_denied;
