#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function read(root, relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

export function auditCommunityResidentVerification(root = defaultRoot) {
  const failures = [];
  const requiredFiles = [
    'supabase/migrations/202609190033_phase29_5_resident_verification.sql',
    'supabase/phase29_5_verify.sql',
    'src/services/community-service.ts',
    'src/services/community-membership-events.ts',
    'src/services/inbox-realtime-service.ts',
    'src/types/community.ts',
    'src/app/(app)/communities/[communityId].tsx',
    'src/app/(app)/communities/[communityId]/verification.tsx',
    'tests/phase29-5-resident-verification.test.mjs',
    'scripts/phase24-expo-export.mjs',
    'docs/PHASE29_5_ACCEPTANCE.md',
    'PHASE29_5_README.txt',
  ];
  for (const file of requiredFiles) {
    if (!fs.existsSync(path.join(root, file)) || !fs.statSync(path.join(root, file)).size) {
      failures.push(`Missing ${file}.`);
    }
  }
  if (failures.length) return failures;

  const migration = read(
    root,
    'supabase/migrations/202609190033_phase29_5_resident_verification.sql',
  ).toLowerCase();
  const service = read(root, 'src/services/community-service.ts');
  const screen = read(root, 'src/app/(app)/communities/[communityId]/verification.tsx');
  const profile = read(root, 'src/app/(app)/communities/[communityId].tsx');
  const inbox = read(root, 'src/services/inbox-realtime-service.ts');
  const appLayout = read(root, 'src/app/(app)/_layout.tsx');
  const exportWrapper = read(root, 'scripts/phase24-expo-export.mjs');
  const verification = read(root, 'supabase/phase29_5_verify.sql').toLowerCase();
  const packageJson = JSON.parse(read(root, 'package.json'));

  if (!migration.includes('create table if not exists public.community_member_verifications')
      || !migration.includes("verification_status in ('unverified', 'verified')")
      || !migration.includes('version bigint not null default 1')) {
    failures.push('Resident verification needs bounded, versioned metadata storage.');
  }
  for (const functionName of [
    'get_my_community_identity',
    'list_community_member_verifications',
    'set_community_member_verification',
  ]) {
    if (!migration.includes(`function public.${functionName}`)) {
      failures.push(`Missing ${functionName} database function.`);
    }
  }
  if (!migration.includes('pulsechat_private.is_community_admin(target_community_id)')
      || !migration.includes('target_user_id = actor_user_id')) {
    failures.push('Verification decisions must be same-community admin-only and reject self-verification.');
  }
  if (!migration.includes('current_version <> expected_verification_version')
      || !migration.includes('for update')) {
    failures.push('Verification decisions must lock and version-check current state.');
  }
  if (!migration.includes("'community_member_verify_minute', 30, 60")
      || !migration.includes("'community_member_verify_day', 500, 86400")) {
    failures.push('Verification decisions require fixed-window limits.');
  }
  if (!migration.includes('sync_community_verification_lifecycle')
      || !migration.includes("old.status = 'approved' and new.status <> 'approved'")) {
    failures.push('Verification must be invalidated when approved membership ends.');
  }
  const tableDefinition = migration.split(
    'create table if not exists public.community_member_verifications',
  )[1]?.split(');')[0] ?? '';
  for (const prohibited of ['email', 'phone', 'document', 'government', 'note', 'reason']) {
    if (tableDefinition.includes(prohibited)) {
      failures.push(`Verification storage cannot contain ${prohibited}.`);
    }
  }
  if (!migration.includes("'community_identity_verification_changed'")
      || !migration.includes("'user:' || target_user_id::text")
      || !migration.includes('exception when others')) {
    failures.push('Verification refresh signaling must be private and failure tolerant.');
  }
  if (!service.includes("supabase.rpc('get_my_community_identity'")
      || !service.includes("supabase.rpc('list_community_member_verifications'")
      || !service.includes("supabase.rpc('set_community_member_verification'")) {
    failures.push('Community UI must use narrow verification RPCs.');
  }
  if (!screen.includes('Check society records offline')
      || !screen.includes('not government-ID verification')
      || !screen.includes('Another owner or administrator must verify your claim.')) {
    failures.push('Verification UI must explain offline scope and prevent self-verification.');
  }
  if (!profile.includes('Community-verified resident')
      || !profile.includes('Review resident verification')) {
    failures.push('Members need their own status and administrators need the review entry point.');
  }
  if (!inbox.includes("event: 'community_identity_verification_changed'")) {
    failures.push('The private inbox must consume verification refresh signals.');
  }
  if (!appLayout.includes('name="communities/[communityId]/verification"')) {
    failures.push('The resident-verification route must be registered.');
  }
  if (!exportWrapper.includes('dist-phase29-5-')) {
    failures.push('The guarded Expo export wrapper must accept Phase 29.5 output directories.');
  }
  if (!verification.includes('resident verification functions have incorrect role privileges')
      || !verification.includes('verification decisions must remain admin-bound, non-self and version-checked')) {
    failures.push('Live verification must inspect verification grants and authorization boundaries.');
  }
  if (packageJson.scripts?.['audit:communities:verification']
      !== 'node scripts/phase29-5-resident-verification-audit.mjs') {
    failures.push('package.json must expose the Phase 29.5 verification audit.');
  }
  return failures;
}

function run() {
  const failures = auditCommunityResidentVerification();
  for (const failure of failures) process.stdout.write(`[FAIL] ${failure}\n`);
  if (!failures.length) {
    process.stdout.write('[PASS] Phase 29.5 verification is community-admin scoped and non-self.\n');
    process.stdout.write('[PASS] Unit claims remain private, versioned and lifecycle-safe.\n');
  }
  process.stdout.write(`Phase 29.5 resident-verification audit: ${failures.length} failure(s).\n`);
  if (failures.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  run();
}
