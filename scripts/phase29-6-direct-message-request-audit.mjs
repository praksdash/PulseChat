#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (root, file) => fs.readFileSync(path.join(root, file), 'utf8');

export function auditDirectMessageRequests(root = defaultRoot) {
  const failures = [];
  const required = [
    'supabase/migrations/202609190034_phase29_6_direct_message_requests.sql',
    'supabase/phase29_6_verify.sql',
    'src/services/direct-message-request-service.ts',
    'src/services/direct-message-request-events.ts',
    'src/services/inbox-realtime-service.ts',
    'src/types/direct-message-request.ts',
    'src/app/(app)/chat/[conversationId].tsx',
    'tests/helpers/direct-message-request-database.mjs',
    'tests/phase29-6-direct-message-requests.test.mjs',
    'docs/PHASE29_6_ACCEPTANCE.md',
    'PHASE29_6_README.txt',
  ];
  for (const file of required) {
    if (!fs.existsSync(path.join(root, file)) || !fs.statSync(path.join(root, file)).size) {
      failures.push(`Missing ${file}.`);
    }
  }
  if (failures.length) return failures;

  const migration = read(root, required[0]).toLowerCase();
  const chat = read(root, 'src/app/(app)/chat/[conversationId].tsx');
  const inbox = read(root, 'src/services/inbox-realtime-service.ts');
  const verify = read(root, 'supabase/phase29_6_verify.sql').toLowerCase();
  const packageJson = JSON.parse(read(root, 'package.json'));

  if (!migration.includes('create table if not exists public.direct_message_requests')
      || !migration.includes("status in ('pending', 'accepted', 'declined', 'blocked')")
      || !migration.includes('intro_message_count between 0 and 5')) {
    failures.push('Message requests need a bounded, explicit lifecycle.');
  }
  if (!migration.includes('every direct conversation that predates this phase')
      || !migration.includes("'accepted'")) {
    failures.push('Existing direct conversations must be backfilled as accepted.');
  }
  if (!migration.includes('for update')
      || !migration.includes('char_length(btrim(new.body)) > 200')
      || !migration.includes('request_row.intro_message_count >= 5')) {
    failures.push('Pending introductions must be serialized, text-only, short and capped at five.');
  }
  if (!migration.includes('only the recipient can decide this message request')
      || !migration.includes('current_request_version') && !migration.includes('request_row.version <> expected_request_version')) {
    failures.push('Request decisions must be recipient-only and version checked.');
  }
  if (!migration.includes("'direct_request_decision_minute', 30, 60")
      || !migration.includes("'direct_request_decision_day', 500, 86400")) {
    failures.push('Request decisions must have server-side abuse limits.');
  }
  if (!migration.includes('direct_request_is_accepted(conv)')
      || !migration.includes('guard_pending_direct_message_action')) {
    failures.push('Calls and message actions must require an accepted contact.');
  }
  if (!migration.includes('revoke all on table public.direct_message_requests from public, anon, authenticated')) {
    failures.push('Direct request storage must not be client-readable.');
  }
  if (!chat.includes('New message request') || !chat.includes('Accept')
      || !chat.includes('Decline') || !chat.includes('Block')
      || !chat.includes('DIRECT_INTRO_MESSAGE_MAX_LENGTH')) {
    failures.push('Chat UI must expose the bounded request decision flow.');
  }
  if (!inbox.includes("event: 'direct_message_request_changed'")) {
    failures.push('Private inbox must refresh request decisions.');
  }
  if (!verify.includes('message-request rpc privileges are incorrect')
      || !verify.includes('direct request storage must remain inaccessible')) {
    failures.push('Live verification must inspect privileges and private storage.');
  }
  if (packageJson.scripts?.['audit:messages:requests']
      !== 'node scripts/phase29-6-direct-message-request-audit.mjs') {
    failures.push('package.json must expose the Phase 29.6 audit.');
  }
  return failures;
}

function run() {
  const failures = auditDirectMessageRequests();
  for (const failure of failures) process.stdout.write(`[FAIL] ${failure}\n`);
  if (!failures.length) {
    process.stdout.write('[PASS] New direct contacts use recipient-controlled message requests.\n');
    process.stdout.write('[PASS] Five short introductions are enforced before acceptance.\n');
  }
  process.stdout.write(`Phase 29.6 direct-message-request audit: ${failures.length} failure(s).\n`);
  if (failures.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) run();
