# Phase 30.6 acceptance — private community events

## One objective

Allow an approved community owner or administrator to publish one bounded,
scheduled activity that approved members can read in chronological order.

## Why

Apartment communities need a reliable schedule for meetings, maintenance
activities and resident programmes without losing dates and locations inside a
busy chat thread.

## Exact source changes

- `supabase/migrations/202609200040_phase30_6_community_events.sql`
- `supabase/phase30_6_verify.sql`
- `src/types/database.ts`
- `src/types/community.ts`
- `src/services/community-service.ts`
- `src/services/community-event-events.ts`
- `src/services/inbox-realtime-service.ts`
- `src/app/(app)/communities/[communityId]/events.tsx`
- `src/app/(app)/communities/[communityId].tsx`
- `src/app/(app)/_layout.tsx`
- `tests/helpers/community-database.mjs`
- `tests/phase30-6-community-events.test.mjs`
- `scripts/phase30-6-community-event-audit.mjs`
- `scripts/phase24-expo-export.mjs`
- `package.json`
- Phase documentation and project-state records

## Acceptance criteria

- only an approved owner/admin can publish;
- title contains 2–120 characters and details contain 1–2,000;
- optional location contains no more than 160 characters;
- start is within the next year and end follows start within seven days;
- approved members receive a bounded, chronological, keyset-paginated feed;
- direct authenticated table access remains denied;
- creation is authenticated, actor-attributed and rate-limited;
- private realtime contains only community ID, event ID and start timestamp;
- local date/time input is converted using the phone timezone;
- the screen is keyboard-safe, accessible and refreshable; and
- focused and complete QA commands pass.

RSVPs, attendance lists, reminders/push, recurring events, maps, editing,
cancellation, deletion, attachments and emergency alerts are outside Phase 30.6.

## Automated acceptance

```powershell
npm ci
npm run qa:phase30-6
```

## Live Supabase acceptance

1. Apply `supabase/migrations/202609200040_phase30_6_community_events.sql`.
2. Run `supabase/phase30_6_verify.sql`; every final value must be `true`.
3. Owner/admin publishes an event for tomorrow with title, details and location.
4. Approved resident confirms the event appears with correct local start/end time.
5. Confirm an ordinary member has no publish form.
6. Confirm a pending member cannot open the event feed.
7. Publish from one phone and confirm the second approved phone refreshes.
8. Close/reopen and confirm the event remains durable.

No Edge Function deployment is required.

## Git commit message

```text
feat(communities): add scheduled community events
```
