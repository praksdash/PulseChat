-- PulseChat Phase 30.7 live verification.
-- Run after 202609210041_phase30_7_community_emergency_alerts.sql.

do $$
declare
  publish_definition text;
  list_definition text;
  list_columns text[];
begin
  if to_regprocedure('public.publish_community_emergency_alert(uuid,text,text)') is null
     or to_regprocedure('public.list_community_emergency_alerts(uuid,timestamptz,uuid,integer)') is null then
    raise exception 'Phase 30.7 community emergency-alert functions are missing.';
  end if;

  if not has_function_privilege(
       'authenticated', 'public.publish_community_emergency_alert(uuid,text,text)', 'EXECUTE'
     )
     or not has_function_privilege(
       'authenticated', 'public.list_community_emergency_alerts(uuid,timestamptz,uuid,integer)', 'EXECUTE'
     )
     or has_function_privilege(
       'anon', 'public.publish_community_emergency_alert(uuid,text,text)', 'EXECUTE'
     )
     or has_function_privilege(
       'anon', 'public.list_community_emergency_alerts(uuid,timestamptz,uuid,integer)', 'EXECUTE'
     ) then
    raise exception 'Community emergency-alert functions have incorrect role privileges.';
  end if;

  publish_definition := lower(pg_get_functiondef(
    'public.publish_community_emergency_alert(uuid,text,text)'::regprocedure
  ));
  list_definition := lower(pg_get_functiondef(
    'public.list_community_emergency_alerts(uuid,timestamptz,uuid,integer)'::regprocedure
  ));
  select array_agg(argument.argument_name order by argument.ordinality)
    into list_columns
  from pg_proc function_row
  cross join lateral unnest(function_row.proargnames, function_row.proargmodes)
    with ordinality as argument(argument_name, argument_mode, ordinality)
  where function_row.oid =
      'public.list_community_emergency_alerts(uuid,timestamptz,uuid,integer)'::regprocedure
    and argument.argument_mode::text in ('o', 't');

  if position('is_community_admin(target_community_id)' in publish_definition) = 0
     or position('community_emergency_alert_minute' in publish_definition) = 0
     or position('community_emergency_alert_day' in publish_definition) = 0
     or position('interval ''24 hours''' in publish_definition) = 0 then
    raise exception 'Emergency-alert publishing is not admin-bound, expiring and rate-limited.';
  end if;
  if position('is_approved_community_member(target_community_id)' in list_definition) = 0
     or position('emergency_alert.expires_at > statement_timestamp()' in list_definition) = 0
     or position('order by emergency_alert.published_at desc, emergency_alert.id desc' in list_definition) = 0 then
    raise exception 'Emergency-alert listing is not member-bound, active-only and stably ordered.';
  end if;
  if list_columns is distinct from array[
    'alert_id',
    'title',
    'instructions',
    'created_by_user_id',
    'creator_display_name',
    'published_at',
    'expires_at'
  ]::text[] then
    raise exception 'Emergency-alert listing exposes an unexpected result shape.';
  end if;
  if has_table_privilege('authenticated', 'public.community_emergency_alerts', 'SELECT')
     or has_table_privilege('authenticated', 'public.community_emergency_alerts', 'INSERT')
     or has_table_privilege('authenticated', 'public.community_emergency_alerts', 'UPDATE')
     or has_table_privilege('authenticated', 'public.community_emergency_alerts', 'DELETE') then
    raise exception 'Community emergency-alert table must remain RPC-only.';
  end if;
end;
$$;

select
  has_function_privilege(
    'authenticated', 'public.publish_community_emergency_alert(uuid,text,text)', 'EXECUTE'
  ) and not has_function_privilege(
    'anon', 'public.publish_community_emergency_alert(uuid,text,text)', 'EXECUTE'
  ) as alert_publishing_is_authenticated_only,
  has_function_privilege(
    'authenticated', 'public.list_community_emergency_alerts(uuid,timestamptz,uuid,integer)', 'EXECUTE'
  ) and not has_function_privilege(
    'anon', 'public.list_community_emergency_alerts(uuid,timestamptz,uuid,integer)', 'EXECUTE'
  ) as alert_listing_is_authenticated_only,
  position('is_community_admin(target_community_id)' in lower(pg_get_functiondef(
    'public.publish_community_emergency_alert(uuid,text,text)'::regprocedure
  ))) > 0 as alert_publishing_is_admin_bound,
  position('is_approved_community_member(target_community_id)' in lower(pg_get_functiondef(
    'public.list_community_emergency_alerts(uuid,timestamptz,uuid,integer)'::regprocedure
  ))) > 0 as alert_listing_is_member_bound,
  not has_table_privilege('authenticated', 'public.community_emergency_alerts', 'SELECT')
    and not has_table_privilege('authenticated', 'public.community_emergency_alerts', 'INSERT')
    and not has_table_privilege('authenticated', 'public.community_emergency_alerts', 'UPDATE')
    and not has_table_privilege('authenticated', 'public.community_emergency_alerts', 'DELETE')
    as direct_alert_access_is_denied;
