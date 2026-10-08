-- PulseChat Phase 31.2.2: account-scoped Clear chat / Delete chat.
-- Apply after Phase 31.2. Membership, shared messages and media remain intact.
begin;
create table public.personal_chat_history (
  conversation_id uuid not null,
  user_id uuid not null,
  cleared_at timestamptz not null,
  hidden boolean not null default false,
  version bigint not null default 1,
  primary key (conversation_id, user_id),
  foreign key (conversation_id, user_id)
    references public.conversation_members(conversation_id, user_id) on delete cascade
);
alter table public.personal_chat_history enable row level security;
revoke all on public.personal_chat_history from public, anon, authenticated;

create or replace function pulsechat_private.can_view_chat_message(conv uuid, sent_at timestamptz)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.conversation_members cm
    where cm.conversation_id=conv and cm.user_id=auth.uid())
    and not exists(select 1 from public.personal_chat_history h
      where h.conversation_id=conv and h.user_id=auth.uid() and sent_at <= h.cleared_at);
$$;
create or replace function pulsechat_private.is_personal_chat_visible(conv uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.conversation_members cm
    where cm.conversation_id=conv and cm.user_id=auth.uid())
    and not exists(select 1 from public.personal_chat_history h
      where h.conversation_id=conv and h.user_id=auth.uid() and h.hidden
        and not exists(select 1 from public.messages m
          where m.conversation_id=conv and m.created_at>h.cleared_at));
$$;
revoke all on function pulsechat_private.can_view_chat_message(uuid,timestamptz),
  pulsechat_private.is_personal_chat_visible(uuid) from public, anon;
grant execute on function pulsechat_private.can_view_chat_message(uuid,timestamptz),
  pulsechat_private.is_personal_chat_visible(uuid) to authenticated;

-- Serialize insertion and personal clear per conversation. Stamp after waiting
-- for the lock, so an insert begun before a clear cannot land behind its cutoff.
create or replace function pulsechat_private.serialize_personal_chat_message()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.conversation_id::text,3122));
  new.created_at := greatest(clock_timestamp(), coalesce((select max(h.cleared_at)
    + interval '1 microsecond' from public.personal_chat_history h
    where h.conversation_id=new.conversation_id), '-infinity'::timestamptz));
  return new;
end;
$$;
revoke all on function pulsechat_private.serialize_personal_chat_message() from public, anon, authenticated;
create trigger a_personal_chat_message_order before insert on public.messages
for each row execute function pulsechat_private.serialize_personal_chat_message();

