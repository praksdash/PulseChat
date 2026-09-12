# PulseChat Phase 27.9 — Android background, lock-screen and terminated-app calls

Status: **HOTFIX SOURCE COMPLETE — FUNCTION REDEPLOY, FRESH APK AND TWO-PHONE TEST REQUIRED**

## Objective

Make one-to-one voice and video invitations reachable when the Android app is
backgrounded, locked, or terminated, and keep connected call audio alive while
the app is backgrounded. Video camera publication pauses outside the foreground
and resumes when the app returns.

## Why this micro-phase is needed

Phase 27.8 worked only while both apps remained visible. Android can suspend a
normal JavaScript process and restrict background camera access. Phase 27.9 adds
an OS-delivered incoming-call notification plus the microphone foreground
service required by LiveKit for connected background audio.

## Acceptance criteria

- [x] Call push dispatch accepts only the authenticated stored caller.
- [x] The call must still be ringing and unexpired when delivery is claimed.
- [x] Each call/device notification is claimed once in a server-only ledger.
- [x] Android uses a dedicated maximum-importance `calls_v2` channel with a bundled ringtone.
- [x] A delayed local call-alert test isolates Android channel/lock-screen setup from remote push delivery.
- [x] Lock-screen notifications expose Answer and Decline actions.
- [x] Answer/Open routes through the existing authoritative incoming-call RPC before showing a call.
- [x] Background Decline restores the signed-in session and calls the callee-only RPC.
- [x] Connected rooms start a private low-importance microphone foreground service and stop it on disconnect.
- [x] Connected voice calls no longer end merely because Home/lock is used.
- [x] Video backgrounding pauses the camera, retains call audio, and restores camera on foreground.
- [x] Web/static rendering imports neither the Android foreground service nor native LiveKit runtime.
- [x] Restricted `USE_FULL_SCREEN_INTENT` permission is not requested.
- [x] Camera switching awaits a physical LiveKit track restart and verifies the requested facing mode before changing preview mirroring.
- [x] Transient Expo Push Service 429/5xx failures receive bounded retries.
- [x] Bottom tabs reserve the measured Android gesture/three-button navigation inset.
- [x] Repeated calls reuse one serialized LiveKit room and detach native video listeners before teardown.
- [ ] The EAS Android app has an FCM V1 Google service-account key from the same Firebase project as `google-services.json`.
- [ ] Owner migration verification returns four `true` values.
- [ ] `send-call-push` is deployed.
- [ ] A fresh preview APK passes the two-phone checks below.

## Owner apply steps

1. Supabase SQL Editor: run
   `supabase/migrations/202609020026_phase27_9_background_calls.sql`.
2. SQL Editor: run `supabase/phase27_9_verify.sql`; all four columns must be `true`.
3. Deploy the function:

   `npx supabase functions deploy send-call-push --no-verify-jwt`

4. Verify the EAS FCM V1 credential using the instructions in
   `docs/PHASE27_9_HOTFIX.md`. `google-services.json` alone is not the
   server-side push credential.
5. Run `npm run qa:phase27-9`.
6. Build a new native APK; an old APK cannot contain the camera restart fix or
   the versioned call channel.

## Two-phone Android test plan

Use two different signed-in, unblocked accounts sharing one direct chat.

1. **Physical camera switch:** connect a video call and switch on both phones.
   The view must change between the front-facing user and rear-facing scene,
   not merely mirror the same camera left-to-right.
2. **Local lock-screen diagnostic:** on Phone B open Profile → Settings →
   Notifications, tap **Test lock-screen call alert**, and lock immediately.
   The `Incoming calls` alert must appear about five seconds later. If it does
   not, fix Phone B's notification/channel settings before testing remote push.
3. **Remote push diagnostic:** tap **Test remote push from server** and lock
   Phone B. If local succeeds but remote fails, repair the EAS FCM V1 credential
   and inspect Expo push receipts; rebuilding the same code will not repair a
   server credential.
4. **Background invitation:** put Phone B on Home, call from Phone A, and verify
   B receives the PulseChat call notification before the 45-second expiry.
5. **Lock-screen invitation:** lock Phone B, call again, and verify the private
   call notification, ringtone, Answer, and Decline are visible on the lock screen.
6. **Answer action:** tap Answer on B. Unlock if Android requests it; PulseChat
   opens the correct call, requests media permission if required, and connects.
7. **Decline action:** call again and tap Decline while B remains backgrounded;
   A must close its ringing screen within about three seconds.
8. **Terminated invitation:** swipe B away from Recents (do not Force stop), call
   again, and tap the notification. The correct incoming screen must open.
9. **Voice continuity:** connect voice, press Home on each phone for 30 seconds,
   lock each once, and confirm two-way audio continues and an ongoing-call
   notification remains. Return and end from either side.
10. **Video continuity:** connect video, press Home. Audio must continue, camera
   must stop, and the camera must return after reopening PulseChat. Repeat on B.
11. **Remote end in background:** background B during a connected call, end on A,
   reopen B, and verify the call screen/service notification is gone.
12. **Force-stop boundary:** Android Settings → Force stop B, then call. No alert
   is expected until PulseChat is manually reopened; this is an Android OS rule.
13. Recheck chat messages, push messages, camera switching, mute, speaker, and
    end-call behavior.
14. **System navigation spacing:** test once with gesture navigation and once
    with three-button navigation. Chats, Search and Profile icons/labels must
    sit fully above the system navigation controls.
15. **Repeat-call stability:** complete and end three video calls in sequence,
    alternating caller and callee. Return to Chats after each call. No black
    screen may appear, and the next call must have working local/remote video.

If an older build does show a black screen, use Android Settings → Apps →
PulseChat → **Force stop**, then reopen it. Do not choose Clear storage/data:
force stop preserves the signed-in session and granted permissions.

## Explicit boundaries

This phase does not add a telecom/CallKeep full-screen system UI, bypass Do Not
Disturb, support calls after Android Force stop, keep video camera active in the
background, add call history, or add Phase 27.11 moderation/rate-limit work.
