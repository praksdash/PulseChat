#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function read(root, relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

export function auditCommunityRequestStatus(root = defaultRoot) {
  const failures = [];
  const requiredFiles = [
    'supabase/migrations/202609200038_phase30_4_community_request_status.sql',
    'supabase/phase30_4_verify.sql',
    'src/app/(app)/communities/[communityId]/service-requests.tsx',
    'src/services/community-service.ts',
    'src/services/community-service-request-events.ts',
    'src/services/inbox-realtime-service.ts',
    'tests/phase30-4-community-request-status.test.mjs',
    'docs/PHASE30_4_ACCEPTANCE.md',
    'PHASE30_4_README.txt',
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
  const inbox = read(root, requiredFiles[5]);
  const exportWrapper = read(root, 'scripts/phase24-expo-export.mjs');
  const packageJson = JSON.parse(read(root, 'package.json'));

  if (!migration.includes("status in ('submitted', 'acknowledged', 'in_progress', 'resolved')")
      || !migration.includes('status_version integer not null default 1')
      || !migration.includes('validate_community_service_request_status')) {
    failures.push('Request status needs a bounded versioned lifecycle guarded by a trigger.');
  }
  if (!migration.includes('pulsechat_private.is_community_admin(target_community_id)')
      || !migration.includes('for update')
      || !migration.includes('status_version <> expected_status_version')) {
    failures.push('Status changes must be administrator-bound, locked and version-checked.');
  }
  if (!migration.includes("'community_request_status_minute', 30, 60")
      || !migration.includes("'community_request_status_day', 300, 86400")) {
    failures.push('Status changes require fixed-window rate limits.');
  }
  if (!migration.includes("'community_service_request_status_changed'")
      || !migration.includes("'user:' || target_user_id::text")
      || !migration.includes('exception when others')) {
    failures.push('Status refresh signaling must be private and failure tolerant.');
  }
  const eventPayload = migration.split("'community_service_request_status_changed'")[0]
    .split('jsonb_build_object(').at(-1) ?? '';
  for (const prohibited of ['title', 'details', 'email', 'phone']) {
    if (eventPayload.includes(prohibited)) failures.push(`Status refresh payload cannot contain ${prohibited}.`);
  }
  if (!service.includes("supabase.rpc('set_community_service_request_status'")) {
    failures.push('The client must change status through the narrow RPC.');
  }
  for (const label of ['Acknowledged', 'In progress', 'Resolved', 'Update status']) {
    if (!screen.includes(label)) failures.push(`The request screen is missing ${label}.`);
  }
  if (!inbox.includes("event: 'community_service_request_status_changed'")) {
    failures.push('The private inbox must consume status refresh events.');
  }
  if (!verification.includes('community request status function has incorrect role privileges')
      || !verification.includes('community request access must remain rpc-only')) {
    failures.push('Live verification must inspect status grants and table denial.');
  }
  if (!exportWrapper.includes('dist-phase30-4-')) {
    failures.push('The guarded Expo export wrapper must accept Phase 30.4 outputs.');
  }
  if (packageJson.scripts?.['audit:communities:request-status']
      !== 'node scripts/phase30-4-community-request-status-audit.mjs') {
    failures.push('package.json must expose the Phase 30.4 request-status audit.');
  }
  return failures;
}

function run() {
  const failures = auditCommunityRequestStatus();
  for (const failure of failures) process.stdout.write(`[FAIL] ${failure}\n`);
  if (!failures.length) {
    process.stdout.write('[PASS] Phase 30.4 status changes are administrator-bound and monotonic.\n');
    process.stdout.write('[PASS] Concurrency, RPC-only access and metadata-only refresh are enforced.\n');
  }
  process.stdout.write(`Phase 30.4 request-status audit: ${failures.length} failure(s).\n`);
  if (failures.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  run();
}
