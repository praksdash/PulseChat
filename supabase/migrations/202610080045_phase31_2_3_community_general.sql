-- Phase 31.2.3. Apply after Phase 31.2.2. Community-managed General.
begin;
create table public.community_general_conversations(
 community_id uuid primary key references public.communities(id) on delete cascade,
 conversation_id uuid not null unique references public.conversations(id) on delete cascade
);
alter table public.community_general_conversations enable row level security;
revoke all on public.community_general_conversations from public,anon,authenticated;
-- Keep personal cutoffs when suspension removes a conversation membership.
-- Independent foreign keys still clean up deleted conversations and accounts.
alter table public.personal_chat_history drop constraint personal_chat_history_conversation_id_user_id_fkey;
alter table public.personal_chat_history
 add foreign key(conversation_id) references public.conversations(id) on delete cascade,
 add foreign key(user_id) references auth.users(id) on delete cascade;

create function pulsechat_private.assert_unmanaged_group(conv uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.community_general_conversations where conversation_id=conv) then
  raise exception using errcode='42501',message='General is managed through the community.';
 end if;
end;
$$;

-- Shared community locks serialize access changes with archival.
-- Sync one affected member so simultaneous approvals cannot undo each other.
create function pulsechat_private.sync_general_member(community uuid,member_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare conv uuid; active boolean; changed integer;
begin
 select c.status='active' into active from public.communities c where c.id=community for share;
 select conversation_id into conv from public.community_general_conversations where community_id=community;
 if conv is null then return; end if;
 if active and exists(select 1 from public.community_memberships m where m.community_id=community and m.user_id=member_id and m.status='approved') then
  -- Community roles remain authoritative; chat ownership repair must not own General.
  insert into public.conversation_members(conversation_id,user_id,role) values(conv,member_id,'member') on conflict do nothing;
  get diagnostics changed=row_count;
  if changed>0 then perform pulsechat_private.safe_group_event(member_id,conv,'added'); end if;
 else
  delete from public.conversation_members where conversation_id=conv and user_id=member_id;
  get diagnostics changed=row_count;
  if changed>0 then perform pulsechat_private.safe_group_event(member_id,conv,'removed'); end if;
 end if;
end;
$$;

create function pulsechat_private.ensure_general(community uuid) returns void
language plpgsql security definer set search_path='' as $$
declare c public.communities%rowtype; conv uuid; member_id uuid;
begin
 select * into c from public.communities where id=community for update;
 if not found then return; end if;
 select conversation_id into conv from public.community_general_conversations where community_id=community;
 if conv is null then
  insert into public.conversations(kind,title,created_by) values('group',left(c.name,90)||' · General',c.created_by_user_id) returning id into conv;
  insert into public.community_general_conversations values(community,conv);
 else
  update public.conversations set title=left(c.name,90)||' · General' where id=conv;
 end if;
 for member_id in select user_id from public.community_memberships where community_id=community
  union select user_id from public.conversation_members where conversation_id=conv
 loop perform pulsechat_private.sync_general_member(community,member_id); end loop;
end;
$$;

create function pulsechat_private.general_container_changed() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='DELETE' then
  delete from public.conversations c using public.community_general_conversations g where g.community_id=old.id and c.id=g.conversation_id;
  return old;
 end if;
 perform pulsechat_private.ensure_general(new.id); return new;
end;
$$;
create trigger general_container_changed after insert or update of name,status on public.communities
for each row execute function pulsechat_private.general_container_changed();
create trigger general_container_deleted before delete on public.communities
for each row execute function pulsechat_private.general_container_changed();

create function pulsechat_private.general_membership_changed() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='DELETE' then perform pulsechat_private.sync_general_member(old.community_id,old.user_id);return old;end if;
 perform pulsechat_private.sync_general_member(new.community_id,new.user_id);return new;
end;
$$;
create trigger general_membership_changed after insert or update of status or delete on public.community_memberships
for each row execute function pulsechat_private.general_membership_changed();

create function pulsechat_private.guard_general_member() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.community_general_conversations where conversation_id=new.conversation_id)
 and (new.role<>'member' or not exists(select 1 from public.community_general_conversations g
 join public.communities c on c.id=g.community_id and c.status='active'
 join public.community_memberships m on m.community_id=c.id and m.user_id=new.user_id and m.status='approved'
 where g.conversation_id=new.conversation_id)) then
 raise exception using errcode='42501',message='Approved community membership is required for General.';
 end if;
 return new;
