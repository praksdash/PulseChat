-- PulseChat Phase 29.1: apartment-community data foundation and RLS.
-- Run AFTER 202609120028_phase27_11_call_security.sql.
--
-- This migration creates durable community and membership metadata only. It
-- intentionally does NOT add community creation, invitations/codes,
-- membership-request mutations, approval mutations, unit verification,
-- announcements, resident requests, documents, notifications, or UI.

-- -----------------------------------------------------------------------------
-- Community containers
-- -----------------------------------------------------------------------------

create table if not exists public.communities (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  location_label text,
  avatar_path text,
  status text not null default 'active',
  created_by_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint communities_name_length_check
    check (char_length(btrim(name)) between 2 and 100),
  constraint communities_description_length_check
    check (description is null or char_length(btrim(description)) between 1 and 500),
  constraint communities_location_length_check
    check (location_label is null or char_length(btrim(location_label)) between 1 and 160),
  constraint communities_avatar_path_length_check
    check (avatar_path is null or char_length(avatar_path) between 1 and 512),
  constraint communities_status_check
    check (status in ('active', 'archived')),
  constraint communities_timestamp_order_check
    check (updated_at >= created_at)
);

create index if not exists communities_status_updated_idx
  on public.communities (status, updated_at desc, id);

-- -----------------------------------------------------------------------------
-- Community membership state
-- -----------------------------------------------------------------------------
--
-- status_changed_by_user_id is an opaque audit identifier rather than a
-- foreign key. The trigger proves the actor exists when a state/role change is
-- written, while retaining attribution if that actor later deletes an account.
-- Detailed append-only moderation history belongs to Phase 31.3.

