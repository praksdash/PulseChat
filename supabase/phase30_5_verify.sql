-- PulseChat Phase 30.5 live verification.
-- Run after 202609200039_phase30_5_community_polls.sql.

do $$
declare
  create_definition text;
  vote_definition text;
  list_result text;
  list_columns text[];
begin
  if to_regprocedure('public.create_community_poll(uuid,text,text[])') is null
     or to_regprocedure('public.vote_in_community_poll(uuid,uuid,uuid)') is null
     or to_regprocedure('public.list_community_polls(uuid,timestamptz,uuid,integer)') is null then
    raise exception 'Phase 30.5 community poll functions are missing.';
  end if;

  if not has_function_privilege('authenticated', 'public.create_community_poll(uuid,text,text[])', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.vote_in_community_poll(uuid,uuid,uuid)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.list_community_polls(uuid,timestamptz,uuid,integer)', 'EXECUTE')
     or has_function_privilege('anon', 'public.create_community_poll(uuid,text,text[])', 'EXECUTE')
     or has_function_privilege('anon', 'public.vote_in_community_poll(uuid,uuid,uuid)', 'EXECUTE')
     or has_function_privilege('anon', 'public.list_community_polls(uuid,timestamptz,uuid,integer)', 'EXECUTE') then
    raise exception 'Community poll functions have incorrect role privileges.';
  end if;

  create_definition := lower(pg_get_functiondef(
    'public.create_community_poll(uuid,text,text[])'::regprocedure
  ));
  vote_definition := lower(pg_get_functiondef(
    'public.vote_in_community_poll(uuid,uuid,uuid)'::regprocedure
  ));
  list_result := lower(pg_get_function_result(
    'public.list_community_polls(uuid,timestamptz,uuid,integer)'::regprocedure
  ));
  select array_agg(argument.argument_name order by argument.ordinality)
    into list_columns
  from pg_proc function_row
  cross join lateral unnest(function_row.proargnames, function_row.proargmodes)
    with ordinality as argument(argument_name, argument_mode, ordinality)
  where function_row.oid =
      'public.list_community_polls(uuid,timestamptz,uuid,integer)'::regprocedure
    and argument.argument_mode::text in ('o', 't');

  if position('is_community_admin(target_community_id)' in create_definition) = 0
     or position('community_poll_create_minute' in create_definition) = 0 then
    raise exception 'Community poll creation is not administrator-bound and rate-limited.';
  end if;
  if position('is_approved_community_member(target_community_id)' in vote_definition) = 0
     or position('on conflict on constraint community_poll_votes_pkey do nothing' in vote_definition) = 0
     or position('community_poll_vote_minute' in vote_definition) = 0 then
    raise exception 'Community poll voting is not member-bound, immutable and rate-limited.';
  end if;
  if position('vote_count bigint' in list_result) = 0
     or position('total_votes bigint' in list_result) = 0
     or position('my_option_id uuid' in list_result) = 0
     or list_columns is distinct from array[
       'poll_id',
       'question',
       'created_by_user_id',
       'creator_display_name',
       'created_at',
       'option_id',
       'option_label',
       'option_position',
       'vote_count',
       'total_votes',
       'my_option_id'
     ]::text[] then
    raise exception 'Community poll listing does not preserve aggregate voter privacy.';
  end if;
  if has_table_privilege('authenticated', 'public.community_polls', 'SELECT')
     or has_table_privilege('authenticated', 'public.community_polls', 'INSERT')
     or has_table_privilege('authenticated', 'public.community_poll_options', 'SELECT')
     or has_table_privilege('authenticated', 'public.community_poll_options', 'INSERT')
     or has_table_privilege('authenticated', 'public.community_poll_votes', 'SELECT')
     or has_table_privilege('authenticated', 'public.community_poll_votes', 'INSERT')
     or has_table_privilege('authenticated', 'public.community_poll_votes', 'UPDATE')
     or has_table_privilege('authenticated', 'public.community_poll_votes', 'DELETE') then
    raise exception 'Community poll tables must remain RPC-only.';
  end if;
end;
$$;

select
  has_function_privilege('authenticated', 'public.create_community_poll(uuid,text,text[])', 'EXECUTE')
    and not has_function_privilege('anon', 'public.create_community_poll(uuid,text,text[])', 'EXECUTE')
    as poll_creation_is_authenticated_only,
  has_function_privilege('authenticated', 'public.vote_in_community_poll(uuid,uuid,uuid)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.vote_in_community_poll(uuid,uuid,uuid)', 'EXECUTE')
    as poll_voting_is_authenticated_only,
  position('is_community_admin(target_community_id)' in lower(pg_get_functiondef(
    'public.create_community_poll(uuid,text,text[])'::regprocedure
  ))) > 0 as poll_creation_is_admin_bound,
  position('on conflict on constraint community_poll_votes_pkey do nothing' in lower(pg_get_functiondef(
    'public.vote_in_community_poll(uuid,uuid,uuid)'::regprocedure
  ))) > 0 as one_vote_is_immutable,
  not has_table_privilege('authenticated', 'public.community_polls', 'SELECT')
    and not has_table_privilege('authenticated', 'public.community_poll_options', 'SELECT')
    and not has_table_privilege('authenticated', 'public.community_poll_votes', 'SELECT')
    and not has_table_privilege('authenticated', 'public.community_poll_votes', 'INSERT')
    as direct_poll_access_is_denied;
