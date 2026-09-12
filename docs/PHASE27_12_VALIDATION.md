# Phase 27.9–27.12 validation report

Date: 2026-09-12. Source identity: **PulseChat 1.0.1 (25)**, `com.prakashdash.pulsechat`.

Validation ran in a Linux workspace with Node 24.19.0 and npm 11.9.0. The lockfile was synchronized with npm 10.9.4 without changing the TypeScript compiler. Source checks were resumed after fixing two obsolete static expectations and replacing the old native smoke test's hardcoded version with the committed release baseline.

| Check | Observed result |
| --- | --- |
| `npm ci --include=dev` | PASS; clean dependency installation completed |
| npm 10.9.4 `npm ci --include=dev --dry-run --ignore-scripts --no-audit --no-fund` | PASS; lockfile accepted by the user's npm major version |
| `npm run typecheck` | PASS; Expo Router declarations regenerated from source, including call/history routes |
| `npm run lint` | PASS; zero findings |
| `npm run test:unit` | PASS; 127 tests, zero failures/skips |
| `npm run secrets:check` | PASS |
| `npm run audit:security` | PASS at the existing high-severity threshold; **15 moderate findings remain**, no high/critical findings in this run |
| Preflight, accessibility and release source audits | PASS; Android identity/configuration consistent |
| `npm run check:android:native:source` | PASS; generated Android identity, keyboard resize, microphone/camera/Bluetooth/notification permissions, foreground service, LiveKit audio and assets checked |
| Play source audit | PASS with one warning: private owner Play inputs absent from the supplied source |
| Operations source audit | PASS with one warning: owner monitoring/backup/restore evidence absent |
| Native/outgoing/incoming/controls/video/background call source audits | PASS |
| History/security/release call source audits | PASS |
| `npm run check:calls:edge` | PASS with Deno 2.1.4 for token issuance, call push and room-maintenance functions |
| `npm run check:android:phase27-12` | PASS; Hermes Android bundle exported |
| `npm run check:web:phase27-12` | PASS; 51 static routes exported, including `/calls` |
| Phase 27.10 and 27.11 SQL verification scripts | PASS in local PostgreSQL after the real call migrations |
| `npm run calls:release:gate` without device evidence | EXPECTED FAIL; physical-device evidence is pending |

The new behavioral tests cover actual PostgreSQL call migrations/RLS using PGlite with prerequisite messaging-table fixtures, native call lifecycle with injected SDK boundaries, startup restoration, notification actions, history cursors, token endpoint authentication/authorization, provider HMAC grants, cleanup retries, request-size bounds and release-evidence validation. They include the non-UTC ring deadline and member-removal cleanup regressions.

Synthetic data used inside automated tests is labelled as such and is not device evidence. No real two-phone test, Android cloud build, live SQL deployment, scheduled worker invocation or LiveKit/FCM integration test was performed from this workspace. The app's previous blank-screen symptom still needs the repeat-open test on the affected phone.

The moderate npm findings involve transitive `uuid`/Expo tooling and `decode-uri-component`/router dependencies. No breaking `npm audit fix --force` upgrade was applied. Review these before public release. The web notification-listener warning reflects native-only push support; it did not prevent the web export.

All stages of the automated source pipeline completed after the fixes. **Phase 27.12 physical release acceptance is not complete.** Follow the installation runbook, deploy the backend changes, build the preview APK and supply real device evidence before treating the family test build as verified.
