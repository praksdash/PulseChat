-- PulseChat Phase 29.6: first-contact direct-message requests.
-- Apply after 202609190033_phase29_5_resident_verification.sql.
begin;

create table if not exists public.direct_message_requests (
  conversation_id uuid primary key references public.conversations(id) on delete cascade,
  requester_user_id uuid not null references auth.users(id) on delete cascade,
  recipient_user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'declined', 'blocked')),
  intro_message_count integer not null default 0
    check (intro_message_count between 0 and 5),
  decided_at timestamptz,
  decided_by_user_id uuid references auth.users(id) on delete set null,
  version bigint not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint direct_message_requests_different_users
    check (requester_user_id <> recipient_user_id),
  constraint direct_message_requests_decision_shape check (
    (status = 'pending' and decided_at is null and decided_by_user_id is null)
    or (status <> 'pending' and decided_at is not null and decided_by_user_id is not null)
  )
);

create index if not exists direct_message_requests_recipient_pending_idx
  on public.direct_message_requests (recipient_user_id, created_at desc)
  where status = 'pending';

alter table public.direct_message_requests enable row level security;
revoke all on table public.direct_message_requests from public, anon, authenticated;

-- Every direct conversation that predates this phase is already an established
-- relationship. Backfill it as accepted so Phase 29.6 cannot break existing chats.
insert into public.direct_message_requests (
  conversation_id, requester_user_id, recipient_user_id, status,
  intro_message_count, decided_at, decided_by_user_id
)
select
  c.id,
  first_member.user_id,
  second_member.user_id,
  'accepted',
  0,
  c.created_at,
  second_member.user_id
from public.conversations c
join lateral (
  select cm.user_id
  from public.conversation_members cm
  where cm.conversation_id = c.id
  order by (cm.user_id = c.created_by) desc, cm.joined_at asc, cm.user_id
  limit 1
) first_member on true
join lateral (
  select cm.user_id
  from public.conversation_members cm
  where cm.conversation_id = c.id and cm.user_id <> first_member.user_id
  order by cm.joined_at asc, cm.user_id
  limit 1
) second_member on true
where c.kind = 'direct'
on conflict (conversation_id) do nothing;

create or replace function pulsechat_private.validate_direct_message_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.conversations c
    where c.id = new.conversation_id and c.kind = 'direct'
  ) or (
    select count(*) = 2
       and count(*) filter (
         where cm.user_id in (new.requester_user_id, new.recipient_user_id)
       ) = 2
    from public.conversation_members cm
    where cm.conversation_id = new.conversation_id
  ) is not true then
    raise exception using errcode = '22023',
      message = 'A message request must belong to its two direct-chat members.';
  end if;

  if tg_op = 'UPDATE' then
    if new.conversation_id is distinct from old.conversation_id
       or new.requester_user_id is distinct from old.requester_user_id
       or new.recipient_user_id is distinct from old.recipient_user_id
       or new.created_at is distinct from old.created_at then
      raise exception using errcode = '22023',
        message = 'Message-request identity is immutable.';
    end if;
    if old.status <> 'pending' and new.status is distinct from old.status then
      raise exception using errcode = '22023',
        message = 'A decided message request cannot be reopened.';
    end if;
    if new.intro_message_count < old.intro_message_count then
      raise exception using errcode = '22023',
        message = 'Introduction count cannot decrease.';
    end if;
    new.version := old.version + 1;
    new.updated_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists validate_direct_message_request on public.direct_message_requests;
create trigger validate_direct_message_request
before insert or update on public.direct_message_requests
for each row execute function pulsechat_private.validate_direct_message_request();

create or replace function pulsechat_private.direct_request_is_accepted(
  target_conversation_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.direct_message_requests r
    where r.conversation_id = target_conversation_id and r.status = 'accepted'
  );
$$;

