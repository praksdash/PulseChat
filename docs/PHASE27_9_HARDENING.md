# Phase 27.9 — startup and repeat-call hardening

One objective: preserve the working background-call flow while preventing stale startup and call-cleanup work from interfering with the next app session or call.

The previous device logs only showed `Running "main"`; they did not identify a native crash. Source review found eager Room construction, startup that waited for a network identity check, and lifecycle races worth fixing. These are implemented fixes to those paths, not proof that the reported phone-specific blank screen has been reproduced or eliminated.

## Files

- `src/providers/auth-provider.tsx`, `src/utils/session-restorer.ts`
- `src/app/_layout.tsx`, `src/app/index.tsx`, `src/components/auth/auth-loading-screen.tsx`, `src/components/system/app-error-boundary.tsx`
- `src/services/call-room-runtime.native.ts`, `src/services/call-room-runtime.ts`
- `src/app/(app)/call/[callSessionId].tsx`, `src/app/(app)/incoming-call/[callSessionId].tsx`, `src/app/(app)/video-call/[callSessionId].tsx`
- `src/components/auth/incoming-call-bridge.tsx`, `src/services/call-notification-task.ts`
- Updated call audits and behavioral startup/lifecycle tests

## Acceptance criteria

1. Saved sessions render without waiting for an online identity check. Validation still runs afterward; network failures do not sign an offline user out.
2. A stalled session read shows a retry after 12 seconds. Retry does not clear storage, credentials or permissions. A late storage response cannot overwrite a newer auth event.
3. WebRTC globals are registered before the first Room is constructed, and Room creation is delayed until calling. No call permissions are requested on app startup.
4. Duplicate call routes cannot take over an active room. Cancelled connections do not continue publishing. Teardown is idempotent, removes listeners and cannot stop a later call's lease.
5. The camera switch still changes the physical camera. Existing safe-area tab padding and keyboard-resize configuration remain in place.
6. A cold-start Answer action survives until the incoming screen consumes it; account teardown clears pending actions.

The automated suite covers these logical boundaries with the native SDK mocked. The required physical checks are 20 signed-in reopens, ten repeated voice/video calls, lock-screen Answer/Decline, both navigation modes and visible keyboard input. Do not clear data between runs. See the Phase 27.12 checklist.
