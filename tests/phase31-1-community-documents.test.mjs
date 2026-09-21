import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { auditCommunityDocuments } from '../scripts/phase31-1-community-document-audit.mjs';
import {
  applyCommunityDocumentMigration,
  asCommunityUser,
  communityAlice,
  communityBob,
  communityCarol,
  createCommunityDatabase,
} from './helpers/community-database.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migration = fs.readFileSync(
  path.join(projectRoot, 'supabase/migrations/202609210042_phase31_1_community_documents.sql'),
  'utf8',
).toLowerCase();
const verification = fs.readFileSync(
  path.join(projectRoot, 'supabase/phase31_1_verify.sql'),
  'utf8',
).toLowerCase();

async function createFixture(context) {
  const database = await createCommunityDatabase();
  context.after(() => database.close());
  await applyCommunityDocumentMigration(database);
  await asCommunityUser(database, communityAlice);
  const communityId = (await database.query(
    "select public.create_my_community('Lake View Residency', null, 'Bhubaneswar') as id",
  )).rows[0].id;
  await database.exec('reset role');
  await database.query(
    `insert into public.community_memberships (
       community_id, user_id, role, status, approved_at, status_changed_by_user_id
     ) values
       ($1, $2, 'member', 'approved', now(), $3),
       ($1, $4, 'member', 'pending', null, $4)`,
    [communityId, communityBob, communityAlice, communityCarol],
  );
  return { database, communityId };
}

async function preparePdf(database, communityId, options = {}) {
  const documentId = options.documentId ?? randomUUID();
  const userId = options.userId ?? communityAlice;
  const storagePath = `${communityId}/${userId}/${documentId}.pdf`;
  const size = options.size ?? 4096;
  const mimeType = options.mimeType ?? 'application/pdf';
  await asCommunityUser(database, userId);
  await database.query(
    `insert into storage.objects (bucket_id, name, owner_id, metadata)
     values ('community-documents', $1, $2, jsonb_build_object('mimetype', $3::text, 'size', $4::bigint))`,
    [storagePath, userId, mimeType, size],
  );
  return { documentId, storagePath, size, userId };
}

async function commitPdf(database, communityId, prepared, options = {}) {
  return (await database.query(
    'select public.create_community_document($1, $2, $3, $4, $5, $6) as id',
    [
      communityId,
      prepared.documentId,
      options.storagePath ?? prepared.storagePath,
      options.title ?? 'Annual meeting minutes',
      options.fileName ?? 'annual-meeting-minutes.pdf',
      options.size ?? prepared.size,
    ],
  )).rows[0].id;
}

async function listDocuments(database, communityId, limit = 20, cursor = null) {
  return (await database.query(
    'select * from public.list_community_documents($1, $2, $3, $4)',
    [communityId, cursor?.created_at ?? null, cursor?.document_id ?? null, limit],
  )).rows;
}

test('Phase 31.1 source audit has no static findings', () => {
  assert.deepEqual(auditCommunityDocuments(projectRoot), []);
});

test('Phase 31.1 document contract is private, PDF-only and bounded', () => {
  assert.match(migration, /'community-documents'/);
  assert.match(migration, /array\['application\/pdf'\]::text\[\]/);
  assert.match(migration, /file_size_limit[\s\S]*10485760/);
  assert.match(migration, /is_community_admin\(target_community_id\)/);
  assert.match(migration, /is_approved_community_member\(target_community_id\)/);
  assert.match(migration, /from storage\.objects object/);
  assert.match(verification, /list_columns is distinct from array\[/);
  assert.doesNotMatch(migration, /create or replace function public\.(update|delete)_community_document/);
});

test('administrator commits a prepared PDF and approved members receive the exact listing shape', async (context) => {
  const { database, communityId } = await createFixture(context);
  const prepared = await preparePdf(database, communityId);
  const documentId = await commitPdf(database, communityId, prepared);
  assert.equal(documentId, prepared.documentId);

  await asCommunityUser(database, communityBob);
  const rows = await listDocuments(database, communityId);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].document_id, prepared.documentId);
  assert.equal(rows[0].storage_path, prepared.storagePath);
  assert.equal(rows[0].mime_type, 'application/pdf');
  assert.equal(rows[0].file_size, prepared.size);
  assert.equal(rows[0].uploader_display_name, 'Alice Admin');
  assert.deepEqual(Object.keys(rows[0]).sort(), [
    'created_at', 'document_id', 'file_name', 'file_size', 'mime_type',
    'storage_path', 'title', 'uploaded_by_user_id', 'uploader_display_name',
  ]);
  const visibleObjects = await database.query(
    "select name from storage.objects where bucket_id = 'community-documents'",
  );
  assert.deepEqual(visibleObjects.rows, [{ name: prepared.storagePath }]);
});

