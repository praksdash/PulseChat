# PulseChat Phase 29.1 — community foundation acceptance

Status: **SOURCE COMPLETE — LIVE SUPABASE VERIFICATION REQUIRED**

## One small objective

Add only the durable apartment-community and membership-state schema, bounded
lifecycle validation, indexes, Row Level Security, and least-privilege grants
required by the approved Phase 28 strategy.

## Why this is needed

Every later community feature needs a server-authoritative boundary answering:

- which society the data belongs to;
- whether the authenticated user is an approved member;
- whether the user is a member, administrator, or owner; and
- whether the membership is pending, approved, rejected, suspended, or left.

Reusing ordinary group chats cannot safely answer these questions. Community
membership must be independent from chat membership and enforced in PostgreSQL
before any community UI or mutation is shipped.

## Exact files changed

- `supabase/migrations/202609190029_phase29_1_community_foundation.sql`
- `supabase/phase29_1_verify.sql`
- `tests/helpers/community-database.mjs`
- `tests/phase29-1-community-foundation.test.mjs`
- `scripts/phase29-1-community-schema-audit.mjs`
- `docs/PHASE29_1_ACCEPTANCE.md`
- `docs/DATABASE.md`
- `docs/ROADMAP.md`
- `PHASE29_1_README.txt`
- `package.json`

No application screen, client service, route, Edge Function, dependency,
lockfile, Android permission, Firebase setting, Supabase project identity,
package name, branding, community creation RPC, or membership mutation RPC is
changed.

## Data model

### `public.communities`

Stores bounded society-container metadata: name, optional description/location
label/avatar path, active/archive state, creator reference, and timestamps.

### `public.community_memberships`

Stores exactly one current membership per `(community_id, user_id)` with:

- role: `member`, `admin`, or `owner`;
- status: `pending`, `approved`, `rejected`, `suspended`, or `left`;
- request, approval, current-state-change, and audit timestamps;
- an opaque state-change actor UUID retained after account deletion; and
- a monotonic server-controlled version.

There is no email, phone number, government ID, password, access token, unit
claim, private request, message content, or document content in either table.
Unit claims and their verified projection belong to later micro-phases.

## Security boundary

- An approved membership is required to select its community container.
- A direct membership-table query returns only the authenticated user's own
  row, never another resident's workflow/audit metadata.
- Anonymous reads are revoked.
- Authenticated direct INSERT, UPDATE, and DELETE privileges are revoked.
- No client write RLS policy exists.
- Later mutations must use narrow `auth.uid()`-bound RPCs.
- Role/status values, state transitions, immutable membership identity,
  timestamps, and monotonic versioning are database-enforced.
- Timestamp defaults preserve the same instant in UTC and non-UTC database
  sessions.
- State-change actor existence is checked at write time without making account
  deletion fail later.

## Acceptance criteria

- [x] `communities` and `community_memberships` are created;
- [x] role and membership lifecycle values are bounded;
- [x] one membership exists per community/user pair;
- [x] indexes cover user lookup, member/admin lookup, and pending review order;
- [x] membership identity and lifecycle transitions are server-validated;
- [x] timestamp ordering passes under a non-UTC PostgreSQL session;
- [x] RLS is enabled on both tables;
- [x] authenticated reads are approved-member/own-row scoped;
- [x] anonymous reads and all direct authenticated writes remain revoked;
- [x] contact credentials, government ID, content, and secrets are absent;
- [x] focused PostgreSQL RLS tests and existing regressions pass;
- [x] source audit, typecheck, lint, secret scan, release audit, and operations
  audit pass;
- [ ] the migration is applied to the owner Supabase project;
- [ ] `supabase/phase29_1_verify.sql` completes and returns six `true` values;
  and
- [ ] the owner approves Phase 29.1 before Phase 29.2 begins.

## Explicitly not delivered

There is no community creation screen/RPC, invite/code, membership request
screen/RPC, approval action, member directory, unit verification, community
home, announcement, complaint, poll, event, alert, document, or notification.
The installed app should continue behaving like the existing Phase 27
baseline until later community UI phases.
