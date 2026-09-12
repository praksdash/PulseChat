# PulseChat Phase 27.9–27.12 installation

This source package continues the existing app and includes the Phase 27.9 background-call baseline, startup/repeat-call hardening, Phase 27.10 history, Phase 27.11 privacy/security, and Phase 27.12 verification tools. It is **not an APK**. Build one preview APK after installing the source and backend changes.

Version is now **1.0.1 (25)**, advanced from the supplied baseline **1.0.0 (24)**. Package `com.prakashdash.pulsechat`, EAS project, Firebase/Supabase project, signing source and logo remain unchanged. If you already installed a build with a higher version code, reconcile that identity before building; do not uninstall to force a downgrade.

## 1. Apply the source

Back up or commit your existing source first. Extract this ZIP to a staging folder, inspect it, then copy its contents into your existing PulseChat folder. The archive contains paths such as `src/`, `supabase/` and `package.json` at its root.

Keep your existing local `.env` and `google-services.json`. They, service-account keys, keystores and private owner inputs are deliberately not included. Do not replace your Firebase/Supabase project, create a new keystore or use a service-role key in the app. Keep `.env` and credentials out of Git.

Use Node **22.22 or newer within Node 22**, or Node **24**, and npm 10 or 11. The older Node 22.21 warning came from a dependency requiring 22.22. EAS profiles pin Node 22.22.0. The project pins EAS CLI 23.2.0 consistently with `eas.json`; a global CLI update alone does not update the project CLI.

From PowerShell in your project directory:

```powershell
node --version
npm ci --include=dev
npm run qa:phase27-12
```

Commit `package.json` and `package-lock.json` together. Do not use `npm audit fix --force`, delete the lockfile or cast missing routes through `unknown`. The typecheck command now regenerates Expo's route types from the actual files on every run. The source QA command checks source, Edge Function types, prebuild and exports; it does not install an APK or exercise your live backend. The first `check:calls:edge` run downloads a pinned Deno 2.1.4 command through npm and needs an internet connection.

## 2. Apply the two new database migrations

Use the SQL Editor in your **existing Supabase project**, in this order:

1. `supabase/migrations/202609120027_phase27_10_call_history.sql`
2. `supabase/migrations/202609120028_phase27_11_call_security.sql`
3. `supabase/phase27_10_verify.sql`
4. `supabase/phase27_11_verify.sql`

The migrations require the existing call migrations through `202609020026_phase27_9_background_calls.sql`. Do not rerun every historical migration to repair one missing dependency. If you manage migrations through the CLI, first inspect `npx supabase migration list` and `npx supabase db push --dry-run` against the existing linked project, and apply only the intended pending migrations. SQL Editor execution and the CLI migration ledger need to agree before using `db push`.

A SQL verification PASS confirms database structure/privileges, not call delivery. Do not grant all functions/tables to anonymous users to work around an error. The new migrations grant only the necessary authenticated RPCs and reserve worker functions for the service role.

## 3. Deploy the call functions

Keep the existing LiveKit Cloud project and its `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` values in Supabase Edge secrets. Never put them in `EXPO_PUBLIC_*` variables. Existing Supabase URL/service credentials stay server-side.

