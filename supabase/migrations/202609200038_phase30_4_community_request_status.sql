-- PulseChat Phase 30.4: version-safe status tracking for private community requests.
-- Run AFTER 202609200037_phase30_3_community_service_requests.sql.
--
-- This phase adds only a monotonic current status. Comments, notes, assignment,
-- attachments, reopening, deletion, push alerts and public visibility remain out of scope.

alter table public.community_service_requests
  add column if not exists status text not null default 'submitted',
  add column if not exists status_version integer not null default 1,
  add column if not exists status_changed_at timestamptz not null default now(),
  add column if not exists status_changed_by_user_id uuid references auth.users(id) on delete set null;

update public.community_service_requests
set status_changed_at = created_at
where status = 'submitted' and status_version = 1 and status_changed_at <> created_at;

alter table public.community_service_requests
  drop constraint if exists community_service_requests_status_check,
  drop constraint if exists community_service_requests_status_version_check,
  drop constraint if exists community_service_requests_status_time_check;

alter table public.community_service_requests
  add constraint community_service_requests_status_check
    check (status in ('submitted', 'acknowledged', 'in_progress', 'resolved')),
  add constraint community_service_requests_status_version_check
    check (status_version >= 1),
  add constraint community_service_requests_status_time_check
    check (status_changed_at >= created_at);

create or replace function pulsechat_private.validate_community_service_request_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'submitted' or new.status_version <> 1 then
      raise exception using errcode = '22023',
        message = 'New community requests must start submitted at version 1.';
    end if;
    new.status_changed_at := new.created_at;
    return new;
  end if;

  if new.community_id is distinct from old.community_id
     or new.submitted_by_user_id is distinct from old.submitted_by_user_id
     or new.request_kind is distinct from old.request_kind
     or new.category is distinct from old.category
     or new.title is distinct from old.title
     or new.details is distinct from old.details
     or new.created_at is distinct from old.created_at then
    raise exception using errcode = '22023',
      message = 'Community request content is immutable.';
  end if;

  if new.status = old.status then
    if new.status_version is distinct from old.status_version
       or new.status_changed_at is distinct from old.status_changed_at
       or new.status_changed_by_user_id is distinct from old.status_changed_by_user_id then
      raise exception using errcode = '22023',
        message = 'Community request status metadata cannot change without a transition.';
    end if;
    return new;
  end if;

  if not (
    (old.status = 'submitted' and new.status in ('acknowledged', 'in_progress', 'resolved'))
    or (old.status = 'acknowledged' and new.status in ('in_progress', 'resolved'))
    or (old.status = 'in_progress' and new.status = 'resolved')
  ) then
    raise exception using errcode = '22023', message = 'Invalid community request status transition.';
  end if;
  if new.status_version <> old.status_version + 1 then
    raise exception using errcode = '22023', message = 'Community request status version must advance once.';
  end if;
  if new.status_changed_at <= old.status_changed_at then
    raise exception using errcode = '22023', message = 'Community request status requires a fresh timestamp.';
  end if;
  if new.status_changed_by_user_id is null then
    raise exception using errcode = '22023', message = 'Community request status requires an administrator.';
  end if;
  return new;
end;
$$;

drop trigger if exists validate_community_service_request_status
  on public.community_service_requests;
create trigger validate_community_service_request_status
before insert or update on public.community_service_requests
for each row execute function pulsechat_private.validate_community_service_request_status();

create or replace function pulsechat_private.safe_community_service_request_status_event(
  target_user_id uuid,
  target_community_id uuid,
  target_request_id uuid,
  target_status text,
  target_status_version integer,
  target_changed_at timestamptz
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
        'request_id', target_request_id,
        'status', target_status,
        'status_version', target_status_version,
        'changed_at', target_changed_at
      ),
      'community_service_request_status_changed',
      'user:' || target_user_id::text,
      true
    );
  exception when others then
    -- Durable request status remains authoritative when Realtime is down.
    null;
  end;
end;
$$;

