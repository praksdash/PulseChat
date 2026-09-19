-- PulseChat Phase 29.3: controlled join codes and resident membership requests.
-- Run AFTER 202609190030_phase29_2_community_creation.sql.
--
-- Scope is intentionally limited to code rotation, pending requests and the
-- requester's own status. Approval/rejection, verification and resident
-- directory access remain deferred to later micro-phases.

create table if not exists public.community_join_codes (
  community_id uuid primary key references public.communities(id) on delete cascade,
  code_digest text not null unique,
  rotated_by_user_id uuid not null,
  created_at timestamptz not null default now(),
  rotated_at timestamptz not null default now(),
  constraint community_join_codes_digest_check
    check (code_digest ~ '^[0-9a-f]{64}$'),
  constraint community_join_codes_timestamp_order_check
    check (rotated_at >= created_at)
);

create table if not exists public.community_membership_claims (
  community_id uuid not null,
  user_id uuid not null,
  building_label text not null,
  unit_label text not null,
  resident_relationship text,
  submitted_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (community_id, user_id),
  foreign key (community_id, user_id)
    references public.community_memberships(community_id, user_id)
    on delete cascade,
  constraint community_membership_claims_building_check
    check (char_length(btrim(building_label)) between 1 and 80),
  constraint community_membership_claims_unit_check
    check (char_length(btrim(unit_label)) between 1 and 40),
  constraint community_membership_claims_relationship_check
    check (
      resident_relationship is null
      or resident_relationship in ('owner', 'tenant', 'family_member', 'other')
    ),
  constraint community_membership_claims_timestamp_order_check
    check (updated_at >= submitted_at)
);

create index if not exists community_membership_claims_user_updated_idx
  on public.community_membership_claims (user_id, updated_at desc, community_id);

alter table public.community_join_codes enable row level security;
alter table public.community_membership_claims enable row level security;

-- Both tables are server-only. Join-code digests are capabilities, while unit
-- claims are private workflow data. Narrow RPC projections are the only client
-- interface; even an approved member cannot directly enumerate either table.
revoke all on table public.community_join_codes from public, anon, authenticated;
revoke all on table public.community_membership_claims from public, anon, authenticated;

create or replace function public.rotate_my_community_join_code(
  target_community_id uuid
)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor_user_id uuid := (select auth.uid());
  request_time timestamptz := clock_timestamp();
  compact_uuid text;
  raw_code text;
  code_hash text;
begin
  if actor_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;
  if target_community_id is null then
    raise exception using errcode = '22023', message = 'A community is required.';
  end if;
  if not pulsechat_private.is_community_admin(target_community_id) then
    raise exception using errcode = '42501', message = 'Community administrator access required.';
  end if;
  if not exists (
    select 1 from public.communities community
    where community.id = target_community_id and community.status = 'active'
  ) then
    raise exception using errcode = 'P0001', message = 'Community is unavailable.';
  end if;

  perform pulsechat_private.enforce_rate_limit(
    actor_user_id, 'community_code_rotate_minute', 3, 60
  );
  perform pulsechat_private.enforce_rate_limit(
    actor_user_id, 'community_code_rotate_day', 20, 86400
  );

  compact_uuid := replace(gen_random_uuid()::text, '-', '');
  -- Avoid the UUID version/variant positions, preserving 64 random bits while
  -- keeping the resident-facing code short enough to type from a notice.
  raw_code := upper(substr(compact_uuid, 1, 12) || substr(compact_uuid, 18, 4));
  code_hash := encode(sha256(convert_to(raw_code, 'UTF8')), 'hex');

  insert into public.community_join_codes (
    community_id,
    code_digest,
    rotated_by_user_id,
    created_at,
    rotated_at
  ) values (
    target_community_id,
    code_hash,
    actor_user_id,
    request_time,
    request_time
  )
  on conflict (community_id) do update
  set code_digest = excluded.code_digest,
      rotated_by_user_id = excluded.rotated_by_user_id,
      rotated_at = excluded.rotated_at;

  -- Plaintext is returned once and is never stored in a table.
  return substr(raw_code, 1, 4) || '-' || substr(raw_code, 5, 4)
    || '-' || substr(raw_code, 9, 4) || '-' || substr(raw_code, 13, 4);
end;
$$;