end;
$$;
create trigger guard_general_member before insert or update on public.conversation_members
for each row execute function pulsechat_private.guard_general_member();

-- Recheck membership under row locks even for privileged image-message inserts.
create function pulsechat_private.guard_general_message() returns trigger
language plpgsql security definer set search_path='' as $$
declare community uuid; state text; member_state text;
begin
 select community_id into community from public.community_general_conversations where conversation_id=new.conversation_id;
 if community is null then return new;end if;
 select status into state from public.communities where id=community for share;
 select status into member_state from public.community_memberships where community_id=community and user_id=new.sender_id for share;
 if state is distinct from 'active' or member_state is distinct from 'approved' then
 raise exception using errcode='42501',message='Approved community membership is required to send in General.';end if;
 return new;
end;
$$;
create trigger b_guard_general_message before insert on public.messages for each row execute function pulsechat_private.guard_general_message();
revoke all on function pulsechat_private.assert_unmanaged_group(uuid),pulsechat_private.sync_general_member(uuid,uuid),
 pulsechat_private.ensure_general(uuid),pulsechat_private.general_container_changed(),pulsechat_private.general_membership_changed(),
 pulsechat_private.guard_general_member(),pulsechat_private.guard_general_message() from public,anon,authenticated;
do $$declare community uuid;begin
 for community in select id from public.communities loop perform pulsechat_private.ensure_general(community);end loop;
end;$$;

create function public.get_my_community_general_conversation(target_community_id uuid) returns jsonb
language sql stable security definer set search_path='' as $$
select jsonb_build_object('community_id',c.id,'conversation_id',g.conversation_id,'display_name',conv.title)
from public.communities c join public.community_general_conversations g on g.community_id=c.id
join public.conversations conv on conv.id=g.conversation_id
join public.community_memberships m on m.community_id=c.id and m.user_id=auth.uid() and m.status='approved'
join public.conversation_members cm on cm.conversation_id=g.conversation_id and cm.user_id=m.user_id
where c.id=target_community_id and c.status='active';
$$;
create function public.get_my_community_discussion_context(target_conversation_id uuid) returns jsonb
language sql stable security definer set search_path='' as $$
select public.get_my_community_general_conversation(community_id) from public.community_general_conversations where conversation_id=target_conversation_id;
$$;
create function public.list_my_community_discussion_access() returns setof jsonb
language sql stable security definer set search_path='' as $$
select jsonb_build_object('conversation_id',g.conversation_id,'allowed',m.status='approved' and c.status='active','changed_at',greatest(m.updated_at,c.updated_at))
from public.community_memberships m join public.communities c on c.id=m.community_id
join public.community_general_conversations g on g.community_id=c.id where m.user_id=auth.uid();
$$;
revoke all on function public.get_my_community_general_conversation(uuid),public.get_my_community_discussion_context(uuid),public.list_my_community_discussion_access() from public,anon;
grant execute on function public.get_my_community_general_conversation(uuid),public.get_my_community_discussion_context(uuid),public.list_my_community_discussion_access() to authenticated;

create or replace function public.add_group_members(
  target_conversation_id uuid,
  new_user_ids uuid[]
)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  actor_group_role text;
  candidates uuid[];
  candidate_count integer;
  valid_count integer;
  existing_count integer;
  inserted_count integer := 0;
  member_id uuid;
