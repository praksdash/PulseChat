#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function read(root, relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

export function auditPinnedCommunityNotices(root = defaultRoot) {
  const failures = [];
  const requiredFiles = [
    'supabase/migrations/202609200036_phase30_2_pinned_community_notices.sql',
    'supabase/phase30_2_verify.sql',
    'src/app/(app)/communities/[communityId]/announcements.tsx',
    'src/services/community-service.ts',
    'src/services/community-announcement-events.ts',
    'src/services/inbox-realtime-service.ts',
    'tests/phase30-2-pinned-community-notices.test.mjs',
    'docs/PHASE30_2_ACCEPTANCE.md',
    'PHASE30_2_README.txt',
  ];
  for (const file of requiredFiles) {
    if (!fs.existsSync(path.join(root, file)) || !fs.statSync(path.join(root, file)).size) {
      failures.push(`Missing ${file}.`);
    }
  }
  if (failures.length) return failures;

  const migration = read(root, requiredFiles[0]).toLowerCase();
  const screen = read(root, requiredFiles[2]);
  const service = read(root, requiredFiles[3]);
  const inbox = read(root, requiredFiles[5]);
  const verification = read(root, requiredFiles[1]).toLowerCase();
  const exportWrapper = read(root, 'scripts/phase24-expo-export.mjs');
  const packageJson = JSON.parse(read(root, 'package.json'));

  if (!migration.includes('create table if not exists public.community_pinned_announcements')
      || !migration.includes('primary key (community_id, announcement_id)')) {
    failures.push('Pinned notices require community-scoped pointer storage.');
  }
  if (!migration.includes('pulsechat_private.is_approved_community_member(target_community_id)')
      || !migration.includes('pulsechat_private.is_community_admin(target_community_id)')) {
    failures.push('Pinned-notice reads and changes must enforce member/admin boundaries.');
  }
  if (!migration.includes('for update') || !migration.includes('>= 3')) {
    failures.push('The three-pin capacity must be serialized at the database boundary.');
  }
  if (!migration.includes("'community_announcement_pin_minute', 30, 60")
      || !migration.includes("'community_announcement_pin_day', 300, 86400")) {
    failures.push('Pin changes require fixed-window rate limits.');
  }
  if (!migration.includes("'community_announcement_pin_changed'")
      || !migration.includes("'user:' || target_user_id::text")
      || !migration.includes('exception when others')) {
    failures.push('Pin refresh signaling must be private and failure tolerant.');
  }
  const eventPayload = migration.split("'community_announcement_pin_changed'")[0]
    .split('jsonb_build_object(').at(-1) ?? '';
  if (eventPayload.includes('title') || eventPayload.includes('body')) {
    failures.push('Pin refresh payload cannot broadcast announcement content.');
  }
  const tableDefinition = migration.split(
    'create table if not exists public.community_pinned_announcements',
  )[1]?.split(');')[0] ?? '';
  for (const prohibited of ['title', 'body', 'email', 'phone', 'recipient']) {
    if (tableDefinition.includes(prohibited)) failures.push(`Pin storage cannot contain ${prohibited}.`);
  }
  if (!service.includes("supabase.rpc('list_pinned_community_announcements'")
      || !service.includes("supabase.rpc('set_community_announcement_pinned'")) {
    failures.push('The client must use narrow pin-list and pin-change RPCs.');
  }
  if (!screen.includes('Pinned important notices')
      || !screen.includes('Pin as important')
      || !screen.includes('Unpin notice')) {
    failures.push('The announcement screen must separate pinned notices and expose admin controls.');
  }
  if (!inbox.includes("event: 'community_announcement_pin_changed'")) {
    failures.push('The private inbox must consume pin refresh events.');
  }
  if (!verification.includes('pinned-notice functions have incorrect role privileges')
      || !verification.includes('pinned-notice access must remain rpc-only')) {
    failures.push('Live verification must inspect function grants and table denial.');
  }
  if (!exportWrapper.includes('dist-phase30-2-')) {
    failures.push('The guarded Expo export wrapper must accept Phase 30.2 outputs.');
  }
  if (packageJson.scripts?.['audit:communities:pinned-notices']
      !== 'node scripts/phase30-2-pinned-notice-audit.mjs') {
    failures.push('package.json must expose the Phase 30.2 pinned-notice audit.');
  }
  return failures;
}

function run() {
  const failures = auditPinnedCommunityNotices();
  for (const failure of failures) process.stdout.write(`[FAIL] ${failure}\n`);
  if (!failures.length) {
    process.stdout.write('[PASS] Phase 30.2 pins are approved-member readable and administrator controlled.\n');
    process.stdout.write('[PASS] Three-pin capacity, RPC-only storage and metadata-only refresh are enforced.\n');
  }
  process.stdout.write(`Phase 30.2 pinned-notice audit: ${failures.length} failure(s).\n`);
  if (failures.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  run();
}
