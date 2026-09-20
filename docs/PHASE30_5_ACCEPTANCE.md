# Phase 30.5 acceptance — private community polls

## One objective

Allow a community owner or administrator to create a bounded single-choice
poll, and allow each approved member to submit exactly one immutable vote while
everyone sees aggregate results without voter identities.

## Why

Apartment communities need a quick, organised way to choose dates or gather a
simple preference without exposing phone numbers or turning the decision into
an unstructured chat thread.

## Exact source changes

- `supabase/migrations/202609200039_phase30_5_community_polls.sql`
- `supabase/phase30_5_verify.sql`
- `src/types/database.ts`
- `src/types/community.ts`
- `src/services/community-service.ts`
- `src/services/community-poll-events.ts`
- `src/services/inbox-realtime-service.ts`
- `src/app/(app)/communities/[communityId]/polls.tsx`
- `src/app/(app)/communities/[communityId].tsx`
- `src/app/(app)/_layout.tsx`
- `tests/helpers/community-database.mjs`
- `tests/phase30-5-community-polls.test.mjs`
- `scripts/phase30-5-community-poll-audit.mjs`
- `scripts/phase24-expo-export.mjs`
- `package.json`
- Phase documentation and project-state records

## Acceptance criteria

- only an approved owner/admin can create a poll;
- questions contain 5–200 characters;
- each poll has 2–6 non-empty, case-insensitively unique options of at most 100 characters;
- only approved members can list or vote;
- every member gets exactly one immutable vote per poll;
- the selected option must belong to the target poll;
- results expose only option counts, total count, and the caller's own choice;
- direct authenticated table access remains denied;
- creation and voting are authenticated and rate-limited;
- private realtime events contain only community ID, poll ID, and timestamp;
- the UI is keyboard-safe, accessible, paginated, and refreshable; and
- focused and complete QA commands pass.

Editing, closing, deleting, vote changes, comments, multiple-choice answers,
push alerts and public polls are outside Phase 30.5.

## Automated acceptance

```powershell
npm ci
npm run qa:phase30-5
```

## Live Supabase acceptance

1. Apply `supabase/migrations/202609200039_phase30_5_community_polls.sql`.
2. Run `supabase/phase30_5_verify.sql`; every final value must be `true`.
   The verifier allows `created_by_user_id` as poll-creator attribution while
   rejecting any result columns outside the exact aggregate-safe projection.
3. As owner/admin, create a poll with 2–6 choices.
4. As two approved residents, select and submit one vote each.
5. Confirm both phones show aggregate counts and only their own selected choice.
6. Confirm a second vote cannot replace the first vote.
7. Confirm an ordinary resident has no create form and a pending member cannot open the poll feed.
8. Close and reopen both apps and confirm votes remain durable.

No Edge Function deployment is required.

## Git commit message

```text
feat(communities): add private community polls
```
