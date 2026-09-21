-- PulseChat Phase 31.2: administrator-controlled ordinary-member suspension.
-- Run AFTER 202609210042_phase31_1_community_documents.sql.
--
-- This phase deliberately changes only the existing membership lifecycle.
-- It does not delete membership records, change roles, store moderator notes,
-- add automatic expiry, or create the Phase 31.3 moderation-history ledger.

create or replace function public.list_community_member_access(
  target_community_id uuid,
  result_limit integer default 50
)
returns table (
  member_user_id uuid,
  display_name text,
  username text,
  avatar_path text,
  membership_status text,
  membership_version bigint,
  building_label text,
  unit_label text,
  is_verified boolean,
  status_changed_at timestamptz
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
      message = 'Member access limit must be between 1 and 50.';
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

  return query
  select
    membership.user_id,
    coalesce(nullif(btrim(profile.display_name), ''), 'PulseChat member'),
    profile.username,
    profile.avatar_path,
    membership.status,
    membership.version,
    claim.building_label,
    claim.unit_label,
    coalesce(verification.verification_status = 'verified', false),
    membership.status_changed_at
  from public.community_memberships membership
  left join public.profiles profile on profile.id = membership.user_id
  left join public.community_membership_claims claim
    on claim.community_id = membership.community_id
   and claim.user_id = membership.user_id
  left join public.community_member_verifications verification
    on verification.community_id = membership.community_id
   and verification.user_id = membership.user_id
  where membership.community_id = target_community_id
    and membership.role = 'member'
    and membership.status in ('approved', 'suspended')
  order by
    (membership.status = 'suspended') desc,
    lower(coalesce(profile.display_name, '')),
    membership.user_id
  limit result_limit;
end;
$$;

create or replace function public.set_community_member_suspension(
  target_community_id uuid,
  target_user_id uuid,
  expected_membership_version bigint,
  suspended boolean
)
returns table (
  member_user_id uuid,
  membership_status text,
  membership_version bigint,
  result_code text
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor_user_id uuid := (select auth.uid());
  target_membership_role text;
  target_membership_status text;
  target_membership_version bigint;
  desired_status text := case when suspended then 'suspended' else 'approved' end;
  decided_version bigint;
  request_time timestamptz := clock_timestamp();
begin
  if actor_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;
  if target_community_id is null or target_user_id is null then
    raise exception using errcode = '22023', message = 'A community and member are required.';
  end if;
  if expected_membership_version is null or expected_membership_version < 1 then
    raise exception using errcode = '22023', message = 'A valid membership version is required.';
  end if;
  if suspended is null then
    raise exception using errcode = '22023', message = 'A suspension decision is required.';
  end if;
  if target_user_id = actor_user_id then
    raise exception using errcode = '42501', message = 'Administrators cannot suspend themselves.';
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
    actor_user_id, 'community_member_suspend_minute', 20, 60
  );
  perform pulsechat_private.enforce_rate_limit(
    actor_user_id, 'community_member_suspend_day', 200, 86400
  );

  select membership.role, membership.status, membership.version
    into target_membership_role, target_membership_status, target_membership_version
  from public.community_memberships membership
  where membership.community_id = target_community_id
    and membership.user_id = target_user_id
  for update;

  if target_membership_role is distinct from 'member'
     or target_membership_status not in ('approved', 'suspended') then
    return query select target_user_id, target_membership_status, target_membership_version, 'unavailable'::text;
    return;
  end if;
  if target_membership_version <> expected_membership_version then
    return query select target_user_id, target_membership_status, target_membership_version, 'stale'::text;
    return;
  end if;
  if target_membership_status = desired_status then
    return query select target_user_id, target_membership_status, target_membership_version, 'unchanged'::text;
    return;
  end if;

  update public.community_memberships membership
  set status = desired_status,
      status_changed_at = request_time,
      status_changed_by_user_id = actor_user_id
  where membership.community_id = target_community_id
    and membership.user_id = target_user_id
  returning membership.version into decided_version;

  perform pulsechat_private.safe_community_membership_event(
    target_user_id,
    target_community_id,
    desired_status,
    decided_version
  );

  return query select target_user_id, desired_status, decided_version, 'updated'::text;
end;
$$;

revoke all on function public.list_community_member_access(uuid, integer)
  from public, anon, authenticated;
revoke all on function public.set_community_member_suspension(uuid, uuid, bigint, boolean)
  from public, anon, authenticated;

grant execute on function public.list_community_member_access(uuid, integer)
  to authenticated;
grant execute on function public.set_community_member_suspension(uuid, uuid, bigint, boolean)
  to authenticated;

comment on function public.list_community_member_access(uuid, integer) is
  'Returns only approved/suspended ordinary members to an approved owner/admin in the same active community.';
comment on function public.set_community_member_suspension(uuid, uuid, bigint, boolean) is
  'Version-checks suspension/restoration of one ordinary member; owners, admins and self-targets are protected.';
