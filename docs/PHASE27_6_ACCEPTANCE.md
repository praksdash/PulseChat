# PulseChat Phase 27.6 — incoming signaling and ringtone acceptance

Status: **SOURCE COMPLETE — DATABASE APPLY AND TWO-PHONE APK TEST REQUIRED**

## Objective

Add only foreground Android incoming-call signaling for the authenticated
callee: private server broadcasts, missed-event reconciliation, an authorized
incoming-call route, caller identity, looping ringtone/vibration, silence,
cancellation handling, and 45-second expiry.

## Why this micro-phase is needed

Phase 27.5 creates and connects the caller, but the second phone has no call
invitation UI. Phase 27.6 establishes the smallest private signaling path and
proves that a current authenticated callee can be alerted without granting
clients direct call-table writes.

## Files changed

- `package.json`
- `package-lock.json`
- `assets/audio/incoming_call.wav`
- `src/app/(app)/_layout.tsx`
- `src/app/(app)/incoming-call/[callSessionId].tsx`
- `src/components/auth/index.ts`
- `src/components/auth/incoming-call-bridge.tsx`
- `src/services/call-events.ts`
- `src/services/call-service.ts`
- `src/services/inbox-realtime-service.ts`
- `src/types/call.ts`
- `src/types/database.ts`
- `supabase/migrations/202608300023_phase27_6_incoming_call_signaling.sql`
- `supabase/phase27_6_verify.sql`
- `scripts/phase27-6-incoming-call-audit.mjs`
- `scripts/phase24-expo-export.mjs`
- `tests/phase27-6-incoming-call.test.mjs`
- `tests/phase25-play-readiness.test.mjs`
- `docs/PHASE27_6_ACCEPTANCE.md`
- `docs/ROADMAP.md`
- `PHASE27_6_README.txt`

## Security and lifecycle boundaries

- Realtime events are sent only by a database trigger to the callee's existing
  private `user:<authenticated UUID>` topic.
- Realtime is an availability hint; `call_sessions` remains authoritative.
- The incoming route re-fetches the auth-bound current invitation and matches
  its call UUID before displaying identity or starting the ringtone.
- The reconciliation RPC derives the callee from `auth.uid()`, returns only an
  unexpired incoming voice invitation, and marks expired invitations missed.
- Caller identity is verified against the existing direct-conversation
  summary before display.
- Realtime delivery failure cannot roll back durable call creation or state.
- Authenticated clients retain no direct INSERT, UPDATE, or DELETE permission
  on `call_sessions`.
- The ringtone and vibration stop when silenced, cancelled, expired, the route
  unmounts, or the app leaves the foreground screen.
- No answer, decline, callee microphone, speaker, or media-room join is added.
- No background, lock-screen, terminated-app, full-screen intent, or call push
  behavior is claimed.

## Automated acceptance criteria

- [x] auth-bound callee reconciliation and verification SQL are present;
- [x] expired ringing rows are reconciled to missed;
- [x] private incoming and state-change broadcasts use the existing user topic;
- [x] malformed broadcast payloads are ignored;
- [x] foreground startup/resume reconciliation covers missed WebSocket events;
- [x] the route is authorized before caller identity or ringtone starts;
- [x] bundled ringtone and vibration have bounded cleanup;
- [x] cancellation/state changes dismiss the matching incoming screen;
- [x] direct call-table writes remain revoked;
- [x] answer/decline/media controls remain outside this phase;
- [ ] Phase 27.6 migration and verification pass in the owner Supabase project;
- [ ] a new preview APK passes the two-phone checks below; and
- [ ] the owner approves Phase 27.6 before Phase 27.7 begins.

## Two-phone Android checks

- [ ] Both phones use newly built Phase 27.6 APKs and different accounts.
- [ ] With both apps open, Phone A starts a direct voice call.
- [ ] Phone B opens the incoming screen within a few seconds.
- [ ] Phone B shows Phone A's correct display name/avatar.
- [ ] Phone B rings and vibrates; Silence stops both without changing call state.
- [ ] Phone A cancellation dismisses Phone B's incoming screen.
- [ ] Waiting 45 seconds dismisses Phone B and stores `missed`.
- [ ] A fabricated/deep-linked call UUID does not start a ringtone.
- [ ] A signed-out account receives no incoming call UI.
- [ ] Existing chat, search, privacy, notification, and outgoing-call flows work.

## Explicitly not delivered

Answer, decline, mute and speaker controls are Phase 27.7. Video is Phase 27.8.
Background, lock-screen and terminated-app incoming behavior is Phase 27.9.
