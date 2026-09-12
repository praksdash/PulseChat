# Phase 27.9 hotfix — camera switching and Android call alerts

## Objective

Repair two physical-device regressions without starting Phase 27.10:

1. switch the actual front/rear camera rather than only changing preview mirror;
2. make the Android incoming-call alert testable while the app is backgrounded
   or the screen is locked.

## Source changes

- `src/services/call-room-runtime.native.ts` now awaits LiveKit
  `restartTrack({ facingMode })`, checks the resulting native facing mode, and
  changes mirror state only after success.
- `src/services/push-notification-service.ts` uses `calls_v2`, because Android
  retains an already-created channel's importance and sound behavior. It also
  provides a five-second local lock-screen call-alert diagnostic.
- `src/app/(app)/profile/notifications.tsx` exposes that diagnostic.
- `supabase/functions/send-call-push/index.ts` sends to `calls_v2`, attaches a
  per-call collapse/tag identity, and retries transient 429/5xx responses with
  bounded delays.
- Phase 27.8 and 27.9 audits prevent the mirror-only/private-camera API from
  returning and require the versioned call channel and diagnostic.

## Required EAS FCM V1 setup

`google-services.json` configures the Android app as an FCM client. It is not
the private server credential used by Expo to deliver remote pushes.

1. Open Firebase Console → Project settings → Service accounts for the exact
   Firebase project used by PulseChat.
2. Generate a new private key and keep the downloaded service-account JSON
   outside the repository.
3. Run `npx eas credentials --platform android`.
4. Select the PulseChat Android app/profile, then **Google Service Account** and
   the FCM V1 push-notification credential option. Upload the service-account
   JSON. Menu wording can vary slightly by EAS CLI version.
5. Confirm its Firebase project number/sender ID matches the project referenced
   by the app's `google-services.json`.
6. Never commit the service-account JSON. Remove the local downloaded copy after
   EAS confirms the upload and retain it only in an approved secrets vault if
   recovery policy requires that.

## Apply and verify

No new SQL migration is introduced by this hotfix.

```powershell
Expand-Archive -Path "$env:USERPROFILE\Downloads\PulseChat-Phase27.9-Hotfix.zip" -DestinationPath . -Force
npm ci
npm run qa:phase27-9
npx supabase functions deploy send-call-push --no-verify-jwt
npx eas build --platform android --profile preview
```

Install the fresh APK on both phones. Old APKs do not contain the camera fix or
the `calls_v2` channel.

## Fault isolation

1. Open Profile → Settings → Notifications on Phone B.
2. Tap **Test lock-screen call alert**, then lock the screen immediately.
3. If the alert appears after about five seconds, Android permission, ringtone
   asset, and `calls_v2` lock-screen presentation are working.
4. Tap **Test remote push from server** and repeat while locked.
5. If local succeeds but remote fails, verify the EAS FCM V1 service-account
   credential and inspect Expo push receipts (`InvalidCredentials`,
   `MismatchSenderId`, or `DeviceNotRegistered`). A successful Expo ticket only
   accepts the message for processing; the later receipt proves delivery.
6. If the local test fails, open Android Settings → Apps → PulseChat →
   Notifications → Incoming calls. Allow notifications, sound, and lock-screen
   visibility. Ensure PulseChat has not been Force stopped.

## Scope boundary

The Phase 27.9 scope is an actionable high-priority Android notification, not a
restricted full-screen telecom/CallKeep UI. Force-stopped apps cannot receive
notifications until the user manually opens them again. Phase 27.10 call
history and later call-security work remain unchanged and have not started.
