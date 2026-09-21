-- PulseChat Phase 31.1: private community PDF document library.
-- Run AFTER 202609210041_phase30_7_community_emergency_alerts.sql.
-- Owners/admins upload bounded PDF files; approved members can list and open
-- them through short-lived signed URLs. Editing, replacement, deletion,
-- folders, resident uploads, comments, search and malware scanning are out of
-- scope for this micro-phase.

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'community-documents',
  'community-documents',
  false,
  10485760,
  array['application/pdf']::text[]
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.community_documents (
  id uuid primary key,
  community_id uuid not null references public.communities(id) on delete cascade,
  uploaded_by_user_id uuid references auth.users(id) on delete set null,
  title text not null,
  storage_bucket text not null default 'community-documents',
  storage_path text not null unique,
  file_name text not null,
  mime_type text not null default 'application/pdf',
  file_size bigint not null,
  created_at timestamptz not null default now(),
  constraint community_documents_title_check
    check (char_length(title) between 2 and 120 and title = btrim(title)),
  constraint community_documents_bucket_check
    check (storage_bucket = 'community-documents'),
  constraint community_documents_path_check
    check (storage_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.pdf$'),
  constraint community_documents_file_name_check
    check (
      char_length(file_name) between 1 and 160
      and file_name = btrim(file_name)
      and lower(file_name) like '%.pdf'
      and file_name !~ '[[:cntrl:]]'
    ),
  constraint community_documents_mime_check
    check (mime_type = 'application/pdf'),
  constraint community_documents_size_check
    check (file_size between 1 and 10485760)
);

create index if not exists community_documents_feed_idx
  on public.community_documents (community_id, created_at desc, id desc);

alter table public.community_documents enable row level security;
revoke all on table public.community_documents from public, anon, authenticated;

create or replace function pulsechat_private.can_access_community_document_object(
  target_name text,
  require_administrator boolean default false
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    coalesce(target_name, '') ~
      '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.pdf$'
    and exists (
      select 1
      from public.community_memberships membership
      join public.communities community on community.id = membership.community_id
      where membership.user_id = (select auth.uid())
        and membership.status = 'approved'
        and community.status = 'active'
        and membership.community_id::text = split_part(target_name, '/', 1)
        and (
          not require_administrator
          or (
            membership.role in ('owner', 'admin')
            and split_part(target_name, '/', 2) = (select auth.uid())::text
          )
        )
    );
$$;

create or replace function pulsechat_private.can_delete_uncommitted_community_document_object(
  target_name text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    pulsechat_private.can_access_community_document_object(target_name, true)
    and not exists (
      select 1
      from public.community_documents document
      where document.storage_bucket = 'community-documents'
        and document.storage_path = target_name
    );
$$;

drop policy if exists "pulsechat_members_read_community_documents" on storage.objects;
create policy "pulsechat_members_read_community_documents"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'community-documents'
  and pulsechat_private.can_access_community_document_object(name, false)
);

drop policy if exists "pulsechat_admins_upload_community_documents" on storage.objects;
create policy "pulsechat_admins_upload_community_documents"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'community-documents'
  and pulsechat_private.can_access_community_document_object(name, true)
);

drop policy if exists "pulsechat_admins_cleanup_uncommitted_community_documents" on storage.objects;
create policy "pulsechat_admins_cleanup_uncommitted_community_documents"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'community-documents'
  and pulsechat_private.can_delete_uncommitted_community_document_object(name)
);

create or replace function pulsechat_private.safe_community_document_created(
  target_user_id uuid,
  target_community_id uuid,
  target_document_id uuid,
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
        'document_id', target_document_id,
        'created_at', target_created_at
      ),
      'community_document_created',
      'user:' || target_user_id::text,
      true
    );
  exception when others then
    -- Durable metadata remains authoritative when Realtime is unavailable.
    null;
  end;
end;
$$;

