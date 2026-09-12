# PulseChat Prototype V1 roadmap

## Current

Phase 26 — Production hardening and observability. Source-owned privacy-safe
crash/startup/API diagnostics, Expo receipt polling, invalid-token cleanup,
private alerts/dashboards, bounded retention, automated audits, and recovery
runbooks are complete. Deployment, scheduling, external monitoring, backup and
restore-drill evidence remain before Phase 26 can be accepted.

Phase 22–25 physical/signed-build/Play records remain open; later source work
does not waive those gates. The two authentic phone screenshots are now present,
but Phase 25 still requires the exact AAB, Play forms and controlled-beta proof.

## Next milestone

Phase 27.1 selected the narrow Android one-to-one call scope and LiveKit Cloud
media provider. Phase 27.2 added the call-session/participant schema and RLS;
Phase 27.3 added server-side token issuance; Phase 27.4 pinned the Android
LiveKit native integration and permission/runtime boundaries; Phase 27.5 added
caller-bound outgoing voice calls and the Android keyboard visibility fix.
Phase 27.6 added private foreground incoming-call signaling, missed-event
reconciliation, and a bounded ringtone screen. Phase 27.7 added auth-bound
Answer, Decline, Join and End transitions plus Android Mute and Speaker
controls; the owner reported its two-phone flow successful before approving the
next micro-phase. Phase 27.8 added foreground one-to-one video, local/remote
rendering, camera on/off, and front/rear switching; the owner reported its
two-phone tests complete. Phase 27.9 is now source-complete with authenticated
and deduplicated incoming-call push, lock-screen Answer/Decline, terminated-app
notification routing, a connected-call microphone foreground service, and
video camera pause/restore around Android backgrounding.
Its current hotfix awaits a physical front/rear track restart before changing
preview mirroring, uses a fresh `calls_v2` Android channel, exposes a delayed
local lock-screen diagnostic, and retries transient Expo push-service errors.
Phase 26 remains the stable application baseline.

Phase 27.10 must not start until the Phase 27.9 migration and `send-call-push`
function are deployed and a fresh preview APK passes every background, lock
screen, swipe-away termination, Answer/Decline, voice continuity, video camera
pause/restore, and remote-end check in `docs/PHASE27_9_ACCEPTANCE.md`.

No later Phase 27 micro-phase starts automatically. Complete and review each
small objective independently, while continuing to track every open Phase
22–26 owner acceptance row before any wider Play rollout.

## Post-V1 backlog

Except for the narrowly documented Android one-to-one calling decision in
Phase 27.1, the following remain deliberately uncommitted and must not delay
Prototype V1: iOS production release, desktop/multi-device synchronization,
group calls, secret-chat E2EE, audio/video/files, stories, bots, channels,
broadcasts, and Telegram-scale infrastructure.

Do not mark Phase 24 accepted until `docs/PHASE24_ACCEPTANCE.md` is signed for a
clean-source EAS preview APK. Phase 22 and Phase 23 remain independently
unaccepted until their records are completed; automated exports, native
prebuilds, and an unsigned package satisfy no physical-device gate.

Do not mark Phase 25 accepted from source artifacts. Its exact production AAB,
Play policy forms, internal-track/pre-launch evidence and controlled beta must
be recorded in `docs/PHASE25_ACCEPTANCE.md`.

Do not mark Phase 26 accepted until its deployed receipt worker/schedule,
external alert path, database plus private-Storage backup, isolated restore
drill, incident exercise and physical candidate evidence are recorded in
`docs/PHASE26_ACCEPTANCE.md`.
