-- PulseChat Phase 30.3: private structured community complaints and requests.
-- Run AFTER 202609200036_phase30_2_pinned_community_notices.sql.
--
-- Residents can submit and read their own items. Approved owners/admins can
-- read the community inbox. Status changes, comments, assignments, attachments
-- and public visibility are deliberately deferred to later phases.

create table if not exists public.community_service_requests (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities(id) on delete cascade,
  submitted_by_user_id uuid references auth.users(id) on delete set null,
  request_kind text not null,
  category text not null,
  title text not null,
  details text not null,
  created_at timestamptz not null default now(),
  constraint community_service_requests_kind_check
    check (request_kind in ('complaint', 'service_request')),
  constraint community_service_requests_category_check
    check (category in ('maintenance', 'security', 'cleanliness', 'noise', 'facilities', 'other')),
  constraint community_service_requests_title_check
    check (char_length(title) between 2 and 120 and title = btrim(title)),
  constraint community_service_requests_details_check
    check (char_length(details) between 1 and 2000 and details = btrim(details))
);

create index if not exists community_service_requests_inbox_idx
  on public.community_service_requests (community_id, created_at desc, id desc);
create index if not exists community_service_requests_submitter_idx
  on public.community_service_requests
  (community_id, submitted_by_user_id, created_at desc, id desc);

alter table public.community_service_requests enable row level security;
revoke all on table public.community_service_requests from public, anon, authenticated;

create or replace function pulsechat_private.safe_community_service_request_event(
  target_user_id uuid,
  target_community_id uuid,
  target_request_id uuid,
  target_created_at timestamptz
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
        'created_at', target_created_at
      ),
      'community_service_request_created',
      'user:' || target_user_id::text,
      true
    );
  exception when others then
    -- Durable request state remains authoritative when Realtime is down.
    null;
  end;
end;
$$;

create or replace function public.submit_community_service_request(
  target_community_id uuid,
  request_kind text,
  request_category text,
  request_title text,
  request_details text
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor_user_id uuid := (select auth.uid());
  normalized_kind text := lower(btrim(coalesce(request_kind, '')));
  normalized_category text := lower(btrim(coalesce(request_category, '')));
  normalized_title text := btrim(coalesce(request_title, ''));
  normalized_details text := btrim(coalesce(request_details, ''));
  created_request_id uuid;
  request_created_at timestamptz;
  recipient record;
begin
  if actor_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;
  if target_community_id is null then
    raise exception using errcode = '22023', message = 'A community is required.';
  end if;
  if normalized_kind not in ('complaint', 'service_request') then
    raise exception using errcode = '22023',
      message = 'Request kind must be complaint or service_request.';
  end if;
  if normalized_category not in (
    'maintenance', 'security', 'cleanliness', 'noise', 'facilities', 'other'
  ) then
    raise exception using errcode = '22023', message = 'Request category is invalid.';
  end if;
  if char_length(normalized_title) not between 2 and 120 then
    raise exception using errcode = '22023',
      message = 'Request title must contain 2 to 120 characters.';
  end if;
  if char_length(normalized_details) not between 1 and 2000 then
    raise exception using errcode = '22023',
      message = 'Request details must contain 1 to 2000 characters.';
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

  perform pulsechat_private.enforce_rate_limit(
    actor_user_id, 'community_service_request_minute', 5, 60
  );
  perform pulsechat_private.enforce_rate_limit(
    actor_user_id, 'community_service_request_day', 30, 86400
  );

  insert into public.community_service_requests (
    community_id,
    submitted_by_user_id,
    request_kind,
    category,
    title,
    details
  ) values (
    target_community_id,
    actor_user_id,
    normalized_kind,
    normalized_category,
    normalized_title,
    normalized_details
  )
  returning id, created_at into created_request_id, request_created_at;

  for recipient in
    select distinct membership.user_id
    from public.community_memberships membership
    where membership.community_id = target_community_id
      and membership.status = 'approved'
      and (
        membership.user_id = actor_user_id
        or membership.role in ('owner', 'admin')
      )
  loop
    perform pulsechat_private.safe_community_service_request_event(
      recipient.user_id,
      target_community_id,
      created_request_id,
      request_created_at
    );
  end loop;

  return created_request_id;
end;
$$;

create or replace function public.list_community_service_requests(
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

revoke all on function pulsechat_private.safe_community_service_request_event(uuid, uuid, uuid, timestamptz)
  from public, anon, authenticated;
revoke all on function public.submit_community_service_request(uuid, text, text, text, text)
  from public, anon, authenticated;
revoke all on function public.list_community_service_requests(uuid, timestamptz, uuid, integer)
  from public, anon, authenticated;

grant execute on function public.submit_community_service_request(uuid, text, text, text, text)
  to authenticated;
grant execute on function public.list_community_service_requests(uuid, timestamptz, uuid, integer)
  to authenticated;

comment on table public.community_service_requests is
  'Private immutable resident complaints/service requests; visible only to the submitter and approved community administrators through RPCs.';
comment on function public.submit_community_service_request(uuid, text, text, text, text) is
  'Creates one validated rate-limited complaint or service request for the authenticated approved member.';
comment on function public.list_community_service_requests(uuid, timestamptz, uuid, integer) is
  'Returns the caller own submissions, or the private community inbox for an approved owner/administrator.';
