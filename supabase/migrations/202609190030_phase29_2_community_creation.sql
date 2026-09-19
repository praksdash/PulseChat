-- PulseChat Phase 29.2: secure community creation and read-only profile.
-- Run AFTER 202609190029_phase29_1_community_foundation.sql.
--
-- Scope is intentionally limited to an authenticated creation RPC plus
-- approved-member list/profile projections. Membership requests, approvals,
-- invitations, unit verification, profile editing and community content are
-- deferred to later micro-phases.

create or replace function public.create_my_community(
  community_name text,
  community_description text default null,
  community_location_label text default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor_user_id uuid := (select auth.uid());
  normalized_name text := btrim(coalesce(community_name, ''));
  normalized_description text := nullif(btrim(coalesce(community_description, '')), '');
  normalized_location text := nullif(btrim(coalesce(community_location_label, '')), '');
  request_time timestamptz := clock_timestamp();
  owned_active_count integer;
  created_community_id uuid;
begin
  if actor_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;

  if char_length(normalized_name) not between 2 and 100 then
    raise exception using errcode = '22023',
      message = 'Community name must contain 2 to 100 characters.';
  end if;
  if normalized_description is not null
     and char_length(normalized_description) > 500 then
    raise exception using errcode = '22023',
      message = 'Community description must contain at most 500 characters.';
  end if;
  if normalized_location is not null
     and char_length(normalized_location) > 160 then
    raise exception using errcode = '22023',
      message = 'Community location must contain at most 160 characters.';
  end if;

  -- Separate action keys retain independent fixed windows in the shared
  -- one-row-per-actor/action limiter.
  perform pulsechat_private.enforce_rate_limit(
    actor_user_id, 'community_create_minute', 2, 60
  );
  perform pulsechat_private.enforce_rate_limit(
    actor_user_id, 'community_create_day', 10, 86400
  );

  -- The limiter serializes concurrent creates for the same actor before this
  -- count, preventing a parallel request from bypassing the owner cap.
  select count(*)::integer
    into owned_active_count
  from public.communities community
  join public.community_memberships membership
    on membership.community_id = community.id
   and membership.user_id = actor_user_id
   and membership.role = 'owner'
   and membership.status = 'approved'
  where community.status = 'active';

  if owned_active_count >= 5 then
    raise exception using errcode = 'P0001',
      message = 'You can own at most 5 active communities.';
  end if;

  insert into public.communities (
    name,
    description,
    location_label,
    created_by_user_id,
    created_at,
    updated_at
  ) values (
    normalized_name,
    normalized_description,
    normalized_location,
    actor_user_id,
    request_time,
    request_time
  )
  returning id into created_community_id;

  insert into public.community_memberships (
    community_id,
    user_id,
    role,
    status,
    requested_at,
    approved_at,
    status_changed_at,
    status_changed_by_user_id,
    created_at,
    updated_at
  ) values (
    created_community_id,
    actor_user_id,
    'owner',
    'approved',
    request_time,
    request_time,
    request_time,
    actor_user_id,
    request_time,
    request_time
  );

  return created_community_id;
end;
$$;

create or replace function public.list_my_communities(
  result_limit integer default 20
)
returns table (
  community_id uuid,
  name text,
  description text,
  location_label text,
  avatar_path text,
  status text,
  my_role text,
  approved_member_count integer,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor_user_id uuid := (select auth.uid());
begin
  if actor_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;
  if result_limit not between 1 and 50 then
    raise exception using errcode = '22023', message = 'Community result limit must be between 1 and 50.';
  end if;

  return query
  select
    community.id,
    community.name,
    community.description,
    community.location_label,
    community.avatar_path,
    community.status,
    membership.role,
    least((
      select count(*)
      from public.community_memberships approved_membership
      where approved_membership.community_id = community.id
        and approved_membership.status = 'approved'
    ), 2147483647)::integer,
    community.created_at,
    community.updated_at
  from public.community_memberships membership
  join public.communities community on community.id = membership.community_id
  where membership.user_id = actor_user_id
    and membership.status = 'approved'
    and community.status = 'active'
  order by community.updated_at desc, community.id
  limit result_limit;
end;
$$;

create or replace function public.get_my_community_profile(
  target_community_id uuid
)
returns table (
  community_id uuid,
  name text,
  description text,
  location_label text,
  avatar_path text,
  status text,
  my_role text,
  approved_member_count integer,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor_user_id uuid := (select auth.uid());
begin
  if actor_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;
  if target_community_id is null then
    raise exception using errcode = '22023', message = 'A community is required.';
  end if;

  return query
  select
    community.id,
    community.name,
    community.description,
    community.location_label,
    community.avatar_path,
    community.status,
    membership.role,
    least((
      select count(*)
      from public.community_memberships approved_membership
      where approved_membership.community_id = community.id
        and approved_membership.status = 'approved'
    ), 2147483647)::integer,
    community.created_at,
    community.updated_at
  from public.community_memberships membership
  join public.communities community on community.id = membership.community_id
  where community.id = target_community_id
    and community.status = 'active'
    and membership.user_id = actor_user_id
    and membership.status = 'approved'
  limit 1;
end;
$$;

revoke all on function public.create_my_community(text, text, text)
  from public, anon, authenticated;
revoke all on function public.list_my_communities(integer)
  from public, anon, authenticated;
revoke all on function public.get_my_community_profile(uuid)
  from public, anon, authenticated;

grant execute on function public.create_my_community(text, text, text)
  to authenticated;
grant execute on function public.list_my_communities(integer)
  to authenticated;
grant execute on function public.get_my_community_profile(uuid)
  to authenticated;

comment on function public.create_my_community(text, text, text) is
  'Creates one bounded community and its authenticated creator owner membership atomically.';
comment on function public.list_my_communities(integer) is
  'Returns bounded active-community profiles for the authenticated approved member.';
comment on function public.get_my_community_profile(uuid) is
  'Returns one active community profile only to an authenticated approved member.';