begin
  perform pulsechat_private.assert_unmanaged_group(target_conversation_id);
  if current_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;

  actor_group_role := pulsechat_private.group_role(target_conversation_id, current_user_id);
  if actor_group_role is null or actor_group_role not in ('owner', 'admin') then
    raise exception using errcode = '42501', message = 'Only group admins can add members.';
  end if;

  select coalesce(array_agg(distinct candidate order by candidate), '{}'::uuid[])
    into candidates
  from unnest(coalesce(new_user_ids, '{}'::uuid[])) as u(candidate)
  where candidate is not null
    and candidate <> current_user_id
    and not exists (
      select 1 from public.conversation_members cm
      where cm.conversation_id = target_conversation_id
        and cm.user_id = candidate
    );

  candidate_count := coalesce(array_length(candidates, 1), 0);
  if candidate_count = 0 then return 0; end if;

  existing_count := pulsechat_private.group_member_count(target_conversation_id);
  if existing_count + candidate_count > 100 then
    raise exception using errcode = '22023', message = 'A group can contain at most 100 members.';
  end if;

  select count(*)::integer into valid_count
  from public.profiles p
  where p.id = any(candidates);

  if valid_count <> candidate_count then
    raise exception using errcode = '22023', message = 'One or more selected users are unavailable.';
  end if;

  insert into public.conversation_members (conversation_id, user_id, role)
  select target_conversation_id, candidate, 'member'
  from unnest(candidates) as u(candidate)
  on conflict (conversation_id, user_id) do nothing;

  get diagnostics inserted_count = row_count;

  foreach member_id in array candidates loop
    perform pulsechat_private.safe_group_event(member_id, target_conversation_id, 'added');
  end loop;

  for member_id in
    select cm.user_id from public.conversation_members cm
    where cm.conversation_id = target_conversation_id
  loop
    perform pulsechat_private.safe_group_event(member_id, target_conversation_id, 'members_updated');
  end loop;

  return inserted_count;
end;
$$;

