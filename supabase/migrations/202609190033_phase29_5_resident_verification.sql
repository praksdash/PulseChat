-- PulseChat Phase 29.5: community-confirmed resident/unit verification.
-- Run AFTER 202609190032_phase29_4_membership_approval.sql.
--
-- Verification means only that another approved owner/administrator checked the
-- resident's submitted building/unit claim against appropriate society records
-- or personal knowledge. It is not government-ID verification. This phase does
-- not store identity documents, notes, phone numbers, email addresses or a
-- resident directory visible to ordinary members.

create table if not exists public.community_member_verifications (
  community_id uuid not null,
  user_id uuid not null,
  verification_status text not null default 'unverified',
  verified_at timestamptz,
  verified_by_user_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version bigint not null default 1,
  primary key (community_id, user_id),
  foreign key (community_id, user_id)
    references public.community_membership_claims(community_id, user_id)
    on delete cascade,
  constraint community_member_verifications_status_check
    check (verification_status in ('unverified', 'verified')),
  constraint community_member_verifications_shape_check
    check (
      (verification_status = 'unverified' and verified_at is null and verified_by_user_id is null)
      or
      (verification_status = 'verified' and verified_at is not null and verified_by_user_id is not null)
    ),
  constraint community_member_verifications_timestamp_check
    check (updated_at >= created_at and (verified_at is null or verified_at <= updated_at)),
  constraint community_member_verifications_version_check check (version >= 1)
);

create index if not exists community_member_verifications_status_idx
  on public.community_member_verifications
  (community_id, verification_status, updated_at desc, user_id);

alter table public.community_member_verifications enable row level security;
revoke all on table public.community_member_verifications from public, anon, authenticated;

create or replace function pulsechat_private.validate_community_member_verification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.community_id is distinct from old.community_id
       or new.user_id is distinct from old.user_id
       or new.created_at is distinct from old.created_at then
      raise exception using errcode = '22023',
        message = 'Community verification identity is immutable.';
    end if;

    if new.verification_status is not distinct from old.verification_status then
      new.verified_at := old.verified_at;
      new.verified_by_user_id := old.verified_by_user_id;
    end if;
    new.version := old.version + 1;
    new.updated_at := clock_timestamp();
  else
    new.version := 1;
    new.updated_at := new.created_at;
  end if;

  if new.verification_status = 'verified' then
    if new.verified_at is null or new.verified_by_user_id is null then
      raise exception using errcode = '22023',
        message = 'Verified resident claims require administrator attribution.';
    end if;
    if not exists (
      select 1 from auth.users actor where actor.id = new.verified_by_user_id
    ) then
      raise exception using errcode = '23503',
        message = 'Community verification actor is unavailable.';
    end if;
  else
    new.verified_at := null;
    new.verified_by_user_id := null;
  end if;

  return new;
end;
$$;

drop trigger if exists validate_community_member_verification
  on public.community_member_verifications;
create trigger validate_community_member_verification
before insert or update on public.community_member_verifications
for each row execute function pulsechat_private.validate_community_member_verification();

-- Existing approved residents with a submitted claim begin unverified.
insert into public.community_member_verifications (community_id, user_id)
select membership.community_id, membership.user_id
from public.community_memberships membership
join public.community_membership_claims claim
  on claim.community_id = membership.community_id
 and claim.user_id = membership.user_id
where membership.status = 'approved'
on conflict (community_id, user_id) do nothing;

create or replace function pulsechat_private.sync_community_verification_lifecycle()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'approved' then
    insert into public.community_member_verifications (community_id, user_id)
    select new.community_id, new.user_id
    where exists (
      select 1 from public.community_membership_claims claim
      where claim.community_id = new.community_id and claim.user_id = new.user_id
    )
    on conflict (community_id, user_id) do nothing;
  elsif old.status = 'approved' and new.status <> 'approved' then
    update public.community_member_verifications verification
    set verification_status = 'unverified',
        verified_at = null,
        verified_by_user_id = null
    where verification.community_id = new.community_id
      and verification.user_id = new.user_id
      and verification.verification_status <> 'unverified';
  end if;
  return new;
end;
$$;

drop trigger if exists sync_community_verification_lifecycle
  on public.community_memberships;
create trigger sync_community_verification_lifecycle
after update of status on public.community_memberships
for each row execute function pulsechat_private.sync_community_verification_lifecycle();