create table if not exists public.community_memberships (
  community_id uuid not null references public.communities(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member',
  status text not null default 'pending',
  requested_at timestamptz not null default now(),
  approved_at timestamptz,
  status_changed_at timestamptz not null default now(),
  status_changed_by_user_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version bigint not null default 1,
  primary key (community_id, user_id),
  constraint community_memberships_role_check
    check (role in ('member', 'admin', 'owner')),
  constraint community_memberships_status_check
    check (status in ('pending', 'approved', 'rejected', 'suspended', 'left')),
  constraint community_memberships_status_shape_check
    check (
      (status in ('pending', 'rejected') and role = 'member' and approved_at is null)
      or
      (status in ('approved', 'suspended', 'left') and approved_at is not null)
    ),
  constraint community_memberships_timestamp_order_check
    check (
      requested_at >= created_at
      and status_changed_at >= requested_at
      and updated_at >= created_at
      and (
        approved_at is null
        or (approved_at >= requested_at and approved_at <= status_changed_at)
      )
    ),
  constraint community_memberships_version_check
    check (version >= 1)
);

-- These explicit alterations also repair the defaults when this migration is
-- safely rerun after an earlier Phase 29.1 draft. A timestamptz default must
-- retain the instant returned by now(); converting it to a timezone-free
-- timestamp first can shift the instant in non-UTC database sessions.
alter table public.communities
  alter column created_at set default now(),
  alter column updated_at set default now();

alter table public.community_memberships
  alter column requested_at set default now(),
  alter column status_changed_at set default now(),
  alter column created_at set default now(),
  alter column updated_at set default now();

create index if not exists community_memberships_user_status_idx
  on public.community_memberships (user_id, status, community_id);

create index if not exists community_memberships_community_status_role_idx
  on public.community_memberships (community_id, status, role, user_id);

create index if not exists community_memberships_pending_requested_idx
  on public.community_memberships (community_id, requested_at, user_id)
  where status = 'pending';

-- -----------------------------------------------------------------------------
-- Structural validation
-- -----------------------------------------------------------------------------

create or replace function pulsechat_private.validate_community_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  transition_allowed boolean := true;
begin
  if tg_op = 'UPDATE' then
    if new.community_id is distinct from old.community_id
       or new.user_id is distinct from old.user_id
       or new.requested_at is distinct from old.requested_at
       or new.created_at is distinct from old.created_at then
      raise exception using errcode = '22023',
        message = 'Community membership identity is immutable.';
    end if;

    if new.status is distinct from old.status then
      transition_allowed := case old.status
        when 'pending' then new.status in ('approved', 'rejected')
        when 'approved' then new.status in ('suspended', 'left')
        when 'suspended' then new.status in ('approved', 'left')
        when 'rejected' then new.status = 'pending'
        when 'left' then new.status = 'pending'
        else false
      end;

      if not transition_allowed then
        raise exception using errcode = '22023',
          message = 'Invalid community membership transition.';
      end if;
    end if;

    if new.status is distinct from old.status
       or new.role is distinct from old.role then
      if new.status_changed_at <= old.status_changed_at then
        raise exception using errcode = '22023',
          message = 'Community membership changes require a fresh timestamp.';
      end if;
      if new.status_changed_by_user_id is null then
        raise exception using errcode = '22023',
          message = 'Community membership changes require an actor.';
      end if;
    else
      new.status_changed_at := old.status_changed_at;
      new.status_changed_by_user_id := old.status_changed_by_user_id;
    end if;

    new.version := old.version + 1;
    new.updated_at := clock_timestamp();
  else
    new.version := 1;
    new.updated_at := new.created_at;
  end if;

  if not exists (
    select 1
    from auth.users actor
    where actor.id = new.status_changed_by_user_id
  ) then
    raise exception using errcode = '23503',
      message = 'Community membership actor is unavailable.';
  end if;

  return new;
end;
$$;

drop trigger if exists validate_community_membership
  on public.community_memberships;
create trigger validate_community_membership
before insert or update on public.community_memberships
for each row execute function pulsechat_private.validate_community_membership();

create or replace function pulsechat_private.set_community_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

drop trigger if exists set_communities_updated_at on public.communities;
create trigger set_communities_updated_at
before update on public.communities
for each row execute function pulsechat_private.set_community_updated_at();

-- -----------------------------------------------------------------------------
-- Auth-bound authorization helpers
-- -----------------------------------------------------------------------------

create or replace function pulsechat_private.is_approved_community_member(
  target_community_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.community_memberships membership
    where membership.community_id = target_community_id
      and membership.user_id = (select auth.uid())
      and membership.status = 'approved'
  );
$$;

create or replace function pulsechat_private.is_community_admin(
  target_community_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.community_memberships membership
    where membership.community_id = target_community_id
      and membership.user_id = (select auth.uid())
      and membership.status = 'approved'
      and membership.role in ('admin', 'owner')
  );
$$;

-- -----------------------------------------------------------------------------
-- Row Level Security and least-privilege grants
-- -----------------------------------------------------------------------------

alter table public.communities enable row level security;
alter table public.community_memberships enable row level security;

drop policy if exists "communities_select_approved_member"
  on public.communities;
create policy "communities_select_approved_member"
on public.communities
for select
to authenticated
using (pulsechat_private.is_approved_community_member(id));

-- Direct membership-table reads intentionally expose only the caller's row.
-- The Phase 29.5 verified directory must use a narrow projection rather than
-- granting peer access to workflow/audit metadata.
drop policy if exists "community_memberships_select_own"
  on public.community_memberships;
create policy "community_memberships_select_own"
on public.community_memberships
for select
to authenticated
using (user_id = (select auth.uid()));

revoke all on table public.communities from public, anon, authenticated;
revoke all on table public.community_memberships from public, anon, authenticated;

grant select on table public.communities to authenticated;
grant select on table public.community_memberships to authenticated;

-- There is deliberately no authenticated INSERT, UPDATE, or DELETE privilege
-- and no write policy. Phase 29.2–29.4 must use narrow auth-bound RPCs.
revoke all on function pulsechat_private.validate_community_membership()
  from public, anon, authenticated;
revoke all on function pulsechat_private.set_community_updated_at()
  from public, anon, authenticated;
revoke all on function pulsechat_private.is_approved_community_member(uuid)
  from public, anon, authenticated;
revoke all on function pulsechat_private.is_community_admin(uuid)
  from public, anon, authenticated;

grant usage on schema pulsechat_private to authenticated;
grant execute on function pulsechat_private.is_approved_community_member(uuid)
  to authenticated;
grant execute on function pulsechat_private.is_community_admin(uuid)
  to authenticated;

comment on table public.communities is
  'PulseChat apartment/housing-society containers; readable only by approved members.';
comment on table public.community_memberships is
  'Community-scoped role and lifecycle metadata; direct clients can read only their own row.';
comment on column public.community_memberships.status_changed_by_user_id is
  'Opaque actor UUID retained for attribution; existence is validated when state or role changes.';
comment on column public.community_memberships.version is
  'Monotonic server-controlled version for later membership workflow reconciliation.';
