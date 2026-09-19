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
    create function auth.uid()
      returns uuid language sql stable
      as $$select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;$$;
    insert into auth.users values
      ('${communityAlice}'), ('${communityBob}'), ('${communityCarol}');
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
