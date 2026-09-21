# Phase 31.1 acceptance — private community PDF documents

## One objective

Provide one private community document library where an approved owner or
administrator can upload a bounded PDF and approved members can list and open
it through a short-lived signed URL.

## Why this is needed

Apartment societies need circulars, meeting minutes and official records to
remain findable outside chat history. These files must not be public or expose
resident contact information.

## Expected changed files

- `supabase/migrations/202609210042_phase31_1_community_documents.sql`
- `supabase/phase31_1_verify.sql`
- `src/app/(app)/communities/[communityId]/documents.tsx`
- `src/app/(app)/communities/[communityId].tsx`
- `src/app/(app)/_layout.tsx`
- `src/services/community-document-service.ts`
- `src/services/community-document-events.ts`
- `src/services/inbox-realtime-service.ts`
- `src/types/community.ts`
- `src/types/database.ts`
- `tests/helpers/community-database.mjs`
- `tests/phase31-1-community-documents.test.mjs`
- `scripts/phase31-1-community-document-audit.mjs`
- `scripts/phase24-expo-export.mjs`
- `package.json`, `package-lock.json`, `app.json`
- phase documentation and project-state records

## Security and product contract

- `community-documents` is a private Supabase Storage bucket.
- Only `application/pdf` objects up to 10 MB are accepted.
- Canonical paths are
  `<community_uuid>/<uploader_uuid>/<document_uuid>.pdf`.
- Only an approved owner/administrator can upload and commit metadata.
- Only approved members of the active community can read the object.
- The client checks the `%PDF-` signature before upload; Storage MIME/size and
  the uploaded object metadata are checked again before the database commit.
- Metadata is RPC-only, immutable, keyset-paginated and rate-limited to five
  commits per minute and 30 per day per administrator.
- An uploader can delete only an uncommitted object, allowing safe cleanup
  after a rejected database commit. A committed object cannot be deleted by
  the authenticated client.
- Opening a document creates a five-minute signed URL. The bucket is never
  made public.
- Realtime broadcasts only community ID, document ID and creation time on
  private user topics. File names, titles, paths, contents and uploader IDs are
  excluded.
- The UI tells members to open only trusted society documents. Client-side PDF
  validation is not a malware scanner.

## Out of scope

- Word, spreadsheet, image, audio or video files
- resident uploads
- replacement, editing or deletion
- folders, tags, comments, acknowledgements or search
- document push notifications
- malware scanning or content extraction
- offline document caching

## Automated acceptance

Run:

```powershell
npm ci
npm run qa:phase31-1
```

The command must finish successfully. Existing Phase 26 owner-operations and
transitive dependency warnings remain documented warnings, not fabricated
passes.

## Live Supabase acceptance

Apply:

```text
supabase/migrations/202609210042_phase31_1_community_documents.sql
```

Then run:

```text
supabase/phase31_1_verify.sql
```

All five final values must be `true`.

## Two-account Android acceptance

- [ ] Owner/admin can choose a real PDF under 10 MB and upload it with a title.
- [ ] Approved resident sees the new document without leaving the screen.
- [ ] Approved resident can open the PDF through the private link.
- [ ] Ordinary approved resident has no upload form.
- [ ] Pending/non-member cannot open the document screen or Storage object.
- [ ] A non-PDF or PDF over 10 MB is rejected.
- [ ] Closing and reopening the app preserves the server-backed listing.
- [ ] No public Storage URL is displayed or stored.

## Completion rule

Source completion means the migration, client, tests, audits and exports pass.
It does not claim that the live migration or two-account Android checks were
performed. Stop before Phase 31.2 until the owner completes those checks and
approves this phase.
