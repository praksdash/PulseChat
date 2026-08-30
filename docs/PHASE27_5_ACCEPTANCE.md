# PulseChat Phase 27.5 — outgoing one-to-one voice-call acceptance

Status: **SOURCE COMPLETE — DATABASE APPLY AND NEW APK TEST REQUIRED**

## Objective

Add only the caller side of an Android one-to-one voice call from an existing
direct chat: action-driven microphone permission, server-authorized call
creation, short-lived LiveKit token retrieval, microphone publication, a
bounded caller screen, cancellation, and missed-call expiry.

The requested Android keyboard UI correction is included as a narrow defect
fix: the message composer and authentication password fields resize/avoid the
software keyboard so the focused field stays visible.

## Files changed

- `app.json`
- `package.json`
- `src/app/(auth)/login.tsx`
- `src/app/(auth)/register.tsx`
- `src/app/(app)/_layout.tsx`
- `src/app/(app)/chat/[conversationId].tsx`
- `src/app/(app)/call/[callSessionId].tsx`
- `src/services/call-service.ts`
- `src/services/call-room-runtime.ts`
- `src/services/call-room-runtime.native.ts`
- `src/types/call.ts`
- `src/types/database.ts`
- `supabase/migrations/202608300021_phase27_5_outgoing_voice_calls.sql`
- `supabase/migrations/202608300022_phase27_5_call_timestamp_fix.sql`
- `supabase/phase27_5_verify.sql`
- `scripts/phase27-5-outgoing-call-audit.mjs`
- `scripts/phase27-4-call-native-audit.mjs`
- `scripts/phase24-native-smoke.mjs`
- `scripts/phase24-expo-export.mjs`
- `tests/phase27-5-outgoing-call.test.mjs`
- `tests/phase27-4-call-native.test.mjs`
- `tests/phase24-release-audit.test.mjs`
- `tests/phase25-play-readiness.test.mjs`
- `docs/PHASE27_5_ACCEPTANCE.md`
- `docs/ROADMAP.md`
- `PHASE27_5_README.txt`

`package-lock.json` and the pinned Phase 27.4 native dependency versions are
unchanged.

## Security and lifecycle boundaries

- The client still has no direct write access to `call_sessions`.
- `start_outgoing_voice_call` derives the caller from `auth.uid()`.
- The RPC accepts only an existing two-member direct conversation.
- A block in either direction prevents call creation.
- Per-user advisory locks prevent concurrent/cross-conversation call creation.
- Only voice sessions are created in this micro-phase.
- The authenticated caller alone can cancel its own ringing call.
- A cancellation after the 45-second deadline is recorded as missed.
- Both deployed RPCs use an unambiguous `timestamptz` operation timestamp;
  PostgreSQL's `CURRENT_TIME` special value cannot be selected accidentally.
- LiveKit provider credentials remain server-side; the client receives only a
  short-lived, room-scoped join token from the Phase 27.3 function.
- Native LiveKit imports remain isolated from Web/static rendering.
- The image-picker plugin no longer removes `RECORD_AUDIO` after the calling
  plugins declare it; the generated EAS/native manifest retains microphone access.
- Navigation to the newly added call route crosses the generated route-cache
  boundary explicitly, so a stale local `.expo` route union cannot break
  `npm run typecheck` after extraction.

## Automated acceptance criteria

- [x] caller-bound create/cancel RPCs and verification SQL are present;
- [x] blocked contacts, group chats, non-members and concurrent calls are rejected;
- [x] direct table writes remain revoked;
- [x] microphone permission is requested only after the user taps Call and before session creation;
- [x] the Android room connects with the server-issued token and publishes microphone audio;
- [x] cancel and 45-second expiry disconnect media and close the ringing session;
- [x] chat, login and registration inputs use Android keyboard avoidance;
- [x] generated Android configuration uses `adjustResize`;
- [x] Web continues to use a native-module-free fallback;
- [x] TypeScript, ESLint, 59/59 unit tests, secret scan and focused audit pass;
- [x] full Phase 27.5 QA, native prebuild, Android export and Web export pass;
- [ ] migration and verification SQL pass in the owner Supabase project; and
- [ ] a newly built preview APK passes the physical-device checks below.

## Physical Android checks

- [ ] Opening the app does not request microphone permission.
- [ ] Tapping the phone icon in an eligible direct chat requests microphone permission.
- [ ] Denying permission does not create or open a call.
- [ ] Allowing permission opens the caller screen and shows `Calling…`.
- [ ] Cancel returns to the same chat and the database row is `cancelled`.
- [ ] Waiting past 45 seconds returns to chat and the row is `missed`.
- [ ] A second simultaneous call attempt is rejected clearly.
- [ ] A blocked contact cannot be called.
- [ ] The message composer remains visible while the Android keyboard is open.
- [ ] Login and registration password fields scroll/remain above the keyboard.
- [ ] Existing messages, photos, privacy, search and push flows still work.

## Explicitly not delivered

The callee does not ring and cannot answer yet. Incoming signaling/ringtone is
Phase 27.6; answer/decline/mute/speaker controls are Phase 27.7. Video,
background/lock-screen handling and call history remain later micro-phases.
