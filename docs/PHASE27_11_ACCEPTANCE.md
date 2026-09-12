# Phase 27.11 — server-enforced call access

One objective: enforce who can call, receive a token and remain in a call, while limiting repeated attempts.

## Files

- `supabase/migrations/202609120028_phase27_11_call_security.sql`, `supabase/phase27_11_verify.sql`
- `supabase/functions/issue-call-token/index.ts`, `supabase/functions/send-call-push/index.ts`
- `supabase/functions/reconcile-call-rooms/index.ts`, `supabase/functions/_shared/livekit-room-admin.mjs`, `supabase/functions/_shared/read-call-request.mjs`, `supabase/config.toml`
- `src/app/(app)/calls.tsx`, `src/services/call-history-service.ts`, `src/services/call-service.ts`, `src/types/database.ts`
- `supabase/phase27_12_schedule.sql`, shared behavioral tests and release audit

## Acceptance criteria

- Calls require the two current members of an existing direct chat. Blocking in either direction prevents starting, answering and token issuance. Removing a member or blocking during a call ends its database session and queues provider cleanup.
- Incoming calls can be disabled in Profile → Calls. This cancels ringing invitations; an already active call is allowed to finish. Caller names are hidden in call notifications by default. This preference controls notifications, not the authenticated in-app caller screen.
- Caller tokens can be issued while ringing; the callee must accept first. Tokens identify the authenticated account and exact room, last 120 seconds for joining, and permit only the agreed media. New tokens are refused for terminal, blocked or invalid sessions.
- Atomic fixed-window budgets allow five starts per minute / 30 per hour and ten token requests per minute / 120 per hour per account. Burst limits are not a substitute for a production abuse-response team. Rejected calls cannot bypass the database guard through direct writes.
- Only the maintenance worker can sweep abandoned sessions or claim room cleanup. Its HTTP endpoint requires a separate high-entropy secret; it is not a client RPC.
- Caller and callee are removed through LiveKit Cloud's API before deleting the room. Cleanup survives call/account deletion, retries failures with a two-minute lease, and records fixed error codes without tokens or media.
- Non-UTC database sessions still produce a 45-second ring window. Terminal closure remains possible after membership disappears.

## Operational contract

Deploy the new worker and schedule it every minute. Revocation is **eventual**, after a successful worker run; it is not instantaneous when a phone is offline. Alert on pending cleanup older than five minutes. Do not describe a blocked room as remotely revoked merely because the SQL status changed.

The worker sweeps up to 100 expired sessions, checks up to ten active provider rooms, and claims up to five cleanups each run. Provider snapshots are spaced at least 45 seconds apart. A missing participant must remain missing for over 90 seconds of successful observations before closure; a provider/network request failure is not treated as proof that a participant left. Accepted calls that never become active expire after two minutes. Calls have a two-hour maximum, enforced on the next sweep. These bounds are for the prototype; review throughput before a larger launch.

History retention is 90 days, call-push delivery logs and completed cleanup records seven days, and rate buckets two days, pruned in batches of 500. Pending cleanup is retained until it succeeds. These deadlines depend on the scheduled worker running. Cleanup retains only call/participant identifiers needed to revoke the provider room.

Use the existing **LiveKit Cloud** project. The cleanup adapter intentionally rejects self-hosted URLs: the same token-revocation guarantee is not available there. Media uses the existing provider transport encryption. This phase does **not** implement end-to-end encryption or call recording.

Run `npm run qa:phase27-11`, execute `supabase/phase27_11_verify.sql`, then perform the blocking, privacy and worker tests in the device checklist. Local tests do not prove a deployed cron job or provider configuration works.

Provider references: https://docs.livekit.io/reference/other/roomservice-api/ and https://docs.livekit.io/frontends/reference/tokens-grants/.