create or replace function pulsechat_private.can_send_in_conversation(
  target_conversation_id uuid,
  actor_user_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.conversations c
    join public.conversation_members self_member
      on self_member.conversation_id = c.id and self_member.user_id = actor_user_id
    left join public.direct_message_requests request
      on request.conversation_id = c.id
    where c.id = target_conversation_id
      and (
        c.kind = 'group'
        or (
          not exists (
            select 1 from public.conversation_members peer_member
            where peer_member.conversation_id = c.id
              and peer_member.user_id <> actor_user_id
              and pulsechat_private.users_are_blocked(actor_user_id, peer_member.user_id)
          )
          and (
            request.status = 'accepted'
            or (
              request.status = 'pending'
              and request.requester_user_id = actor_user_id
              and request.intro_message_count < 5
            )
          )
        )
      )
  );
$$;

-- This replaces Phase 17's block-only guard. It serializes pending sends so
-- concurrent devices cannot exceed five introductions.
create or replace function pulsechat_private.enforce_direct_block_before_message_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_kind text;
  request_row public.direct_message_requests%rowtype;
begin
  select c.kind into target_kind
  from public.conversations c where c.id = new.conversation_id;

  if target_kind = 'direct' then
    select r.* into request_row
    from public.direct_message_requests r
    where r.conversation_id = new.conversation_id
    for update;

    if not found then
      raise exception using errcode = '42501',
        message = 'Direct message request state is unavailable.';
    end if;
    if pulsechat_private.users_are_blocked(request_row.requester_user_id, request_row.recipient_user_id) then
      raise exception using errcode = '42501',
        message = 'Direct messaging is unavailable because this relationship is blocked.';
    end if;

    if request_row.status = 'pending' then
      if new.sender_id is distinct from request_row.requester_user_id then
        raise exception using errcode = '42501',
          message = 'Accept this message request before replying.';
      end if;
      if new.message_type is distinct from 'text'
         or new.reply_to_message_id is not null
         or nullif(btrim(coalesce(new.body, '')), '') is null
         or char_length(btrim(new.body)) > 200 then
        raise exception using errcode = '22023',
          message = 'Introductions must be plain text with at most 200 characters.';
      end if;
      if request_row.intro_message_count >= 5 then
        raise exception using errcode = '42501',
          message = 'You have sent all five introductions. Wait for a response.';
      end if;

      -- A network retry with the same id will fail the unique constraint later;
      -- do not consume a second introduction slot first.
      if not exists (
        select 1 from public.messages existing
        where existing.sender_id = new.sender_id
          and existing.client_message_id = new.client_message_id
      ) then
        update public.direct_message_requests r
        set intro_message_count = r.intro_message_count + 1
        where r.conversation_id = new.conversation_id;
      end if;
    elsif request_row.status <> 'accepted' then
      raise exception using errcode = '42501',
        message = 'This message request is closed.';
    end if;
  end if;
  return new;
end;
$$;

drop policy if exists "messages_insert_member_as_self" on public.messages;
create policy "messages_insert_member_as_self"
on public.messages for insert to authenticated
with check (
  sender_id = (select auth.uid())
  and message_type = 'text'
  and pulsechat_private.is_conversation_member(conversation_id)
  and pulsechat_private.can_send_in_conversation(conversation_id, (select auth.uid()))
);