create or replace function public.request_community_membership(
  join_code text,
  building_label text,
  unit_label text,
  resident_relationship text default null
)
returns table (
  community_id uuid,
  community_name text,
  request_status text,
  result_code text
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor_user_id uuid := (select auth.uid());
  normalized_code text := regexp_replace(upper(coalesce(join_code, '')), '[^A-Z0-9]', '', 'g');
  normalized_building text := btrim(coalesce(building_label, ''));
  normalized_unit text := btrim(coalesce(unit_label, ''));
  normalized_relationship text := nullif(lower(btrim(coalesce(resident_relationship, ''))), '');
  code_hash text;
  matched_community_id uuid;
  matched_community_name text;
  existing_status text;
  pending_count integer;
  request_time timestamptz := clock_timestamp();
begin
  if actor_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;
  if char_length(normalized_building) not between 1 and 80 then
    raise exception using errcode = '22023',
      message = 'Building or block must contain 1 to 80 characters.';
  end if;
  if char_length(normalized_unit) not between 1 and 40 then
    raise exception using errcode = '22023',
      message = 'Unit label must contain 1 to 40 characters.';
  end if;
  if normalized_relationship is not null
     and normalized_relationship not in ('owner', 'tenant', 'family_member', 'other') then
    raise exception using errcode = '22023', message = 'Resident relationship is invalid.';
  end if;

  perform pulsechat_private.enforce_rate_limit(
    actor_user_id, 'community_join_request_minute', 5, 60
  );
  perform pulsechat_private.enforce_rate_limit(
    actor_user_id, 'community_join_request_day', 30, 86400
  );

  -- Invalid codes return a generic committed result instead of raising. This
  -- makes failed attempts count toward the fixed-window limiter and reveals no
  -- community existence information.
  if char_length(normalized_code) <> 16 then
    return query select null::uuid, null::text, null::text, 'invalid_code'::text;
    return;
  end if;

  code_hash := encode(sha256(convert_to(normalized_code, 'UTF8')), 'hex');
  select community.id, community.name
    into matched_community_id, matched_community_name
  from public.community_join_codes join_code_record
  join public.communities community on community.id = join_code_record.community_id
  where join_code_record.code_digest = code_hash
    and community.status = 'active'
  limit 1;

  if matched_community_id is null then
    return query select null::uuid, null::text, null::text, 'invalid_code'::text;
    return;
  end if;

  select membership.status
    into existing_status
  from public.community_memberships membership
  where membership.community_id = matched_community_id
    and membership.user_id = actor_user_id;

  if existing_status = 'approved' then
    return query select matched_community_id, matched_community_name,
      existing_status, 'already_member'::text;
    return;
  end if;
  if existing_status = 'suspended' then
    return query select matched_community_id, matched_community_name,
      existing_status, 'membership_unavailable'::text;
    return;
  end if;

  if existing_status = 'pending' then
    insert into public.community_membership_claims (
      community_id, user_id, building_label, unit_label,
      resident_relationship, submitted_at, updated_at
    ) values (
      matched_community_id, actor_user_id, normalized_building, normalized_unit,
      normalized_relationship, request_time, request_time
    )
    on conflict on constraint community_membership_claims_pkey do update
    set building_label = excluded.building_label,
        unit_label = excluded.unit_label,
        resident_relationship = excluded.resident_relationship,
        updated_at = excluded.updated_at;

    return query select matched_community_id, matched_community_name,
      existing_status, 'already_pending'::text;
    return;
  end if;

  select count(*)::integer into pending_count
  from public.community_memberships membership
  where membership.user_id = actor_user_id
    and membership.status = 'pending';

  if pending_count >= 10 then
    return query select matched_community_id, matched_community_name,
      null::text, 'too_many_pending'::text;
    return;
  end if;

  if existing_status in ('rejected', 'left') then
    update public.community_memberships membership
    set role = 'member',
        status = 'pending',
        approved_at = null,
        status_changed_at = request_time,
        status_changed_by_user_id = actor_user_id
    where membership.community_id = matched_community_id
      and membership.user_id = actor_user_id;
  else
    insert into public.community_memberships (
      community_id, user_id, role, status, requested_at, approved_at,
      status_changed_at, status_changed_by_user_id, created_at, updated_at
    ) values (
      matched_community_id, actor_user_id, 'member', 'pending', request_time,
      null, request_time, actor_user_id, request_time, request_time
    );
  end if;

  insert into public.community_membership_claims (
    community_id, user_id, building_label, unit_label,
    resident_relationship, submitted_at, updated_at
  ) values (
    matched_community_id, actor_user_id, normalized_building, normalized_unit,
    normalized_relationship, request_time, request_time
  )
  on conflict on constraint community_membership_claims_pkey do update
  set building_label = excluded.building_label,
      unit_label = excluded.unit_label,
      resident_relationship = excluded.resident_relationship,
      submitted_at = excluded.submitted_at,
      updated_at = excluded.updated_at;

  return query select matched_community_id, matched_community_name,
    'pending'::text, 'submitted'::text;
end;
$$;

create or replace function public.list_my_community_requests(
  result_limit integer default 20
)
returns table (
  community_id uuid,
  community_name text,
  location_label text,
  request_status text,
  building_label text,
  unit_label text,
  resident_relationship text,
  requested_at timestamptz,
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
    raise exception using errcode = '22023',
      message = 'Community request limit must be between 1 and 50.';
  end if;

  return query
  select
    community.id,
    community.name,
    community.location_label,
    membership.status,
    claim.building_label,
    claim.unit_label,
    claim.resident_relationship,
    membership.requested_at,
    claim.updated_at
  from public.community_memberships membership
  join public.communities community on community.id = membership.community_id
  join public.community_membership_claims claim
    on claim.community_id = membership.community_id
   and claim.user_id = membership.user_id
  where membership.user_id = actor_user_id
    and membership.status in ('pending', 'rejected')
    and community.status = 'active'
  order by claim.updated_at desc, community.id
  limit result_limit;
end;
$$;

revoke all on function public.rotate_my_community_join_code(uuid)
  from public, anon, authenticated;
revoke all on function public.request_community_membership(text, text, text, text)
  from public, anon, authenticated;
revoke all on function public.list_my_community_requests(integer)
  from public, anon, authenticated;

grant execute on function public.rotate_my_community_join_code(uuid)
  to authenticated;
grant execute on function public.request_community_membership(text, text, text, text)
  to authenticated;
grant execute on function public.list_my_community_requests(integer)
  to authenticated;

comment on table public.community_join_codes is
  'Server-only SHA-256 join-code digests; plaintext codes are returned once and never persisted.';
comment on table public.community_membership_claims is
  'Private building/unit claims supplied by a requester for later administrator review.';
comment on function public.rotate_my_community_join_code(uuid) is
  'Lets an approved community administrator rotate and view a new join code once.';
comment on function public.request_community_membership(text, text, text, text) is
  'Creates or refreshes only the authenticated resident pending membership request.';
comment on function public.list_my_community_requests(integer) is
  'Returns only the authenticated requester pending/rejected community requests.';
