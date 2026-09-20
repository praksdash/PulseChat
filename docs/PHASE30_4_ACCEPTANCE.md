# Phase 30.4 acceptance — complaint and request status tracking

## One objective

Allow approved community owners/administrators to advance a private complaint
or service request through `Submitted`, `Acknowledged`, `In progress`, and
`Resolved`, while the submitting resident sees the current state.

## Why

A private request is useful only when the resident can tell whether society
administrators have seen it, started work, or resolved it. Version-safe
monotonic states provide that signal without adding a discussion system.

## Exact source changes

- `supabase/migrations/202609200038_phase30_4_community_request_status.sql`
- `supabase/phase30_4_verify.sql`
- `src/types/database.ts`
- `src/types/community.ts`
- `src/services/community-service.ts`
- `src/services/community-service-request-events.ts`
- `src/services/inbox-realtime-service.ts`
- `src/app/(app)/communities/[communityId]/service-requests.tsx`
- `tests/helpers/community-database.mjs`
- `tests/phase30-4-community-request-status.test.mjs`
- `scripts/phase30-4-community-request-status-audit.mjs`
- `scripts/phase24-expo-export.mjs`
- `package.json`
- Phase documentation and project-state records

## Acceptance criteria

- every new request starts `Submitted` at version 1;
- only an approved owner/admin can advance status;
- transitions move forward only: `Submitted → Acknowledged → In progress → Resolved`,
  with direct forward movement also allowed;
- resolved requests cannot be reopened in this phase;
- row locking and expected-version checks reject stale administrator writes;
- status changes are authenticated, actor-attributed and rate-limited;
- residents continue to read only their own submissions and see current status;
- direct authenticated table writes remain denied;
- private realtime refresh reaches only the submitter and approved admins and
  contains no title/details/contact data;
- accessible controls are visible only to owners/admins; and
- all focused and complete QA commands pass.

Comments, notes, assignment, attachments, reopening, deletion, push alerts and
public visibility are outside Phase 30.4.

## Automated acceptance

```powershell
npm ci
npm run qa:phase30-4
```

## Live Supabase acceptance

1. Apply `supabase/migrations/202609200038_phase30_4_community_request_status.sql`.
2. Run `supabase/phase30_4_verify.sql`; every final value must be `true`.
3. Resident submits a new item and sees `Submitted`.
4. Owner/admin marks it `Acknowledged`, then `In progress`, then `Resolved`.
5. Confirm the resident's phone refreshes each state and update time.
6. Confirm an ordinary resident has no status controls and cannot see another
   resident's item.
7. With two admin sessions, change the same loaded version and confirm the
   second stale action is refused until refresh.
8. Close/reopen both apps and confirm the durable state remains `Resolved`.

No Edge Function deployment is required.

## Git commit message

```text
feat(communities): add request status tracking
```
