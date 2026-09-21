#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function read(root, relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

export function auditCommunityEmergencyAlerts(root = defaultRoot) {
  const failures = [];
  const requiredFiles = [
    'supabase/migrations/202609210041_phase30_7_community_emergency_alerts.sql',
    'supabase/phase30_7_verify.sql',
    'src/app/(app)/communities/[communityId]/emergency-alerts.tsx',
    'src/services/community-service.ts',
    'src/services/community-emergency-alert-events.ts',
    'src/services/inbox-realtime-service.ts',
    'tests/phase30-7-community-emergency-alerts.test.mjs',
    'docs/PHASE30_7_ACCEPTANCE.md',
    'PHASE30_7_README.txt',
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

  if (!migration.includes("alert_published_at + interval '24 hours'")
      || !migration.includes('emergency_alert.expires_at > statement_timestamp()')) {
    failures.push('Emergency alerts must expire after 24 hours and listings must be active-only.');
  }
  if (!migration.includes('pulsechat_private.is_community_admin(target_community_id)')
      || !migration.includes('pulsechat_private.is_approved_community_member(target_community_id)')) {
    failures.push('Alert publishing must be administrator-only and listing approved-member-only.');
  }
  if (!migration.includes("'community_emergency_alert_minute', 2, 60")
      || !migration.includes("'community_emergency_alert_day', 10, 86400")) {
    failures.push('Emergency-alert publishing requires strict fixed-window limits.');
  }
  if (!migration.includes("'community_emergency_alert_created'")
      || !migration.includes("'user:' || target_user_id::text")
      || !migration.includes('exception when others')) {
    failures.push('Alert refresh signaling must be private and failure tolerant.');
  }
  const eventPayload = migration.split("'community_emergency_alert_created'")[0]
    .split('jsonb_build_object(').at(-1) ?? '';
  for (const prohibited of ['title', 'instructions', 'created_by', 'display_name', 'email', 'phone']) {
    if (eventPayload.includes(`'${prohibited}`)) {
      failures.push(`Emergency-alert refresh payload cannot contain ${prohibited}.`);
    }
  }
  if (!service.includes("supabase.rpc('publish_community_emergency_alert'")
      || !service.includes("supabase.rpc('list_community_emergency_alerts'")) {
    failures.push('The client must use only the narrow emergency-alert RPCs.');
  }
  for (const label of [
    'Publish an emergency alert',
    'Review emergency alert',
    'Publish emergency alert?',
    'Active alerts',
    'approved members only',
    'not an emergency-services replacement',
  ]) {
    if (!screen.includes(label)) failures.push(`The emergency-alert screen is missing ${label}.`);
  }
  if (!inbox.includes("event: 'community_emergency_alert_created'")) {
    failures.push('The private inbox must consume emergency-alert refresh metadata.');
  }
  if (!verification.includes('community emergency-alert functions have incorrect role privileges')
      || !verification.includes('community emergency-alert table must remain rpc-only')
      || !verification.includes("position('interval ''24 hours''' in publish_definition)")) {
    failures.push('Live verification must inspect alert grants and direct-table denial.');
  }
  if (!exportWrapper.includes('dist-phase30-7-')) {
    failures.push('The guarded Expo export wrapper must accept Phase 30.7 outputs.');
  }
  if (packageJson.scripts?.['audit:communities:emergency-alerts']
      !== 'node scripts/phase30-7-community-emergency-alert-audit.mjs') {
    failures.push('package.json must expose the Phase 30.7 emergency-alert audit.');
  }
  return failures;
}

function run() {
  const failures = auditCommunityEmergencyAlerts();
  for (const failure of failures) process.stdout.write(`[FAIL] ${failure}\n`);
  if (!failures.length) {
    process.stdout.write('[PASS] Phase 30.7 alerts are expiring, administrator-published and member-readable.\n');
    process.stdout.write('[PASS] Confirmation, RPC-only storage and metadata-only private refresh are enforced.\n');
  }
  process.stdout.write(`Phase 30.7 community emergency-alert audit: ${failures.length} failure(s).\n`);
  if (failures.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  run();
}
