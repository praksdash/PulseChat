# PulseChat Phase 29.5 — verified resident/unit identity acceptance

Status: **SOURCE COMPLETE — LIVE SUPABASE AND TWO-ACCOUNT DEVICE VERIFICATION REQUIRED**

## One small objective

Allow an approved community owner or administrator to confirm another approved
member's submitted building/unit claim after an offline society-record check,
and show that member their own community-confirmed status.

## Why this is needed

Phase 29.4 grants controlled membership access but does not distinguish an
approved account from a unit claim that the society has checked. Phase 29.5
adds that distinction without collecting government ID, phone numbers, login
emails, documents, verification notes, or a directory visible to residents.

## Exact files changed

- `supabase/migrations/202609190033_phase29_5_resident_verification.sql`
- `supabase/phase29_5_verify.sql`
- `src/services/community-service.ts`
- `src/services/community-membership-events.ts`
- `src/services/inbox-realtime-service.ts`
- `src/types/community.ts`
- `src/types/database.ts`
- `src/app/(app)/communities/[communityId].tsx`
- `src/app/(app)/communities/[communityId]/verification.tsx`
- `src/app/(app)/_layout.tsx`
- `tests/helpers/community-database.mjs`
- `tests/phase29-5-resident-verification.test.mjs`
- `scripts/phase29-5-resident-verification-audit.mjs`
- `scripts/phase24-expo-export.mjs`
- `docs/PHASE29_5_ACCEPTANCE.md`
- `docs/DATABASE.md`
- `docs/ROADMAP.md`
- `docs/PROJECT_STATE.md`
- `PHASE29_5_README.txt`
- `package.json`

## Security and privacy boundary

- Only an approved `owner` or `admin` in the same active community can open
  the verification queue or change a verification.
- An administrator cannot verify their own unit claim; another approved
  owner/administrator must perform that action.
- The queue exposes only display name, username/avatar, community role,
  building/block, unit, relationship, status and version. It contains no phone,
  login email, government ID, document, full address, note or reason.
- Verification is a community assertion only. UI copy explicitly avoids a
  government-identity claim and advises offline society-record checking.
- Every change locks and compares a durable version, records authenticated
  administrator/time attribution, and is rate-limited to 30/minute and 500/day.
- Ending approved membership automatically removes active verification.
- Direct table access stays revoked. The member can read only their own claim
  and status through a narrow authenticated RPC.
- A best-effort private user-topic event refreshes the member's own status; it
  contains only community ID, verified/unverified state and version.

## Acceptance criteria

- [x] anonymous and ordinary members cannot enumerate verification candidates;
- [x] only a same-community approved owner/admin can change verification;
- [x] administrators cannot verify their own claim;
- [x] only approved members with a submitted unit claim can be verified;
- [x] version-stale decisions make no mutation;
- [x] direct verification-table and private-claim access remain denied;
- [x] the member sees only their own claim and verification state;
- [x] ending approved membership invalidates active verification;
- [x] signaling is private, metadata-only and failure tolerant;
- [x] no identity documents, contact fields, notes or reasons are stored;
- [x] focused PostgreSQL authorization tests pass;
- [ ] the Phase 29.5 migration is applied to the owner Supabase project;
- [ ] `supabase/phase29_5_verify.sql` returns six `true` values;
- [ ] two Android accounts test verify, remove verification and self-blocking;
- [ ] the resident sees their badge update without clearing app data;
- [ ] the owner approves Phase 29.5 before Phase 30.1 begins.

## Explicitly deferred

An ordinary-member resident directory, government-ID/document upload, role
promotion, suspension/removal, moderation history, announcements, notices,
requests, polls, events and emergency alerts remain absent. Phase 30.1 is the
only next product objective after live Phase 29.5 acceptance.
