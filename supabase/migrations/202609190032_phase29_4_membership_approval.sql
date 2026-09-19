-- PulseChat Phase 29.4: administrator membership-request review and decision.
-- Run AFTER 202609190031_phase29_3_membership_requests.sql.
--
-- Scope is intentionally limited to a private pending queue plus approve/reject
-- decisions. Verified identity, member directory, role promotion, suspension,
-- removal and moderation history remain deferred to later micro-phases.

create or replace function pulsechat_private.safe_community_membership_event(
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
      'community_membership_changed',
      'user:' || target_user_id::text,
      true
    );
  exception when others then
    -- The durable decision must succeed even when Realtime is unavailable.
    null;
  end;
end;
$$;

create or replace function public.list_pending_community_membership_requests(
  target_community_id uuid,
  result_limit integer default 50
)
returns table (
  requester_user_id uuid,
  display_name text,
  username text,
  avatar_path text,
  building_label text,
  unit_label text,
  resident_relationship text,
  requested_at timestamptz,
  request_updated_at timestamptz,
  membership_version bigint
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
      message = 'Pending request limit must be between 1 and 50.';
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
    claim.building_label,
    claim.unit_label,
    claim.resident_relationship,
    membership.requested_at,
    claim.updated_at,
    membership.version
  from public.community_memberships membership
  join public.communities community
    on community.id = membership.community_id
   and community.status = 'active'
  join public.community_membership_claims claim
    on claim.community_id = membership.community_id
   and claim.user_id = membership.user_id
  left join public.profiles profile on profile.id = membership.user_id
  where membership.community_id = target_community_id
    and membership.status = 'pending'
  order by membership.requested_at, membership.user_id
  limit result_limit;
end;
$$;

create or replace function public.decide_community_membership_request(
  target_community_id uuid,
  target_user_id uuid,
  expected_membership_version bigint,
  decision text
)
returns table (
  requester_user_id uuid,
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
  normalized_decision text := lower(btrim(coalesce(decision, '')));
  current_status text;
  current_version bigint;
  decided_status text;
  decided_version bigint;
  request_time timestamptz := clock_timestamp();
begin
  if actor_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;
  if target_community_id is null or target_user_id is null then
    raise exception using errcode = '22023', message = 'A community and requester are required.';
  end if;
  if expected_membership_version is null or expected_membership_version < 1 then
    raise exception using errcode = '22023', message = 'A valid membership version is required.';
  end if;
  if normalized_decision not in ('approve', 'reject') then
    raise exception using errcode = '22023', message = 'Decision must be approve or reject.';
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
    actor_user_id, 'community_membership_decision_minute', 30, 60
  );
  perform pulsechat_private.enforce_rate_limit(
    actor_user_id, 'community_membership_decision_day', 500, 86400
  );

  select membership.status, membership.version
    into current_status, current_version
  from public.community_memberships membership
  where membership.community_id = target_community_id
    and membership.user_id = target_user_id
  for update;

  if current_status is null then
    return query select target_user_id, null::text, null::bigint, 'unavailable'::text;
    return;
  end if;

  if current_status <> 'pending' or current_version <> expected_membership_version then
    return query select target_user_id, current_status, current_version, 'stale'::text;
    return;
  end if;

  decided_status := case normalized_decision
    when 'approve' then 'approved'
    else 'rejected'
  end;

  update public.community_memberships membership
  set role = 'member',
      status = decided_status,
      approved_at = case when decided_status = 'approved' then request_time else null end,
      status_changed_at = request_time,
      status_changed_by_user_id = actor_user_id
  where membership.community_id = target_community_id
    and membership.user_id = target_user_id
  returning membership.version into decided_version;

  perform pulsechat_private.safe_community_membership_event(
    target_user_id,
    target_community_id,
    decided_status,
    decided_version
  );

  return query select target_user_id, decided_status, decided_version, 'decided'::text;
end;
$$;

revoke all on function pulsechat_private.safe_community_membership_event(uuid, uuid, text, bigint)
  from public, anon, authenticated;
revoke all on function public.list_pending_community_membership_requests(uuid, integer)
  from public, anon, authenticated;
revoke all on function public.decide_community_membership_request(uuid, uuid, bigint, text)
  from public, anon, authenticated;

grant execute on function public.list_pending_community_membership_requests(uuid, integer)
  to authenticated;
grant execute on function public.decide_community_membership_request(uuid, uuid, bigint, text)
  to authenticated;

comment on function pulsechat_private.safe_community_membership_event(uuid, uuid, text, bigint) is
  'Best-effort private user-topic signal containing no applicant claim or contact data.';
comment on function public.list_pending_community_membership_requests(uuid, integer) is
  'Returns a bounded pending-request queue only to approved administrators of that community.';
comment on function public.decide_community_membership_request(uuid, uuid, bigint, text) is
  'Version-checks and applies one approve/reject decision by an approved community administrator.';
