#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function read(root, relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

export function auditCommunityPolls(root = defaultRoot) {
  const failures = [];
  const requiredFiles = [
    'supabase/migrations/202609200039_phase30_5_community_polls.sql',
    'supabase/phase30_5_verify.sql',
    'src/app/(app)/communities/[communityId]/polls.tsx',
    'src/services/community-service.ts',
    'src/services/community-poll-events.ts',
    'src/services/inbox-realtime-service.ts',
    'tests/phase30-5-community-polls.test.mjs',
    'docs/PHASE30_5_ACCEPTANCE.md',
    'PHASE30_5_README.txt',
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

  if (!migration.includes('primary key (poll_id, user_id)')
      || !migration.includes('foreign key (poll_id, option_id)')
      || !migration.includes('on conflict on constraint community_poll_votes_pkey do nothing')) {
    failures.push('Poll voting must enforce one immutable, poll-bound option per member.');
  }
  if (!migration.includes('cardinality(poll_options), 0) not between 2 and 6')
      || !migration.includes('poll options must be unique')
      || !migration.includes('char_length(normalized_question) not between 5 and 200')) {
    failures.push('Poll questions and options require fixed server-side bounds and uniqueness.');
  }
  if (!migration.includes('pulsechat_private.is_community_admin(target_community_id)')
      || !migration.includes('pulsechat_private.is_approved_community_member(target_community_id)')) {
    failures.push('Creation must be administrator-only and voting approved-member-only.');
  }
  if (!migration.includes('community_poll_create_minute')
      || !migration.includes('community_poll_vote_minute')) {
    failures.push('Poll creation and voting require server-side rate limits.');
  }
  if (!migration.includes("'community_poll_created'")
      || !migration.includes("'community_poll_vote_recorded'")
      || !migration.includes("'user:' || target_user_id::text")
      || !migration.includes('exception when others')) {
    failures.push('Poll refresh events must be private, metadata-only and failure tolerant.');
  }
  const eventFunction = migration.split('create or replace function pulsechat_private.safe_community_poll_event')[1]
    ?.split('create or replace function public.create_community_poll')[0] ?? '';
  for (const prohibited of ['question', 'option_id', 'user_id', 'email', 'phone']) {
    if (eventFunction.includes(`'${prohibited}'`)) {
      failures.push(`Poll refresh payload cannot contain ${prohibited}.`);
    }
  }
  if (!service.includes("supabase.rpc('create_community_poll'")
      || !service.includes("supabase.rpc('vote_in_community_poll'")
      || !service.includes("supabase.rpc('list_community_polls'")) {
    failures.push('The client must use only the three narrow poll RPCs.');
  }
  for (const label of ['Create poll', 'Submit vote', 'cannot be changed', 'voter identities stay private']) {
    if (!screen.includes(label)) failures.push(`The poll screen is missing ${label}.`);
  }
  if (!inbox.includes("event: 'community_poll_created'")
      || !inbox.includes("event: 'community_poll_vote_recorded'")) {
    failures.push('The private inbox must consume both poll refresh events.');
  }
  if (!verification.includes('community poll functions have incorrect role privileges')
      || !verification.includes('community poll tables must remain rpc-only')) {
    failures.push('Live verification must inspect poll grants and table denial.');
  }
  if (!exportWrapper.includes('dist-phase30-5-')) {
    failures.push('The guarded Expo export wrapper must accept Phase 30.5 outputs.');
  }
  if (packageJson.scripts?.['audit:communities:polls']
      !== 'node scripts/phase30-5-community-poll-audit.mjs') {
    failures.push('package.json must expose the Phase 30.5 poll audit.');
  }
  return failures;
}

function run() {
  const failures = auditCommunityPolls();
  for (const failure of failures) process.stdout.write(`[FAIL] ${failure}\n`);
  if (!failures.length) {
    process.stdout.write('[PASS] Phase 30.5 polls are bounded, administrator-created and member-voted.\n');
    process.stdout.write('[PASS] One-vote enforcement, aggregate privacy and metadata-only refresh are present.\n');
  }
  process.stdout.write(`Phase 30.5 community-poll audit: ${failures.length} failure(s).\n`);
  if (failures.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  run();
}
