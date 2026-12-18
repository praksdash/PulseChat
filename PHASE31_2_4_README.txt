PulseChat Phase 31.2.4 — UI polish
18 December 2026

MERGE THIS OVERLAY INTO YOUR CURRENT PROJECT
-------------------------------------------
Copy the CONTENTS of this ZIP's PulseChat folder into:
  C:\Users\pdash\AndroidStudioProjects\PulseChat
Replace matching files after backing up your current work. Do not delete or
replace the whole project folder. This is a focused source overlay, not a
standalone checkout. The supplied source omitted root/native/build settings.

This package deliberately excludes package.json, package-lock.json, eas.json,
app configuration, Firebase files, environment files and signing credentials.
Your recent EAS pre-install npm 11.9.0 fix is preserved. No npm install upgrade,
new native dependency, SQL migration or Edge Function deployment is required.
Your Phase 31.2.3 database migration must remain installed as it is now.

WHAT CHANGED
------------
Chats: smaller header, tighter rows, aligned timestamps, group badges, readable
fallback avatar colors, meaningful username fallback where one is available.
Real profile photos remain in use. Unavailable accounts retain a neutral name;
this phase does not fabricate names or bypass profile privacy.
Chat actions: mobile bottom sheet with icon rows, account-only explanation and
red Delete text. The final destructive confirmation remains explicit. Errors,
online requirements, pending-send protection and personal cutoffs are retained.
Confirmations scroll when needed and stack buttons on narrow screens or with
larger text. Shared buttons allow labels to wrap while preserving touch targets.
Profile: smaller identity card/avatar, inline Edit profile, lower-weight Sign out
and removal of backend/session wording. The unverified always-online dot is gone.
Sign in: smaller logo/spacing, simpler copy and a working Forgot password action.
Existing sign-in, registration, message-request, chat and group behavior remains.

PASSWORD RECOVERY — ONE SUPABASE AUTH SETTING
-------------------------------------------
In your Supabase project, open Authentication > URL Configuration.
ADD this URL to the redirect allowlist; keep the existing confirmation URLs:
  pulsechat://auth/reset-password

In Authentication > Email Templates > Reset Password, the reset link should use:
  <a href="{{ .ConfirmationURL }}">Reset password</a>
If you already customized this template, preserve its content but ensure the
reset link respects RedirectTo rather than hardcoding the website or auth/confirm.
Do not change your working Confirm Signup template for this step.

The app requests a recovery email, receives the native recovery link, checks the
server-issued session or token hash, and offers a new-password form. Use at least
8 characters and matching confirmation. Expired/invalid links offer a new email.
The success message does not disclose whether an email address has an account.
Recovery uses an isolated in-memory Auth client and does not replace a different
account's main app session or save recovery tokens to disk. After changing the
password, return to sign in. Web can request a recovery email; open the email on
the phone with the newly built PulseChat app installed.
Live email delivery, redirect behavior and password changes must be device-tested.
A signed-in account on another device may be affected by server Auth policies.

RUN AND VERIFY (PowerShell)
---------------------------
cd C:\Users\pdash\AndroidStudioProjects\PulseChat
node -v
npm -v

Keep your working Node 22.22.0 and npm 11.9.0 setup.
Run the focused tests (no new package scripts are needed):
node --no-warnings --test tests/phase31-2-4-ui-polish.test.mjs
npm run verify

The full verify command requires your existing complete configuration and
historical root runbooks. See PHASE31_2_4_VALIDATION.txt for the exact checks
performed here and the remaining limitations from the uploaded source.
After verify passes, optionally check the Android JavaScript export:
npx expo export --platform android --output-dir dist-phase31-2-4-android-check

For an installed development-client app:
npx expo start --dev-client --clear

BUILD / DOWNLOAD YOUR UPDATED ANDROID APP
----------------------------------------
npm run build:android:preview

Open the successful EAS build link, download its APK and install it over your
existing app with the same signing credentials. The new reset-password route
and all UI changes are included in the rebuilt APK. A preview APK runs without
Metro. No signed APK/AAB was produced in this source workflow.
If the cloud dependency stage fails, confirm your existing eas-build-pre-install
hook prints npm 11.9.0; this overlay does not modify that working configuration.

GIT COMMIT
----------
git status --short
git diff --stat
Stage the paths in PHASE31_2_4_CHANGED_FILES.txt after reviewing your changes.
Exclude credentials, build output and backups. Then:
git diff --cached --stat
npm run secrets:check
git commit -m "feat(ui): polish chat, profile and sign-in screens"

DEVICE CHECKLIST / NEXT
-----------------------
Follow docs/PHASE31_2_4_ACCEPTANCE.md before marking device acceptance complete.
Next implementation: Phase 31.3 moderation history, then 31.4 spam controls.
