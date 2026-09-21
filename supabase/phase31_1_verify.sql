-- PulseChat Phase 31.1 live verification.
-- Run after 202609210042_phase31_1_community_documents.sql.

do $$
declare
  create_definition text;
  list_definition text;
  access_definition text;
  list_columns text[];
begin
  if to_regclass('public.community_documents') is null
     or to_regprocedure('public.create_community_document(uuid,uuid,text,text,text,bigint)') is null
     or to_regprocedure('public.list_community_documents(uuid,timestamptz,uuid,integer)') is null then
    raise exception 'Phase 31.1 community document objects are missing.';
  end if;

  if not exists (
       select 1 from storage.buckets bucket
       where bucket.id = 'community-documents'
         and bucket.public = false
         and bucket.file_size_limit = 10485760
         and bucket.allowed_mime_types = array['application/pdf']::text[]
     ) then
    raise exception 'Community document Storage bucket is not private and PDF-bounded.';
  end if;

  if not has_function_privilege(
       'authenticated', 'public.create_community_document(uuid,uuid,text,text,text,bigint)', 'EXECUTE'
     )
     or not has_function_privilege(
       'authenticated', 'public.list_community_documents(uuid,timestamptz,uuid,integer)', 'EXECUTE'
     )
     or has_function_privilege(
       'anon', 'public.create_community_document(uuid,uuid,text,text,text,bigint)', 'EXECUTE'
     )
     or has_function_privilege(
       'anon', 'public.list_community_documents(uuid,timestamptz,uuid,integer)', 'EXECUTE'
     ) then
    raise exception 'Community document functions have incorrect role privileges.';
  end if;

  create_definition := lower(pg_get_functiondef(
    'public.create_community_document(uuid,uuid,text,text,text,bigint)'::regprocedure
  ));
  list_definition := lower(pg_get_functiondef(
    'public.list_community_documents(uuid,timestamptz,uuid,integer)'::regprocedure
  ));
  access_definition := lower(pg_get_functiondef(
    'pulsechat_private.can_access_community_document_object(text,boolean)'::regprocedure
  ));

  select array_agg(argument.argument_name order by argument.ordinality)
    into list_columns
  from pg_proc function_row
  cross join lateral unnest(function_row.proargnames, function_row.proargmodes)
    with ordinality as argument(argument_name, argument_mode, ordinality)
  where function_row.oid =
      'public.list_community_documents(uuid,timestamptz,uuid,integer)'::regprocedure
    and argument.argument_mode::text in ('o', 't');

  if position('is_community_admin(target_community_id)' in create_definition) = 0
     or position('community_document_minute' in create_definition) = 0
     or position('community_document_day' in create_definition) = 0
     or position('from storage.objects object' in create_definition) = 0
     or position('application/pdf' in create_definition) = 0 then
    raise exception 'Document creation is not administrator-bound, upload-verified and rate-limited.';
  end if;
  if position('is_approved_community_member(target_community_id)' in list_definition) = 0
     or position('order by document.created_at desc, document.id desc' in list_definition) = 0 then
    raise exception 'Document listing is not member-bound and stably ordered.';
  end if;
  if position('membership.status = ''approved''' in access_definition) = 0
     or position('community.status = ''active''' in access_definition) = 0
     or position('membership.role in (''owner'', ''admin'')' in access_definition) = 0 then
    raise exception 'Document Storage access does not enforce active approved membership and admin uploads.';
  end if;
  if list_columns is distinct from array[
    'document_id',
    'title',
    'storage_path',
    'file_name',
    'mime_type',
    'file_size',
    'uploaded_by_user_id',
    'uploader_display_name',
    'created_at'
  ]::text[] then
    raise exception 'Document listing exposes an unexpected result shape.';
  end if;
  if has_table_privilege('authenticated', 'public.community_documents', 'SELECT')
     or has_table_privilege('authenticated', 'public.community_documents', 'INSERT')
     or has_table_privilege('authenticated', 'public.community_documents', 'UPDATE')
     or has_table_privilege('authenticated', 'public.community_documents', 'DELETE') then
    raise exception 'Community document metadata must remain RPC-only.';
  end if;
end;
$$;

select
  exists (
    select 1 from storage.buckets bucket
    where bucket.id = 'community-documents'
      and bucket.public = false
      and bucket.file_size_limit = 10485760
      and bucket.allowed_mime_types = array['application/pdf']::text[]
  ) as document_bucket_is_private_and_bounded,
  has_function_privilege(
    'authenticated', 'public.create_community_document(uuid,uuid,text,text,text,bigint)', 'EXECUTE'
  ) and not has_function_privilege(
    'anon', 'public.create_community_document(uuid,uuid,text,text,text,bigint)', 'EXECUTE'
  ) as document_creation_is_authenticated_only,
  position('is_community_admin(target_community_id)' in lower(pg_get_functiondef(
    'public.create_community_document(uuid,uuid,text,text,text,bigint)'::regprocedure
  ))) > 0 as document_creation_is_admin_bound,
  position('is_approved_community_member(target_community_id)' in lower(pg_get_functiondef(
    'public.list_community_documents(uuid,timestamptz,uuid,integer)'::regprocedure
  ))) > 0 as document_listing_is_member_bound,
  not has_table_privilege('authenticated', 'public.community_documents', 'SELECT')
    and not has_table_privilege('authenticated', 'public.community_documents', 'INSERT')
    and not has_table_privilege('authenticated', 'public.community_documents', 'UPDATE')
    and not has_table_privilege('authenticated', 'public.community_documents', 'DELETE')
    as direct_document_metadata_access_is_denied;