create or replace function public.get_my_chat_history_state(target_conversation_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('conversation_id',cm.conversation_id,'cleared_at',h.cleared_at,
    'hidden',coalesce(h.hidden,false),'version',coalesce(h.version,0)) from public.conversation_members cm
  left join public.personal_chat_history h on h.conversation_id=cm.conversation_id and h.user_id=cm.user_id
  where cm.conversation_id=target_conversation_id and cm.user_id=auth.uid();
$$;
create or replace function public.list_my_chat_history_states()
returns setof jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('conversation_id',h.conversation_id,'cleared_at',h.cleared_at,
    'hidden',h.hidden,'version',h.version) from public.personal_chat_history h where h.user_id=auth.uid();
$$;
revoke all on function public.list_my_chat_history_states() from public,anon;
grant execute on function public.list_my_chat_history_states() to authenticated;
create or replace function public.set_my_chat_history(target_conversation_id uuid, delete_chat boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); cutoff timestamptz; result jsonb;
begin
  if actor is null then raise exception using errcode='28000',message='Authentication required.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(target_conversation_id::text,3122));
  perform 1 from public.conversation_members cm
    where cm.conversation_id=target_conversation_id and cm.user_id=actor for update;
  if not found then raise exception using errcode='42501',message='This conversation is unavailable.'; end if;
  cutoff := greatest(clock_timestamp(),coalesce((select max(m.created_at) from public.messages m
    where m.conversation_id=target_conversation_id),'-infinity'::timestamptz));
  insert into public.personal_chat_history(conversation_id,user_id,cleared_at,hidden)
    values(target_conversation_id,actor,cutoff,coalesce(delete_chat,false))
  on conflict(conversation_id,user_id) do update set cleared_at=greatest(personal_chat_history.cleared_at,excluded.cleared_at),hidden=excluded.hidden,version=personal_chat_history.version+1;
  result := public.get_my_chat_history_state(target_conversation_id);
  -- A delivery failure must not roll back a committed personal action.
  begin
    perform realtime.send(result,'personal_chat_history_changed','user:'||actor::text,true);
  exception when others then
    raise log 'PulseChat personal history broadcast unavailable';
  end;
  return result;
end;
$$;
revoke all on function public.get_my_chat_history_state(uuid), public.set_my_chat_history(uuid,boolean) from public,anon;
grant execute on function public.get_my_chat_history_state(uuid), public.set_my_chat_history(uuid,boolean) to authenticated;

-- Enforce the cutoff on raw table reads as well as SECURITY DEFINER RPCs.
create policy personal_chat_history_message_cutoff on public.messages as restrictive
for select to authenticated using(pulsechat_private.can_view_chat_message(conversation_id,created_at));


create or replace function pulsechat_private.can_access_message(target_message_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.messages m
    join public.conversation_members cm
      on cm.conversation_id = m.conversation_id
    where m.id = target_message_id
      and cm.user_id = (select auth.uid())
      and pulsechat_private.can_view_chat_message(m.conversation_id,m.created_at)
  );
$$;

create or replace function public.list_my_conversations(result_limit integer default 50)
returns table (
  conversation_id uuid,
  kind text,
  display_name text,
  username text,
  avatar_path text,
  peer_user_id uuid,
  member_count integer,
  my_role text,
  last_message_preview text,
  last_message_sender_id uuid,
  last_message_sender_name text,
  last_message_created_at timestamptz,
  last_activity_at timestamptz,
  unread_count integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    c.id,
    c.kind,
    case when c.kind = 'direct' then coalesce(peer_profile.display_name, 'PulseChat User') else coalesce(c.title, 'Group') end,
    case when c.kind = 'direct' then peer_profile.username else null end,
    case when c.kind = 'direct' then peer_profile.avatar_path else c.avatar_path end,
    case when c.kind = 'direct' then peer_member.user_id else null end,
    member_state.member_count,
    self_member.role,
    case
      when latest_message.id is null then null
      when latest_message.deleted_at is not null then 'Message deleted'
      when latest_message.message_type = 'text' then latest_message.body
      when latest_message.message_type = 'image' then case when nullif(btrim(coalesce(latest_message.body, '')), '') is null then 'Photo' else 'Photo · ' || latest_message.body end
      when latest_message.message_type = 'video' then 'Video'
      when latest_message.message_type = 'audio' then 'Audio'
      when latest_message.message_type = 'voice' then 'Voice message'
      when latest_message.message_type = 'file' then 'File'
      else 'Message'
    end,
    latest_message.sender_id,
    latest_sender.display_name,
    latest_message.created_at,
    greatest(c.last_message_at, c.created_at),
    coalesce(unread.unread_count, 0)
  from public.conversation_members self_member
  join public.conversations c on c.id = self_member.conversation_id
  left join public.conversation_members peer_member
    on c.kind = 'direct' and peer_member.conversation_id = c.id and peer_member.user_id <> self_member.user_id
  left join public.profiles peer_profile on peer_profile.id = peer_member.user_id
  left join lateral (
    select count(*)::integer as member_count
    from public.conversation_members group_member
    where group_member.conversation_id = c.id
  ) member_state on true
  left join lateral (
    select m.id, m.sender_id, m.message_type, m.body, m.created_at, m.deleted_at
    from public.messages m
    where m.conversation_id = c.id
      and pulsechat_private.can_view_chat_message(m.conversation_id,m.created_at)
    order by m.created_at desc, m.id desc
    limit 1
  ) latest_message on true
  left join public.profiles latest_sender on latest_sender.id = latest_message.sender_id
  left join lateral (
    select least(count(*), 2147483647)::integer as unread_count
    from public.message_receipts r
    join public.messages unread_message on unread_message.id = r.message_id
    where r.user_id = self_member.user_id
      and r.read_at is null
      and unread_message.conversation_id = c.id
      and pulsechat_private.can_view_chat_message(unread_message.conversation_id,unread_message.created_at)
  ) unread on true
  where pulsechat_private.is_personal_chat_visible(c.id)
    and self_member.user_id = (select auth.uid())
  order by greatest(c.last_message_at, c.created_at) desc, c.id desc
  limit least(greatest(coalesce(result_limit, 50), 1), 100);
$$;

create or replace function public.search_my_conversations(
  search_term text,
  result_limit integer default 20
)
returns table (
  conversation_id uuid,
  kind text,
  display_name text,
  username text,
  avatar_path text,
  peer_user_id uuid,
  member_count integer,
  my_role text,
  last_message_preview text,
  last_message_sender_id uuid,
  last_message_sender_name text,
  last_message_created_at timestamptz,
  last_activity_at timestamptz,
  unread_count integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  needle text;
  escaped_needle text;
  safe_limit integer;
begin
  if current_user_id is null then
    return;
  end if;

  needle := lower(btrim(coalesce(search_term, '')));
  if char_length(needle) < 2 then
    return;
  end if;

  needle := left(needle, 80);
  safe_limit := least(greatest(coalesce(result_limit, 20), 1), 30);
  escaped_needle := replace(needle, E'\\', E'\\\\');
  escaped_needle := replace(escaped_needle, '%', E'\\%');
  escaped_needle := replace(escaped_needle, '_', E'\\_');

  return query
  select
    c.id,
    c.kind,
    case
      when c.kind = 'direct' then coalesce(peer_profile.display_name, 'PulseChat User')
      else coalesce(c.title, 'Group')
    end,
    case when c.kind = 'direct' then peer_profile.username else null end,
    case when c.kind = 'direct' then peer_profile.avatar_path else c.avatar_path end,
    case when c.kind = 'direct' then peer_member.user_id else null end,
    member_state.member_count,
    self_member.role,
    case
      when latest_message.id is null then null
      when latest_message.deleted_at is not null then 'Message deleted'
      when latest_message.message_type = 'text' then latest_message.body
      when latest_message.message_type = 'image' then
        case
          when nullif(btrim(coalesce(latest_message.body, '')), '') is null then 'Photo'
          else 'Photo · ' || latest_message.body
        end
      when latest_message.message_type = 'video' then 'Video'
      when latest_message.message_type = 'audio' then 'Audio'
      when latest_message.message_type = 'voice' then 'Voice message'
      when latest_message.message_type = 'file' then 'File'
      else 'Message'
    end,
    latest_message.sender_id,
    latest_sender.display_name,
    latest_message.created_at,
    greatest(c.last_message_at, c.created_at),
    coalesce(unread.unread_count, 0)
  from public.conversation_members self_member
  join public.conversations c on c.id = self_member.conversation_id
  left join public.conversation_members peer_member
    on c.kind = 'direct'
   and peer_member.conversation_id = c.id
   and peer_member.user_id <> self_member.user_id
  left join public.profiles peer_profile on peer_profile.id = peer_member.user_id
  left join lateral (
    select count(*)::integer as member_count
    from public.conversation_members group_member
    where group_member.conversation_id = c.id
  ) member_state on true
  left join lateral (
    select m.id, m.sender_id, m.message_type, m.body, m.created_at, m.deleted_at
    from public.messages m
    where m.conversation_id = c.id
      and pulsechat_private.can_view_chat_message(m.conversation_id,m.created_at)
    order by m.created_at desc, m.id desc
    limit 1
  ) latest_message on true
  left join public.profiles latest_sender on latest_sender.id = latest_message.sender_id
  left join lateral (
    select least(count(*), 2147483647)::integer as unread_count
    from public.message_receipts r
    join public.messages unread_message on unread_message.id = r.message_id
    where r.user_id = self_member.user_id
      and r.read_at is null
      and unread_message.conversation_id = c.id
      and pulsechat_private.can_view_chat_message(unread_message.conversation_id,unread_message.created_at)
  ) unread on true
  where pulsechat_private.is_personal_chat_visible(c.id)
    and self_member.user_id = current_user_id
    and (
      (
        c.kind = 'direct'
        and (
          lower(coalesce(peer_profile.display_name, '')) like ('%' || escaped_needle || '%') escape E'\\'
          or lower(coalesce(peer_profile.username, '')) like ('%' || escaped_needle || '%') escape E'\\'
        )
      )
      or (
        c.kind = 'group'
        and lower(coalesce(c.title, '')) like ('%' || escaped_needle || '%') escape E'\\'
      )
    )
  order by
    case
      when c.kind = 'direct' and lower(coalesce(peer_profile.username, '')) = needle then 0
      when c.kind = 'direct' and lower(coalesce(peer_profile.display_name, '')) = needle then 1
      when c.kind = 'group' and lower(coalesce(c.title, '')) = needle then 1
      when c.kind = 'direct' and lower(coalesce(peer_profile.display_name, '')) like (escaped_needle || '%') escape E'\\' then 2
      when c.kind = 'group' and lower(coalesce(c.title, '')) like (escaped_needle || '%') escape E'\\' then 2
      else 3
    end,
    greatest(c.last_message_at, c.created_at) desc,
    c.id desc
  limit safe_limit;
end;
$$;

create or replace function public.list_conversation_messages(
  target_conversation_id uuid,
  before_created_at timestamptz default null,
  before_id uuid default null,
  result_limit integer default 30
)
returns table (
  id uuid,
  conversation_id uuid,
  sender_id uuid,
  sender_display_name text,
  sender_avatar_path text,
  client_message_id uuid,
  message_type text,
  body text,
  reply_to_message_id uuid,
  created_at timestamptz,
  edited_at timestamptz,
  deleted_at timestamptz,
  delivery_status text,
  attachment_id uuid,
  attachment_storage_bucket text,
  attachment_storage_path text,
  attachment_mime_type text,
  attachment_file_name text,
  attachment_file_size bigint,
  attachment_width integer,
  attachment_height integer,
  attachment_duration_ms integer,
  reply_sender_id uuid,
  reply_sender_display_name text,
  reply_message_type text,
  reply_body text,
  reply_deleted_at timestamptz,
  reaction_counts jsonb,
  my_reaction text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    m.id,
    m.conversation_id,
    m.sender_id,
    sender_profile.display_name,
    sender_profile.avatar_path,
    m.client_message_id,
    m.message_type,
    case when m.deleted_at is null then m.body else null end,
    m.reply_to_message_id,
    m.created_at,
    m.edited_at,
    m.deleted_at,
    case
      when m.sender_id is distinct from (select auth.uid()) then null
      when receipt_state.recipient_count = 0 then 'sent'
      when receipt_state.read_count = receipt_state.recipient_count then 'read'
      when receipt_state.delivered_count = receipt_state.recipient_count then 'delivered'
      else 'sent'
    end,
    case when m.deleted_at is null then attachment.id else null end,
    case when m.deleted_at is null then attachment.storage_bucket else null end,
    case when m.deleted_at is null then attachment.storage_path else null end,
    case when m.deleted_at is null then attachment.mime_type else null end,
    case when m.deleted_at is null then attachment.file_name else null end,
    case when m.deleted_at is null then attachment.file_size else null end,
    case when m.deleted_at is null then attachment.width else null end,
    case when m.deleted_at is null then attachment.height else null end,
    case when m.deleted_at is null then attachment.duration_ms else null end,
    reply_message.sender_id,
    reply_profile.display_name,
    reply_message.message_type,
    case when reply_message.deleted_at is null then reply_message.body else null end,
    reply_message.deleted_at,
    coalesce(reaction_state.counts, '[]'::jsonb),
    my_reaction.emoji
  from public.messages m
  left join public.profiles sender_profile on sender_profile.id = m.sender_id
  left join lateral (
    select count(*)::integer recipient_count,
           count(*) filter (where r.delivered_at is not null)::integer delivered_count,
           count(*) filter (where r.read_at is not null)::integer read_count
    from public.message_receipts r where r.message_id = m.id
  ) receipt_state on true
  left join lateral (
    select a.* from public.attachments a
    where a.message_id = m.id
    order by a.created_at asc, a.id asc limit 1
  ) attachment on true
  left join public.messages reply_message
    on reply_message.id = m.reply_to_message_id and reply_message.conversation_id = m.conversation_id
    and pulsechat_private.can_view_chat_message(reply_message.conversation_id,reply_message.created_at)
  left join public.profiles reply_profile on reply_profile.id = reply_message.sender_id
  left join lateral (
    select jsonb_agg(jsonb_build_object('emoji', grouped.emoji, 'count', grouped.reaction_count)
      order by grouped.reaction_count desc, grouped.emoji asc) counts
    from (
      select r.emoji, count(*)::integer reaction_count
      from public.message_reactions r where r.message_id = m.id group by r.emoji
    ) grouped
  ) reaction_state on true
  left join public.message_reactions my_reaction
    on my_reaction.message_id = m.id and my_reaction.user_id = (select auth.uid())
  where pulsechat_private.can_view_chat_message(m.conversation_id,m.created_at)
    and m.conversation_id = target_conversation_id
    and exists (
      select 1 from public.conversation_members access_member
      where access_member.conversation_id = target_conversation_id
        and access_member.user_id = (select auth.uid())
    )
    and (
      before_created_at is null
      or m.created_at < before_created_at
      or (m.created_at = before_created_at and before_id is not null and m.id < before_id)
    )
  order by m.created_at desc, m.id desc
  limit least(greatest(coalesce(result_limit, 30), 1), 50);
$$;

create or replace function public.get_message_detail(target_message_id uuid)
returns table (
  id uuid,
  conversation_id uuid,
  sender_id uuid,
  sender_display_name text,
  sender_avatar_path text,
  client_message_id uuid,
  message_type text,
  body text,
  reply_to_message_id uuid,
  created_at timestamptz,
  edited_at timestamptz,
  deleted_at timestamptz,
  delivery_status text,
  attachment_id uuid,
  attachment_storage_bucket text,
  attachment_storage_path text,
  attachment_mime_type text,
  attachment_file_name text,
  attachment_file_size bigint,
  attachment_width integer,
  attachment_height integer,
  attachment_duration_ms integer,
  reply_sender_id uuid,
  reply_sender_display_name text,
  reply_message_type text,
  reply_body text,
  reply_deleted_at timestamptz,
  reaction_counts jsonb,
  my_reaction text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    m.id,
    m.conversation_id,
    m.sender_id,
    sender_profile.display_name,
    sender_profile.avatar_path,
    m.client_message_id,
    m.message_type,
    case when m.deleted_at is null then m.body else null end,
    m.reply_to_message_id,
    m.created_at,
    m.edited_at,
    m.deleted_at,
    case
      when m.sender_id is distinct from (select auth.uid()) then null
      when receipt_state.recipient_count = 0 then 'sent'
      when receipt_state.read_count = receipt_state.recipient_count then 'read'
      when receipt_state.delivered_count = receipt_state.recipient_count then 'delivered'
      else 'sent'
    end,
    case when m.deleted_at is null then attachment.id else null end,
    case when m.deleted_at is null then attachment.storage_bucket else null end,
    case when m.deleted_at is null then attachment.storage_path else null end,
    case when m.deleted_at is null then attachment.mime_type else null end,
    case when m.deleted_at is null then attachment.file_name else null end,
    case when m.deleted_at is null then attachment.file_size else null end,
    case when m.deleted_at is null then attachment.width else null end,
    case when m.deleted_at is null then attachment.height else null end,
    case when m.deleted_at is null then attachment.duration_ms else null end,
    reply_message.sender_id,
    reply_profile.display_name,
    reply_message.message_type,
    case when reply_message.deleted_at is null then reply_message.body else null end,
    reply_message.deleted_at,
    coalesce(reaction_state.counts, '[]'::jsonb),
    my_reaction.emoji
  from public.messages m
  left join public.profiles sender_profile on sender_profile.id = m.sender_id
  left join lateral (
    select count(*)::integer recipient_count,
           count(*) filter (where r.delivered_at is not null)::integer delivered_count,
           count(*) filter (where r.read_at is not null)::integer read_count
    from public.message_receipts r where r.message_id = m.id
  ) receipt_state on true
  left join lateral (
    select a.* from public.attachments a
    where a.message_id = m.id
    order by a.created_at asc, a.id asc limit 1
  ) attachment on true
  left join public.messages reply_message
    on reply_message.id = m.reply_to_message_id and reply_message.conversation_id = m.conversation_id
    and pulsechat_private.can_view_chat_message(reply_message.conversation_id,reply_message.created_at)
  left join public.profiles reply_profile on reply_profile.id = reply_message.sender_id
  left join lateral (
    select jsonb_agg(jsonb_build_object('emoji', grouped.emoji, 'count', grouped.reaction_count)
      order by grouped.reaction_count desc, grouped.emoji asc) counts
    from (
      select r.emoji, count(*)::integer reaction_count
      from public.message_reactions r where r.message_id = m.id group by r.emoji
    ) grouped
  ) reaction_state on true
  left join public.message_reactions my_reaction
    on my_reaction.message_id = m.id and my_reaction.user_id = (select auth.uid())
  where pulsechat_private.can_view_chat_message(m.conversation_id,m.created_at)
    and m.id = target_message_id
    and exists (
      select 1 from public.conversation_members access_member
      where access_member.conversation_id = m.conversation_id
        and access_member.user_id = (select auth.uid())
    )
  limit 1;
$$;

create or replace function public.search_my_messages(
  search_term text,
  before_created_at timestamptz default null,
  before_id uuid default null,
  result_limit integer default 20
)
returns table (
  message_id uuid,
  conversation_id uuid,
  conversation_kind text,
  conversation_display_name text,
  conversation_avatar_path text,
  sender_id uuid,
  sender_display_name text,
  sender_avatar_path text,
  message_type text,
  body text,
  match_snippet text,
  created_at timestamptz,
  edited_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  needle text;
  escaped_needle text;
  safe_limit integer;
begin
  if current_user_id is null then
    return;
  end if;

  needle := lower(btrim(coalesce(search_term, '')));
  if char_length(needle) < 2 then
    return;
  end if;

  needle := left(needle, 100);
  safe_limit := least(greatest(coalesce(result_limit, 20), 1), 30);
  escaped_needle := replace(needle, E'\\', E'\\\\');
  escaped_needle := replace(escaped_needle, '%', E'\\%');
  escaped_needle := replace(escaped_needle, '_', E'\\_');

  return query
  select
    m.id,
    m.conversation_id,
    c.kind,
    case
      when c.kind = 'direct' then coalesce(peer_profile.display_name, 'PulseChat User')
      else coalesce(c.title, 'Group')
    end,
    case when c.kind = 'direct' then peer_profile.avatar_path else c.avatar_path end,
    m.sender_id,
    sender_profile.display_name,
    sender_profile.avatar_path,
    m.message_type,
    m.body,
    substring(
      m.body
      from greatest(strpos(lower(m.body), needle) - 55, 1)
      for 220
    ),
    m.created_at,
    m.edited_at
  from public.messages m
  join public.conversations c on c.id = m.conversation_id
  join public.conversation_members self_member
    on self_member.conversation_id = m.conversation_id
   and self_member.user_id = current_user_id
  left join public.conversation_members peer_member
    on c.kind = 'direct'
   and peer_member.conversation_id = c.id
   and peer_member.user_id <> current_user_id
  left join public.profiles peer_profile on peer_profile.id = peer_member.user_id
  left join public.profiles sender_profile on sender_profile.id = m.sender_id
  where pulsechat_private.can_view_chat_message(m.conversation_id,m.created_at)
    and m.deleted_at is null
    and m.body is not null
    and lower(m.body) like ('%' || escaped_needle || '%') escape E'\\'
    and (
      before_created_at is null
      or m.created_at < before_created_at
      or (
        m.created_at = before_created_at
        and before_id is not null
        and m.id < before_id
      )
    )
  order by m.created_at desc, m.id desc
  limit safe_limit;
end;
$$;

create or replace function public.get_message_window(
  focus_message_id uuid,
  before_count integer default 18,
  after_count integer default 18
)
returns table (
  id uuid,
  conversation_id uuid,
  sender_id uuid,
  sender_display_name text,
  sender_avatar_path text,
  client_message_id uuid,
  message_type text,
  body text,
  reply_to_message_id uuid,
  created_at timestamptz,
  edited_at timestamptz,
  deleted_at timestamptz,
  delivery_status text,
  attachment_id uuid,
  attachment_storage_bucket text,
  attachment_storage_path text,
  attachment_mime_type text,
  attachment_file_name text,
  attachment_file_size bigint,
  attachment_width integer,
  attachment_height integer,
  attachment_duration_ms integer,
  reply_sender_id uuid,
  reply_sender_display_name text,
  reply_message_type text,
  reply_body text,
  reply_deleted_at timestamptz,
  reaction_counts jsonb,
  my_reaction text
)
language sql
stable
security definer
set search_path = ''
as $$
  with anchor as (
    select m.id, m.conversation_id, m.created_at
    from public.messages m
    where pulsechat_private.can_view_chat_message(m.conversation_id,m.created_at)
      and m.id = focus_message_id
      and m.deleted_at is null
      and exists (
        select 1
        from public.conversation_members access_member
        where access_member.conversation_id = m.conversation_id
          and access_member.user_id = (select auth.uid())
      )
    limit 1
  ),
  window_ids as (
    (
      select m.id
      from public.messages m
      join anchor a on a.conversation_id = m.conversation_id
      where pulsechat_private.can_view_chat_message(m.conversation_id,m.created_at)
        and (m.created_at < a.created_at or (m.created_at = a.created_at and m.id <= a.id))
      order by m.created_at desc, m.id desc
      limit least(greatest(coalesce(before_count, 18), 1), 30) + 1
    )
    union
    (
      select m.id
      from public.messages m
      join anchor a on a.conversation_id = m.conversation_id
      where pulsechat_private.can_view_chat_message(m.conversation_id,m.created_at)
        and (m.created_at > a.created_at or (m.created_at = a.created_at and m.id > a.id))
      order by m.created_at asc, m.id asc
      limit least(greatest(coalesce(after_count, 18), 0), 30)
    )
  )
  select
    m.id,
    m.conversation_id,
    m.sender_id,
    sender_profile.display_name,
    sender_profile.avatar_path,
    m.client_message_id,
    m.message_type,
    case when m.deleted_at is null then m.body else null end,
    m.reply_to_message_id,
    m.created_at,
    m.edited_at,
    m.deleted_at,
    case
      when m.sender_id is distinct from (select auth.uid()) then null
      when receipt_state.recipient_count = 0 then 'sent'
      when receipt_state.read_count = receipt_state.recipient_count then 'read'
      when receipt_state.delivered_count = receipt_state.recipient_count then 'delivered'
      else 'sent'
    end,
    case when m.deleted_at is null then attachment.id else null end,
    case when m.deleted_at is null then attachment.storage_bucket else null end,
    case when m.deleted_at is null then attachment.storage_path else null end,
    case when m.deleted_at is null then attachment.mime_type else null end,
    case when m.deleted_at is null then attachment.file_name else null end,
    case when m.deleted_at is null then attachment.file_size else null end,
    case when m.deleted_at is null then attachment.width else null end,
    case when m.deleted_at is null then attachment.height else null end,
    case when m.deleted_at is null then attachment.duration_ms else null end,
    reply_message.sender_id,
    reply_profile.display_name,
    reply_message.message_type,
    case when reply_message.deleted_at is null then reply_message.body else null end,
    reply_message.deleted_at,
    coalesce(reaction_state.counts, '[]'::jsonb),
    my_reaction.emoji
  from public.messages m
  join window_ids selected on selected.id = m.id
  left join public.profiles sender_profile on sender_profile.id = m.sender_id
  left join lateral (
    select
      count(*)::integer recipient_count,
      count(*) filter (where r.delivered_at is not null)::integer delivered_count,
      count(*) filter (where r.read_at is not null)::integer read_count
    from public.message_receipts r
    where r.message_id = m.id
  ) receipt_state on true
  left join lateral (
    select a.*
    from public.attachments a
    where a.message_id = m.id
    order by a.created_at asc, a.id asc
    limit 1
  ) attachment on true
  left join public.messages reply_message
    on reply_message.id = m.reply_to_message_id
   and reply_message.conversation_id = m.conversation_id
    and pulsechat_private.can_view_chat_message(reply_message.conversation_id,reply_message.created_at)
  left join public.profiles reply_profile on reply_profile.id = reply_message.sender_id
  left join lateral (
    select jsonb_agg(
      jsonb_build_object('emoji', grouped.emoji, 'count', grouped.reaction_count)
      order by grouped.reaction_count desc, grouped.emoji asc
    ) counts
    from (
      select r.emoji, count(*)::integer reaction_count
      from public.message_reactions r
      where r.message_id = m.id
      group by r.emoji
    ) grouped
  ) reaction_state on true
  left join public.message_reactions my_reaction
    on my_reaction.message_id = m.id
   and my_reaction.user_id = (select auth.uid())
  order by m.created_at desc, m.id desc;
$$;

create or replace function public.get_my_total_unread_count()
returns integer language sql stable security definer set search_path='' as $$
select least(count(*),2147483647)::integer from public.message_receipts r
join public.messages m on m.id=r.message_id
where r.user_id=auth.uid() and r.read_at is null
  and pulsechat_private.can_view_chat_message(m.conversation_id,m.created_at)
  and pulsechat_private.is_personal_chat_visible(m.conversation_id);
$$;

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
  update public.personal_chat_history h set hidden=false,version=h.version+1
  where h.conversation_id=result_conversation_id and h.user_id=actor_user_id;
  return result_conversation_id;
end;
$$;

create or replace function pulsechat_private.can_read_chat_media_object(target_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.attachments a
    join public.messages m on m.id = a.message_id
    join public.conversation_members cm
      on cm.conversation_id = m.conversation_id
     and cm.user_id = (select auth.uid())
    where a.storage_bucket = 'chat-media'
      and a.storage_path = target_name
      and m.deleted_at is null
      and pulsechat_private.can_view_chat_message(m.conversation_id,m.created_at)
  );
$$;

revoke all on function pulsechat_private.can_read_chat_media_object(text) from public,anon;
grant execute on function pulsechat_private.can_read_chat_media_object(text) to authenticated;

create or replace function public.get_push_unread_counts(target_user_ids uuid[])
returns table(user_id uuid,unread_count integer) language sql stable security definer set search_path='' as $$
select target.user_id,least(count(m.id),2147483647)::integer
from unnest(target_user_ids) as target(user_id)
left join public.message_receipts r on r.user_id=target.user_id and r.read_at is null
left join public.messages m on m.id=r.message_id
  and exists(select 1 from public.conversation_members cm
    where cm.conversation_id=m.conversation_id and cm.user_id=target.user_id)
  and not exists(select 1 from public.personal_chat_history h
    where h.conversation_id=m.conversation_id and h.user_id=target.user_id and m.created_at<=h.cleared_at)
group by target.user_id;
$$;
revoke all on function public.get_push_unread_counts(uuid[]) from public,anon,authenticated;
grant execute on function public.get_push_unread_counts(uuid[]) to service_role;

commit;
