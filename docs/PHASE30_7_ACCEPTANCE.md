# Phase 30.7 acceptance — private community emergency alerts

## One objective

Allow an approved community owner or administrator to publish one urgent,
short-lived in-app alert that approved members can read immediately.

## Why

Safety and essential-service instructions must remain visually distinct from
ordinary announcements and must not be buried in chat history.

## Exact source changes

- `supabase/migrations/202609210041_phase30_7_community_emergency_alerts.sql`
- `supabase/phase30_7_verify.sql`
- `src/types/database.ts`
- `src/types/community.ts`
- `src/services/community-service.ts`
- `src/services/community-emergency-alert-events.ts`
- `src/services/inbox-realtime-service.ts`
- `src/app/(app)/communities/[communityId]/emergency-alerts.tsx`
- `src/app/(app)/communities/[communityId].tsx`
- `src/app/(app)/_layout.tsx`
- `tests/helpers/community-database.mjs`
- `tests/phase30-7-community-emergency-alerts.test.mjs`
- `scripts/phase30-7-community-emergency-alert-audit.mjs`
- `scripts/phase24-expo-export.mjs`
- `package.json`
- Phase documentation and project-state records

## Acceptance criteria

- only an approved owner/admin can publish;
- title contains 2–100 characters and instructions contain 1–1,000;
- every alert is immutable and expires exactly 24 hours after publication;
- approved members receive a bounded, newest-first, keyset-paginated active feed;
- direct authenticated table access remains denied;
- publishing is authenticated, actor-attributed and limited to two per minute
  and ten per day;
- the publishing UI requires a destructive confirmation and clearly says the
  feature does not replace emergency services;
- private realtime contains only community ID, alert ID, publication and expiry timestamps;
- the screen is keyboard-safe, accessible and refreshable; and
- focused and complete QA commands pass.

Push/SMS campaigns, emergency-service contact, geolocation, attachments,
acknowledgements, editing, deletion and recurrence are outside Phase 30.7.

## Automated acceptance

```powershell
npm ci
npm run qa:phase30-7
```

## Live Supabase acceptance

1. Apply `supabase/migrations/202609210041_phase30_7_community_emergency_alerts.sql`.
2. Run `supabase/phase30_7_verify.sql`; every final value must be `true`.
3. Owner/admin enters a short alert and reviews the confirmation before publishing.
4. Approved resident confirms the alert appears with publication and expiry time.
5. Confirm an ordinary member has no publishing form.
6. Confirm a pending member cannot open the alert feed.
7. Publish from one phone and confirm the second approved phone refreshes.
8. Confirm the UI says in-app only and does not claim to contact emergency services.

No Edge Function deployment is required.

## Git commit message

```text
feat(communities): add expiring emergency alerts
```
