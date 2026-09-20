# Phase 30.2 acceptance — pinned important notices

## One objective

Allow an approved community owner or administrator to keep up to three
existing announcements at the top of the community announcement screen.

## Why

High-value notices such as maintenance schedules or meeting instructions must
remain easy to find after newer announcements arrive. Pinning adds visibility
without changing the trusted announcement content.

## Exact source changes

- `supabase/migrations/202609200036_phase30_2_pinned_community_notices.sql`
- `supabase/phase30_2_verify.sql`
- `src/types/database.ts`
- `src/types/community.ts`
- `src/services/community-service.ts`
- `src/services/community-announcement-events.ts`
- `src/services/inbox-realtime-service.ts`
- `src/app/(app)/communities/[communityId]/announcements.tsx`
- `tests/helpers/community-database.mjs`
- `tests/phase30-2-pinned-community-notices.test.mjs`
- `scripts/phase30-2-pinned-notice-audit.mjs`
- `scripts/phase24-expo-export.mjs`
- `package.json`
- Phase documentation and project-state records

## Acceptance criteria

- approved members can read at most three pinned notices;
- only an approved owner/admin can pin or unpin;
- the announcement must belong to the same active community;
- repeated desired-state changes are safe and idempotent;
- a community-row lock makes the three-pin capacity concurrency-safe;
- direct authenticated table access remains denied;
- private realtime refresh events contain metadata only;
- pinned announcements appear once, above the normal feed; and
- all focused and complete QA commands pass.

Expiry, manual pin ordering, notification pushes, editing, deletion and
emergency priority are outside Phase 30.2.

## Automated acceptance

```powershell
npm ci
npm run qa:phase30-2
```

## Live Supabase acceptance

1. Apply `supabase/migrations/202609200036_phase30_2_pinned_community_notices.sql`.
2. Run `supabase/phase30_2_verify.sql`; every final value must be `true`.
3. Publish four announcements as an owner/admin.
4. Pin three and confirm the fourth is refused until one is unpinned.
5. On an approved member's phone, confirm the three appear once in the pinned
   section and that no pin controls are shown.
6. Unpin one and confirm both phones refresh to the durable server state.

No Edge Function deployment is required.

## Git commit message

```text
feat(communities): add pinned important notices
```
