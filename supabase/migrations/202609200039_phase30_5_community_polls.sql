-- PulseChat Phase 30.5: private single-choice community polls.
-- Run AFTER 202609200038_phase30_4_community_request_status.sql.
-- Polls are immutable in this phase: no editing, closing, deletion, vote changes,
-- comments, multiple-choice answers, public visibility or push notifications.

create table if not exists public.community_polls (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities(id) on delete cascade,
  created_by_user_id uuid references auth.users(id) on delete set null,
  question text not null,
  created_at timestamptz not null default now(),
  constraint community_polls_question_check
    check (char_length(question) between 5 and 200 and question = btrim(question))
);

create table if not exists public.community_poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.community_polls(id) on delete cascade,
  position smallint not null,
  label text not null,
  constraint community_poll_options_position_check check (position between 1 and 6),
  constraint community_poll_options_label_check
    check (char_length(label) between 1 and 100 and label = btrim(label)),
  constraint community_poll_options_position_unique unique (poll_id, position),
  constraint community_poll_options_label_unique unique (poll_id, label),
  constraint community_poll_options_poll_id_id_unique unique (poll_id, id)
);

create table if not exists public.community_poll_votes (
  poll_id uuid not null references public.community_polls(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  option_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (poll_id, user_id),
  constraint community_poll_votes_option_fk
    foreign key (poll_id, option_id)
    references public.community_poll_options(poll_id, id) on delete cascade
);

create index if not exists community_polls_feed_idx
  on public.community_polls (community_id, created_at desc, id desc);
create index if not exists community_poll_votes_option_idx
  on public.community_poll_votes (poll_id, option_id);

alter table public.community_polls enable row level security;
alter table public.community_poll_options enable row level security;
alter table public.community_poll_votes enable row level security;
revoke all on table public.community_polls from public, anon, authenticated;
revoke all on table public.community_poll_options from public, anon, authenticated;
revoke all on table public.community_poll_votes from public, anon, authenticated;

create or replace function pulsechat_private.safe_community_poll_event(
  target_user_id uuid,
  target_community_id uuid,
  target_poll_id uuid,
  target_event_name text,
  target_changed_at timestamptz
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if target_event_name not in ('community_poll_created', 'community_poll_vote_recorded') then
    raise exception using errcode = '22023', message = 'Invalid community poll event.';
  end if;
  begin
    perform realtime.send(
      jsonb_build_object(
        'community_id', target_community_id,
        'poll_id', target_poll_id,
        'changed_at', target_changed_at
      ),
      target_event_name,
      'user:' || target_user_id::text,
      true
    );
  exception when others then
    -- Durable poll and vote rows remain authoritative when Realtime is down.
    null;
  end;
end;
$$;

create or replace function public.create_community_poll(
  target_community_id uuid,
  poll_question text,
  poll_options text[]
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor_user_id uuid := (select auth.uid());
  normalized_question text := btrim(coalesce(poll_question, ''));
  created_poll_id uuid;
  poll_created_at timestamptz;
  recipient record;
begin
  if actor_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;
  if target_community_id is null then
    raise exception using errcode = '22023', message = 'A community is required.';
  end if;
  if char_length(normalized_question) not between 5 and 200 then
    raise exception using errcode = '22023', message = 'Poll question must contain 5 to 200 characters.';
  end if;
  if coalesce(cardinality(poll_options), 0) not between 2 and 6 then
    raise exception using errcode = '22023', message = 'Polls require 2 to 6 options.';
  end if;
  if exists (
    select 1 from unnest(poll_options) option_value
    where char_length(btrim(coalesce(option_value, ''))) not between 1 and 100
  ) then
    raise exception using errcode = '22023', message = 'Poll options must contain 1 to 100 characters.';
  end if;
  if (
    select count(distinct lower(btrim(option_value))) from unnest(poll_options) option_value
  ) <> cardinality(poll_options) then
    raise exception using errcode = '22023', message = 'Poll options must be unique.';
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

  perform pulsechat_private.enforce_rate_limit(actor_user_id, 'community_poll_create_minute', 5, 60);
  perform pulsechat_private.enforce_rate_limit(actor_user_id, 'community_poll_create_day', 30, 86400);

  insert into public.community_polls (community_id, created_by_user_id, question)
  values (target_community_id, actor_user_id, normalized_question)
  returning id, created_at into created_poll_id, poll_created_at;

  insert into public.community_poll_options (poll_id, position, label)
  select created_poll_id, option_row.ordinality::smallint, btrim(option_row.option_value)
  from unnest(poll_options) with ordinality option_row(option_value, ordinality);

  for recipient in
    select membership.user_id
    from public.community_memberships membership
    where membership.community_id = target_community_id
      and membership.status = 'approved'
  loop
    perform pulsechat_private.safe_community_poll_event(
      recipient.user_id, target_community_id, created_poll_id,
      'community_poll_created', poll_created_at
    );
  end loop;
  return created_poll_id;
end;
$$;

create or replace function public.vote_in_community_poll(
  target_community_id uuid,
  target_poll_id uuid,
  target_option_id uuid
)
returns table (
  poll_id uuid,
  selected_option_id uuid,
  result_code text
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor_user_id uuid := (select auth.uid());
  existing_option_id uuid;
  vote_created_at timestamptz;
  inserted_count integer;
  recipient record;
begin
  if actor_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;
  if target_community_id is null or target_poll_id is null or target_option_id is null then
    raise exception using errcode = '22023', message = 'A community, poll and option are required.';
  end if;
  if not pulsechat_private.is_approved_community_member(target_community_id) then
    raise exception using errcode = '42501', message = 'Approved community membership required.';
  end if;
  if not exists (
    select 1 from public.community_polls poll
    join public.community_poll_options option_value
      on option_value.poll_id = poll.id and option_value.id = target_option_id
    where poll.id = target_poll_id and poll.community_id = target_community_id
  ) then
    return query select target_poll_id, null::uuid, 'unavailable'::text;
    return;
  end if;

  perform pulsechat_private.enforce_rate_limit(actor_user_id, 'community_poll_vote_minute', 20, 60);
  perform pulsechat_private.enforce_rate_limit(actor_user_id, 'community_poll_vote_day', 200, 86400);

  insert into public.community_poll_votes (poll_id, user_id, option_id)
  values (target_poll_id, actor_user_id, target_option_id)
  on conflict on constraint community_poll_votes_pkey do nothing;
  get diagnostics inserted_count = row_count;

  if inserted_count = 0 then
    select vote.option_id into existing_option_id
    from public.community_poll_votes vote
    where vote.poll_id = target_poll_id and vote.user_id = actor_user_id;
    return query select target_poll_id, existing_option_id, 'already_voted'::text;
    return;
  end if;

  select vote.created_at into vote_created_at
  from public.community_poll_votes vote
  where vote.poll_id = target_poll_id and vote.user_id = actor_user_id;

  for recipient in
    select membership.user_id
    from public.community_memberships membership
    where membership.community_id = target_community_id
      and membership.status = 'approved'
  loop
    perform pulsechat_private.safe_community_poll_event(
      recipient.user_id, target_community_id, target_poll_id,
      'community_poll_vote_recorded', vote_created_at
    );
  end loop;
  return query select target_poll_id, target_option_id, 'recorded'::text;
end;
$$;

create or replace function public.list_community_polls(
  target_community_id uuid,
  before_created_at timestamptz default null,
  before_poll_id uuid default null,
  result_limit integer default 20
)
returns table (
  poll_id uuid,
  question text,
  created_by_user_id uuid,
  creator_display_name text,
  created_at timestamptz,
  option_id uuid,
  option_label text,
  option_position smallint,
  vote_count bigint,
  total_votes bigint,
  my_option_id uuid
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
    raise exception using errcode = '22023', message = 'Community poll limit must be between 1 and 30.';
  end if;
  if (before_created_at is null) <> (before_poll_id is null) then
    raise exception using errcode = '22023', message = 'Community poll pagination requires a complete cursor.';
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
  with selected_polls as (
    select poll.*
    from public.community_polls poll
    where poll.community_id = target_community_id
      and (
        before_created_at is null
        or (poll.created_at, poll.id) < (before_created_at, before_poll_id)
      )
    order by poll.created_at desc, poll.id desc
    limit result_limit
  ), vote_totals as (
    select vote.poll_id, vote.option_id, count(*)::bigint as option_votes
    from public.community_poll_votes vote
    where vote.poll_id in (select selected_poll.id from selected_polls selected_poll)
    group by vote.poll_id, vote.option_id
  ), poll_totals as (
    select vote.poll_id, count(*)::bigint as total_votes
    from public.community_poll_votes vote
    where vote.poll_id in (select selected_poll.id from selected_polls selected_poll)
    group by vote.poll_id
  )
  select
    selected_poll.id,
    selected_poll.question,
    selected_poll.created_by_user_id,
    coalesce(nullif(btrim(profile.display_name), ''), 'Former community administrator'),
    selected_poll.created_at,
    option_value.id,
    option_value.label,
    option_value.position,
    coalesce(vote_total.option_votes, 0::bigint),
    coalesce(poll_total.total_votes, 0::bigint),
    my_vote.option_id
  from selected_polls selected_poll
  join public.community_poll_options option_value on option_value.poll_id = selected_poll.id
  left join public.profiles profile on profile.id = selected_poll.created_by_user_id
  left join vote_totals vote_total
    on vote_total.poll_id = selected_poll.id and vote_total.option_id = option_value.id
  left join poll_totals poll_total on poll_total.poll_id = selected_poll.id
  left join public.community_poll_votes my_vote
    on my_vote.poll_id = selected_poll.id and my_vote.user_id = actor_user_id
  order by selected_poll.created_at desc, selected_poll.id desc, option_value.position asc;
end;
$$;

revoke all on function pulsechat_private.safe_community_poll_event(uuid, uuid, uuid, text, timestamptz)
  from public, anon, authenticated;
revoke all on function public.create_community_poll(uuid, text, text[])
  from public, anon, authenticated;
revoke all on function public.vote_in_community_poll(uuid, uuid, uuid)
  from public, anon, authenticated;
revoke all on function public.list_community_polls(uuid, timestamptz, uuid, integer)
  from public, anon, authenticated;

grant execute on function public.create_community_poll(uuid, text, text[]) to authenticated;
grant execute on function public.vote_in_community_poll(uuid, uuid, uuid) to authenticated;
grant execute on function public.list_community_polls(uuid, timestamptz, uuid, integer) to authenticated;

comment on table public.community_poll_votes is
  'Private one-vote-per-member enforcement; voter identities are never returned by client RPCs.';
comment on function public.list_community_polls(uuid, timestamptz, uuid, integer) is
  'Returns bounded polls, aggregate option counts and only the authenticated caller own selected option.';
