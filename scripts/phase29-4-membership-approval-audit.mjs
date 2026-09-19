#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function read(root, relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

export function auditCommunityMembershipApproval(root = defaultRoot) {
  const failures = [];
  const requiredFiles = [
    'supabase/migrations/202609190032_phase29_4_membership_approval.sql',
    'supabase/phase29_4_verify.sql',
    'src/services/community-service.ts',
    'src/services/community-membership-events.ts',
    'src/services/inbox-realtime-service.ts',
    'src/types/community.ts',
    'src/app/(app)/communities/[communityId].tsx',
    'src/app/(app)/communities/[communityId]/requests.tsx',
    'tests/phase29-4-membership-approval.test.mjs',
    'scripts/phase24-expo-export.mjs',
    'docs/PHASE29_4_ACCEPTANCE.md',
    'PHASE29_4_README.txt',
  ];
  for (const file of requiredFiles) {
    if (!fs.existsSync(path.join(root, file)) || !fs.statSync(path.join(root, file)).size) {
      failures.push(`Missing ${file}.`);
    }
  }
  if (failures.length) return failures;

  const migration = read(
    root,
    'supabase/migrations/202609190032_phase29_4_membership_approval.sql',
  ).toLowerCase();
  const service = read(root, 'src/services/community-service.ts');
  const requestScreen = read(root, 'src/app/(app)/communities/[communityId]/requests.tsx');
  const communityProfile = read(root, 'src/app/(app)/communities/[communityId].tsx');
  const inbox = read(root, 'src/services/inbox-realtime-service.ts');
  const appLayout = read(root, 'src/app/(app)/_layout.tsx');
  const exportWrapper = read(root, 'scripts/phase24-expo-export.mjs');
  const verification = read(root, 'supabase/phase29_4_verify.sql').toLowerCase();
  const packageJson = JSON.parse(read(root, 'package.json'));

  for (const functionName of [
    'list_pending_community_membership_requests',
    'decide_community_membership_request',
  ]) {
    if (!migration.includes(`function public.${functionName}`)) {
      failures.push(`Missing ${functionName} database function.`);
    }
  }
  if (!migration.includes('actor_user_id uuid := (select auth.uid())')
      || !migration.includes('pulsechat_private.is_community_admin(target_community_id)')) {
    failures.push('Membership review and decisions must derive and verify a community administrator.');
  }
  if (!migration.includes("normalized_decision not in ('approve', 'reject')")
      || !migration.includes("when 'approve' then 'approved'")
      || !migration.includes("else 'rejected'")) {
    failures.push('Membership decisions must be limited to approve or reject outcomes.');
  }
  if (!migration.includes('current_version <> expected_membership_version')
      || !migration.includes('for update')) {
    failures.push('Membership decisions must lock and version-check the pending row.');
  }
  if (!migration.includes("role = 'member'")
      || !migration.includes('status_changed_by_user_id = actor_user_id')) {
    failures.push('Approval must preserve member role and administrator attribution.');
  }
  if (!migration.includes("'community_membership_decision_minute', 30, 60")
      || !migration.includes("'community_membership_decision_day', 500, 86400")) {
    failures.push('Administrator decisions require fixed-window limits.');
  }
  const pendingReturn = migration.split('returns table (')[1]?.split(')')[0] ?? '';
  for (const prohibited of ['email', 'phone', 'note', 'document', 'government']) {
    if (pendingReturn.includes(prohibited)) {
      failures.push(`Pending request projection cannot expose ${prohibited}.`);
    }
  }
  if (!migration.includes("'community_membership_changed'")
      || !migration.includes("'user:' || target_user_id::text")
      || !migration.includes('exception when others')) {
    failures.push('Decision refresh signaling must be private and failure tolerant.');
  }
  if (!service.includes("supabase.rpc('list_pending_community_membership_requests'")
      || !service.includes("supabase.rpc('decide_community_membership_request'")) {
    failures.push('Administrator UI must use narrow membership-review RPCs.');
  }
  if (!requestScreen.includes('Verify offline before approving')
      || !requestScreen.includes('No private rejection note will be shared or stored')
      || !communityProfile.includes('Review membership requests')) {
    failures.push('Administrator review guidance and controls are incomplete.');
  }
  if (!inbox.includes("event: 'community_membership_changed'")) {
    failures.push('The private user inbox must consume membership decision refresh signals.');
  }
  if (!appLayout.includes('name="communities/[communityId]/requests"')) {
    failures.push('The administrator membership-request route must be registered.');
  }
  if (!exportWrapper.includes('dist-phase29-4-')) {
    failures.push('The guarded Expo export wrapper must accept Phase 29.4 output directories.');
  }
  if (!verification.includes('membership approval functions have incorrect role privileges')
      || !verification.includes('membership decisions must remain admin-bound and version-checked')) {
    failures.push('Live verification must inspect decision grants and function boundaries.');
  }
  if (packageJson.scripts?.['audit:communities:approval']
      !== 'node scripts/phase29-4-membership-approval-audit.mjs') {
    failures.push('package.json must expose the Phase 29.4 membership-approval audit.');
  }
  return failures;
}

function run() {
  const failures = auditCommunityMembershipApproval();
  for (const failure of failures) process.stdout.write(`[FAIL] ${failure}\n`);
  if (!failures.length) {
    process.stdout.write('[PASS] Phase 29.4 pending review is private and community-admin scoped.\n');
    process.stdout.write('[PASS] Decisions are bounded, attributed and concurrency-safe.\n');
  }
  process.stdout.write(`Phase 29.4 membership-approval audit: ${failures.length} failure(s).\n`);
  if (failures.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  run();
}