create or replace function public.get_my_direct_message_request_state(
  target_conversation_id uuid
)
returns table (
  status text,
  is_requester boolean,
  intro_message_count integer,
  intro_message_limit integer,
  remaining_intro_messages integer,
  version bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.status,
    r.requester_user_id = (select auth.uid()),
    r.intro_message_count,
    5,
    greatest(5 - r.intro_message_count, 0),
    r.version
  from public.direct_message_requests r
  join public.conversation_members cm
    on cm.conversation_id = r.conversation_id and cm.user_id = (select auth.uid())
  where r.conversation_id = target_conversation_id;
$$;

create or replace function pulsechat_private.broadcast_direct_request_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    begin
      perform realtime.send(
        jsonb_build_object(
          'conversation_id', new.conversation_id,
          'status', new.status,
          'version', new.version
        ),
        'direct_message_request_changed',
        'user:' || new.requester_user_id::text,
        true
      );
      perform realtime.send(
        jsonb_build_object(
          'conversation_id', new.conversation_id,
          'status', new.status,
          'version', new.version
        ),
        'direct_message_request_changed',
        'user:' || new.recipient_user_id::text,
        true
      );
    exception when others then null;
    end;
  end if;
  return new;
end;
$$;

drop trigger if exists broadcast_direct_request_change on public.direct_message_requests;
create trigger broadcast_direct_request_change
after update on public.direct_message_requests
for each row execute function pulsechat_private.broadcast_direct_request_change();

create or replace function public.decide_direct_message_request(
  target_conversation_id uuid,
  expected_request_version bigint,
  target_decision text
)
returns table (
  result_code text,
  status text,
  intro_message_count integer,
  version bigint
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor_user_id uuid := (select auth.uid());
  normalized_decision text := lower(btrim(coalesce(target_decision, '')));
  request_row public.direct_message_requests%rowtype;
begin
  if actor_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;
  if normalized_decision not in ('accept', 'decline', 'block') then
    raise exception using errcode = '22023', message = 'Choose accept, decline, or block.';
  end if;

  perform pulsechat_private.enforce_rate_limit(
    actor_user_id, 'direct_request_decision_minute', 30, 60
  );
  perform pulsechat_private.enforce_rate_limit(
    actor_user_id, 'direct_request_decision_day', 500, 86400
  );

  select r.* into request_row
  from public.direct_message_requests r
  where r.conversation_id = target_conversation_id
  for update;

  if not found or request_row.recipient_user_id <> actor_user_id then
    raise exception using errcode = '42501',
      message = 'Only the recipient can decide this message request.';
  end if;
  if request_row.version <> expected_request_version then
    return query select 'stale', request_row.status,
      request_row.intro_message_count, request_row.version;
    return;
  end if;
  if request_row.status <> 'pending' then
    return query select 'unavailable', request_row.status,
      request_row.intro_message_count, request_row.version;
    return;
  end if;

  if normalized_decision = 'block' then
    insert into public.blocked_users (blocker_id, blocked_user_id)
    values (actor_user_id, request_row.requester_user_id)
    on conflict (blocker_id, blocked_user_id) do nothing;
    update public.direct_message_requests r
    set status = 'blocked', decided_at = now(), decided_by_user_id = actor_user_id
    where r.conversation_id = target_conversation_id and r.status = 'pending';
  else
    update public.direct_message_requests r
    set status = case normalized_decision when 'accept' then 'accepted' else 'declined' end,
        decided_at = now(),
        decided_by_user_id = actor_user_id
    where r.conversation_id = target_conversation_id;
  end if;

  select r.* into request_row
  from public.direct_message_requests r
  where r.conversation_id = target_conversation_id;
  return query select 'updated', request_row.status,
    request_row.intro_message_count, request_row.version;
end;
$$;

create or replace function pulsechat_private.close_pending_direct_request_after_block()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.direct_message_requests r
  set status = 'blocked', decided_at = now(), decided_by_user_id = new.blocker_id
  where r.status = 'pending'
    and (
      (r.requester_user_id = new.blocker_id and r.recipient_user_id = new.blocked_user_id)
      or (r.recipient_user_id = new.blocker_id and r.requester_user_id = new.blocked_user_id)
    );
  return new;
end;
$$;

drop trigger if exists close_pending_direct_request_after_block on public.blocked_users;
create trigger close_pending_direct_request_after_block
after insert on public.blocked_users
for each row execute function pulsechat_private.close_pending_direct_request_after_block();

-- Creating a genuinely new direct conversation creates a pending request.
create or replace function public.create_or_get_direct_conversation(target_user_id uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor_user_id uuid := (select auth.uid());
  canonical_key text;
  result_conversation_id uuid;
  created_new boolean := false;
  target_accepts_new boolean := true;
begin
  if actor_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;
  if target_user_id is null or target_user_id = actor_user_id then
    raise exception using errcode = '22023', message = 'A different PulseChat user is required.';
  end if;
  if not exists (select 1 from public.profiles p where p.id = target_user_id) then
    raise exception using errcode = 'P0002', message = 'PulseChat user not found.';
  end if;
  if pulsechat_private.users_are_blocked(actor_user_id, target_user_id) then
    raise exception using errcode = '42501', message = 'Direct messaging is unavailable for this user.';
  end if;

  canonical_key := pulsechat_private.direct_conversation_key(actor_user_id, target_user_id);
  select c.id into result_conversation_id
  from public.conversations c
  where c.kind = 'direct' and c.direct_key = canonical_key;

  if result_conversation_id is null then
    select coalesce(s.allow_new_direct_messages, true) into target_accepts_new
    from public.profiles p
    left join public.user_privacy_settings s on s.user_id = p.id
    where p.id = target_user_id;
    if not target_accepts_new then
      raise exception using errcode = '42501',
        message = 'This user is not accepting new message requests.';
    end if;

    insert into public.conversations (kind, direct_key, created_by)
    values ('direct', canonical_key, actor_user_id)
    on conflict (direct_key) where direct_key is not null do nothing
    returning id into result_conversation_id;
    if result_conversation_id is not null then
      created_new := true;
      insert into public.conversation_members (conversation_id, user_id, role)
      values
        (result_conversation_id, actor_user_id, 'member'),
        (result_conversation_id, target_user_id, 'member');
      insert into public.direct_message_requests (
        conversation_id, requester_user_id, recipient_user_id
      ) values (result_conversation_id, actor_user_id, target_user_id);
    else
      select c.id into result_conversation_id
      from public.conversations c
      where c.kind = 'direct' and c.direct_key = canonical_key;
    end if;
  end if;

  if result_conversation_id is null then
    raise exception 'Unable to create or locate the direct conversation.';
  end if;
  if not created_new and not exists (
    select 1 from public.direct_message_requests r
    where r.conversation_id = result_conversation_id
  ) then
    raise exception 'Existing direct conversation request state is inconsistent.';
  end if;
  return result_conversation_id;
end;
$$;

-- Relationship state now distinguishes a conversation from an accepted contact.
create or replace function public.get_user_relationship_state(target_user_id uuid)
returns table (
  blocked_by_me boolean,
  has_direct_conversation boolean,
  can_start_direct boolean,
  messaging_available boolean,
  can_view_activity boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor_user_id uuid := (select auth.uid());
  i_blocked boolean;
  pair_blocked boolean;
  direct_id uuid;
  allow_new boolean;
  activity_visible boolean;
  accepted boolean := false;
begin
  if actor_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;
  if target_user_id is null or target_user_id = actor_user_id then
    raise exception using errcode = '22023', message = 'A different PulseChat user is required.';
  end if;
  if not exists (select 1 from public.profiles p where p.id = target_user_id) then
    raise exception using errcode = 'P0002', message = 'PulseChat user not found.';
  end if;

  select exists (
    select 1 from public.blocked_users b
    where b.blocker_id = actor_user_id and b.blocked_user_id = target_user_id
  ) into i_blocked;
  pair_blocked := pulsechat_private.users_are_blocked(actor_user_id, target_user_id);
  select c.id into direct_id
  from public.conversations c
  where c.kind = 'direct'
    and c.direct_key = pulsechat_private.direct_conversation_key(actor_user_id, target_user_id);
  if direct_id is not null then
    accepted := pulsechat_private.direct_request_is_accepted(direct_id);
  end if;
  select coalesce(s.allow_new_direct_messages, true),
         coalesce(s.show_activity_status, true)
    into allow_new, activity_visible
  from public.profiles p
  left join public.user_privacy_settings s on s.user_id = p.id
  where p.id = target_user_id;

  return query select
    i_blocked,
    direct_id is not null,
    not pair_blocked and (direct_id is not null or allow_new),
    not pair_blocked and accepted,
    not pair_blocked and accepted and activity_visible;
end;
$$;

-- Pending requests may receive durable message broadcasts, but do not receive
-- typing, presence, or calling access until accepted.
create or replace function pulsechat_private.can_receive_conversation_broadcast(target_topic text)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.conversation_members cm
    join public.conversations c on c.id = cm.conversation_id
    where cm.user_id = (select auth.uid())
      and target_topic = 'conversation:' || cm.conversation_id::text
      and (c.kind = 'group' or not exists (
        select 1 from public.conversation_members peer
        where peer.conversation_id = c.id and peer.user_id <> cm.user_id
          and pulsechat_private.users_are_blocked(cm.user_id, peer.user_id)
      ))
  );
$$;

create or replace function pulsechat_private.can_access_typing_topic(target_topic text)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.conversation_members cm
    join public.conversations c on c.id = cm.conversation_id
    where cm.user_id = (select auth.uid())
      and target_topic = 'typing:' || cm.conversation_id::text
      and (c.kind = 'group' or pulsechat_private.direct_request_is_accepted(c.id))
  );
$$;

create or replace function pulsechat_private.call_parties_allowed(conv uuid, caller uuid, callee uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select caller <> callee
    and not pulsechat_private.users_are_blocked(caller, callee)
    and pulsechat_private.direct_request_is_accepted(conv)
    and exists (select 1 from public.conversations c where c.id = conv and c.kind = 'direct')
    and (
      select count(*) = 2
        and count(*) filter (where cm.user_id in (caller, callee)) = 2
      from public.conversation_members cm where cm.conversation_id = conv
    );
$$;

-- Message edits, deletes, and reactions are normal-contact features.
create or replace function pulsechat_private.guard_pending_direct_message_action()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare target_conversation_id uuid;
begin
  if tg_table_name = 'messages' then
    target_conversation_id := coalesce(new.conversation_id, old.conversation_id);
    -- Account deletion may null sender_id through its FK. Block only user-facing
    -- content mutations; do not obstruct referential cleanup.
    if new.body is not distinct from old.body
       and new.edited_at is not distinct from old.edited_at
       and new.deleted_at is not distinct from old.deleted_at
       and new.reply_to_message_id is not distinct from old.reply_to_message_id
       and new.message_type is not distinct from old.message_type then
      return new;
    end if;
  else
    select m.conversation_id into target_conversation_id
    from public.messages m where m.id = coalesce(new.message_id, old.message_id);
  end if;
  if exists (
    select 1 from public.conversations c
    where c.id = target_conversation_id and c.kind = 'direct'
  ) and not pulsechat_private.direct_request_is_accepted(target_conversation_id) then
    raise exception using errcode = '42501',
      message = 'Accept this message request before using message actions.';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

drop trigger if exists guard_pending_direct_message_update on public.messages;
create trigger guard_pending_direct_message_update
before update on public.messages
for each row execute function pulsechat_private.guard_pending_direct_message_action();

drop trigger if exists guard_pending_direct_reaction on public.message_reactions;
create trigger guard_pending_direct_reaction
before insert or update on public.message_reactions
for each row execute function pulsechat_private.guard_pending_direct_message_action();

revoke all on function public.get_my_direct_message_request_state(uuid) from public, anon;
revoke all on function public.decide_direct_message_request(uuid, bigint, text) from public, anon;
grant execute on function public.get_my_direct_message_request_state(uuid) to authenticated;
grant execute on function public.decide_direct_message_request(uuid, bigint, text) to authenticated;

revoke all on function pulsechat_private.validate_direct_message_request() from public, anon, authenticated;
revoke all on function pulsechat_private.direct_request_is_accepted(uuid) from public, anon, authenticated;
revoke all on function pulsechat_private.broadcast_direct_request_change() from public, anon, authenticated;
revoke all on function pulsechat_private.close_pending_direct_request_after_block() from public, anon, authenticated;
revoke all on function pulsechat_private.guard_pending_direct_message_action() from public, anon, authenticated;
grant execute on function pulsechat_private.direct_request_is_accepted(uuid) to authenticated;

comment on table public.direct_message_requests is
  'Phase 29.6 private first-contact lifecycle; app clients use narrow RPCs only.';
commit;