create or replace function public.remove_group_member(
  target_conversation_id uuid,
  target_user_id uuid
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  actor_group_role text;
  target_role text;
  member_id uuid;
begin
  perform pulsechat_private.assert_unmanaged_group(target_conversation_id);
  if current_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;

  if target_user_id = current_user_id then
    raise exception using errcode = '22023', message = 'Use Leave group to remove yourself.';
  end if;

  actor_group_role := pulsechat_private.group_role(target_conversation_id, current_user_id);
  target_role := pulsechat_private.group_role(target_conversation_id, target_user_id);

  if actor_group_role is null or actor_group_role not in ('owner', 'admin') then
    raise exception using errcode = '42501', message = 'Only group admins can remove members.';
  end if;

  if target_role is null then return; end if;
  if target_role = 'owner' then
    raise exception using errcode = '42501', message = 'The group owner cannot be removed.';
  end if;
  if actor_group_role = 'admin' and target_role <> 'member' then
    raise exception using errcode = '42501', message = 'Admins can remove regular members only.';
  end if;

  delete from public.message_receipts r
  using public.messages m
  where r.message_id = m.id
    and m.conversation_id = target_conversation_id
    and r.user_id = target_user_id;

  delete from public.conversation_members cm
  where cm.conversation_id = target_conversation_id
    and cm.user_id = target_user_id;

  perform pulsechat_private.safe_group_event(target_user_id, target_conversation_id, 'removed');
  for member_id in
    select cm.user_id from public.conversation_members cm
    where cm.conversation_id = target_conversation_id
  loop
    perform pulsechat_private.safe_group_event(member_id, target_conversation_id, 'members_updated');
  end loop;
end;
$$;

create or replace function public.set_group_member_role(
  target_conversation_id uuid,
  target_user_id uuid,
  target_role text
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  actor_group_role text;
  existing_role text;
  member_id uuid;
begin
  perform pulsechat_private.assert_unmanaged_group(target_conversation_id);
  if current_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;

  actor_group_role := pulsechat_private.group_role(target_conversation_id, current_user_id);
  if actor_group_role <> 'owner' then
    raise exception using errcode = '42501', message = 'Only the group owner can change admin roles.';
  end if;

  if target_user_id = current_user_id then
    raise exception using errcode = '22023', message = 'The owner role cannot be changed here.';
  end if;

  if target_role is null or target_role not in ('member', 'admin') then
    raise exception using errcode = '22023', message = 'Role must be member or admin.';
  end if;

  existing_role := pulsechat_private.group_role(target_conversation_id, target_user_id);
  if existing_role is null then
    raise exception using errcode = '22023', message = 'This user is not a group member.';
  end if;
  if existing_role = 'owner' then
    raise exception using errcode = '22023', message = 'Use ownership transfer instead.';
  end if;

  update public.conversation_members cm
  set role = target_role
  where cm.conversation_id = target_conversation_id
    and cm.user_id = target_user_id;

  for member_id in
    select cm.user_id from public.conversation_members cm
    where cm.conversation_id = target_conversation_id
  loop
    perform pulsechat_private.safe_group_event(member_id, target_conversation_id, 'roles_updated');
  end loop;
end;
$$;

create or replace function public.transfer_group_ownership(
  target_conversation_id uuid,
  target_user_id uuid
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  actor_group_role text;
  target_role text;
  member_id uuid;
begin
  perform pulsechat_private.assert_unmanaged_group(target_conversation_id);
  if current_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;

  actor_group_role := pulsechat_private.group_role(target_conversation_id, current_user_id);
  target_role := pulsechat_private.group_role(target_conversation_id, target_user_id);

  if actor_group_role <> 'owner' then
    raise exception using errcode = '42501', message = 'Only the current owner can transfer ownership.';
  end if;
  if target_user_id = current_user_id or target_role is null or target_role not in ('member', 'admin') then
    raise exception using errcode = '22023', message = 'Choose another current group member.';
  end if;

  update public.conversation_members
  set role = case
    when user_id = current_user_id then 'admin'
    when user_id = target_user_id then 'owner'
    else role
  end
  where conversation_id = target_conversation_id
    and user_id in (current_user_id, target_user_id);

  for member_id in
    select cm.user_id from public.conversation_members cm
    where cm.conversation_id = target_conversation_id
  loop
    perform pulsechat_private.safe_group_event(member_id, target_conversation_id, 'ownership_transferred');
  end loop;
end;
$$;

create or replace function public.leave_group_conversation(target_conversation_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  actor_group_role text;
  remaining_count integer;
  member_id uuid;
begin
  perform pulsechat_private.assert_unmanaged_group(target_conversation_id);
  if current_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;

  actor_group_role := pulsechat_private.group_role(target_conversation_id, current_user_id);
  if actor_group_role is null then return; end if;

  remaining_count := pulsechat_private.group_member_count(target_conversation_id) - 1;
  if actor_group_role = 'owner' and remaining_count > 0 then
    raise exception using errcode = '22023', message = 'Transfer ownership before leaving the group.';
  end if;

  if actor_group_role = 'owner' and remaining_count = 0 then
    delete from public.conversations c where c.id = target_conversation_id and c.kind = 'group';
    return;
  end if;

  delete from public.message_receipts r
  using public.messages m
  where r.message_id = m.id
    and m.conversation_id = target_conversation_id
    and r.user_id = current_user_id;

  delete from public.conversation_members cm
  where cm.conversation_id = target_conversation_id
    and cm.user_id = current_user_id;

  perform pulsechat_private.safe_group_event(current_user_id, target_conversation_id, 'left');
  for member_id in
    select cm.user_id from public.conversation_members cm
    where cm.conversation_id = target_conversation_id
  loop
    perform pulsechat_private.safe_group_event(member_id, target_conversation_id, 'members_updated');
  end loop;
end;
$$;

create or replace function public.update_group_profile(
  target_conversation_id uuid,
  target_title text,
  target_avatar_path text default null
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  actor_group_role text;
  normalized_title text := btrim(coalesce(target_title, ''));
  member_id uuid;
begin
  perform pulsechat_private.assert_unmanaged_group(target_conversation_id);
  if current_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;

  actor_group_role := pulsechat_private.group_role(target_conversation_id, current_user_id);
  if actor_group_role is null or actor_group_role not in ('owner', 'admin') then
    raise exception using errcode = '42501', message = 'Only group admins can edit group details.';
  end if;

  if char_length(normalized_title) not between 1 and 100 then
    raise exception using errcode = '22023', message = 'Group name must contain 1 to 100 characters.';
  end if;

  if target_avatar_path is not null
     and target_avatar_path not like target_conversation_id::text || '/%' then
    raise exception using errcode = '22023', message = 'Invalid group avatar path.';
  end if;

  update public.conversations c
  set title = normalized_title,
      avatar_path = target_avatar_path
  where c.id = target_conversation_id
    and c.kind = 'group';

  if not found then
    raise exception using errcode = '22023', message = 'Group not found.';
  end if;

  begin
    perform realtime.send(
      jsonb_build_object('conversation_id', target_conversation_id),
      'group_updated',
      'conversation:' || target_conversation_id::text,
      true
    );
  exception when others then null;
  end;

  for member_id in
    select cm.user_id from public.conversation_members cm
    where cm.conversation_id = target_conversation_id
  loop
    perform pulsechat_private.safe_group_event(member_id, target_conversation_id, 'group_updated');
  end loop;
end;
$$;
commit;