Generate a new random secret of at least 32 bytes and save it privately as Edge secret `CALL_MAINTENANCE_SECRET`. You may generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` in a private terminal; do not paste its output in Git or chat. Store the same value in Supabase Vault under `pulsechat_call_maintenance_secret`, and the current project's base URL in Vault under `pulsechat_project_url`.

After confirming the CLI is linked to the existing project:

```powershell
npx supabase functions deploy issue-call-token
npx supabase functions deploy send-call-push
npx supabase functions deploy reconcile-call-rooms
```

The maintenance function validates its own secret header. Its `verify_jwt = false` configuration does not make it callable without authorization. The app never receives this secret or invokes worker RPCs.

## 4. Schedule and verify cleanup

Enable `pg_cron` and `pg_net` through Supabase Database → Extensions. Run `supabase/phase27_12_schedule.sql` after setting the two Vault entries and deploying the worker. It creates or replaces the named one-minute job without embedding secrets in SQL source.

Confirm the worker's invocation status is **HTTP 200**, then run `supabase/phase27_11_verify.sql` again. A cron job marked active merely proves it is scheduled; it does not prove the HTTP request succeeded. After a test call ends, its cleanup should complete after a successful worker run. Investigate `cleanup_overdue > 0` (older than five minutes). Keep provider failures visible and retry them; do not mark failed cleanup complete by hand.

The worker enforces expiry, block cleanup and retention. Without it, source tests can pass while server enforcement is incomplete. Its prototype capacity and eventual cleanup behavior are documented in `PHASE27_11_ACCEPTANCE.md`.

## 5. Build and install the new preview APK

Check that the existing EAS preview environment still has the client Supabase URL/publishable key and secret file variable `GOOGLE_SERVICES_JSON`. Existing FCM V1 credentials are still needed for remote push; `google-services.json` alone does not configure server delivery.

```powershell
npx eas build --platform android --profile preview
```

Download the resulting **APK**, not an AAB. Install the same file on both phones as an update to the existing app. Keep the same signing key. The preview profile is internal distribution and includes the app bundle; normal use needs no Metro server or Expo Go.

If a generated `android/` folder exists locally, remember that the EAS ignore file excludes it: the preview build uses the included Expo config/plugins. Do not run a destructive local clean prebuild over custom native edits without reviewing them.

You can tap the APK on the phone and allow installation from that source, or optionally use ADB with a real downloaded filename:

```powershell
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
$apk = "$env:USERPROFILE\Downloads\PulseChat-preview.apk"
if (-not (Test-Path -LiteralPath $apk)) { throw "Download the APK and set its actual filename first." }
& $adb install -r $apk
```

An APK update preserves app data when Android accepts the same package/signing identity. New microphone/camera permissions are requested when calling needs them. Do not clear data or uninstall to make the repeat-open test pass.

## 6. Test and retain evidence

Open Profile → Calls for history and call privacy. Follow **all** scenarios in `PHASE27_12_DEVICE_QA.md`, especially 20 reopens without wiping storage, ten repeated calls, camera switching, lock-screen alerts and both Android navigation modes.

```powershell
New-Item -ItemType Directory -Force release\calls\evidence
Copy-Item release\calls\device-evidence.example.json release\calls\device-evidence.json
npm run calls:source-fingerprint
Get-FileHash -Algorithm SHA256 "$env:USERPROFILE\Downloads\PulseChat-preview.apk"
```

Put the tested APK and actual evidence under the local evidence directory; fill the form with the real results and lowercase APK checksum. Then:

```powershell
npm run calls:release:gate
```

This gate stays failed until the evidence is present and consistent. It does not manufacture device results. The separate existing Play/operations owner gates still apply before public release.

## Included fixes and practical limits

The startup path now restores a saved session without waiting for a network identity check. A stalled read gets a non-destructive retry screen, and stale storage results cannot replace a newer login. A root index route provides a defined destination. Native Room creation happens only when a call starts; cancellation and teardown are serialized so a late cleanup cannot stop the next call. Physical camera switching is preserved. Pending Answer actions survive authenticated startup but are cleared when the account changes.

These changes address failure paths found in the source. The previous `Running "main"` logs did not contain a native crash or full cause, so they do not prove why your specific phone went blank. The repeat-open and device tests must confirm the fix. Collect native crash logs if it persists; do not wipe storage.

Android controls notification visibility, lock-screen unlocking and force-stopped apps. This package uses incoming-call notifications and actions; it does not promise an unrestricted full-screen takeover or delivery after OS Force stop. Background video pauses the camera under the existing foreground-service policy.

Source tests do not prove a cloud build, live migrations, cron, FCM credentials or two-phone audio/video. See `PHASE27_12_VALIDATION.md` for actual automated results. No application/server credentials were changed by preparing this package.

## Git and rollback

Review `git status` before staging, keep local evidence/credentials ignored, and commit the source, migration, configuration and lockfile changes together. Suggested message:

```text
feat(calls): add private history and harden call lifecycle and access
```

Preserve a backup of the prior source and database. Do not delete call tables to roll back a UI build. The added history/preferences RPCs are additive; coordinate any rollback of the token function with the database authorization migration. Rebuild a previous known-good source with a valid forward Android version code if necessary, using the existing signing key. Keep the worker running while it has pending provider cleanup.
