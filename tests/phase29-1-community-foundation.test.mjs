import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  asCommunityUser,
  communityAlice,
  communityBob,
  communityCarol,
  communityId,
  createCommunityDatabase,
  seedCommunity,
} from './helpers/community-database.mjs';
import { auditCommunityFoundation } from '../scripts/phase29-1-community-schema-audit.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migration = fs.readFileSync(
  path.join(
    projectRoot,
    'supabase/migrations/202609190029_phase29_1_community_foundation.sql',
  ),
  'utf8',
).toLowerCase();

test('Phase 29.1 source audit has no static findings', () => {
  assert.deepEqual(auditCommunityFoundation(projectRoot), []);
});

test('Phase 29.1 defines bounded community and membership state', () => {
  assert.match(migration, /create table if not exists public\.communities/);
  assert.match(migration, /create table if not exists public\.community_memberships/);
  assert.match(migration, /role in \('member', 'admin', 'owner'\)/);
  assert.match(
    migration,
    /status in \('pending', 'approved', 'rejected', 'suspended', 'left'\)/,
  );
  assert.match(migration, /primary key \(community_id, user_id\)/);
  assert.match(migration, /invalid community membership transition/);
  assert.match(migration, /new\.version := old\.version \+ 1/);
  assert.doesNotMatch(migration, /timezone\('utc'::text, now\(\)\)/);
  assert.match(migration, /new\.updated_at := clock_timestamp\(\)/);
});

test('Phase 29.1 PostgreSQL RLS and lifecycle boundaries', async (context) => {
  const database = await createCommunityDatabase();
  context.after(() => database.close());
  await seedCommunity(database);

  const timezone = await database.query('show timezone');
  assert.equal(timezone.rows[0].TimeZone, 'Asia/Kolkata');

  await context.test('approved members see the community but only their own membership row', async () => {
    await asCommunityUser(database, communityAlice);
    assert.equal((await database.query('select * from public.communities')).rows.length, 1);
    const memberships = (await database.query(
      'select user_id from public.community_memberships',
    )).rows;
    assert.deepEqual(memberships.map((row) => row.user_id), [communityAlice]);
  });

  await context.test('pending users see only their own state and no community container', async () => {
    await asCommunityUser(database, communityBob);
    assert.equal((await database.query('select * from public.communities')).rows.length, 0);
    const memberships = (await database.query(
      'select user_id, status from public.community_memberships',
    )).rows;
    assert.deepEqual(memberships, [{ user_id: communityBob, status: 'pending' }]);
  });

  await context.test('outsiders and anonymous callers cannot read community data', async () => {
    await asCommunityUser(database, communityCarol);
    assert.equal((await database.query('select * from public.communities')).rows.length, 0);
    assert.equal(
      (await database.query('select * from public.community_memberships')).rows.length,
      0,
    );

    await asCommunityUser(database, null, 'anon');
    await assert.rejects(
      database.query('select * from public.communities'),
      /permission denied/,
    );
  });

  await context.test('authenticated clients cannot write either table directly', async () => {
    await asCommunityUser(database, communityAlice);
    await assert.rejects(
      database.query(
        "insert into public.communities (name, created_by_user_id) values ('Unsafe', $1)",
        [communityAlice],
      ),
      /permission denied/,
    );
    await assert.rejects(
      database.query(
        `update public.community_memberships
         set status = 'approved', approved_at = now()
         where community_id = $1 and user_id = $2`,
        [communityId, communityBob],
      ),
      /permission denied/,
    );
  });

  await context.test('server writes cannot skip bounded state transitions', async () => {
    await database.exec('reset role');
    await assert.rejects(
      database.query(
        `update public.community_memberships
         set status = 'suspended', approved_at = now(),
             status_changed_at = clock_timestamp() + interval '1 millisecond',
             status_changed_by_user_id = $1
         where community_id = $2 and user_id = $3`,
        [communityAlice, communityId, communityBob],
      ),
      /Invalid community membership transition/,
    );
  });

  await context.test('approval unlocks only the approved member community read', async () => {
    await database.exec('reset role');
    await database.query(
      `update public.community_memberships
       set status = 'approved', approved_at = clock_timestamp(),
           status_changed_at = clock_timestamp() + interval '1 millisecond',
           status_changed_by_user_id = $1
       where community_id = $2 and user_id = $3`,
      [communityAlice, communityId, communityBob],
    );
    await asCommunityUser(database, communityBob);
    assert.equal((await database.query('select * from public.communities')).rows.length, 1);
  });
});
