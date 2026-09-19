-- PulseChat Phase 29.1 live verification.
-- Run after 202609190029_phase29_1_community_foundation.sql.

do $$
declare
  role_constraint text;
  status_constraint text;
begin
  if to_regclass('public.communities') is null
     or to_regclass('public.community_memberships') is null then
    raise exception 'Phase 29.1 community tables are missing.';
  end if;

  if not (
    select relrowsecurity from pg_class
    where oid = 'public.communities'::regclass
  ) or not (
    select relrowsecurity from pg_class
    where oid = 'public.community_memberships'::regclass
  ) then
    raise exception 'RLS must be enabled on both Phase 29.1 community tables.';
  end if;

  if not has_table_privilege('authenticated', 'public.communities', 'SELECT')
     or not has_table_privilege(
       'authenticated', 'public.community_memberships', 'SELECT'
     ) then
    raise exception 'Authenticated community reads require RLS-filtered SELECT access.';
  end if;

  if has_table_privilege('anon', 'public.communities', 'SELECT')
     or has_table_privilege('anon', 'public.community_memberships', 'SELECT')
     or has_table_privilege('authenticated', 'public.communities', 'INSERT')
     or has_table_privilege('authenticated', 'public.communities', 'UPDATE')
     or has_table_privilege('authenticated', 'public.communities', 'DELETE')
     or has_table_privilege('authenticated', 'public.community_memberships', 'INSERT')
     or has_table_privilege('authenticated', 'public.community_memberships', 'UPDATE')
     or has_table_privilege('authenticated', 'public.community_memberships', 'DELETE') then
    raise exception 'Anonymous reads and direct authenticated community writes must remain revoked.';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'communities'
      and policyname = 'communities_select_approved_member'
      and cmd = 'SELECT'
  ) or not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'community_memberships'
      and policyname = 'community_memberships_select_own'
      and cmd = 'SELECT'
  ) then
    raise exception 'Phase 29.1 member/own-row SELECT policies are missing.';
  end if;

  if exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename in ('communities', 'community_memberships')
      and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
  ) then
    raise exception 'Phase 29.1 must not expose a direct client write policy.';
  end if;

  if not has_function_privilege(
    'authenticated',
    'pulsechat_private.is_approved_community_member(uuid)',
    'EXECUTE'
  ) or not has_function_privilege(
    'authenticated',
    'pulsechat_private.is_community_admin(uuid)',
    'EXECUTE'
  ) then
    raise exception 'Authenticated RLS evaluation requires auth-bound community helpers.';
  end if;

  if has_function_privilege(
    'authenticated',
    'pulsechat_private.validate_community_membership()',
    'EXECUTE'
  ) or has_function_privilege(
    'authenticated',
    'pulsechat_private.set_community_updated_at()',
    'EXECUTE'
  ) then
    raise exception 'Internal community trigger functions must not be client-executable.';
  end if;

  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name in ('communities', 'community_memberships')
      and column_name in (
        'requested_at', 'status_changed_at', 'created_at', 'updated_at'
      )
      and lower(coalesce(column_default, '')) like '%timezone%'
  ) then
    raise exception 'Community timestamptz defaults must remain session-timezone safe.';
  end if;

  select pg_get_constraintdef(oid) into role_constraint
  from pg_constraint
  where conrelid = 'public.community_memberships'::regclass
    and conname = 'community_memberships_role_check';

  select pg_get_constraintdef(oid) into status_constraint
  from pg_constraint
  where conrelid = 'public.community_memberships'::regclass
    and conname = 'community_memberships_status_check';

  if role_constraint is null
     or position('member' in lower(role_constraint)) = 0
     or position('admin' in lower(role_constraint)) = 0
     or position('owner' in lower(role_constraint)) = 0 then
    raise exception 'The bounded community role constraint is incomplete.';
  end if;

  if status_constraint is null
     or position('pending' in lower(status_constraint)) = 0
     or position('approved' in lower(status_constraint)) = 0
     or position('rejected' in lower(status_constraint)) = 0
     or position('suspended' in lower(status_constraint)) = 0
     or position('left' in lower(status_constraint)) = 0 then
    raise exception 'The bounded membership lifecycle constraint is incomplete.';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.community_memberships'::regclass
      and tgname = 'validate_community_membership'
      and not tgisinternal
  ) then
    raise exception 'Community membership validation trigger is missing.';
  end if;

  if not exists (
    select 1 from pg_indexes
    where schemaname = 'public'
      and tablename = 'community_memberships'
      and indexname = 'community_memberships_user_status_idx'
  ) or not exists (
    select 1 from pg_indexes
    where schemaname = 'public'
      and tablename = 'community_memberships'
      and indexname = 'community_memberships_community_status_role_idx'
  ) then
    raise exception 'Phase 29.1 membership lookup indexes are missing.';
  end if;

  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name in ('communities', 'community_memberships')
      and column_name in (
        'email', 'phone', 'phone_number', 'mobile', 'mobile_number',
        'government_id', 'aadhaar', 'password', 'access_token'
      )
  ) then
    raise exception 'Community foundation tables must not store contact, ID, password, or token fields.';
  end if;
end;
$$;

select
  to_regclass('public.communities') is not null as communities_exists,
  to_regclass('public.community_memberships') is not null as memberships_exist,
  has_table_privilege('authenticated', 'public.communities', 'SELECT')
    as authenticated_has_filtered_read,
  not has_table_privilege('authenticated', 'public.communities', 'INSERT')
    as authenticated_cannot_create_directly,
  not has_table_privilege(
    'authenticated', 'public.community_memberships', 'UPDATE'
  ) as authenticated_cannot_change_membership_directly,
  not has_table_privilege('anon', 'public.communities', 'SELECT')
    as anonymous_cannot_read_communities;