create or replace function public.set_community_service_request_status(
  target_community_id uuid,
  target_request_id uuid,
  expected_status_version integer,
  requested_status text
)
returns table (
  request_id uuid,
  status text,
  status_version integer,
  status_changed_at timestamptz,
  result_code text
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor_user_id uuid := (select auth.uid());
  normalized_status text := lower(btrim(coalesce(requested_status, '')));
  current_request public.community_service_requests%rowtype;
  recipient record;
begin
  if actor_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;
  if target_community_id is null or target_request_id is null then
    raise exception using errcode = '22023', message = 'A community and request are required.';
  end if;
  if expected_status_version is null or expected_status_version < 1 then
    raise exception using errcode = '22023', message = 'A valid expected status version is required.';
  end if;
  if normalized_status not in ('acknowledged', 'in_progress', 'resolved') then
    raise exception using errcode = '22023',
      message = 'Requested status must be acknowledged, in_progress or resolved.';
  end if;
  if not pulsechat_private.is_community_admin(target_community_id) then
    raise exception using errcode = '42501', message = 'Community administrator access required.';
  end if;

  perform pulsechat_private.enforce_rate_limit(
    actor_user_id, 'community_request_status_minute', 30, 60
  );
  perform pulsechat_private.enforce_rate_limit(
    actor_user_id, 'community_request_status_day', 300, 86400
  );

  select service_request.* into current_request
  from public.community_service_requests service_request
  where service_request.id = target_request_id
    and service_request.community_id = target_community_id
  for update;

  if not found then
    return query select target_request_id, null::text, null::integer, null::timestamptz, 'unavailable'::text;
    return;
  end if;
  if current_request.status_version <> expected_status_version then
    return query select current_request.id, current_request.status,
      current_request.status_version, current_request.status_changed_at, 'stale'::text;
    return;
  end if;
  if current_request.status = normalized_status then
    return query select current_request.id, current_request.status,
      current_request.status_version, current_request.status_changed_at, 'unchanged'::text;
    return;
  end if;

  update public.community_service_requests service_request
  set status = normalized_status,
      status_version = service_request.status_version + 1,
      status_changed_at = greatest(clock_timestamp(), service_request.status_changed_at + interval '1 microsecond'),
      status_changed_by_user_id = actor_user_id
  where service_request.id = current_request.id
  returning service_request.* into current_request;

  for recipient in
    select distinct membership.user_id
    from public.community_memberships membership
    where membership.community_id = target_community_id
      and membership.status = 'approved'
      and (
        membership.user_id = current_request.submitted_by_user_id
        or membership.role in ('owner', 'admin')
      )
  loop
    perform pulsechat_private.safe_community_service_request_status_event(
      recipient.user_id,
      target_community_id,
      current_request.id,
      current_request.status,
      current_request.status_version,
      current_request.status_changed_at
    );
  end loop;

  return query select current_request.id, current_request.status,
    current_request.status_version, current_request.status_changed_at, 'updated'::text;
end;
$$;

drop function public.list_community_service_requests(uuid, timestamptz, uuid, integer);
create function public.list_community_service_requests(
  target_community_id uuid,
  before_created_at timestamptz default null,
  before_request_id uuid default null,
  result_limit integer default 30
)
returns table (
  request_id uuid,
  request_kind text,
  category text,
  title text,
  details text,
  submitted_by_user_id uuid,
  submitter_display_name text,
  submitter_avatar_path text,
  is_mine boolean,
  status text,
  status_version integer,
  status_changed_at timestamptz,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor_user_id uuid := (select auth.uid());
  actor_is_admin boolean;
begin
  if actor_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;
  if target_community_id is null then
    raise exception using errcode = '22023', message = 'A community is required.';
  end if;
  if result_limit not between 1 and 50 then
    raise exception using errcode = '22023',
      message = 'Community request limit must be between 1 and 50.';
  end if;
  if (before_created_at is null) <> (before_request_id is null) then
    raise exception using errcode = '22023',
      message = 'Community request pagination requires a complete cursor.';
  end if;
  if not pulsechat_private.is_approved_community_member(target_community_id) then
    raise exception using errcode = '42501', message = 'Approved community membership required.';
  end if;
  if not exists (
    select 1 from public.communities community
    where community.id = target_community_id and community.status = 'active'
  ) then
    raise exception using errcode = 'P0001', message = 'Community is unavailable.';
  end if;

  actor_is_admin := pulsechat_private.is_community_admin(target_community_id);

  return query
  select
    service_request.id,
    service_request.request_kind,
    service_request.category,
    service_request.title,
    service_request.details,
    service_request.submitted_by_user_id,
    coalesce(nullif(btrim(profile.display_name), ''), 'Former community member'),
    profile.avatar_path,
    service_request.submitted_by_user_id = actor_user_id,
    service_request.status,
    service_request.status_version,
    service_request.status_changed_at,
    service_request.created_at
  from public.community_service_requests service_request
  left join public.profiles profile on profile.id = service_request.submitted_by_user_id
  where service_request.community_id = target_community_id
    and (actor_is_admin or service_request.submitted_by_user_id = actor_user_id)
    and (
      before_created_at is null
      or (service_request.created_at, service_request.id)
        < (before_created_at, before_request_id)
    )
  order by service_request.created_at desc, service_request.id desc
  limit result_limit;
end;
$$;

revoke all on function pulsechat_private.validate_community_service_request_status()
  from public, anon, authenticated;
revoke all on function pulsechat_private.safe_community_service_request_status_event(uuid, uuid, uuid, text, integer, timestamptz)
  from public, anon, authenticated;
revoke all on function public.set_community_service_request_status(uuid, uuid, integer, text)
  from public, anon, authenticated;
revoke all on function public.list_community_service_requests(uuid, timestamptz, uuid, integer)
  from public, anon, authenticated;

grant execute on function public.set_community_service_request_status(uuid, uuid, integer, text)
  to authenticated;
grant execute on function public.list_community_service_requests(uuid, timestamptz, uuid, integer)
  to authenticated;

comment on function public.set_community_service_request_status(uuid, uuid, integer, text) is
  'Advances a private request status using administrator authorization, row locking and optimistic concurrency.';