create or replace function pulsechat_private.safe_community_verification_event(
  target_user_id uuid,
  target_community_id uuid,
  target_status text,
  target_version bigint
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  begin
    perform realtime.send(
      jsonb_build_object(
        'community_id', target_community_id,
        'status', target_status,
        'version', target_version
      ),
      'community_identity_verification_changed',
      'user:' || target_user_id::text,
      true
    );
  exception when others then
    -- Durable verification state remains authoritative when Realtime is down.
    null;
  end;
end;
$$;

create or replace function public.get_my_community_identity(
  target_community_id uuid
)
returns table (
  building_label text,
  unit_label text,
  resident_relationship text,
  is_verified boolean,
  verified_at timestamptz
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
    claim.building_label,
    claim.unit_label,
    claim.resident_relationship,
    coalesce(verification.verification_status = 'verified', false),
    verification.verified_at
  from public.community_memberships membership
  join public.communities community
    on community.id = membership.community_id and community.status = 'active'
  join public.community_membership_claims claim
    on claim.community_id = membership.community_id and claim.user_id = membership.user_id
  left join public.community_member_verifications verification
    on verification.community_id = membership.community_id and verification.user_id = membership.user_id
  where membership.community_id = target_community_id
    and membership.user_id = actor_user_id
    and membership.status = 'approved'
  limit 1;
end;
$$;

create or replace function public.list_community_member_verifications(
  target_community_id uuid,
  result_limit integer default 50
)
returns table (
  member_user_id uuid,
  display_name text,
  username text,
  avatar_path text,
  membership_role text,
  building_label text,
  unit_label text,
  resident_relationship text,
  is_verified boolean,
  verified_at timestamptz,
  verification_version bigint,
  is_self boolean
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
  if result_limit not between 1 and 50 then
    raise exception using errcode = '22023',
      message = 'Resident verification limit must be between 1 and 50.';
  end if;
  if not pulsechat_private.is_community_admin(target_community_id) then
    raise exception using errcode = '42501', message = 'Community administrator access required.';
  end if;

  return query
  select
    membership.user_id,
    coalesce(nullif(btrim(profile.display_name), ''), 'PulseChat member'),
    profile.username,
    profile.avatar_path,
    membership.role,
    claim.building_label,
    claim.unit_label,
    claim.resident_relationship,
    verification.verification_status = 'verified',
    verification.verified_at,
    verification.version,
    membership.user_id = actor_user_id
  from public.community_memberships membership
  join public.communities community
    on community.id = membership.community_id and community.status = 'active'
  join public.community_membership_claims claim
    on claim.community_id = membership.community_id and claim.user_id = membership.user_id
  join public.community_member_verifications verification
    on verification.community_id = membership.community_id and verification.user_id = membership.user_id
  left join public.profiles profile on profile.id = membership.user_id
  where membership.community_id = target_community_id
    and membership.status = 'approved'
  order by (verification.verification_status = 'verified'), lower(coalesce(profile.display_name, '')), membership.user_id
  limit result_limit;
end;
$$;

create or replace function public.set_community_member_verification(
  target_community_id uuid,
  target_user_id uuid,
  expected_verification_version bigint,
  verified boolean
)
returns table (
  member_user_id uuid,
  is_verified boolean,
  verification_version bigint,
  result_code text
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor_user_id uuid := (select auth.uid());
  current_status text;
  current_version bigint;
  target_membership_status text;
  decided_version bigint;
  request_time timestamptz := clock_timestamp();
begin
  if actor_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;
  if target_community_id is null or target_user_id is null then
    raise exception using errcode = '22023', message = 'A community and resident are required.';
  end if;
  if expected_verification_version is null or expected_verification_version < 1 then
    raise exception using errcode = '22023', message = 'A valid verification version is required.';
  end if;
  if verified is null then
    raise exception using errcode = '22023', message = 'A verification decision is required.';
  end if;
  if target_user_id = actor_user_id then
    raise exception using errcode = '42501', message = 'Administrators cannot verify their own resident claim.';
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
    actor_user_id, 'community_member_verify_minute', 30, 60
  );
  perform pulsechat_private.enforce_rate_limit(
    actor_user_id, 'community_member_verify_day', 500, 86400
  );

  select membership.status into target_membership_status
  from public.community_memberships membership
  where membership.community_id = target_community_id
    and membership.user_id = target_user_id
  for update;

  if target_membership_status is distinct from 'approved' then
    return query select target_user_id, null::boolean, null::bigint, 'unavailable'::text;
    return;
  end if;

  select verification.verification_status, verification.version
    into current_status, current_version
  from public.community_member_verifications verification
  where verification.community_id = target_community_id
    and verification.user_id = target_user_id
  for update;

  if current_status is null then
    return query select target_user_id, null::boolean, null::bigint, 'unavailable'::text;
    return;
  end if;
  if current_version <> expected_verification_version then
    return query select target_user_id, current_status = 'verified', current_version, 'stale'::text;
    return;
  end if;
  if (current_status = 'verified') = verified then
    return query select target_user_id, verified, current_version, 'unchanged'::text;
    return;
  end if;

  update public.community_member_verifications verification
  set verification_status = case when verified then 'verified' else 'unverified' end,
      verified_at = case when verified then request_time else null end,
      verified_by_user_id = case when verified then actor_user_id else null end
  where verification.community_id = target_community_id
    and verification.user_id = target_user_id
  returning verification.version into decided_version;

  perform pulsechat_private.safe_community_verification_event(
    target_user_id,
    target_community_id,
    case when verified then 'verified' else 'unverified' end,
    decided_version
  );

  return query select target_user_id, verified, decided_version, 'updated'::text;
end;
$$;

revoke all on function pulsechat_private.validate_community_member_verification()
  from public, anon, authenticated;
revoke all on function pulsechat_private.sync_community_verification_lifecycle()
  from public, anon, authenticated;
revoke all on function pulsechat_private.safe_community_verification_event(uuid, uuid, text, bigint)
  from public, anon, authenticated;
revoke all on function public.get_my_community_identity(uuid)
  from public, anon, authenticated;
revoke all on function public.list_community_member_verifications(uuid, integer)
  from public, anon, authenticated;
revoke all on function public.set_community_member_verification(uuid, uuid, bigint, boolean)
  from public, anon, authenticated;

grant execute on function public.get_my_community_identity(uuid) to authenticated;
grant execute on function public.list_community_member_verifications(uuid, integer) to authenticated;
grant execute on function public.set_community_member_verification(uuid, uuid, bigint, boolean) to authenticated;

comment on table public.community_member_verifications is
  'Community-scoped confirmation metadata only; no identity documents, contact data or review notes.';
comment on function public.get_my_community_identity(uuid) is
  'Returns only the authenticated approved member own unit claim and community verification state.';
comment on function public.list_community_member_verifications(uuid, integer) is
  'Returns a bounded verification queue only to an approved administrator of the same community.';
comment on function public.set_community_member_verification(uuid, uuid, bigint, boolean) is
  'Version-checks one administrator verification decision and rejects self-verification.';
