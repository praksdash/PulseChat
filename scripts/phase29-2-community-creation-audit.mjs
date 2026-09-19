#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function read(root, relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

export function auditCommunityCreation(root = defaultRoot) {
  const failures = [];
  const requiredFiles = [
    'supabase/migrations/202609190030_phase29_2_community_creation.sql',
    'supabase/phase29_2_verify.sql',
    'src/services/community-service.ts',
    'src/types/community.ts',
    'src/app/(app)/communities/index.tsx',
    'src/app/(app)/communities/new.tsx',
    'src/app/(app)/communities/[communityId].tsx',
    'tests/phase29-2-community-creation.test.mjs',
    'scripts/phase24-expo-export.mjs',
    'docs/PHASE29_2_ACCEPTANCE.md',
    'PHASE29_2_README.txt',
  ];
  for (const file of requiredFiles) {
    if (!fs.existsSync(path.join(root, file)) || !fs.statSync(path.join(root, file)).size) {
      failures.push(`Missing ${file}.`);
    }
  }
  if (failures.length) return failures;

  const migration = read(
    root,
    'supabase/migrations/202609190030_phase29_2_community_creation.sql',
  ).toLowerCase();
  const service = read(root, 'src/services/community-service.ts');
  const profileTab = read(root, 'src/app/(app)/(tabs)/profile.tsx');
  const appLayout = read(root, 'src/app/(app)/_layout.tsx');
  const exportWrapper = read(root, 'scripts/phase24-expo-export.mjs');
  const verification = read(root, 'supabase/phase29_2_verify.sql').toLowerCase();
  const packageJson = JSON.parse(read(root, 'package.json'));

  for (const functionName of [
    'create_my_community',
    'list_my_communities',
    'get_my_community_profile',
  ]) {
    if (!migration.includes(`function public.${functionName}`)) {
      failures.push(`Missing ${functionName} database function.`);
    }
  }
  if (!migration.includes('actor_user_id uuid := (select auth.uid())')) {
    failures.push('Community creation must derive its actor from auth.uid().');
  }
  if (/create_my_community\([\s\S]{0,400}\b(?:user_id|owner_id)\s+uuid/.test(migration)) {
    failures.push('Community creation cannot accept a client-supplied actor ID.');
  }
  if (!migration.includes("'owner'") || !migration.includes("'approved'")) {
    failures.push('Community creation must atomically establish an approved owner.');
  }
  if (!migration.includes("'community_create_minute', 2, 60")
      || !migration.includes("'community_create_day', 10, 86400")
      || !migration.includes('owned_active_count >= 5')) {
    failures.push('Community creation requires bounded rate and owner-count limits.');
  }
  if (!migration.includes('membership.user_id = actor_user_id')
      || !migration.includes("membership.status = 'approved'")) {
    failures.push('Community profile projections must require the authenticated approved member.');
  }
  if (!migration.includes('revoke all on function public.create_my_community')
      || !migration.includes('from public, anon, authenticated')
      || !migration.includes('grant execute on function public.create_my_community')) {
    failures.push('Creation RPC privileges must be explicitly least-privilege.');
  }
  if (!service.includes("supabase.rpc('create_my_community'")
      || !service.includes("supabase.rpc('list_my_communities'")
      || !service.includes("supabase.rpc('get_my_community_profile'")) {
    failures.push('Community screens must use the bounded RPC service.');
  }
  if (!profileTab.includes("router.push('/communities')")
      || !appLayout.includes('name="communities/new"')
      || !appLayout.includes('name="communities/[communityId]"')) {
    failures.push('Community creation and profile routes must be discoverable and registered.');
  }
  if (!exportWrapper.includes('dist-phase29-2-')) {
    failures.push('The guarded Expo export wrapper must accept Phase 29.2 output directories.');
  }
  if (!verification.includes('community creation functions have incorrect role privileges')
      || !verification.includes('community creation must remain auth-bound and rate-limited')) {
    failures.push('Live verification must inspect RPC grants and auth/rate-limit definitions.');
  }
  if (packageJson.scripts?.['audit:communities:creation']
      !== 'node scripts/phase29-2-community-creation-audit.mjs') {
    failures.push('package.json must expose the Phase 29.2 creation audit.');
  }
  return failures;
}

function run() {
  const failures = auditCommunityCreation();
  for (const failure of failures) process.stdout.write(`[FAIL] ${failure}\n`);
  if (!failures.length) {
    process.stdout.write('[PASS] Phase 29.2 creation is auth-bound, atomic and bounded.\n');
    process.stdout.write('[PASS] Community list/profile reads require approved membership.\n');
  }
  process.stdout.write(`Phase 29.2 community-creation audit: ${failures.length} failure(s).\n`);
  if (failures.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  run();
}
