# PulseChat Phase 29.2 — community creation and profile acceptance

Status: **SOURCE COMPLETE — LIVE SUPABASE AND DEVICE VERIFICATION REQUIRED**

## One small objective

Allow an authenticated PulseChat user to create one bounded apartment or
housing-society community, atomically become its approved owner, and list/open
the basic community profile through approved-member-only projections.

## Why this is needed

Phase 29.1 established isolation but intentionally exposed no app workflow.
Phase 29.2 creates the first controlled society container without weakening
that boundary or prematurely adding open discovery and membership mutations.

## Exact files changed

- `supabase/migrations/202609190030_phase29_2_community_creation.sql`
- `supabase/phase29_2_verify.sql`
- `src/services/community-service.ts`
- `src/types/community.ts`
- `src/types/database.ts`
- `src/app/(app)/communities/index.tsx`
- `src/app/(app)/communities/new.tsx`
- `src/app/(app)/communities/[communityId].tsx`
- `src/app/(app)/_layout.tsx`
- `src/app/(app)/(tabs)/profile.tsx`
- `tests/helpers/community-database.mjs`
- `tests/phase29-2-community-creation.test.mjs`
- `scripts/phase29-2-community-creation-audit.mjs`
- `scripts/phase24-expo-export.mjs`
- `docs/PHASE29_2_ACCEPTANCE.md`
- `docs/DATABASE.md`
- `docs/ROADMAP.md`
- `PHASE29_2_README.txt`
- `package.json`

## Security and product boundary

- `create_my_community` derives its actor only from `auth.uid()`.
- Creation inserts the community and approved owner membership in one
  transaction; a partial community cannot survive a failed membership insert.
- Names, descriptions and location labels are trimmed and length-bounded.
- Creation is limited to two successful creates per minute, ten per day, and
  five active owned communities per user.
- Only approved members can list or open an active community profile.
- Anonymous callers cannot execute any Phase 29.2 RPC.
- Authenticated direct table writes remain revoked.
- The UI collects no phone number, login email, precise resident address,
  government ID, invitation code, unit claim or document.

## Acceptance criteria

- [x] authenticated creation uses a narrow RPC;
- [x] no client-supplied creator/owner ID is accepted;
- [x] the creator becomes an approved owner atomically;
- [x] invalid input leaves no community or membership row;
- [x] owner-count and fixed-window creation limits are enforced;
- [x] list/profile projections require an approved membership;
- [x] anonymous execution and direct authenticated table writes are denied;
- [x] Communities is discoverable from Profile;
- [x] empty, loading, error, offline and retry states are present;
- [x] form controls and navigation expose accessibility labels and 44px targets;
- [x] focused PostgreSQL authorization tests pass;
- [ ] the migration is applied to the owner Supabase project;
- [ ] `supabase/phase29_2_verify.sql` returns six `true` values;
- [ ] one physical Android account creates and reopens a community profile;
- [ ] the owner approves Phase 29.2 before Phase 29.3 begins.

## Explicitly deferred

Community profile editing/avatar upload, invite codes, community discovery,
membership requests, approvals/rejections, unit verification, directory,
announcements, requests, polls, events, alerts and documents remain absent.
