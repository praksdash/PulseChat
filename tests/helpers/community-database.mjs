import fs from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

export const communityAlice = '30000000-0000-4000-8000-000000000001';
export const communityBob = '30000000-0000-4000-8000-000000000002';
export const communityCarol = '30000000-0000-4000-8000-000000000003';
export const communityId = '40000000-0000-4000-8000-000000000001';

export async function createCommunityDatabase() {
  const database = new PGlite();
  await database.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create schema pulsechat_private;
    grant usage on schema public, auth to anon, authenticated, service_role;
    create table auth.users (id uuid primary key);
    create table public.profiles (
      id uuid primary key references auth.users(id) on delete cascade,
      display_name text not null,
      username text,
      avatar_path text
    );
    create function auth.uid()
      returns uuid language sql stable
      as $$select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;$$;
    insert into auth.users values
      ('${communityAlice}'), ('${communityBob}'), ('${communityCarol}');
    insert into public.profiles (id, display_name, username, avatar_path) values
      ('${communityAlice}', 'Alice Admin', 'alice_admin', null),
      ('${communityBob}', 'Bob Resident', 'bob_resident', null),
      ('${communityCarol}', 'Carol Resident', 'carol_resident', null);
  `);

  const migration = await fs.readFile(
    new URL(
      '../../supabase/migrations/202609190029_phase29_1_community_foundation.sql',
      import.meta.url,
    ),
    'utf8',
  );
  await database.exec(migration);
  await database.exec("set timezone = 'Asia/Kolkata'");
  return database;
}

export async function applyCommunityCreationMigration(database) {
  await database.exec('reset role');
  await database.exec(`
    create table if not exists pulsechat_private.rate_limit_state (
      actor_user_id uuid not null references auth.users(id) on delete cascade,
      action_key text not null,
      window_seconds integer not null,
      window_started_at timestamptz not null,
      event_count integer not null,
      updated_at timestamptz not null default now(),
      primary key (actor_user_id, action_key),
      constraint rate_limit_action_key_check
        check (action_key ~ '^[a-z0-9_]{1,64}$'),
      constraint rate_limit_window_check check (window_seconds between 1 and 86400),
      constraint rate_limit_event_count_check check (event_count >= 1)
    );
  `);
  const rateLimiter = await fs.readFile(
    new URL(
      '../../supabase/migrations/202608290018_phase24_rate_limit_ambiguity_fix.sql',
      import.meta.url,
    ),
    'utf8',
  );
  await database.exec(rateLimiter);
  const migration = await fs.readFile(
    new URL(
      '../../supabase/migrations/202609190030_phase29_2_community_creation.sql',
      import.meta.url,
    ),
    'utf8',
  );
  await database.exec(migration);
}

export async function applyCommunityMembershipRequestMigration(database) {
  await applyCommunityCreationMigration(database);
  await database.exec('reset role');
  const migration = await fs.readFile(
    new URL(
      '../../supabase/migrations/202609190031_phase29_3_membership_requests.sql',
      import.meta.url,
    ),
    'utf8',
  );
  await database.exec(migration);
}

export async function applyCommunityMembershipApprovalMigration(database) {
  await applyCommunityMembershipRequestMigration(database);
  await database.exec('reset role');
  await database.exec(`
    create schema if not exists realtime;
    create table if not exists realtime.test_events (
      payload jsonb not null,
      event_name text not null,
      topic text not null,
      is_private boolean not null
    );
    create or replace function realtime.send(
      payload jsonb,
      event_name text,
      topic text,
      is_private boolean
    ) returns void language plpgsql as $$
    begin
      insert into realtime.test_events values (payload, event_name, topic, is_private);
    end;
    $$;
  `);
  const migration = await fs.readFile(
    new URL(
      '../../supabase/migrations/202609190032_phase29_4_membership_approval.sql',
      import.meta.url,
    ),
    'utf8',
  );
  await database.exec(migration);
}

export async function applyCommunityResidentVerificationMigration(database) {
  await applyCommunityMembershipApprovalMigration(database);
  await database.exec('reset role');
  const migration = await fs.readFile(
    new URL(
      '../../supabase/migrations/202609190033_phase29_5_resident_verification.sql',
      import.meta.url,
    ),
    'utf8',
  );
  await database.exec(migration);
}

export async function applyCommunityAnnouncementMigration(database) {
  await applyCommunityMembershipApprovalMigration(database);
  await database.exec('reset role');
  const migration = await fs.readFile(
    new URL(
      '../../supabase/migrations/202609200035_phase30_1_community_announcements.sql',
      import.meta.url,
    ),
    'utf8',
  );
  await database.exec(migration);
}

export async function applyPinnedCommunityNoticeMigration(database) {
  await applyCommunityAnnouncementMigration(database);
  await database.exec('reset role');
  const migration = await fs.readFile(
    new URL(
      '../../supabase/migrations/202609200036_phase30_2_pinned_community_notices.sql',
      import.meta.url,
    ),
    'utf8',
  );
  await database.exec(migration);
}

export async function applyCommunityServiceRequestMigration(database) {
  await applyPinnedCommunityNoticeMigration(database);
  await database.exec('reset role');
  const migration = await fs.readFile(
    new URL(
      '../../supabase/migrations/202609200037_phase30_3_community_service_requests.sql',
      import.meta.url,
    ),
    'utf8',
  );
  await database.exec(migration);
}

export async function applyCommunityServiceRequestStatusMigration(database) {
  await applyCommunityServiceRequestMigration(database);
  await database.exec('reset role');
  const migration = await fs.readFile(
    new URL(
      '../../supabase/migrations/202609200038_phase30_4_community_request_status.sql',
      import.meta.url,
    ),
    'utf8',
  );
  await database.exec(migration);
}

export async function applyCommunityPollMigration(database) {
  await applyCommunityServiceRequestStatusMigration(database);
  await database.exec('reset role');
  const migration = await fs.readFile(
    new URL(
      '../../supabase/migrations/202609200039_phase30_5_community_polls.sql',
      import.meta.url,
    ),
    'utf8',
  );
  await database.exec(migration);
}

export async function applyCommunityEventMigration(database) {
  await applyCommunityPollMigration(database);
  await database.exec('reset role');
  const migration = await fs.readFile(
    new URL(
      '../../supabase/migrations/202609200040_phase30_6_community_events.sql',
      import.meta.url,
    ),
    'utf8',
  );
  await database.exec(migration);
}

export async function applyCommunityEmergencyAlertMigration(database) {
  await applyCommunityEventMigration(database);
  await database.exec('reset role');
  const migration = await fs.readFile(
    new URL(
      '../../supabase/migrations/202609210041_phase30_7_community_emergency_alerts.sql',
      import.meta.url,
    ),
    'utf8',
  );
  await database.exec(migration);
}

export async function applyCommunityDocumentMigration(database) {
  await applyCommunityEmergencyAlertMigration(database);
  await database.exec('reset role');
  await database.exec(`
    create schema if not exists storage;
    grant usage on schema storage to anon, authenticated, service_role;
    create table if not exists storage.buckets (
      id text primary key,
      name text not null,
      public boolean not null default false,
      file_size_limit bigint,
      allowed_mime_types text[]
    );
    create table if not exists storage.objects (
      id uuid primary key default gen_random_uuid(),
      bucket_id text not null references storage.buckets(id) on delete cascade,
      name text not null,
      owner_id text,
      metadata jsonb,
      unique (bucket_id, name)
    );
    alter table storage.objects enable row level security;
    grant select, insert, delete on storage.objects to authenticated;
  `);
  const migration = await fs.readFile(
    new URL(
      '../../supabase/migrations/202609210042_phase31_1_community_documents.sql',
      import.meta.url,
    ),
    'utf8',
  );
  await database.exec(migration);
}

export async function applyCommunityMemberSuspensionMigration(database) {
  await applyCommunityDocumentMigration(database);
  await database.exec('reset role');
  const verificationMigration = await fs.readFile(
    new URL(
      '../../supabase/migrations/202609190033_phase29_5_resident_verification.sql',
      import.meta.url,
    ),
    'utf8',
  );
  await database.exec(verificationMigration);
  const migration = await fs.readFile(
    new URL(
      '../../supabase/migrations/202609210043_phase31_2_member_suspension.sql',
      import.meta.url,
    ),
    'utf8',
  );
  await database.exec(migration);
}

export async function asCommunityUser(database, userId, role = 'authenticated') {
  await database.exec('reset role');
  await database.query("select set_config('request.jwt.claim.sub', $1, false)", [userId ?? '']);
  await database.exec(`set role ${role}`);
}

export async function seedCommunity(database) {
  await database.exec('reset role');
  await database.query(
    `insert into public.communities (id, name, location_label, created_by_user_id)
     values ($1, 'Lake View Residency', 'Pilot location', $2)`,
    [communityId, communityAlice],
  );
  await database.query(
    `insert into public.community_memberships (
       community_id, user_id, role, status, approved_at,
       status_changed_by_user_id
     ) values
       ($1, $2, 'owner', 'approved', now(), $2),
       ($1, $3, 'member', 'pending', null, $3)`,
    [communityId, communityAlice, communityBob],
  );
}