create or replace function public.create_community_document(
  target_community_id uuid,
  target_document_id uuid,
  target_storage_path text,
  document_title text,
  document_file_name text,
  document_file_size bigint
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor_user_id uuid := (select auth.uid());
  normalized_title text := btrim(coalesce(document_title, ''));
  normalized_file_name text := btrim(coalesce(document_file_name, ''));
  expected_path text;
  object_metadata jsonb;
  object_size bigint;
  created_timestamp timestamptz := clock_timestamp();
  existing_document public.community_documents%rowtype;
  recipient record;
begin
  if actor_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;
  if target_community_id is null or target_document_id is null then
    raise exception using errcode = '22023', message = 'A community and document identifier are required.';
  end if;
  if char_length(normalized_title) not between 2 and 120 then
    raise exception using errcode = '22023', message = 'Document title must contain 2 to 120 characters.';
  end if;
  if char_length(normalized_file_name) not between 1 and 160
     or lower(normalized_file_name) not like '%.pdf'
     or normalized_file_name ~ '[[:cntrl:]]' then
    raise exception using errcode = '22023', message = 'Document file name must be a valid PDF name of at most 160 characters.';
  end if;
  if document_file_size not between 1 and 10485760 then
    raise exception using errcode = '22023', message = 'Document size must be between 1 byte and 10 MB.';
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

  expected_path := target_community_id::text || '/' || actor_user_id::text || '/'
    || target_document_id::text || '.pdf';
  if target_storage_path is distinct from expected_path then
    raise exception using errcode = '22023', message = 'Invalid community-document storage path.';
  end if;

  select document.* into existing_document
  from public.community_documents document
  where document.id = target_document_id;
  if existing_document.id is not null then
    if existing_document.community_id = target_community_id
       and existing_document.uploaded_by_user_id = actor_user_id
       and existing_document.storage_path = expected_path
       and existing_document.title = normalized_title
       and existing_document.file_name = normalized_file_name
       and existing_document.file_size = document_file_size then
      return existing_document.id;
    end if;
    raise exception using errcode = '23505', message = 'Document identifier is already in use.';
  end if;

  select object.metadata into object_metadata
  from storage.objects object
  where object.bucket_id = 'community-documents'
    and object.name = expected_path;
  if object_metadata is null then
    raise exception using errcode = 'P0001', message = 'Prepared community document was not found.';
  end if;
  begin
    object_size := (object_metadata ->> 'size')::bigint;
  exception when others then
    object_size := null;
  end;
  if lower(coalesce(object_metadata ->> 'mimetype', '')) <> 'application/pdf'
     or object_size is distinct from document_file_size then
    raise exception using errcode = '22023', message = 'Prepared community document metadata does not match the PDF upload.';
  end if;

  perform pulsechat_private.enforce_rate_limit(actor_user_id, 'community_document_minute', 5, 60);
  perform pulsechat_private.enforce_rate_limit(actor_user_id, 'community_document_day', 30, 86400);

  insert into public.community_documents (
    id,
    community_id,
    uploaded_by_user_id,
    title,
    storage_path,
    file_name,
    file_size,
    created_at
  ) values (
    target_document_id,
    target_community_id,
    actor_user_id,
    normalized_title,
    expected_path,
    normalized_file_name,
    document_file_size,
    created_timestamp
  );

  for recipient in
    select membership.user_id
    from public.community_memberships membership
    where membership.community_id = target_community_id
      and membership.status = 'approved'
  loop
    perform pulsechat_private.safe_community_document_created(
      recipient.user_id,
      target_community_id,
      target_document_id,
      created_timestamp
    );
  end loop;
  return target_document_id;
end;
$$;

create or replace function public.list_community_documents(
  target_community_id uuid,
  before_created_at timestamptz default null,
  before_document_id uuid default null,
  result_limit integer default 20
)
returns table (
  document_id uuid,
  title text,
  storage_path text,
  file_name text,
  mime_type text,
  file_size bigint,
  uploaded_by_user_id uuid,
  uploader_display_name text,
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
    raise exception using errcode = '22023', message = 'Document limit must be between 1 and 30.';
  end if;
  if (before_created_at is null) <> (before_document_id is null) then
    raise exception using errcode = '22023', message = 'Document pagination requires a complete cursor.';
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
    document.id,
    document.title,
    document.storage_path,
    document.file_name,
    document.mime_type,
    document.file_size,
    document.uploaded_by_user_id,
    coalesce(nullif(btrim(profile.display_name), ''), 'Former community administrator'),
    document.created_at
  from public.community_documents document
  left join public.profiles profile on profile.id = document.uploaded_by_user_id
  where document.community_id = target_community_id
    and (
      before_created_at is null
      or (document.created_at, document.id) < (before_created_at, before_document_id)
    )
  order by document.created_at desc, document.id desc
  limit result_limit;
end;
$$;

revoke all on function pulsechat_private.can_access_community_document_object(text, boolean)
  from public, anon, authenticated;
revoke all on function pulsechat_private.can_delete_uncommitted_community_document_object(text)
  from public, anon, authenticated;
revoke all on function pulsechat_private.safe_community_document_created(uuid, uuid, uuid, timestamptz)
  from public, anon, authenticated;
revoke all on function public.create_community_document(uuid, uuid, text, text, text, bigint)
  from public, anon, authenticated;
revoke all on function public.list_community_documents(uuid, timestamptz, uuid, integer)
  from public, anon, authenticated;

grant execute on function pulsechat_private.can_access_community_document_object(text, boolean)
  to authenticated;
grant execute on function pulsechat_private.can_delete_uncommitted_community_document_object(text)
  to authenticated;
grant execute on function public.create_community_document(uuid, uuid, text, text, text, bigint)
  to authenticated;
grant execute on function public.list_community_documents(uuid, timestamptz, uuid, integer)
  to authenticated;

comment on table public.community_documents is
  'Immutable metadata for administrator-uploaded private community PDF files.';
comment on function public.list_community_documents(uuid, timestamptz, uuid, integer) is
  'Lists bounded private PDF metadata for approved community members.';
