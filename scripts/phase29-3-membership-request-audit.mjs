#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function read(root, relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

export function auditCommunityMembershipRequests(root = defaultRoot) {
  const failures = [];
  const requiredFiles = [
    'supabase/migrations/202609190031_phase29_3_membership_requests.sql',
    'supabase/phase29_3_verify.sql',
    'src/services/community-service.ts',
    'src/types/community.ts',
    'src/app/(app)/(tabs)/communities.tsx',
    'src/app/(app)/communities/join.tsx',
    'src/app/(app)/communities/[communityId].tsx',
    'tests/phase29-3-membership-requests.test.mjs',
    'scripts/phase24-expo-export.mjs',
    'docs/PHASE29_3_ACCEPTANCE.md',
    'PHASE29_3_README.txt',
  ];
  for (const file of requiredFiles) {
    if (!fs.existsSync(path.join(root, file)) || !fs.statSync(path.join(root, file)).size) {
      failures.push(`Missing ${file}.`);
    }
  }
  if (failures.length) return failures;

  const migration = read(
    root,
    'supabase/migrations/202609190031_phase29_3_membership_requests.sql',
  ).toLowerCase();
  const service = read(root, 'src/services/community-service.ts');
  const joinScreen = read(root, 'src/app/(app)/communities/join.tsx');
  const communityProfile = read(root, 'src/app/(app)/communities/[communityId].tsx');
  const appLayout = read(root, 'src/app/(app)/_layout.tsx');
  const exportWrapper = read(root, 'scripts/phase24-expo-export.mjs');
  const verification = read(root, 'supabase/phase29_3_verify.sql').toLowerCase();
  const packageJson = JSON.parse(read(root, 'package.json'));

  for (const tableName of ['community_join_codes', 'community_membership_claims']) {
    if (!migration.includes(`table if not exists public.${tableName}`)) {
      failures.push(`Missing private ${tableName} table.`);
    }
    if (!migration.includes(`revoke all on table public.${tableName}`)) {
      failures.push(`${tableName} must not be directly available to authenticated clients.`);
    }
  }
  for (const functionName of [
    'rotate_my_community_join_code',
    'request_community_membership',
    'list_my_community_requests',
  ]) {
    if (!migration.includes(`function public.${functionName}`)) {
      failures.push(`Missing ${functionName} database function.`);
    }
  }
  if (!migration.includes('code_digest text not null unique')
      || !migration.includes("sha256(convert_to(raw_code, 'utf8'))")
      || migration.includes('plain_code text')) {
    failures.push('Join codes must be stored only as unique SHA-256 digests.');
  }
  if (!migration.includes('actor_user_id uuid := (select auth.uid())')
      || !migration.includes("'member', 'pending'")) {
    failures.push('Membership requests must be auth-bound and pending-member only.');
  }
  if (!migration.includes("'community_join_request_minute', 5, 60")
      || !migration.includes("'community_join_request_day', 30, 86400")
      || !migration.includes('pending_count >= 10')) {
    failures.push('Membership requests require fixed-window and pending-count limits.');
  }
  for (const prohibitedColumn of ['phone', 'email', 'government', 'document']) {
    const claimsDefinition = migration.split('create table if not exists public.community_membership_claims')[1]
      ?.split(');')[0] ?? '';
    if (claimsDefinition.includes(prohibitedColumn)) {
      failures.push(`Private membership claims cannot collect ${prohibitedColumn}.`);
    }
  }
  if (!service.includes("supabase.rpc('request_community_membership'")
      || !service.includes("supabase.rpc('list_my_community_requests'")
      || !service.includes("supabase.rpc('rotate_my_community_join_code'")) {
    failures.push('Community membership UI must use the bounded request RPC service.');
  }
  if (!joinScreen.includes('Request membership')
      || !joinScreen.includes('Never include a phone number')
      || !communityProfile.includes('Shown only until you leave this screen')) {
    failures.push('Join-code and request privacy guidance is incomplete in the UI.');
  }
  if (!appLayout.includes('name="communities/join"')) {
    failures.push('The membership-request route must be registered.');
  }
  if (!exportWrapper.includes('dist-phase29-3-')) {
    failures.push('The guarded Expo export wrapper must accept Phase 29.3 output directories.');
  }
  if (!verification.includes('membership request functions have incorrect role privileges')
      || !verification.includes('join codes must remain digest-only and server-readable')) {
    failures.push('Live verification must inspect private storage and RPC grants.');
  }
  if (packageJson.scripts?.['audit:communities:requests']
      !== 'node scripts/phase29-3-membership-request-audit.mjs') {
    failures.push('package.json must expose the Phase 29.3 membership-request audit.');
  }
  return failures;
}

function run() {
  const failures = auditCommunityMembershipRequests();
  for (const failure of failures) process.stdout.write(`[FAIL] ${failure}\n`);
  if (!failures.length) {
    process.stdout.write('[PASS] Phase 29.3 join codes are digest-only, private and administrator-rotated.\n');
    process.stdout.write('[PASS] Resident requests are auth-bound, pending-only and bounded.\n');
  }
  process.stdout.write(`Phase 29.3 membership-request audit: ${failures.length} failure(s).\n`);
  if (failures.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  run();
}
