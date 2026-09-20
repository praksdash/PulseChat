# Phase 30.3 acceptance — private complaints and service requests

## One objective

Allow any approved community member to submit a structured complaint or
service request privately, then let the submitter read their own submissions
and approved owners/administrators read the complete community inbox.

## Why

Apartment issues should not be lost in a busy group chat or exposed to every
resident. A small structured inbox creates an accountable starting point while
keeping the resident's description private from other ordinary members.

## Exact source changes

- `supabase/migrations/202609200037_phase30_3_community_service_requests.sql`
- `supabase/phase30_3_verify.sql`
- `src/types/database.ts`
- `src/types/community.ts`
- `src/services/community-service.ts`
- `src/services/community-service-request-events.ts`
- `src/services/inbox-realtime-service.ts`
- `src/app/(app)/communities/[communityId].tsx`
- `src/app/(app)/communities/[communityId]/service-requests.tsx`
- `src/app/(app)/_layout.tsx`
- `tests/helpers/community-database.mjs`
- `tests/phase30-3-community-service-requests.test.mjs`
- `scripts/phase30-3-community-service-request-audit.mjs`
- `scripts/phase24-expo-export.mjs`
- `package.json`
- Phase documentation and project-state records

## Acceptance criteria

- approved members can submit `Complaint` or `Service request`;
- each item uses one of six bounded categories;
- title is 2–120 characters and details are 1–2,000 characters;
- an ordinary resident lists only their own items;
- approved owners/admins list the community inbox;
- a pending/rejected/non-member cannot submit or list;
- direct authenticated table access remains denied;
- submission is authenticated, rate-limited and actor-bound;
- private realtime refresh reaches only the submitter and approved admins and
  contains no title/details/contact data;
- the Android/web UI keeps the composer visible above the keyboard, supports
  refresh and keyset pagination, and shows immutable `Submitted` state; and
- all focused and complete QA commands pass.

Status changes, comments, assignment, attachments, public visibility and push
notifications are outside Phase 30.3. Status tracking is the single objective
of Phase 30.4.

## Automated acceptance

```powershell
npm ci
npm run qa:phase30-3
```

## Live Supabase acceptance

1. Apply `supabase/migrations/202609200037_phase30_3_community_service_requests.sql`.
2. Run `supabase/phase30_3_verify.sql`; every final value must be `true`.
3. As an approved resident, submit one complaint and one service request.
4. Confirm that resident sees both items with `Submitted` state.
5. Confirm a different ordinary resident cannot see either item.
6. Confirm an approved owner/admin sees both in the community inbox.
7. Confirm a pending member cannot open or submit to the inbox.
8. Reopen both apps and confirm the durable rows remain visible.

No Edge Function deployment is required.

## Git commit message

```text
feat(communities): add private complaints and requests
```
