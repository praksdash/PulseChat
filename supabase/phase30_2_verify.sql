-- PulseChat Phase 30.2 live verification.
-- Run after 202609200036_phase30_2_pinned_community_notices.sql.

do $$
declare
  list_definition text;
  change_definition text;
  list_result text;
begin
  if to_regclass('public.community_pinned_announcements') is null
     or to_regprocedure('public.list_pinned_community_announcements(uuid)') is null
     or to_regprocedure('public.set_community_announcement_pinned(uuid,uuid,boolean)') is null then
    raise exception 'Phase 30.2 pinned-notice objects are missing.';
  end if;

  if not has_function_privilege(
       'authenticated', 'public.list_pinned_community_announcements(uuid)', 'EXECUTE'
     )
     or not has_function_privilege(
       'authenticated', 'public.set_community_announcement_pinned(uuid,uuid,boolean)', 'EXECUTE'
     )
     or has_function_privilege(
       'anon', 'public.list_pinned_community_announcements(uuid)', 'EXECUTE'
     )
     or has_function_privilege(
       'anon', 'public.set_community_announcement_pinned(uuid,uuid,boolean)', 'EXECUTE'
     ) then
    raise exception 'Pinned-notice functions have incorrect role privileges.';
  end if;

  list_definition := lower(pg_get_functiondef(
    'public.list_pinned_community_announcements(uuid)'::regprocedure
  ));
  change_definition := lower(pg_get_functiondef(
    'public.set_community_announcement_pinned(uuid,uuid,boolean)'::regprocedure
  ));
  list_result := lower(pg_get_function_result(
    'public.list_pinned_community_announcements(uuid)'::regprocedure
  ));

  if position('is_approved_community_member(target_community_id)' in list_definition) = 0
     or position('is_community_admin(target_community_id)' in change_definition) = 0 then
    raise exception 'Pinned-notice member/admin authorization boundaries are missing.';
  end if;
  if position('for update' in change_definition) = 0
     or position('>= 3' in change_definition) = 0 then
    raise exception 'Pinned-notice capacity is not serialized and capped at three.';
  end if;
  if position('community_announcement_pin_minute' in change_definition) = 0
     or position('community_announcement_pin_day' in change_definition) = 0 then
    raise exception 'Pinned-notice changes are not rate limited.';
  end if;
  if position('email' in list_result) > 0 or position('phone' in list_result) > 0 then
    raise exception 'Pinned-notice projection exposes private contact fields.';
  end if;
  if has_table_privilege('authenticated', 'public.community_pinned_announcements', 'SELECT')
     or has_table_privilege('authenticated', 'public.community_pinned_announcements', 'INSERT')
     or has_table_privilege('authenticated', 'public.community_pinned_announcements', 'UPDATE')
     or has_table_privilege('authenticated', 'public.community_pinned_announcements', 'DELETE') then
    raise exception 'Pinned-notice access must remain RPC-only.';
  end if;
end;
$$;

select
  to_regclass('public.community_pinned_announcements') is not null as pinned_notice_table_exists,
  has_function_privilege(
    'authenticated', 'public.list_pinned_community_announcements(uuid)', 'EXECUTE'
  ) and not has_function_privilege(
    'anon', 'public.list_pinned_community_announcements(uuid)', 'EXECUTE'
  ) as listing_is_authenticated_only,
  position('is_approved_community_member(target_community_id)' in lower(pg_get_functiondef(
    'public.list_pinned_community_announcements(uuid)'::regprocedure
  ))) > 0 as listing_is_member_bound,
  position('is_community_admin(target_community_id)' in lower(pg_get_functiondef(
    'public.set_community_announcement_pinned(uuid,uuid,boolean)'::regprocedure
  ))) > 0 as changes_are_admin_bound,
  position('>= 3' in lower(pg_get_functiondef(
    'public.set_community_announcement_pinned(uuid,uuid,boolean)'::regprocedure
  ))) > 0 as pin_count_is_capped,
  not has_table_privilege('authenticated', 'public.community_pinned_announcements', 'SELECT')
    and not has_table_privilege('authenticated', 'public.community_pinned_announcements', 'INSERT')
    and not has_table_privilege('authenticated', 'public.community_pinned_announcements', 'UPDATE')
    and not has_table_privilege('authenticated', 'public.community_pinned_announcements', 'DELETE')
    as direct_pinned_notice_access_is_denied;
