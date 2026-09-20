-- PulseChat Phase 30.2: pinned important community notices.
-- Run AFTER 202609200035_phase30_1_community_announcements.sql.
--
-- Pinning does not mutate announcement content. Each active community may pin
-- at most three existing announcements. Only an approved owner/administrator
-- can change pin state; every approved member can read the pinned projection.

create table if not exists public.community_pinned_announcements (
  community_id uuid not null references public.communities(id) on delete cascade,
  announcement_id uuid not null references public.community_announcements(id) on delete cascade,
  pinned_by_user_id uuid references auth.users(id) on delete set null,
  pinned_at timestamptz not null default now(),
  primary key (community_id, announcement_id)
);

create index if not exists community_pinned_announcements_order_idx
  on public.community_pinned_announcements (community_id, pinned_at desc, announcement_id);

alter table public.community_pinned_announcements enable row level security;
revoke all on table public.community_pinned_announcements from public, anon, authenticated;

create or replace function pulsechat_private.validate_community_pinned_announcement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.community_announcements announcement
    where announcement.id = new.announcement_id
      and announcement.community_id = new.community_id
  ) then
    raise exception using errcode = '23503',
      message = 'Pinned announcement must belong to the same community.';
  end if;
  return new;
end;
$$;

drop trigger if exists validate_community_pinned_announcement
  on public.community_pinned_announcements;
create trigger validate_community_pinned_announcement
before insert or update on public.community_pinned_announcements
for each row execute function pulsechat_private.validate_community_pinned_announcement();

create or replace function pulsechat_private.safe_community_announcement_pin_event(
  target_user_id uuid,
  target_community_id uuid,
  target_announcement_id uuid,
  target_is_pinned boolean,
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
        'announcement_id', target_announcement_id,
        'is_pinned', target_is_pinned,
        'changed_at', target_changed_at
      ),
      'community_announcement_pin_changed',
      'user:' || target_user_id::text,
      true
    );
  exception when others then
    -- Durable pin state remains authoritative when Realtime is unavailable.
    null;
  end;
end;
$$;

create or replace function public.list_pinned_community_announcements(
  target_community_id uuid
)
returns table (
  announcement_id uuid,
  title text,
  body text,
  author_user_id uuid,
  author_display_name text,
  author_avatar_path text,
  published_at timestamptz,
  pinned_at timestamptz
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
    announcement.id,
    announcement.title,
    announcement.body,
    announcement.author_user_id,
    coalesce(nullif(btrim(profile.display_name), ''), 'Former community administrator'),
    profile.avatar_path,
    announcement.published_at,
    pinned.pinned_at
  from public.community_pinned_announcements pinned
  join public.community_announcements announcement
    on announcement.id = pinned.announcement_id
   and announcement.community_id = pinned.community_id
  left join public.profiles profile on profile.id = announcement.author_user_id
  where pinned.community_id = target_community_id
  order by pinned.pinned_at desc, pinned.announcement_id
  limit 3;
end;
$$;

create or replace function public.set_community_announcement_pinned(
  target_community_id uuid,
  target_announcement_id uuid,
  pinned boolean
)
returns table (
  announcement_id uuid,
  is_pinned boolean,
  pinned_at timestamptz,
  result_code text
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor_user_id uuid := (select auth.uid());
  changed_at timestamptz := clock_timestamp();
  stored_pinned_at timestamptz;
  recipient record;
begin
  if actor_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;
  if target_community_id is null or target_announcement_id is null then
    raise exception using errcode = '22023',
      message = 'A community and announcement are required.';
  end if;
  if pinned is null then
    raise exception using errcode = '22023', message = 'A pin decision is required.';
  end if;
  if not pulsechat_private.is_community_admin(target_community_id) then
    raise exception using errcode = '42501', message = 'Community administrator access required.';
  end if;

  -- One community-row lock serializes the three-pin capacity check.
  perform 1
  from public.communities community
  where community.id = target_community_id and community.status = 'active'
  for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'Community is unavailable.';
  end if;

  if not exists (
    select 1 from public.community_announcements announcement
    where announcement.id = target_announcement_id
      and announcement.community_id = target_community_id
  ) then
    raise exception using errcode = 'P0001', message = 'Announcement is unavailable.';
  end if;

  perform pulsechat_private.enforce_rate_limit(
    actor_user_id, 'community_announcement_pin_minute', 30, 60
  );
  perform pulsechat_private.enforce_rate_limit(
    actor_user_id, 'community_announcement_pin_day', 300, 86400
  );

  select current_pin.pinned_at into stored_pinned_at
  from public.community_pinned_announcements current_pin
  where current_pin.community_id = target_community_id
    and current_pin.announcement_id = target_announcement_id;

  if pinned and stored_pinned_at is not null then
    return query select target_announcement_id, true, stored_pinned_at, 'unchanged'::text;
    return;
  end if;
  if not pinned and stored_pinned_at is null then
    return query select target_announcement_id, false, null::timestamptz, 'unchanged'::text;
    return;
  end if;

  if pinned then
    if (
      select count(*)
      from public.community_pinned_announcements current_pin
      where current_pin.community_id = target_community_id
    ) >= 3 then
      raise exception using errcode = 'P0001',
        message = 'A community can pin at most 3 announcements.';
    end if;

    insert into public.community_pinned_announcements (
      community_id, announcement_id, pinned_by_user_id, pinned_at
    ) values (
      target_community_id, target_announcement_id, actor_user_id, changed_at
    )
    returning community_pinned_announcements.pinned_at into stored_pinned_at;
  else
    delete from public.community_pinned_announcements current_pin
    where current_pin.community_id = target_community_id
      and current_pin.announcement_id = target_announcement_id;
    stored_pinned_at := null;
  end if;

  for recipient in
    select membership.user_id
    from public.community_memberships membership
    where membership.community_id = target_community_id
      and membership.status = 'approved'
  loop
    perform pulsechat_private.safe_community_announcement_pin_event(
      recipient.user_id,
      target_community_id,
      target_announcement_id,
      pinned,
      changed_at
    );
  end loop;

  return query select target_announcement_id, pinned, stored_pinned_at, 'updated'::text;
end;
$$;

revoke all on function pulsechat_private.validate_community_pinned_announcement()
  from public, anon, authenticated;
revoke all on function pulsechat_private.safe_community_announcement_pin_event(uuid, uuid, uuid, boolean, timestamptz)
  from public, anon, authenticated;
revoke all on function public.list_pinned_community_announcements(uuid)
  from public, anon, authenticated;
revoke all on function public.set_community_announcement_pinned(uuid, uuid, boolean)
  from public, anon, authenticated;

grant execute on function public.list_pinned_community_announcements(uuid)
  to authenticated;
grant execute on function public.set_community_announcement_pinned(uuid, uuid, boolean)
  to authenticated;

comment on table public.community_pinned_announcements is
  'At most three community-scoped pointers to immutable announcements; no copied content or recipient data.';
comment on function public.list_pinned_community_announcements(uuid) is
  'Returns at most three pinned announcements to an approved member of one active community.';
comment on function public.set_community_announcement_pinned(uuid, uuid, boolean) is
  'Idempotently changes one announcement pin as an approved community owner or administrator.';
