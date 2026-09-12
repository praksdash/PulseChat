# Changes from the supplied Phase 27.9 source and hotfixes

The complete source package includes these additions/changes. Private/generated files are omitted from delivery.

| Change | File |
| --- | --- |
| modified | `.easignore` |
| modified | `.gitignore` |
| added | `PHASE15_SETUP.md` |
| added | `PHASE27_9_TO_12_README.txt` |
| modified | `README.md` |
| modified | `app.json` |
| added | `docs/PHASE27_10_ACCEPTANCE.md` |
| added | `docs/PHASE27_11_ACCEPTANCE.md` |
| added | `docs/PHASE27_12_DEVICE_QA.md` |
| added | `docs/PHASE27_12_VALIDATION.md` |
| added | `docs/PHASE27_9_HARDENING.md` |
| added | `docs/PHASE27_9_TO_12_RUNBOOK.md` |
| modified | `eas.json` |
| modified | `package-lock.json` |
| modified | `package.json` |
| modified | `release/android-release-baseline.json` |
| added | `release/calls/device-evidence.example.json` |
| modified | `release/play-store/play-readiness.json` |
| added | `scripts/generate-route-types.mjs` |
| modified | `scripts/phase24-expo-export.mjs` |
| modified | `scripts/phase24-native-smoke.mjs` |
| modified | `scripts/phase27-4-call-native-audit.mjs` |
| modified | `scripts/phase27-8-video-call-audit.mjs` |
| modified | `scripts/phase27-9-background-call-audit.mjs` |
| added | `scripts/phase27-release-audit.mjs` |
| modified | `src/app/(app)/(tabs)/profile.tsx` |
| modified | `src/app/(app)/_layout.tsx` |
| modified | `src/app/(app)/call/[callSessionId].tsx` |
| added | `src/app/(app)/calls.tsx` |
| modified | `src/app/(app)/chat/[conversationId].tsx` |
| modified | `src/app/(app)/incoming-call/[callSessionId].tsx` |
| modified | `src/app/(app)/incoming-video-call/[callSessionId].tsx` |
| modified | `src/app/(app)/video-call/[callSessionId].tsx` |
| modified | `src/app/_layout.tsx` |
| added | `src/app/index.tsx` |
| modified | `src/components/auth/auth-loading-screen.tsx` |
| modified | `src/components/auth/incoming-call-bridge.tsx` |
| modified | `src/components/system/app-error-boundary.tsx` |
| modified | `src/providers/auth-provider.tsx` |
| added | `src/services/call-history-service.ts` |
| modified | `src/services/call-notification-task.ts` |
| modified | `src/services/call-room-runtime.native.ts` |
| modified | `src/services/call-room-runtime.ts` |
| modified | `src/services/call-service.ts` |
| added | `src/types/call-history.ts` |
| modified | `src/types/database.ts` |
| added | `src/utils/call-history.ts` |
| added | `src/utils/session-restorer.ts` |
| modified | `supabase/config.toml` |
| added | `supabase/functions/_shared/livekit-room-admin.mjs` |
| added | `supabase/functions/_shared/read-call-request.mjs` |
| modified | `supabase/functions/issue-call-token/index.ts` |
| added | `supabase/functions/reconcile-call-rooms/index.ts` |
| modified | `supabase/functions/send-call-push/index.ts` |
| added | `supabase/migrations/202609120027_phase27_10_call_history.sql` |
| added | `supabase/migrations/202609120028_phase27_11_call_security.sql` |
| added | `supabase/phase27_10_verify.sql` |
| added | `supabase/phase27_11_verify.sql` |
| added | `supabase/phase27_12_schedule.sql` |
| added | `tests/helpers/call-database.mjs` |
| added | `tests/helpers/load-typescript.mjs` |
| modified | `tests/phase25-play-readiness.test.mjs` |
| added | `tests/phase27-12-call-database.test.mjs` |
| added | `tests/phase27-12-call-lifecycle.test.mjs` |
| added | `tests/phase27-12-edge-boundaries.test.mjs` |
| added | `tests/phase27-12-provider-cleanup.test.mjs` |
| added | `tests/phase27-12-release-gate.test.mjs` |
| added | `tests/phase27-12-startup.test.mjs` |
| modified | `tests/phase27-4-call-native.test.mjs` |
| modified | `tests/phase27-5-outgoing-call.test.mjs` |
| modified | `tests/phase27-9-background-call.test.mjs` |

## Baseline files omitted from the source package

- `expo-env.d.ts`
