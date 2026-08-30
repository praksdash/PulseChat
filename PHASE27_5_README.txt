PulseChat Phase 27.5 — outgoing voice call + keyboard visibility fix
====================================================================

This package adds only the outgoing Android voice-call path. It does not make
the second phone ring yet; that is Phase 27.6.

1. Apply this package at the PulseChat project root.

2. Install the exact lockfile:

   npm ci

   Node 22.21 may print an EBADENGINE warning for the transitive `machina`
   package, but installation can still complete. Upgrade to Node 22.22 or a
   newer Node 22 LTS release when convenient; do not run `npm audit fix --force`.

3. In the Supabase SQL editor, run these migrations in order:

   supabase/migrations/202608300021_phase27_5_outgoing_voice_calls.sql

   supabase/migrations/202608300022_phase27_5_call_timestamp_fix.sql

   If the first migration was already applied, run only the second timestamp
   hotfix now.

4. Then run the verification query:

   supabase/phase27_5_verify.sql

   All four result columns must be true.

5. Ensure the Phase 27.3 function and LiveKit secrets remain deployed:

   npx supabase functions deploy issue-call-token --no-verify-jwt

6. Run the source/native checks:

   npm run qa:phase27-5

7. Build and install a NEW preview APK:

   npm run build:android:preview

   The old APK does not contain this source or the Android keyboard resize
   configuration.

   Important: install an APK built after the Phase 27.5 microphone-manifest
   correction. Android App permissions must list Microphone after installation.

Focused Android test
--------------------

- App startup: no microphone prompt.
- Open an eligible one-to-one chat and tap the phone icon.
- Deny once: no call is created; the chat remains usable.
- Tap again and allow microphone: the caller screen opens and shows Calling.
- Tap Cancel: return to the same chat; `call_sessions.status` is `cancelled`.
- Start again and wait 45 seconds: return to chat; status is `missed`.
- The other phone is not expected to ring until Phase 27.6.
- In a chat, focus Message: the composer must stay above the keyboard.
- On login/register, focus each password field: it must stay visible and the
  form must remain scrollable.

Recommended commit message
--------------------------

feat(calls): add Phase 27.5 outgoing voice flow
