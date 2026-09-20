-- PulseChat Phase 30.1 live verification.
-- Run after 202609200035_phase30_1_community_announcements.sql.

do $$
declare
  list_definition text;
  publish_definition text;
  list_result text;
begin
  if to_regclass('public.community_announcements') is null
     or to_regprocedure('public.list_community_announcements(uuid,timestamptz,uuid,integer)') is null
     or to_regprocedure('public.publish_community_announcement(uuid,text,text)') is null then
    raise exception 'Phase 30.1 community announcement objects are missing.';
  end if;

  if not has_function_privilege(
       'authenticated',
       'public.list_community_announcements(uuid,timestamptz,uuid,integer)',
       'EXECUTE'
     )
     or not has_function_privilege(
       'authenticated',
       'public.publish_community_announcement(uuid,text,text)',
       'EXECUTE'
     )
     or has_function_privilege(
       'anon',
       'public.list_community_announcements(uuid,timestamptz,uuid,integer)',
       'EXECUTE'
     )
     or has_function_privilege(
       'anon',
       'public.publish_community_announcement(uuid,text,text)',
       'EXECUTE'
     ) then
    raise exception 'Announcement functions have incorrect role privileges.';
  end if;

  list_definition := lower(pg_get_functiondef(
    'public.list_community_announcements(uuid,timestamptz,uuid,integer)'::regprocedure
  ));
  publish_definition := lower(pg_get_functiondef(
    'public.publish_community_announcement(uuid,text,text)'::regprocedure
  ));
  list_result := lower(pg_get_function_result(
    'public.list_community_announcements(uuid,timestamptz,uuid,integer)'::regprocedure
  ));

  if position('is_approved_community_member(target_community_id)' in list_definition) = 0
     or position('is_community_admin(target_community_id)' in publish_definition) = 0 then
    raise exception 'Announcement member/admin authorization boundaries are missing.';
  end if;
  if position('community_announcement_minute' in publish_definition) = 0
     or position('community_announcement_day' in publish_definition) = 0 then
    raise exception 'Announcement publishing is not rate limited.';
  end if;
  if position('before_published_at' in list_definition) = 0
     or position('before_announcement_id' in list_definition) = 0
     or position('result_limit not between 1 and 50' in list_definition) = 0 then
    raise exception 'Announcement listing is not bounded and keyset-paginated.';
  end if;
  if position('email' in list_result) > 0 or position('phone' in list_result) > 0 then
    raise exception 'Announcement projection exposes private contact fields.';
  end if;
  if has_table_privilege('authenticated', 'public.community_announcements', 'SELECT')
     or has_table_privilege('authenticated', 'public.community_announcements', 'INSERT')
     or has_table_privilege('authenticated', 'public.community_announcements', 'UPDATE')
     or has_table_privilege('authenticated', 'public.community_announcements', 'DELETE') then
    raise exception 'Announcement access must remain RPC-only.';
  end if;
end;
$$;

select
  to_regclass('public.community_announcements') is not null as announcement_table_exists,
  has_function_privilege(
    'authenticated',
    'public.list_community_announcements(uuid,timestamptz,uuid,integer)',
    'EXECUTE'
  ) and not has_function_privilege(
    'anon',
    'public.list_community_announcements(uuid,timestamptz,uuid,integer)',
    'EXECUTE'
  ) as listing_is_authenticated_only,
  position('is_approved_community_member(target_community_id)' in lower(pg_get_functiondef(
    'public.list_community_announcements(uuid,timestamptz,uuid,integer)'::regprocedure
  ))) > 0 as listing_is_member_bound,
  position('is_community_admin(target_community_id)' in lower(pg_get_functiondef(
    'public.publish_community_announcement(uuid,text,text)'::regprocedure
  ))) > 0 as publishing_is_admin_bound,
  not has_table_privilege('authenticated', 'public.community_announcements', 'SELECT')
    and not has_table_privilege('authenticated', 'public.community_announcements', 'INSERT')
    and not has_table_privilege('authenticated', 'public.community_announcements', 'UPDATE')
    and not has_table_privilege('authenticated', 'public.community_announcements', 'DELETE')
    as direct_announcement_access_is_denied;