test('ordinary and pending members cannot upload while pending members cannot list or read', async (context) => {
  const { database, communityId } = await createFixture(context);
  const residentId = randomUUID();
  const residentPath = `${communityId}/${communityBob}/${residentId}.pdf`;
  await asCommunityUser(database, communityBob);
  await assert.rejects(
    database.query(
      `insert into storage.objects (bucket_id, name, owner_id, metadata)
       values ('community-documents', $1, $2, '{"mimetype":"application/pdf","size":100}')`,
      [residentPath, communityBob],
    ),
    /row-level security/i,
  );
  await assert.rejects(
    database.query(
      'select public.create_community_document($1, $2, $3, $4, $5, $6)',
      [communityId, residentId, residentPath, 'Resident PDF', 'resident.pdf', 100],
    ),
    /administrator access required/i,
  );

  const prepared = await preparePdf(database, communityId);
  await commitPdf(database, communityId, prepared);
  await asCommunityUser(database, communityCarol);
  await assert.rejects(listDocuments(database, communityId), /approved community membership required/i);
  const hiddenObjects = await database.query(
    "select name from storage.objects where bucket_id = 'community-documents'",
  );
  assert.equal(hiddenObjects.rows.length, 0);
});

test('document commit rejects mismatched upload metadata, invalid paths and direct metadata access', async (context) => {
  const { database, communityId } = await createFixture(context);
  const wrongMime = await preparePdf(database, communityId, { mimeType: 'text/plain' });
  await assert.rejects(commitPdf(database, communityId, wrongMime), /metadata does not match/i);

  const valid = await preparePdf(database, communityId);
  await assert.rejects(
    commitPdf(database, communityId, valid, { storagePath: `${communityId}/${communityAlice}/${randomUUID()}.pdf` }),
    /invalid community-document storage path/i,
  );
  await assert.rejects(
    commitPdf(database, communityId, valid, { fileName: 'notice.txt' }),
    /valid pdf name/i,
  );

  const privileges = await database.query(`
    select
      has_table_privilege('authenticated', 'public.community_documents', 'SELECT') as can_select,
      has_table_privilege('authenticated', 'public.community_documents', 'INSERT') as can_insert,
      has_table_privilege('authenticated', 'public.community_documents', 'UPDATE') as can_update,
      has_table_privilege('authenticated', 'public.community_documents', 'DELETE') as can_delete
  `);
  assert.deepEqual(privileges.rows[0], {
    can_select: false,
    can_insert: false,
    can_update: false,
    can_delete: false,
  });
});

test('only uncommitted uploader objects can be cleaned up and committed PDFs remain immutable', async (context) => {
  const { database, communityId } = await createFixture(context);
  const orphan = await preparePdf(database, communityId);
  await database.query('delete from storage.objects where name = $1', [orphan.storagePath]);
  await database.exec('reset role');
  assert.equal((await database.query(
    'select count(*)::integer as count from storage.objects where name = $1',
    [orphan.storagePath],
  )).rows[0].count, 0);

  const committed = await preparePdf(database, communityId);
  await commitPdf(database, communityId, committed);
  await database.query('delete from storage.objects where name = $1', [committed.storagePath]);
  await database.exec('reset role');
  assert.equal((await database.query(
    'select count(*)::integer as count from storage.objects where name = $1',
    [committed.storagePath],
  )).rows[0].count, 1);
});

test('document commits are rate-limited and listing uses stable descending keyset pagination', async (context) => {
  const { database, communityId } = await createFixture(context);
  for (let index = 0; index < 5; index += 1) {
    const prepared = await preparePdf(database, communityId);
    await commitPdf(database, communityId, prepared, { title: `Document ${index + 1}` });
  }
  const firstPage = await listDocuments(database, communityId, 2);
  const secondPage = await listDocuments(database, communityId, 2, firstPage[1]);
  assert.equal(firstPage.length, 2);
  assert.equal(secondPage.length, 2);
  assert.equal(new Set([...firstPage, ...secondPage].map((row) => row.document_id)).size, 4);

  const blocked = await preparePdf(database, communityId);
  await assert.rejects(commitPdf(database, communityId, blocked), /too many requests/i);
});

test('document realtime refresh is metadata-only and reaches approved members', async (context) => {
  const { database, communityId } = await createFixture(context);
  const prepared = await preparePdf(database, communityId);
  await commitPdf(database, communityId, prepared);
  await database.exec('reset role');
  const events = (await database.query(
    `select payload, event_name, topic, is_private
     from realtime.test_events
     where event_name = 'community_document_created'
     order by topic`,
  )).rows;
  assert.equal(events.length, 2);
  assert.deepEqual(events.map((event) => event.topic), [
    `user:${communityAlice}`,
    `user:${communityBob}`,
  ]);
  assert.ok(events.every((event) => event.is_private === true));
  for (const event of events) {
    assert.deepEqual(Object.keys(event.payload).sort(), ['community_id', 'created_at', 'document_id']);
    assert.equal(event.payload.community_id, communityId);
    assert.equal(event.payload.document_id, prepared.documentId);
  }
});
