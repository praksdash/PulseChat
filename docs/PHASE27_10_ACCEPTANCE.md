# Phase 27.10 — private call history

One objective: show both participants their own voice/video call outcomes, with reliable pagination.

The existing call-session state supplies the history. There is no second client-written log that can disagree with the call. Open **Profile → Calls**. Entries show incoming/outgoing, voice/video, outcome, date and connected duration. A call that ended before connecting has no invented duration. Tapping an entry opens its existing chat.

## Files

- `src/app/(app)/calls.tsx`, `src/app/(app)/_layout.tsx`, `src/app/(app)/(tabs)/profile.tsx`
- `src/services/call-history-service.ts`, `src/types/call-history.ts`, `src/types/database.ts`, `src/utils/call-history.ts`
- `supabase/migrations/202609120027_phase27_10_call_history.sql`, `supabase/phase27_10_verify.sql`
- `scripts/phase27-release-audit.mjs`, `tests/phase27-12-call-database.test.mjs`, `tests/phase27-12-call-lifecycle.test.mjs`

## Acceptance criteria

1. Only a signed-in participant can read an entry; another account and anonymous clients cannot.
2. Completed, missed, declined, cancelled and failed calls have distinct outcomes. Zero-second connected calls remain different from unanswered calls.
3. Pages contain at most 30 rows in the app, with a server maximum of 50. Equal timestamps do not duplicate or skip calls; the cursor preserves PostgreSQL microseconds.
4. Refresh, retry, empty state and older pages work. An account change clears the visible history.
5. Existing chat, search, profile and calling routes remain available.

Run `npm run qa:phase27-10` and the SQL verification. The shared Phase 27.12 database suite executes the actual migrations in local PostgreSQL through PGlite, with fixtures for the earlier messaging tables. Two-phone history and account-switch checks remain part of device QA. See the validation report for commands actually run; this document is not device completion evidence.
