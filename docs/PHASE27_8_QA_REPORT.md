# PulseChat Phase 27.8 QA report

Date: 2026-09-02

## Result

Phase 27.8 source QA passed. This report does not claim owner Supabase
deployment, EAS cloud build, or two-phone video acceptance.

The first device test found that generic `applyConstraints` did not change the
physical Android camera. Source inspection confirmed that this WebRTC version's
deprecated `_switchCamera()` delegates to the same constrained Android path.
The corrected implementation now uses LiveKit `restartTrack({ facingMode })`,
which reacquires the selected physical camera and replaces the published sender
track. The Phase 27.8 audit rejects both ineffective implementations.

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

## EAS npm 10 lockfile correction

The first camera-hotfix cloud build failed in **Install dependencies** because
EAS ran npm 10 and required the optional nested EAS TypeScript 5.9.3 peer that
npm 11 had omitted from the lockfile. The lock was regenerated with npm 10.9.4,
the nested entry is committed without changing the app compiler (TypeScript
6.0.3), and the Phase 26 regression audit again requires both entries.
