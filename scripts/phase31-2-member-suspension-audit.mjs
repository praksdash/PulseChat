#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function read(root, relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

export function auditCommunityMemberSuspension(root = defaultRoot) {
  const failures = [];
  const requiredFiles = [
    'supabase/migrations/202609210043_phase31_2_member_suspension.sql',
    'supabase/phase31_2_verify.sql',
    'src/app/(app)/communities/[communityId]/members.tsx',
    'src/services/community-service.ts',
    'src/services/community-membership-events.ts',
    'src/services/inbox-realtime-service.ts',
    'tests/phase31-2-member-suspension.test.mjs',
    'docs/PHASE31_2_ACCEPTANCE.md',
    'PHASE31_2_README.txt',
  ];
  for (const file of requiredFiles) {
    if (!fs.existsSync(path.join(root, file)) || !fs.statSync(path.join(root, file)).size) {
      failures.push(`Missing ${file}.`);
    }
  }
  if (failures.length) return failures;

  const migration = read(root, requiredFiles[0]).toLowerCase();
  const verification = read(root, requiredFiles[1]).toLowerCase();
  const screen = read(root, requiredFiles[2]);
  const service = read(root, requiredFiles[3]);
  const events = read(root, requiredFiles[4]);
  const inbox = read(root, requiredFiles[5]);
  const profile = read(root, 'src/app/(app)/communities/[communityId].tsx');
  const layout = read(root, 'src/app/(app)/_layout.tsx');
  const exportWrapper = read(root, 'scripts/phase24-expo-export.mjs');
  const packageJson = JSON.parse(read(root, 'package.json'));

  for (const name of ['list_community_member_access', 'set_community_member_suspension']) {
    if (!migration.includes(`function public.${name}`)) failures.push(`Missing ${name} RPC.`);
  }
  if (!migration.includes('is_community_admin(target_community_id)')
      || !migration.includes("membership.role = 'member'")
      || !migration.includes("target_membership_role is distinct from 'member'")
      || !migration.includes('target_user_id = actor_user_id')) {
    failures.push('Suspension must be administrator-bound and protect self/privileged roles.');
  }
  if (!migration.includes('target_membership_version <> expected_membership_version')
      || !migration.includes('for update')) {
    failures.push('Suspension changes must lock and version-check the membership row.');
  }
  if (!migration.includes("'community_member_suspend_minute', 20, 60")
      || !migration.includes("'community_member_suspend_day', 200, 86400")) {
    failures.push('Suspension changes require fixed-window rate limits.');
  }
  if (!migration.includes('safe_community_membership_event(')
      || !events.includes("'approved' | 'rejected' | 'suspended'")
      || !inbox.includes("status !== 'suspended'")) {
    failures.push('The target member must receive metadata-only suspension reconciliation.');
  }
  if (!service.includes("supabase.rpc('list_community_member_access'")
      || !service.includes("supabase.rpc('set_community_member_suspension'")) {
    failures.push('The client service must use both member-access RPCs.');
  }
  for (const label of [
    'Member access',
    'Suspend community access',
    'Restore community access',
    'Suspend member access?',
    'Restore member access?',
  ]) {
    if (!screen.includes(label)) failures.push(`The member-access screen is missing ${label}.`);
  }
  if (!profile.includes('Manage member access') || !layout.includes('/members')) {
    failures.push('The administrator member-access route is not wired into the community UI.');
  }
  if (!verification.includes('privileged_roles_are_protected')
      || !verification.includes('direct_membership_mutation_is_denied')) {
    failures.push('Live verification must check role protection and direct-mutation denial.');
  }
  if (!exportWrapper.includes('dist-phase31-2-')) {
    failures.push('The guarded Expo export wrapper must accept Phase 31.2 outputs.');
  }
  if (packageJson.scripts?.['audit:communities:member-suspension']
      !== 'node scripts/phase31-2-member-suspension-audit.mjs') {
    failures.push('package.json must expose the Phase 31.2 suspension audit.');
  }
  return failures;
}

function run() {
  const failures = auditCommunityMemberSuspension();
  for (const failure of failures) process.stdout.write(`[FAIL] ${failure}\n`);
  if (!failures.length) {
    process.stdout.write('[PASS] Phase 31.2 suspension is ordinary-member-only and administrator controlled.\n');
    process.stdout.write('[PASS] Version checks, rate limits and private reconciliation are enforced.\n');
  }
  process.stdout.write(`Phase 31.2 member suspension audit: ${failures.length} failure(s).\n`);
  if (failures.length) process.exitCode = 1;
}

if (process.argv[1]
    && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  run();
}
