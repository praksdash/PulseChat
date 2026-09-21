#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function read(root, relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

export function auditCommunityDocuments(root = defaultRoot) {
  const failures = [];
  const requiredFiles = [
    'supabase/migrations/202609210042_phase31_1_community_documents.sql',
    'supabase/phase31_1_verify.sql',
    'src/app/(app)/communities/[communityId]/documents.tsx',
    'src/services/community-document-service.ts',
    'src/services/community-document-events.ts',
    'src/services/inbox-realtime-service.ts',
    'tests/phase31-1-community-documents.test.mjs',
    'docs/PHASE31_1_ACCEPTANCE.md',
    'PHASE31_1_README.txt',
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
  const appJson = JSON.parse(read(root, 'app.json'));
  const packageJson = JSON.parse(read(root, 'package.json'));

  if (!migration.includes("'community-documents'")
      || !migration.includes('10485760')
      || !migration.includes("array['application/pdf']::text[]")
      || !migration.includes('public = excluded.public')) {
    failures.push('The community document bucket must be private, PDF-only and limited to 10 MB.');
  }
  if (!migration.includes('pulsechat_private.is_community_admin(target_community_id)')
      || !migration.includes('pulsechat_private.is_approved_community_member(target_community_id)')) {
    failures.push('Document creation must be administrator-only and listing approved-member-only.');
  }
  if (!migration.includes('can_access_community_document_object(name, false)')
      || !migration.includes('can_access_community_document_object(name, true)')
      || !migration.includes('can_delete_uncommitted_community_document_object(name)')) {
    failures.push('Storage policies must isolate reads, admin uploads and orphan cleanup.');
  }
  if (!migration.includes('from storage.objects object')
      || !migration.includes("object_metadata ->> 'mimetype'")
      || !migration.includes("object_metadata ->> 'size'")) {
    failures.push('Document commits must verify the uploaded Storage object metadata.');
  }
  if (!migration.includes("'community_document_minute', 5, 60")
      || !migration.includes("'community_document_day', 30, 86400")) {
    failures.push('Document commits require fixed-window upload rate limits.');
  }
  if (!migration.includes("'community_document_created'")
      || !migration.includes("'user:' || target_user_id::text")
      || !migration.includes('exception when others')) {
    failures.push('Document refresh signaling must be private and failure tolerant.');
  }
  const eventPayload = migration.split("'community_document_created'")[0]
    .split('jsonb_build_object(').at(-1) ?? '';
  for (const prohibited of ['title', 'file_name', 'storage_path', 'mime_type', 'uploaded_by']) {
    if (eventPayload.includes(`'${prohibited}`)) {
      failures.push(`Document refresh payload cannot contain ${prohibited}.`);
    }
  }
  if (!service.includes("DocumentPicker.getDocumentAsync")
      || !service.includes("type: 'application/pdf'")
      || !service.includes('hasPdfSignature')
      || !service.includes(".from(COMMUNITY_DOCUMENT_BUCKET)")
      || !service.includes("supabase.rpc('create_community_document'")
      || !service.includes("supabase.rpc('list_community_documents'")
      || !service.includes('createSignedUrl(storagePath, COMMUNITY_DOCUMENT_SIGNED_URL_SECONDS)')) {
    failures.push('The client must pick, validate, privately upload, commit and sign PDF documents.');
  }
  for (const label of [
    'Community documents',
    'Private PDF library',
    'Add a community PDF',
    'Upload private PDF',
    'Open private PDF',
    'approved members only',
  ]) {
    if (!screen.includes(label)) failures.push(`The document screen is missing ${label}.`);
  }
  if (!inbox.includes("event: 'community_document_created'")) {
    failures.push('The private inbox must consume document refresh metadata.');
  }
  if (!verification.includes('community document functions have incorrect role privileges')
      || !verification.includes('community document metadata must remain rpc-only')) {
    failures.push('Live verification must inspect document grants and direct-table denial.');
  }
  if (!appJson.expo?.plugins?.some((plugin) => plugin === 'expo-document-picker')) {
    failures.push('The Expo document-picker plugin must be configured.');
  }
  if (packageJson.dependencies?.['expo-document-picker'] !== '~57.0.2') {
    failures.push('package.json must pin the SDK-compatible Expo document picker.');
  }
  if (!exportWrapper.includes('dist-phase31-1-')) {
    failures.push('The guarded Expo export wrapper must accept Phase 31.1 outputs.');
  }
  if (packageJson.scripts?.['audit:communities:documents']
      !== 'node scripts/phase31-1-community-document-audit.mjs') {
    failures.push('package.json must expose the Phase 31.1 document audit.');
  }
  return failures;
}

function run() {
  const failures = auditCommunityDocuments();
  for (const failure of failures) process.stdout.write(`[FAIL] ${failure}\n`);
  if (!failures.length) {
    process.stdout.write('[PASS] Phase 31.1 documents use private, bounded, member-isolated PDF storage.\n');
    process.stdout.write('[PASS] Administrator upload, signed access and metadata-only refresh are enforced.\n');
  }
  process.stdout.write(`Phase 31.1 community document audit: ${failures.length} failure(s).\n`);
  if (failures.length) process.exitCode = 1;
}

if (process.argv[1]
    && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  run();
}
