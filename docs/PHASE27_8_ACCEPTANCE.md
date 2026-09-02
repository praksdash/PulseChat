# PulseChat Phase 27.8 — one-to-one video acceptance

Status: **SOURCE COMPLETE — DATABASE APPLY AND TWO-PHONE APK TEST REQUIRED**

## Objective

Add foreground Android one-to-one video calls to the completed Phase 27.7
voice-call foundation, including local/remote video, camera on/off, and front/rear
camera switching. No background, group, history, or recording behavior is added.

## Why this micro-phase is needed

Phase 27.7 proved the two-party voice lifecycle and controls. Phase 27.8 reuses
that reviewed signaling/token path while adding only the camera-specific state,
rendering, permissions, and authenticated video-call transitions needed for a
usable foreground video call.

## Files changed

- `package.json`, `package-lock.json`, `eas.json`
- `release/android-release-baseline.json`
- `scripts/phase24-expo-export.mjs`
- `scripts/phase27-5-outgoing-call-audit.mjs`
- `scripts/phase27-6-incoming-call-audit.mjs`
- `scripts/phase26-observability-audit.mjs`
- `scripts/phase27-8-video-call-audit.mjs`
- `src/app/(app)/_layout.tsx`
- `src/app/(app)/chat/[conversationId].tsx`
- `src/app/(app)/video-call/[callSessionId].tsx`
- `src/app/(app)/incoming-video-call/[callSessionId].tsx`
- `src/components/auth/incoming-call-bridge.tsx`
- `src/components/calls/index.ts`
- `src/components/calls/video-call-controls.tsx`
- `src/components/calls/video-call-stage.native.tsx`
- `src/components/calls/video-call-stage.tsx`
- `src/services/call-room-runtime.native.ts`
- `src/services/call-room-runtime.ts`
- `src/services/call-service.ts`
- `src/types/call.ts`
- `src/types/database.ts`
- `supabase/migrations/202609010025_phase27_8_one_to_one_video.sql`
- `supabase/phase27_8_verify.sql`
- `tests/phase25-play-readiness.test.mjs`
- `tests/phase26-observability.test.mjs`
- `tests/phase27-6-incoming-call.test.mjs`
- `tests/phase27-8-video-call.test.mjs`
- `PHASE24_README.txt`
- `docs/PHASE24_RELEASE_RUNBOOK.md`
- `docs/PROJECT_STATE.md`
- `docs/TESTING.md`
- `docs/ROADMAP.md`
- `docs/PHASE27_8_ACCEPTANCE.md`
- `docs/PHASE27_8_QA_REPORT.md`
- `PHASE27_8_README.txt`
- `PHASE27_8_CAMERA_SWITCH_HOTFIX_README.txt`

The EAS 23.2.0 pin preserves the already-required build-service compatibility
update so applying this overlay does not restore the obsolete 22.0.0 pin.

## Security and lifecycle boundaries

- Start is caller-bound, direct-conversation-only, unblocked, and rate bounded.
- Accept and Decline are restricted to the stored callee.
- Join and End are restricted to the stored caller/callee pair.
- Both Camera and Microphone permissions are checked before creating or
  accepting a video call.
- The call is active only after both stored participants record media joins.
- LiveKit tokens are issued server-side and video publication is restricted to
  camera plus microphone; provider secrets never enter the app bundle.
- Normal authenticated users receive no direct INSERT, UPDATE, or DELETE grants
  on the call tables.
- Native LiveKit video stays behind `.native.tsx`/`.native.ts` adapters so Web
  static rendering does not import React Native WebRTC modules.
- Realtime is a fast hint; the existing bounded authoritative call-state read
  remains the source of truth during the foreground call.
- Leaving the foreground ends the video call. Background/lock-screen support is
  deliberately deferred to Phase 27.9.

## Automated acceptance criteria

- [x] auth-bound video start, reconcile, accept, decline, join, and end RPCs;
- [x] direct two-person and blocking checks are retained;
- [x] camera and microphone are required before video start/answer;
- [x] local and remote native video tracks render;
- [x] camera on/off and front/rear switching are accessible;
- [x] mute, speaker, end, and remote terminal-state handling are retained;
- [x] leaving the foreground ends the current Phase 27.8 call;
- [x] Web fallbacks contain no native LiveKit imports;
- [x] all 78 unit/static tests pass in the source workspace;
- [ ] Phase 27.8 migration and verification pass in the owner Supabase project;
- [ ] a fresh Phase 27.8 preview APK passes the two-phone checks below; and
- [ ] the owner approves Phase 27.8 before Phase 27.9 begins.

## Two-phone Android checks

- [ ] Install the same fresh Phase 27.8 preview APK on two phones and sign in
      with different unblocked accounts that share a direct conversation.
- [ ] Phone A opens the call chooser and selects **Video call**.
- [ ] Grant Camera and Microphone if requested; Phone A shows its local preview.
- [ ] Phone B receives an **Incoming video call** screen before expiry.
- [ ] Phone B taps Decline; Phone A leaves the call screen within three seconds.
- [ ] Start again; Phone B taps Answer and grants both permissions if requested.
- [ ] Both phones show **Video call connected**, two-way video, and two-way audio.
- [ ] Local preview is mirrored for the front camera; the remote feed is not.
- [ ] Switch front/rear camera on each phone and verify the physical camera
      changes—not merely a left/right mirrored preview.
- [ ] Turn Camera off/on on each phone; audio stays connected and video returns.
- [ ] Mute/Unmute and Speaker on/off still work on both phones.
- [ ] Rotate each phone once; the call remains usable and controls stay visible.
- [ ] End from Phone A, then repeat and End from Phone B; both screens close.
- [ ] Press Home during a connected video call; it ends because Phase 27.9 is
      not yet delivered.
- [ ] Deny Camera on one phone and verify a clear permission message appears and
      no video call is created/accepted.
- [ ] Existing voice call, chat, search, privacy, notification, and media flows
      still work.

## Explicitly not delivered

Phase 27.8 does not include background, lock-screen, or terminated-app calls;
picture-in-picture; group calls; recording; call history; or expanded call
abuse controls. Those remain Phase 27.9–27.12 according to the approved plan.
