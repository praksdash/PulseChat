# PulseChat Phase 29.4 — administrator membership approval acceptance

Status: **SOURCE COMPLETE — LIVE SUPABASE AND TWO-ACCOUNT DEVICE VERIFICATION REQUIRED**

## One small objective

Allow an approved community owner or administrator to privately review pending
resident membership requests and approve or reject exactly one current request.

## Why this is needed

Phase 29.3 deliberately leaves every applicant pending. Phase 29.4 completes
the controlled decision step without letting ordinary members review claims,
promote applicants, store private rejection notes, or bypass community scope.

## Exact files changed

- `supabase/migrations/202609190032_phase29_4_membership_approval.sql`
- `supabase/phase29_4_verify.sql`
- `src/services/community-service.ts`
- `src/services/community-membership-events.ts`
- `src/services/inbox-realtime-service.ts`
- `src/types/community.ts`
- `src/types/database.ts`
- `src/app/(app)/communities/index.tsx`
- `src/app/(app)/communities/[communityId].tsx`
- `src/app/(app)/communities/[communityId]/requests.tsx`
- `src/app/(app)/_layout.tsx`
- `tests/helpers/community-database.mjs`
- `tests/phase29-4-membership-approval.test.mjs`
- `scripts/phase29-4-membership-approval-audit.mjs`
- `scripts/phase24-expo-export.mjs`
- `docs/PHASE29_4_ACCEPTANCE.md`
- `docs/DATABASE.md`
- `docs/ROADMAP.md`
- `docs/PROJECT_STATE.md`
- `PHASE29_4_README.txt`
- `package.json`

## Security and privacy boundary

- Pending-claim review requires an approved `owner` or `admin` membership in
  the same active community.
- The queue returns display name, username/avatar, building/block, unit,
  optional relationship, timestamps, and a membership version only. It does
  not expose phone, login email, full address, government ID, documents, or
  private administrator notes.
- Decisions accept only `approve` or `reject`. Approval always preserves the
  ordinary `member` role; this RPC cannot create an administrator or owner.
- The target row is locked and compared with the version loaded by the UI.
  A stale/double decision makes no mutation and asks the administrator to
  refresh.
- Decisions are attributed to `auth.uid()`, rate-limited to 30 per minute and
  500 per day, and still require direct table writes to remain revoked.
- A successful decision sends a best-effort private user-topic event containing
  only community ID, status, and version. Durable database state remains
  authoritative if Realtime is unavailable.
- Rejection stores no reason/note, so no private review text can be leaked to
  the applicant.

## Acceptance criteria

- [x] anonymous and pending/ordinary members cannot list pending claims;
- [x] only an owner/admin of the same community can approve or reject;
- [x] the admin queue exposes only the approved minimum identity claim;
- [x] approval grants community access with role `member` only;
- [x] rejection keeps community access denied and is visible to the applicant;
- [x] stale or repeated decisions cannot overwrite newer membership state;
- [x] successful decisions retain administrator/time/version attribution;
- [x] decision attempts are rate-limited;
- [x] direct membership updates and direct claim reads remain denied;
- [x] decision refresh events are private, metadata-only, and failure tolerant;
- [x] focused PostgreSQL authorization tests pass;
- [ ] the Phase 29.4 migration is applied to the owner Supabase project;
- [ ] `supabase/phase29_4_verify.sql` returns six `true` values;
- [ ] two Android accounts test one approval and one rejection;
- [ ] the approved account opens the community and remains a normal member;
- [ ] the rejected account sees rejected status and cannot open the community;
- [ ] the owner approves Phase 29.4 before Phase 29.5 begins.

## Explicitly deferred

Verified resident/unit badges, resident directory, administrator promotion,
request decision history, rejection notes, suspension/removal, push
notifications for membership decisions, community announcements and every
wider communication feature remain absent. Phase 29.5 is the only next
membership objective.
