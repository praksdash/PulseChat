-- PulseChat Phase 30.6: private scheduled community events.
-- Run AFTER 202609200039_phase30_5_community_polls.sql.
-- Events are immutable in this phase: no RSVP, reminders, recurrence, editing,
-- cancellation, deletion, attachments, maps or push notifications.

create table if not exists public.community_events (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities(id) on delete cascade,
  created_by_user_id uuid references auth.users(id) on delete set null,
  title text not null,
  details text not null,
  location_label text,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint community_events_title_check
    check (char_length(title) between 2 and 120 and title = btrim(title)),
  constraint community_events_details_check
    check (char_length(details) between 1 and 2000 and details = btrim(details)),
  constraint community_events_location_check
    check (
      location_label is null
      or (char_length(location_label) between 1 and 160 and location_label = btrim(location_label))
    ),
  constraint community_events_time_check
    check (ends_at > starts_at and ends_at <= starts_at + interval '7 days')
);

create index if not exists community_events_schedule_idx
  on public.community_events (community_id, starts_at asc, id asc);

alter table public.community_events enable row level security;
revoke all on table public.community_events from public, anon, authenticated;

create or replace function pulsechat_private.safe_community_event_created(
  target_user_id uuid,
  target_community_id uuid,
  target_event_id uuid,
  target_starts_at timestamptz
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
        'event_id', target_event_id,
        'starts_at', target_starts_at
      ),
      'community_event_created',
      'user:' || target_user_id::text,
      true
    );
  exception when others then
    -- Durable event rows remain authoritative when Realtime is unavailable.
    null;
  end;
end;
$$;

create or replace function public.create_community_event(
  target_community_id uuid,
  event_title text,
  event_details text,
  event_location_label text,
  event_starts_at timestamptz,
  event_ends_at timestamptz
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor_user_id uuid := (select auth.uid());
  normalized_title text := btrim(coalesce(event_title, ''));
  normalized_details text := btrim(coalesce(event_details, ''));
  normalized_location text := nullif(btrim(coalesce(event_location_label, '')), '');
  created_event_id uuid;
  recipient record;
begin
  if actor_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;
  if target_community_id is null then
    raise exception using errcode = '22023', message = 'A community is required.';
  end if;
  if char_length(normalized_title) not between 2 and 120 then
    raise exception using errcode = '22023', message = 'Event title must contain 2 to 120 characters.';
  end if;
  if char_length(normalized_details) not between 1 and 2000 then
    raise exception using errcode = '22023', message = 'Event details must contain 1 to 2,000 characters.';
  end if;
  if normalized_location is not null and char_length(normalized_location) > 160 then
    raise exception using errcode = '22023', message = 'Event location must contain at most 160 characters.';
  end if;
  if event_starts_at is null or event_ends_at is null then
    raise exception using errcode = '22023', message = 'Event start and end times are required.';
  end if;
  if event_starts_at < clock_timestamp() - interval '5 minutes'
     or event_starts_at > clock_timestamp() + interval '366 days' then
    raise exception using errcode = '22023', message = 'Event start must be within the next year.';
  end if;
  if event_ends_at <= event_starts_at
     or event_ends_at > event_starts_at + interval '7 days' then
    raise exception using errcode = '22023', message = 'Event end must follow start within seven days.';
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

  perform pulsechat_private.enforce_rate_limit(actor_user_id, 'community_event_create_minute', 5, 60);
  perform pulsechat_private.enforce_rate_limit(actor_user_id, 'community_event_create_day', 30, 86400);

  insert into public.community_events (
    community_id,
    created_by_user_id,
    title,
    details,
    location_label,
    starts_at,
    ends_at
  ) values (
    target_community_id,
    actor_user_id,
    normalized_title,
    normalized_details,
    normalized_location,
    event_starts_at,
    event_ends_at
  ) returning id into created_event_id;

  for recipient in
    select membership.user_id
    from public.community_memberships membership
    where membership.community_id = target_community_id
      and membership.status = 'approved'
  loop
    perform pulsechat_private.safe_community_event_created(
      recipient.user_id,
      target_community_id,
      created_event_id,
      event_starts_at
    );
  end loop;
  return created_event_id;
end;
$$;

create or replace function public.list_community_events(
  target_community_id uuid,
  after_starts_at timestamptz default null,
  after_event_id uuid default null,
  result_limit integer default 20
)
returns table (
  event_id uuid,
  title text,
  details text,
  location_label text,
  starts_at timestamptz,
  ends_at timestamptz,
  created_by_user_id uuid,
  creator_display_name text,
  created_at timestamptz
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
  if result_limit not between 1 and 30 then
    raise exception using errcode = '22023', message = 'Community event limit must be between 1 and 30.';
  end if;
  if (after_starts_at is null) <> (after_event_id is null) then
    raise exception using errcode = '22023', message = 'Community event pagination requires a complete cursor.';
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

  return query
  select
    community_event.id,
    community_event.title,
    community_event.details,
    community_event.location_label,
    community_event.starts_at,
    community_event.ends_at,
    community_event.created_by_user_id,
    coalesce(nullif(btrim(profile.display_name), ''), 'Former community administrator'),
    community_event.created_at
  from public.community_events community_event
  left join public.profiles profile on profile.id = community_event.created_by_user_id
  where community_event.community_id = target_community_id
    and community_event.ends_at >= statement_timestamp() - interval '1 day'
    and (
      after_starts_at is null
      or (community_event.starts_at, community_event.id) > (after_starts_at, after_event_id)
    )
  order by community_event.starts_at asc, community_event.id asc
  limit result_limit;
end;
$$;

revoke all on function pulsechat_private.safe_community_event_created(uuid, uuid, uuid, timestamptz)
  from public, anon, authenticated;
revoke all on function public.create_community_event(uuid, text, text, text, timestamptz, timestamptz)
  from public, anon, authenticated;
revoke all on function public.list_community_events(uuid, timestamptz, uuid, integer)
  from public, anon, authenticated;

grant execute on function public.create_community_event(uuid, text, text, text, timestamptz, timestamptz)
  to authenticated;
grant execute on function public.list_community_events(uuid, timestamptz, uuid, integer)
  to authenticated;

comment on table public.community_events is
  'Immutable Phase 30.6 community schedule; no attendance, contact or reminder data.';
comment on function public.list_community_events(uuid, timestamptz, uuid, integer) is
  'Returns a bounded upcoming schedule to approved members with creator attribution.';
