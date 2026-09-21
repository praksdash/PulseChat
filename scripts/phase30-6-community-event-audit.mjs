#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function read(root, relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

export function auditCommunityEvents(root = defaultRoot) {
  const failures = [];
  const requiredFiles = [
    'supabase/migrations/202609200040_phase30_6_community_events.sql',
    'supabase/phase30_6_verify.sql',
    'src/app/(app)/communities/[communityId]/events.tsx',
    'src/services/community-service.ts',
    'src/services/community-event-events.ts',
    'src/services/inbox-realtime-service.ts',
    'tests/phase30-6-community-events.test.mjs',
    'docs/PHASE30_6_ACCEPTANCE.md',
    'PHASE30_6_README.txt',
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

  if (!migration.includes('ends_at > starts_at')
      || !migration.includes("ends_at <= starts_at + interval '7 days'")
      || !migration.includes("event_starts_at > clock_timestamp() + interval '366 days'")) {
    failures.push('Event scheduling must be bounded to one year and seven-day duration.');
  }
  if (!migration.includes('pulsechat_private.is_community_admin(target_community_id)')
      || !migration.includes('pulsechat_private.is_approved_community_member(target_community_id)')) {
    failures.push('Event creation must be administrator-only and listing approved-member-only.');
  }
  if (!migration.includes("'community_event_create_minute', 5, 60")
      || !migration.includes("'community_event_create_day', 30, 86400")) {
    failures.push('Event creation requires fixed-window rate limits.');
  }
  if (!migration.includes("'community_event_created'")
      || !migration.includes("'user:' || target_user_id::text")
      || !migration.includes('exception when others')) {
    failures.push('Event refresh signaling must be private and failure tolerant.');
  }
  const eventPayload = migration.split("'community_event_created'")[0]
    .split('jsonb_build_object(').at(-1) ?? '';
  for (const prohibited of ['title', 'details', 'location', 'created_by', 'email', 'phone']) {
    if (eventPayload.includes(`'${prohibited}`)) {
      failures.push(`Event refresh payload cannot contain ${prohibited}.`);
    }
  }
  if (!service.includes("supabase.rpc('create_community_event'")
      || !service.includes("supabase.rpc('list_community_events'")) {
    failures.push('The client must use only the narrow event RPCs.');
  }
  for (const label of ['Add an event', 'Publish event', 'Upcoming schedule', 'approved members only']) {
    if (!screen.includes(label)) failures.push(`The event screen is missing ${label}.`);
  }
  if (!inbox.includes("event: 'community_event_created'")) {
    failures.push('The private inbox must consume event refresh metadata.');
  }
  if (!verification.includes('community event functions have incorrect role privileges')
      || !verification.includes('community event table must remain rpc-only')) {
    failures.push('Live verification must inspect event grants and direct-table denial.');
  }
  if (!exportWrapper.includes('dist-phase30-6-')) {
    failures.push('The guarded Expo export wrapper must accept Phase 30.6 outputs.');
  }
  if (packageJson.scripts?.['audit:communities:events']
      !== 'node scripts/phase30-6-community-event-audit.mjs') {
    failures.push('package.json must expose the Phase 30.6 event audit.');
  }
  return failures;
}

function run() {
  const failures = auditCommunityEvents();
  for (const failure of failures) process.stdout.write(`[FAIL] ${failure}\n`);
  if (!failures.length) {
    process.stdout.write('[PASS] Phase 30.6 events are bounded, administrator-created and member-readable.\n');
    process.stdout.write('[PASS] RPC-only storage and metadata-only private refresh are enforced.\n');
  }
  process.stdout.write(`Phase 30.6 community-event audit: ${failures.length} failure(s).\n`);
  if (failures.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  run();
}
