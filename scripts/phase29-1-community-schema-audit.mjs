#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function read(root, relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

function tableDefinition(source, tableName) {
  return new RegExp(
    `create table if not exists public\\.${tableName} \\(([\\s\\S]*?)\\n\\);`,
    'i',
  ).exec(source)?.[1] ?? '';
}

export function auditCommunityFoundation(root = defaultRoot) {
  const failures = [];
  const requiredFiles = [
    'supabase/migrations/202609190029_phase29_1_community_foundation.sql',
    'supabase/phase29_1_verify.sql',
    'tests/helpers/community-database.mjs',
    'tests/phase29-1-community-foundation.test.mjs',
    'docs/PHASE29_1_ACCEPTANCE.md',
    'PHASE29_1_README.txt',
  ];
  for (const file of requiredFiles) {
    if (!fs.existsSync(path.join(root, file)) || !fs.statSync(path.join(root, file)).size) {
      failures.push(`Missing ${file}.`);
    }
  }
  if (failures.length) return failures;

  const migration = read(
    root,
    'supabase/migrations/202609190029_phase29_1_community_foundation.sql',
  ).toLowerCase();
  const verification = read(root, 'supabase/phase29_1_verify.sql').toLowerCase();
  const packageJson = JSON.parse(read(root, 'package.json'));
  const communityColumns = tableDefinition(migration, 'communities');
  const membershipColumns = tableDefinition(migration, 'community_memberships');

  if (!communityColumns || !membershipColumns) {
    failures.push('Community and membership table definitions are required.');
  }
  if (!/primary key \(community_id, user_id\)/.test(membershipColumns)) {
    failures.push('Membership identity must be unique per community and user.');
  }
  if (!/role in \('member', 'admin', 'owner'\)/.test(membershipColumns)
      || !/status in \('pending', 'approved', 'rejected', 'suspended', 'left'\)/.test(membershipColumns)) {
    failures.push('Community roles and membership lifecycle must be bounded.');
  }
  if (/\b(?:email|phone|phone_number|mobile|mobile_number|government_id|aadhaar|password|access_token)\s+/.test(
    `${communityColumns}\n${membershipColumns}`,
  )) {
    failures.push('Community foundation tables cannot contain contact, ID, password, or token columns.');
  }
  for (const table of ['communities', 'community_memberships']) {
    if (!migration.includes(`alter table public.${table} enable row level security`)) {
      failures.push(`${table} must enable RLS.`);
    }
    if (!migration.includes(`revoke all on table public.${table} from public, anon, authenticated`)) {
      failures.push(`${table} must revoke default mobile-role privileges.`);
    }
  }
  if (!migration.includes('communities_select_approved_member')
      || !migration.includes('community_memberships_select_own')) {
    failures.push('Approved-member and own-membership SELECT policies are required.');
  }
  if (!migration.includes('pulsechat_private.is_approved_community_member')
      || !migration.includes('membership.user_id = (select auth.uid())')) {
    failures.push('Community authorization must derive the actor from auth.uid().');
  }
  if (/grant\s+(?:insert|update|delete|all)[^;]*public\.(?:communities|community_memberships)[^;]*authenticated/.test(migration)) {
    failures.push('Authenticated direct community writes must remain revoked.');
  }
  if (/create policy[\s\S]*?for\s+(?:insert|update|delete|all)/.test(migration)) {
    failures.push('Phase 29.1 must not create a client write policy.');
  }
  if (!migration.includes('invalid community membership transition')
      || !migration.includes('new.version := old.version + 1')) {
    failures.push('Membership state transitions and versions must be server-validated.');
  }
  if (migration.includes("timezone('utc'::text, now())")
      || !migration.includes('new.updated_at := clock_timestamp()')) {
    failures.push('Community timestamptz defaults and update triggers must remain session-timezone safe.');
  }
  if (!verification.includes('anonymous reads and direct authenticated community writes must remain revoked')
      || !verification.includes('community foundation tables must not store contact, id, password, or token fields')) {
    failures.push('Live verification must check least privilege and prohibited columns.');
  }
  if (packageJson.scripts?.['audit:communities:schema']
      !== 'node scripts/phase29-1-community-schema-audit.mjs') {
    failures.push('package.json must expose the Phase 29.1 community schema audit.');
  }
  return failures;
}

function run() {
  const failures = auditCommunityFoundation();
  for (const failure of failures) process.stdout.write(`[FAIL] ${failure}\n`);
  if (!failures.length) {
    process.stdout.write('[PASS] Phase 29.1 community tables, lifecycle, RLS and grants are bounded.\n');
    process.stdout.write('[PASS] Contact credentials and direct authenticated writes are absent.\n');
  }
  process.stdout.write(`Phase 29.1 community-schema audit: ${failures.length} failure(s).\n`);
  if (failures.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  run();
}
