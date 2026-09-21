-- PulseChat Phase 30.6 live verification.
-- Run after 202609200040_phase30_6_community_events.sql.

do $$
declare
  create_definition text;
  list_definition text;
  list_columns text[];
begin
  if to_regprocedure('public.create_community_event(uuid,text,text,text,timestamptz,timestamptz)') is null
     or to_regprocedure('public.list_community_events(uuid,timestamptz,uuid,integer)') is null then
    raise exception 'Phase 30.6 community event functions are missing.';
  end if;

  if not has_function_privilege(
       'authenticated',
       'public.create_community_event(uuid,text,text,text,timestamptz,timestamptz)',
       'EXECUTE'
     )
     or not has_function_privilege(
       'authenticated',
       'public.list_community_events(uuid,timestamptz,uuid,integer)',
       'EXECUTE'
     )
     or has_function_privilege(
       'anon',
       'public.create_community_event(uuid,text,text,text,timestamptz,timestamptz)',
       'EXECUTE'
     )
     or has_function_privilege(
       'anon',
       'public.list_community_events(uuid,timestamptz,uuid,integer)',
       'EXECUTE'
     ) then
    raise exception 'Community event functions have incorrect role privileges.';
  end if;

  create_definition := lower(pg_get_functiondef(
    'public.create_community_event(uuid,text,text,text,timestamptz,timestamptz)'::regprocedure
  ));
  list_definition := lower(pg_get_functiondef(
    'public.list_community_events(uuid,timestamptz,uuid,integer)'::regprocedure
  ));
  select array_agg(argument.argument_name order by argument.ordinality)
    into list_columns
  from pg_proc function_row
  cross join lateral unnest(function_row.proargnames, function_row.proargmodes)
    with ordinality as argument(argument_name, argument_mode, ordinality)
  where function_row.oid =
      'public.list_community_events(uuid,timestamptz,uuid,integer)'::regprocedure
    and argument.argument_mode::text in ('o', 't');

  if position('is_community_admin(target_community_id)' in create_definition) = 0
     or position('community_event_create_minute' in create_definition) = 0
     or position('community_event_create_day' in create_definition) = 0 then
    raise exception 'Community event creation is not administrator-bound and rate-limited.';
  end if;
  if position('is_approved_community_member(target_community_id)' in list_definition) = 0
     or position('order by community_event.starts_at asc, community_event.id asc' in list_definition) = 0 then
    raise exception 'Community event listing is not member-bound and stably ordered.';
  end if;
  if list_columns is distinct from array[
    'event_id',
    'title',
    'details',
    'location_label',
    'starts_at',
    'ends_at',
    'created_by_user_id',
    'creator_display_name',
    'created_at'
  ]::text[] then
    raise exception 'Community event listing exposes an unexpected result shape.';
  end if;
  if has_table_privilege('authenticated', 'public.community_events', 'SELECT')
     or has_table_privilege('authenticated', 'public.community_events', 'INSERT')
     or has_table_privilege('authenticated', 'public.community_events', 'UPDATE')
     or has_table_privilege('authenticated', 'public.community_events', 'DELETE') then
    raise exception 'Community event table must remain RPC-only.';
  end if;
end;
$$;

select
  has_function_privilege(
    'authenticated',
    'public.create_community_event(uuid,text,text,text,timestamptz,timestamptz)',
    'EXECUTE'
  ) and not has_function_privilege(
    'anon',
    'public.create_community_event(uuid,text,text,text,timestamptz,timestamptz)',
    'EXECUTE'
  ) as event_creation_is_authenticated_only,
  has_function_privilege(
    'authenticated',
    'public.list_community_events(uuid,timestamptz,uuid,integer)',
    'EXECUTE'
  ) and not has_function_privilege(
    'anon',
    'public.list_community_events(uuid,timestamptz,uuid,integer)',
    'EXECUTE'
  ) as event_listing_is_authenticated_only,
  position('is_community_admin(target_community_id)' in lower(pg_get_functiondef(
    'public.create_community_event(uuid,text,text,text,timestamptz,timestamptz)'::regprocedure
  ))) > 0 as event_creation_is_admin_bound,
  position('is_approved_community_member(target_community_id)' in lower(pg_get_functiondef(
    'public.list_community_events(uuid,timestamptz,uuid,integer)'::regprocedure
  ))) > 0 as event_listing_is_member_bound,
  not has_table_privilege('authenticated', 'public.community_events', 'SELECT')
    and not has_table_privilege('authenticated', 'public.community_events', 'INSERT')
    and not has_table_privilege('authenticated', 'public.community_events', 'UPDATE')
    and not has_table_privilege('authenticated', 'public.community_events', 'DELETE')
    as direct_event_access_is_denied;
