# PulseChat Phase 27.7 — voice-call controls acceptance

Status: **SOURCE COMPLETE — DATABASE APPLY AND TWO-PHONE APK TEST REQUIRED**

## Objective

Add only the authenticated one-to-one voice-call controls needed after Phase
27.6: Answer, Decline, End, Mute, Unmute, Speaker on/off, and reliable
foreground state reconciliation for both Android phones.

## Why this micro-phase is needed

Phase 27.6 can alert the callee but deliberately cannot answer or decline. A
usable foreground voice call needs narrow server-authorized state transitions,
both media participants joined before the call becomes active, and controls
that operate the existing LiveKit audio room without exposing call-table writes.

## Files changed

- `package.json`
- `scripts/phase24-expo-export.mjs`
- `scripts/phase27-6-incoming-call-audit.mjs`
- `scripts/phase27-7-call-controls-audit.mjs`
- `src/app/(app)/call/[callSessionId].tsx`
- `src/app/(app)/incoming-call/[callSessionId].tsx`
- `src/components/calls/index.ts`
- `src/components/calls/voice-call-controls.tsx`
- `src/services/call-media-runtime.native.ts`
- `src/services/call-media-runtime.ts`
- `src/services/call-room-runtime.native.ts`
- `src/services/call-service.ts`
- `src/services/call-state-monitor.ts`
- `src/types/call.ts`
- `src/types/database.ts`
- `supabase/migrations/202609010024_phase27_7_voice_call_controls.sql`
- `supabase/phase27_7_verify.sql`
- `tests/phase25-play-readiness.test.mjs`
- `tests/phase27-6-incoming-call.test.mjs`
- `tests/phase27-7-call-controls.test.mjs`
- `docs/PHASE27_7_ACCEPTANCE.md`
- `docs/ROADMAP.md`
- `PHASE27_7_README.txt`

## Security and lifecycle boundaries

- Accept and Decline are bound to `auth.uid()` as the call's callee.
- Join and End are limited to the two stored call parties.
- The microphone permission is requested from the callee before accepting.
- A ringing invitation must be unexpired; a newly blocked pair cannot proceed.
- The call becomes `active` only after both caller and callee have joined the
  provider room and recorded their own participant join.
- Authenticated clients retain no direct INSERT, UPDATE, or DELETE permission
  on `call_sessions` or `call_participants`.
- Realtime remains a fast hint. A three-second bounded authoritative read
  reconciles state while either call screen is open, covering temporary
  Realtime transport failures.
- Android call audio prefers Bluetooth, a wired headset, then the earpiece;
  Speaker explicitly selects the loudspeaker and can be turned off again.
- Mute changes only the authenticated device's LiveKit microphone publication.
- Leaving the foreground during a joined call ends it because background call
  continuation is not delivered until Phase 27.9.
- Video/camera publication is not enabled. That remains Phase 27.8.

## Automated acceptance criteria

- [x] auth-bound accept, decline, join, and end RPC source is present;
- [x] only both joined parties can advance an accepted call to active;
- [x] terminal transitions record an end time and stop both screens;
- [x] client services use RPC-only call mutations and safe user errors;
- [x] foreground Realtime plus authoritative reconciliation is present;
- [x] native mute and selected earpiece/speaker routing are present;
- [x] Answer, Decline, Mute, Speaker, and End controls are accessible;
- [x] Web/static rendering remains free of native LiveKit imports;
- [x] Phase 27.8 video and Phase 27.9 background calling remain excluded;
- [ ] Phase 27.7 migration and verification pass in the owner Supabase project;
- [ ] a new preview APK passes the two-phone checks below; and
- [ ] the owner approves Phase 27.7 before Phase 27.8 begins.

## Two-phone Android checks

- [ ] Both phones use newly built Phase 27.7 APKs and different accounts.
- [ ] Phone A starts a direct voice call; Phone B sees the incoming screen.
- [ ] Phone B taps Decline; Phone A leaves the calling screen within 3 seconds.
- [ ] Start again; Phone B taps Answer and grants Microphone if prompted.
- [ ] Both phones show `Voice call connected` and hear two-way audio.
- [ ] Mute on Phone A prevents Phone B hearing Phone A; Unmute restores it.
- [ ] Repeat Mute/Unmute from Phone B.
- [ ] Speaker on/off changes the selected output on both phones.
- [ ] End from Phone A closes the call on both phones within 3 seconds.
- [ ] Start and answer again; End from Phone B closes both phones.
- [ ] Turn off Wi-Fi briefly on one phone, restore it, then End on the other;
      the restored foreground screen reconciles the terminal state.
- [ ] Press Home during a connected call; the foreground-only call ends rather
      than claiming Phase 27.9 background support.
- [ ] Existing chat, notification, search, privacy, and media flows still work.

## Explicitly not delivered

Video and camera switching are Phase 27.8. Background, lock-screen and
terminated-app calls are Phase 27.9. Missed/completed call history is Phase
27.10. Broader call abuse controls and rate limits are Phase 27.11.
