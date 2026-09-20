-- PulseChat Phase 30.1: private community announcement spaces.
-- Run AFTER 202609190034_phase29_6_direct_message_requests.sql.
--
-- Announcements are immutable plain text in this phase. Approved community
-- members may read them; only approved owners/administrators may publish.
-- Attachments, comments, reactions, pinning, editing and deletion are deferred.

create table if not exists public.community_announcements (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities(id) on delete cascade,
  author_user_id uuid references auth.users(id) on delete set null,
  title text not null,
  body text not null,
  published_at timestamptz not null default now(),
  constraint community_announcements_title_check
    check (char_length(title) between 2 and 120 and title = btrim(title)),
  constraint community_announcements_body_check
    check (char_length(body) between 1 and 2000 and body = btrim(body))
);

create index if not exists community_announcements_feed_idx
  on public.community_announcements (community_id, published_at desc, id desc);

alter table public.community_announcements enable row level security;
revoke all on table public.community_announcements from public, anon, authenticated;

create or replace function pulsechat_private.safe_community_announcement_event(
  target_user_id uuid,
  target_community_id uuid,
  target_announcement_id uuid,
  target_published_at timestamptz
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
        'published_at', target_published_at
      ),
      'community_announcement_created',
      'user:' || target_user_id::text,
      true
    );
  exception when others then
    -- The durable announcement remains authoritative when Realtime is down.
    null;
  end;
end;
$$;

create or replace function public.list_community_announcements(
  target_community_id uuid,
  before_published_at timestamptz default null,
  before_announcement_id uuid default null,
  result_limit integer default 30
)
returns table (
  announcement_id uuid,
  title text,
  body text,
  author_user_id uuid,
  author_display_name text,
  author_avatar_path text,
  published_at timestamptz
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
      message = 'Announcement limit must be between 1 and 50.';
  end if;
  if (before_published_at is null) <> (before_announcement_id is null) then
    raise exception using errcode = '22023',
      message = 'Announcement pagination requires a complete cursor.';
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
    announcement.published_at
  from public.community_announcements announcement
  left join public.profiles profile on profile.id = announcement.author_user_id
  where announcement.community_id = target_community_id
    and (
      before_published_at is null
      or (announcement.published_at, announcement.id)
        < (before_published_at, before_announcement_id)
    )
  order by announcement.published_at desc, announcement.id desc
  limit result_limit;
end;
$$;

create or replace function public.publish_community_announcement(
  target_community_id uuid,
  announcement_title text,
  announcement_body text
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor_user_id uuid := (select auth.uid());
  normalized_title text := btrim(coalesce(announcement_title, ''));
  normalized_body text := btrim(coalesce(announcement_body, ''));
  created_announcement_id uuid;
  created_published_at timestamptz;
  recipient record;
begin
  if actor_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;
  if target_community_id is null then
    raise exception using errcode = '22023', message = 'A community is required.';
  end if;
  if char_length(normalized_title) not between 2 and 120 then
    raise exception using errcode = '22023',
      message = 'Announcement title must contain 2 to 120 characters.';
  end if;
  if char_length(normalized_body) not between 1 and 2000 then
    raise exception using errcode = '22023',
      message = 'Announcement body must contain 1 to 2000 characters.';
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
    actor_user_id, 'community_announcement_minute', 10, 60
  );
  perform pulsechat_private.enforce_rate_limit(
    actor_user_id, 'community_announcement_day', 100, 86400
  );

  insert into public.community_announcements (
    community_id, author_user_id, title, body
  ) values (
    target_community_id, actor_user_id, normalized_title, normalized_body
  )
  returning id, published_at into created_announcement_id, created_published_at;

  for recipient in
    select membership.user_id
    from public.community_memberships membership
    where membership.community_id = target_community_id
      and membership.status = 'approved'
  loop
    perform pulsechat_private.safe_community_announcement_event(
      recipient.user_id,
      target_community_id,
      created_announcement_id,
      created_published_at
    );
  end loop;

  return created_announcement_id;
end;
$$;

revoke all on function pulsechat_private.safe_community_announcement_event(uuid, uuid, uuid, timestamptz)
  from public, anon, authenticated;
revoke all on function public.list_community_announcements(uuid, timestamptz, uuid, integer)
  from public, anon, authenticated;
revoke all on function public.publish_community_announcement(uuid, text, text)
  from public, anon, authenticated;

grant execute on function public.list_community_announcements(uuid, timestamptz, uuid, integer)
  to authenticated;
grant execute on function public.publish_community_announcement(uuid, text, text)
  to authenticated;

comment on table public.community_announcements is
  'Immutable plain-text announcements readable only through approved-member RPCs.';
comment on function public.list_community_announcements(uuid, timestamptz, uuid, integer) is
  'Returns a bounded keyset-paginated announcement feed to approved members of one active community.';
comment on function public.publish_community_announcement(uuid, text, text) is
  'Publishes one validated announcement as the authenticated approved community owner or administrator.';
