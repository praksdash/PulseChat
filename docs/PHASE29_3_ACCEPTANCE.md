# PulseChat Phase 29.3 — membership-request acceptance

Status: **SOURCE COMPLETE — LIVE SUPABASE AND TWO-ACCOUNT DEVICE VERIFICATION REQUIRED**

## One small objective

Allow an authenticated resident to submit a pending apartment-community
membership request using an administrator-generated private join code and to
see only their own request status.

## Why this is needed

Phase 29.2 created private society containers but had no controlled way for a
resident to find one. Phase 29.3 adds that narrow entry point while preserving
the rule that unapproved users cannot open the community or approve themselves.

## Exact files changed

- `supabase/migrations/202609190031_phase29_3_membership_requests.sql`
- `supabase/phase29_3_verify.sql`
- `src/services/community-service.ts`
- `src/types/community.ts`
- `src/types/database.ts`
- `src/app/(app)/communities/index.tsx`
- `src/app/(app)/communities/join.tsx`
- `src/app/(app)/communities/[communityId].tsx`
- `src/app/(app)/communities/new.tsx`
- `src/app/(app)/_layout.tsx`
- `tests/helpers/community-database.mjs`
- `tests/phase29-3-membership-requests.test.mjs`
- `scripts/phase29-3-membership-request-audit.mjs`
- `scripts/phase24-expo-export.mjs`
- `docs/PHASE29_3_ACCEPTANCE.md`
- `docs/DATABASE.md`
- `docs/ROADMAP.md`
- `docs/PROJECT_STATE.md`
- `PHASE29_3_README.txt`
- `package.json`

## Security and privacy boundary

- A join code contains 64 random bits, is shown once, and is persisted only as
  a SHA-256 digest. Replacing it invalidates the earlier code.
- Only an approved owner or administrator can rotate a community code.
- A request derives the resident from `auth.uid()` and always creates the
  `member` role in `pending` state; there is no self-approval path.
- Five attempts per minute, thirty per day, and ten concurrent pending
  requests per account bound guessing and spam.
- Invalid/expired codes return one generic result and still consume an attempt.
- Request claims contain building/block, unit label, and an optional
  relationship only. They contain no phone, login email, government ID, full
  address, or document.
- Join-code digests and private claims have RLS enabled and no direct client
  table privileges. Narrow RPCs expose only the requester's own status.
- Pending residents cannot list or open the community profile.

## Acceptance criteria

- [x] owner/admin can generate and replace a private join code;
- [x] plaintext join codes are never persisted;
- [x] anonymous code/request execution is denied;
- [x] authenticated residents can submit an identity-minimal pending request;
- [x] duplicate requests update the private claim without duplicating membership;
- [x] the request path cannot assign approved/admin/owner state;
- [x] invalid attempts are generic, persistent and rate-limited;
- [x] requesters can list only their own pending/rejected request status;
- [x] pending requesters cannot open approved-member community views;
- [x] direct client reads/writes of private request tables are denied;
- [x] focused PostgreSQL authorization tests pass;
- [ ] the Phase 29.3 migration is applied to the owner Supabase project;
- [ ] `supabase/phase29_3_verify.sql` returns six `true` values;
- [ ] two Android accounts complete the owner-code/resident-request flow;
- [ ] the owner confirms the pending account cannot open the community;
- [ ] the owner approves Phase 29.3 before Phase 29.4 begins.

## Explicitly deferred

Administrator request review, approval/rejection, verified resident/unit
identity, resident directory, notifications, invitations by link, community
profile editing, announcements, requests, polls, events, alerts and documents
remain absent. Phase 29.4 is the only next membership-workflow objective.
