import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { auditCommunityCreation } from '../scripts/phase29-2-community-creation-audit.mjs';
import {
  applyCommunityCreationMigration,
  asCommunityUser,
  communityAlice,
  communityBob,
  communityCarol,
  createCommunityDatabase,
} from './helpers/community-database.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migration = fs.readFileSync(
  path.join(
    projectRoot,
    'supabase/migrations/202609190030_phase29_2_community_creation.sql',
  ),
  'utf8',
).toLowerCase();

async function createCommunity(database, name, description = null, location = null) {
  const result = await database.query(
    'select public.create_my_community($1, $2, $3) as community_id',
    [name, description, location],
  );
  return result.rows[0].community_id;
}

test('Phase 29.2 source audit has no static findings', () => {
  assert.deepEqual(auditCommunityCreation(projectRoot), []);
});

test('Phase 29.2 creation remains auth-bound, atomic, bounded and rate-limited', () => {
  const creationArguments = /create_my_community\(([\s\S]*?)\n\)\nreturns uuid/.exec(migration)?.[1] ?? '';
  assert.match(migration, /actor_user_id uuid := \(select auth\.uid\(\)\)/);
  assert.match(creationArguments, /community_name text/);
  assert.doesNotMatch(creationArguments, /(?:user_id|owner_id) uuid/);
  assert.match(migration, /community_create_minute', 2, 60/);
  assert.match(migration, /community_create_day', 10, 86400/);
  assert.match(migration, /owned_active_count >= 5/);
  assert.match(migration, /'owner',[\s\S]*'approved'/);
});

test('Phase 29.2 PostgreSQL community creation and profile authorization', async (context) => {
  const database = await createCommunityDatabase();
  context.after(() => database.close());
  await applyCommunityCreationMigration(database);

  await context.test('anonymous callers cannot create or enumerate communities', async () => {
    await asCommunityUser(database, null, 'anon');
    await assert.rejects(
      createCommunity(database, 'Unsafe Community'),
      /permission denied/,
    );
    await assert.rejects(
      database.query('select * from public.list_my_communities(20)'),
      /permission denied/,
    );
  });

  let aliceCommunityId;
  await context.test('creation atomically establishes the authenticated creator as approved owner', async () => {
    await asCommunityUser(database, communityAlice);
    aliceCommunityId = await createCommunity(
      database,
      '  Lake View Residency  ',
      '  Private society community.  ',
      '  Bhubaneswar, Odisha  ',
    );

    await database.exec('reset role');
    const communities = await database.query(
      `select name, description, location_label, created_by_user_id
       from public.communities where id = $1`,
      [aliceCommunityId],
    );
    assert.deepEqual(communities.rows, [{
      name: 'Lake View Residency',
      description: 'Private society community.',
      location_label: 'Bhubaneswar, Odisha',
      created_by_user_id: communityAlice,
    }]);
    const memberships = await database.query(
      `select user_id, role, status, approved_at is not null as approved
       from public.community_memberships where community_id = $1`,
      [aliceCommunityId],
    );
    assert.deepEqual(memberships.rows, [{
      user_id: communityAlice,
      role: 'owner',
      status: 'approved',
      approved: true,
    }]);
  });

  await context.test('approved owners can list and open their profile while outsiders receive no row', async () => {
    await asCommunityUser(database, communityAlice);
    const mine = await database.query('select * from public.list_my_communities(20)');
    assert.equal(mine.rows.length, 1);
    assert.equal(mine.rows[0].community_id, aliceCommunityId);
    assert.equal(mine.rows[0].my_role, 'owner');
    assert.equal(mine.rows[0].approved_member_count, 1);

    await asCommunityUser(database, communityBob);
    assert.equal((await database.query('select * from public.list_my_communities(20)')).rows.length, 0);
    assert.equal((await database.query(
      'select * from public.get_my_community_profile($1)',
      [aliceCommunityId],
    )).rows.length, 0);
  });

  await context.test('invalid input creates neither community nor membership', async () => {
    await asCommunityUser(database, communityBob);
    await assert.rejects(createCommunity(database, ' '), /2 to 100 characters/);
    await database.exec('reset role');
    assert.equal((await database.query(
      'select count(*)::integer as count from public.communities where created_by_user_id = $1',
      [communityBob],
    )).rows[0].count, 0);
    assert.equal((await database.query(
      'select count(*)::integer as count from public.community_memberships where user_id = $1',
      [communityBob],
    )).rows[0].count, 0);
  });

  await context.test('creation attempts are bounded per minute', async () => {
    await asCommunityUser(database, communityCarol);
    await createCommunity(database, 'Carol Community One');
    await createCommunity(database, 'Carol Community Two');
    await assert.rejects(
      createCommunity(database, 'Carol Community Three'),
      /Too many requests/,
    );
  });

  await context.test('an owner cannot exceed five active communities', async () => {
    for (let index = 1; index <= 5; index += 1) {
      await asCommunityUser(database, communityBob);
      await createCommunity(database, `Bob Community ${index}`);
      await database.exec('reset role');
      await database.query(
        'delete from pulsechat_private.rate_limit_state where actor_user_id = $1',
        [communityBob],
      );
    }
    await asCommunityUser(database, communityBob);
    await assert.rejects(
      createCommunity(database, 'Bob Community Six'),
      /at most 5 active communities/,
    );
  });
});
