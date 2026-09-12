# PulseChat Phase 27.8 QA report

Date: 2026-09-02

## Result

Phase 27.8 source QA passed. This report does not claim owner Supabase
deployment, EAS cloud build, or two-phone video acceptance.

The first device test found that generic `applyConstraints` did not change the
physical Android camera. A later Phase 27.9 device regression also showed that
React Native WebRTC's private `_switchCamera()` can return before its asynchronous
constraint change completes. The current implementation awaits LiveKit's public
`restartTrack({ facingMode })` operation and verifies the resolved facing mode
before updating preview mirroring.

| Check | Result |
| --- | --- |
| Clean `npm ci` | Pass — 1,271 packages installed from the committed lock |
| TypeScript | Pass |
| ESLint | Pass |
| Unit/static tests | Pass — 78/78 |
| Secret scan | Pass |
| High-severity runtime audit gate | Pass — moderate transitive advisories reported |
| Phase 22–27.8 source audits | Pass — zero failures |
| Android native prebuild audit | Pass |
| Android Expo export | Pass — 1,746 modules |
| Web static export | Pass — 48 routes, including both video-call routes |

## Expected non-blocking warnings

- Phase 25 owner Play inputs are not present in the shareable source workspace.
- Phase 26 owner monitoring/backup/restore evidence is not present.
- npm reports moderate transitive Expo dependency advisories. A force fix would
  install breaking/incompatible Expo packages and was deliberately not run.
- npm may show upstream deprecation notices during a clean install.

## Remaining owner gates

1. Apply migration 025 and run `supabase/phase27_8_verify.sql`.
2. Build a fresh EAS preview APK with the pinned EAS CLI 23.2.0.
3. Complete every two-phone row in `docs/PHASE27_8_ACCEPTANCE.md`.
4. Record approval before Phase 27.9.
