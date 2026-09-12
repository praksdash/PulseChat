# PulseChat Phase 27.9 hotfix QA report

Date: 2026-09-02 UTC

## Result

The camera-switch and Android call-alert hotfix source gate passed. This result
does not claim EAS FCM credential correctness or physical-device acceptance.

| Check | Result |
| --- | --- |
| TypeScript | Pass |
| ESLint | Pass |
| Unit/static tests | Pass — 86/86 |
| Secret scan | Pass |
| High-severity runtime dependency gate | Pass — 15 moderate transitive advisories reported |
| Phase 22–27.9 source audits | Pass — zero failures |
| Android native prebuild audit | Pass |
| Android Expo export | Pass — 1,751 modules; ringtone bundled |
| Web static export | Pass — 48 routes |

## Regression coverage added

- The camera audit requires awaited LiveKit `restartTrack({ facingMode })`, a
  native facing-mode verification, and rejects the private early-returning
  `_switchCamera()` path.
- The background-call audit requires the versioned `calls_v2` channel, delayed
  local lock-screen call-alert diagnostic, matching server channel, and bounded
  retry handling for transient Expo Push Service failures.

## Expected non-blocking warnings

- Phase 25 owner Play contact/URL/app-access inputs are not configured in the
  shareable source workspace.
- Phase 26 owner monitoring, backup, and restore-drill evidence is not present.
- npm reports 15 moderate transitive Expo dependency advisories; the proposed
  force fixes are breaking/incompatible and were not applied.

## Remaining owner gates

1. Upload/verify the EAS FCM V1 Google service-account credential.
2. Redeploy `send-call-push`.
3. Build and install one fresh preview APK on both phones.
4. Pass the physical camera-switch test and the local five-second lock-screen
   alert test before attempting remote push.
5. Complete all Phase 27.9 two-phone rows and record the tested build.
