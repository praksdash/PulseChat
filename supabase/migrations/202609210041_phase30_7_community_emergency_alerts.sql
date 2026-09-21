-- PulseChat Phase 30.7: private, in-app community emergency alerts.
-- Run AFTER 202609200040_phase30_6_community_events.sql.
-- Alerts are immutable and expire after 24 hours. Push, SMS, location,
-- attachments, acknowledgement tracking, editing and deletion are out of scope.

create table if not exists public.community_emergency_alerts (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities(id) on delete cascade,
  created_by_user_id uuid references auth.users(id) on delete set null,
  title text not null,
  instructions text not null,
  published_at timestamptz not null,
  expires_at timestamptz not null,
  constraint community_emergency_alerts_title_check
    check (char_length(title) between 2 and 100 and title = btrim(title)),
  constraint community_emergency_alerts_instructions_check
    check (char_length(instructions) between 1 and 1000 and instructions = btrim(instructions)),
  constraint community_emergency_alerts_expiry_check
    check (expires_at > published_at and expires_at <= published_at + interval '24 hours')
);

create index if not exists community_emergency_alerts_feed_idx
  on public.community_emergency_alerts (community_id, published_at desc, id desc);

alter table public.community_emergency_alerts enable row level security;
revoke all on table public.community_emergency_alerts from public, anon, authenticated;

create or replace function pulsechat_private.safe_community_emergency_alert_created(
  target_user_id uuid,
  target_community_id uuid,
  target_alert_id uuid,
  target_published_at timestamptz,
  target_expires_at timestamptz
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
        'alert_id', target_alert_id,
        'published_at', target_published_at,
        'expires_at', target_expires_at
      ),
      'community_emergency_alert_created',
      'user:' || target_user_id::text,
      true
    );
  exception when others then
    -- Durable alert rows remain authoritative when Realtime is unavailable.
    null;
  end;
end;
$$;

create or replace function public.publish_community_emergency_alert(
  target_community_id uuid,
  alert_title text,
  alert_instructions text
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor_user_id uuid := (select auth.uid());
  normalized_title text := btrim(coalesce(alert_title, ''));
  normalized_instructions text := btrim(coalesce(alert_instructions, ''));
  alert_published_at timestamptz := clock_timestamp();
  alert_expires_at timestamptz;
  created_alert_id uuid;
  recipient record;
begin
  if actor_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;
  if target_community_id is null then
    raise exception using errcode = '22023', message = 'A community is required.';
  end if;
  if char_length(normalized_title) not between 2 and 100 then
    raise exception using errcode = '22023', message = 'Emergency title must contain 2 to 100 characters.';
  end if;
  if char_length(normalized_instructions) not between 1 and 1000 then
    raise exception using errcode = '22023', message = 'Emergency instructions must contain 1 to 1,000 characters.';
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

  perform pulsechat_private.enforce_rate_limit(actor_user_id, 'community_emergency_alert_minute', 2, 60);
  perform pulsechat_private.enforce_rate_limit(actor_user_id, 'community_emergency_alert_day', 10, 86400);

  alert_expires_at := alert_published_at + interval '24 hours';
  insert into public.community_emergency_alerts (
    community_id,
    created_by_user_id,
    title,
    instructions,
    published_at,
    expires_at
  ) values (
    target_community_id,
    actor_user_id,
    normalized_title,
    normalized_instructions,
    alert_published_at,
    alert_expires_at
  ) returning id into created_alert_id;

  for recipient in
    select membership.user_id
    from public.community_memberships membership
    where membership.community_id = target_community_id
      and membership.status = 'approved'
  loop
    perform pulsechat_private.safe_community_emergency_alert_created(
      recipient.user_id,
      target_community_id,
      created_alert_id,
      alert_published_at,
      alert_expires_at
    );
  end loop;
  return created_alert_id;
end;
$$;

create or replace function public.list_community_emergency_alerts(
  target_community_id uuid,
  before_published_at timestamptz default null,
  before_alert_id uuid default null,
  result_limit integer default 20
)
returns table (
  alert_id uuid,
  title text,
  instructions text,
  created_by_user_id uuid,
  creator_display_name text,
  published_at timestamptz,
  expires_at timestamptz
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
    raise exception using errcode = '22023', message = 'Emergency alert limit must be between 1 and 30.';
  end if;
  if (before_published_at is null) <> (before_alert_id is null) then
    raise exception using errcode = '22023', message = 'Emergency alert pagination requires a complete cursor.';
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
    emergency_alert.id,
    emergency_alert.title,
    emergency_alert.instructions,
    emergency_alert.created_by_user_id,
    coalesce(nullif(btrim(profile.display_name), ''), 'Former community administrator'),
    emergency_alert.published_at,
    emergency_alert.expires_at
  from public.community_emergency_alerts emergency_alert
  left join public.profiles profile on profile.id = emergency_alert.created_by_user_id
  where emergency_alert.community_id = target_community_id
    and emergency_alert.expires_at > statement_timestamp()
    and (
      before_published_at is null
      or (emergency_alert.published_at, emergency_alert.id) < (before_published_at, before_alert_id)
    )
  order by emergency_alert.published_at desc, emergency_alert.id desc
  limit result_limit;
end;
$$;

revoke all on function pulsechat_private.safe_community_emergency_alert_created(
  uuid, uuid, uuid, timestamptz, timestamptz
) from public, anon, authenticated;
revoke all on function public.publish_community_emergency_alert(uuid, text, text)
  from public, anon, authenticated;
revoke all on function public.list_community_emergency_alerts(uuid, timestamptz, uuid, integer)
  from public, anon, authenticated;

grant execute on function public.publish_community_emergency_alert(uuid, text, text)
  to authenticated;
grant execute on function public.list_community_emergency_alerts(uuid, timestamptz, uuid, integer)
  to authenticated;

comment on table public.community_emergency_alerts is
  'Immutable in-app community emergency alerts that expire after 24 hours.';
comment on function public.list_community_emergency_alerts(uuid, timestamptz, uuid, integer) is
  'Returns active emergency alerts to approved members without acknowledgement or contact data.';
