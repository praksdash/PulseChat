#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function read(root, relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

export function auditCommunityServiceRequests(root = defaultRoot) {
  const failures = [];
  const requiredFiles = [
    'supabase/migrations/202609200037_phase30_3_community_service_requests.sql',
    'supabase/phase30_3_verify.sql',
    'src/app/(app)/communities/[communityId]/service-requests.tsx',
    'src/services/community-service.ts',
    'src/services/community-service-request-events.ts',
    'src/services/inbox-realtime-service.ts',
    'tests/phase30-3-community-service-requests.test.mjs',
    'docs/PHASE30_3_ACCEPTANCE.md',
    'PHASE30_3_README.txt',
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
  const profile = read(root, 'src/app/(app)/communities/[communityId].tsx');
  const exportWrapper = read(root, 'scripts/phase24-expo-export.mjs');
  const packageJson = JSON.parse(read(root, 'package.json'));

  if (!migration.includes('create table if not exists public.community_service_requests')
      || !migration.includes("request_kind in ('complaint', 'service_request')")
      || !migration.includes("'maintenance', 'security', 'cleanliness', 'noise', 'facilities', 'other'")) {
    failures.push('Community service requests need bounded kinds, categories and private storage.');
  }
  if (!migration.includes('pulsechat_private.is_approved_community_member(target_community_id)')
      || !migration.includes('pulsechat_private.is_community_admin(target_community_id)')
      || !migration.includes('(actor_is_admin or service_request.submitted_by_user_id = actor_user_id)')) {
    failures.push('Submission and listing must enforce approved-member and private inbox boundaries.');
  }
  if (!migration.includes("'community_service_request_minute', 5, 60")
      || !migration.includes("'community_service_request_day', 30, 86400")) {
    failures.push('Community request submission requires fixed-window rate limits.');
  }
  if (!migration.includes("'community_service_request_created'")
      || !migration.includes("'user:' || target_user_id::text")
      || !migration.includes('exception when others')) {
    failures.push('Request refresh signaling must be private and failure tolerant.');
  }
  const eventPayload = migration.split("'community_service_request_created'")[0]
    .split('jsonb_build_object(').at(-1) ?? '';
  for (const prohibited of ['title', 'details', 'email', 'phone']) {
    if (eventPayload.includes(prohibited)) failures.push(`Realtime request payload cannot contain ${prohibited}.`);
  }
  const tableDefinition = migration.split(
    'create table if not exists public.community_service_requests',
  )[1]?.split(');')[0] ?? '';
  for (const prohibited of ['email', 'phone', 'status', 'assigned_to', 'attachment']) {
    if (tableDefinition.includes(prohibited)) failures.push(`Phase 30.3 storage cannot contain ${prohibited}.`);
  }
  if (!service.includes("supabase.rpc('list_community_service_requests'")
      || !service.includes("supabase.rpc('submit_community_service_request'")) {
    failures.push('The client must use narrow request listing and submission RPCs.');
  }
  if (!screen.includes('Send a private submission')
      || !screen.includes("'Community inbox'")
      || !screen.includes("'Your submissions'")
      || !screen.includes('Submitted')) {
    failures.push('The community UI must provide private submission and role-aware inbox states.');
  }
  if (!profile.includes("pathname: '/communities/[communityId]/service-requests'")) {
    failures.push('The community profile must link to requests and complaints.');
  }
  if (!inbox.includes("event: 'community_service_request_created'")) {
    failures.push('The private inbox must consume service-request refresh events.');
  }
  if (!verification.includes('community request functions have incorrect role privileges')
      || !verification.includes('community request access must remain rpc-only')) {
    failures.push('Live verification must inspect function grants and table denial.');
  }
  if (!exportWrapper.includes('dist-phase30-3-')) {
    failures.push('The guarded Expo export wrapper must accept Phase 30.3 outputs.');
  }
  if (packageJson.scripts?.['audit:communities:service-requests']
      !== 'node scripts/phase30-3-community-service-request-audit.mjs') {
    failures.push('package.json must expose the Phase 30.3 community-request audit.');
  }
  return failures;
}

function run() {
  const failures = auditCommunityServiceRequests();
  for (const failure of failures) process.stdout.write(`[FAIL] ${failure}\n`);
  if (!failures.length) {
    process.stdout.write('[PASS] Phase 30.3 requests are approved-member submitted and privately scoped.\n');
    process.stdout.write('[PASS] Structured input, RPC-only access and metadata-only refresh are enforced.\n');
  }
  process.stdout.write(`Phase 30.3 community-request audit: ${failures.length} failure(s).\n`);
  if (failures.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  run();
}
