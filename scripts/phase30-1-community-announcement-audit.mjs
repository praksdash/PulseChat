#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function read(root, relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

export function auditCommunityAnnouncements(root = defaultRoot) {
  const failures = [];
  const requiredFiles = [
    'supabase/migrations/202609200035_phase30_1_community_announcements.sql',
    'supabase/phase30_1_verify.sql',
    'src/app/(app)/communities/[communityId]/announcements.tsx',
    'src/services/community-service.ts',
    'src/services/community-announcement-events.ts',
    'src/services/inbox-realtime-service.ts',
    'src/types/community.ts',
    'tests/phase30-1-community-announcements.test.mjs',
    'docs/PHASE30_1_ACCEPTANCE.md',
    'PHASE30_1_README.txt',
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
  const profile = read(root, 'src/app/(app)/communities/[communityId].tsx');
  const appLayout = read(root, 'src/app/(app)/_layout.tsx');
  const exportWrapper = read(root, 'scripts/phase24-expo-export.mjs');
  const verification = read(root, 'supabase/phase30_1_verify.sql').toLowerCase();
  const packageJson = JSON.parse(read(root, 'package.json'));

  if (!migration.includes('create table if not exists public.community_announcements')
      || !migration.includes('title = btrim(title)')
      || !migration.includes('body = btrim(body)')
      || !migration.includes('char_length(body) between 1 and 2000')) {
    failures.push('Announcements require bounded normalized immutable plain-text storage.');
  }
  if (!migration.includes('pulsechat_private.is_approved_community_member(target_community_id)')
      || !migration.includes('pulsechat_private.is_community_admin(target_community_id)')) {
    failures.push('Announcement read/publish RPCs must enforce member/admin boundaries.');
  }
  if (!migration.includes("'community_announcement_minute', 10, 60")
      || !migration.includes("'community_announcement_day', 100, 86400")) {
    failures.push('Announcement publishing must be rate limited.');
  }
  if (!migration.includes("'community_announcement_created'")
      || !migration.includes("'user:' || target_user_id::text")
      || !migration.includes('exception when others')) {
    failures.push('Announcement refresh signaling must be private and failure tolerant.');
  }
  const eventPayload = migration.split("'community_announcement_created'")[0]
    .split('jsonb_build_object(').at(-1) ?? '';
  if (eventPayload.includes('title') || eventPayload.includes('body')) {
    failures.push('Realtime announcement refresh payload cannot contain announcement content.');
  }
  if (!migration.includes('revoke all on table public.community_announcements')
      || !migration.includes('(announcement.published_at, announcement.id)')
      || !migration.includes('(before_published_at, before_announcement_id)')) {
    failures.push('Announcement storage must remain RPC-only with stable keyset pagination.');
  }
  if (!service.includes("supabase.rpc('list_community_announcements'")
      || !service.includes("supabase.rpc('publish_community_announcement'")) {
    failures.push('Community UI must use narrow announcement RPCs.');
  }
  if (!screen.includes('Publish an official announcement')
      || !screen.includes('No announcements yet')
      || !screen.includes('Load older announcements')) {
    failures.push('Announcement UI needs admin publishing, member empty state and pagination.');
  }
  if (!profile.includes('Open announcements')
      || !appLayout.includes('name="communities/[communityId]/announcements"')) {
    failures.push('Approved members need a registered announcement entry point.');
  }
  if (!inbox.includes("event: 'community_announcement_created'")) {
    failures.push('The private inbox must consume announcement refresh signals.');
  }
  if (!verification.includes('announcement functions have incorrect role privileges')
      || !verification.includes('announcement access must remain rpc-only')) {
    failures.push('Live verification must inspect function grants and direct table denial.');
  }
  if (!exportWrapper.includes('dist-phase30-1-')) {
    failures.push('The guarded Expo export wrapper must accept Phase 30.1 output directories.');
  }
  if (packageJson.scripts?.['audit:communities:announcements']
      !== 'node scripts/phase30-1-community-announcement-audit.mjs') {
    failures.push('package.json must expose the Phase 30.1 announcement audit.');
  }
  return failures;
}

function run() {
  const failures = auditCommunityAnnouncements();
  for (const failure of failures) process.stdout.write(`[FAIL] ${failure}\n`);
  if (!failures.length) {
    process.stdout.write('[PASS] Phase 30.1 announcements are approved-member readable and administrator published.\n');
    process.stdout.write('[PASS] Content remains RPC-only and Realtime refreshes contain metadata only.\n');
  }
  process.stdout.write(`Phase 30.1 community-announcement audit: ${failures.length} failure(s).\n`);
  if (failures.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  run();
}
