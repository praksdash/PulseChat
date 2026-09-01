PulseChat Phase 27.7 — Answer, Decline, End, Mute and Speaker
================================================================

This ZIP is a repository-root overlay. Extract it into your existing PulseChat
folder. It does not replace your .env, google-services.json, signing credentials,
or deployed Phase 27.3 LiveKit secrets.

1. Extract from PowerShell
--------------------------
Set-Location C:\Users\pdash\AndroidStudioProjects\PulseChat
Expand-Archive -Path "$env:USERPROFILE\Downloads\PulseChat-Phase27.7.zip" -DestinationPath . -Force

2. Install the exact dependency lock
------------------------------------
npm ci

Do not run `npm audit fix --force`; it can downgrade or break Expo.

3. Apply the Phase 27.7 database migration
-------------------------------------------
In Supabase Dashboard > SQL Editor, run the entire file:

supabase/migrations/202609010024_phase27_7_voice_call_controls.sql

It must be run after Phase 27.6 migration 023.

Then run:

supabase/phase27_7_verify.sql

The final row should show all six columns as true.

4. Run the source and build QA gate
-----------------------------------
npm run qa:phase27-7

Expected Phase 27.7 result:
- call-controls audit: 0 failures
- unit tests: all pass
- secret scan: pass
- typecheck/lint: pass
- Android and Web exports: pass

Existing owner Play/operations evidence may still appear as warnings. The
known Expo transitive uuid advisory must not be force-fixed during this phase.

5. Build a fresh Android preview APK
------------------------------------
npx eas build --platform android --profile preview

Install that new APK on both phones. An old Phase 27.6 APK cannot test these
controls.

6. Perform the physical test
----------------------------
Follow docs/PHASE27_7_ACCEPTANCE.md. At minimum verify:
- Decline dismisses the caller.
- Answer connects two-way voice.
- Mute/Unmute works from both phones.
- Speaker on/off changes the output route.
- End from either phone closes both screens.
- Home/background ends the call in this foreground-only phase.

7. Commit only after database and device checks pass
----------------------------------------------------
git add .
git commit -m "feat(calls): add Phase 27.7 voice call controls"

Do not begin Phase 27.8 until the Phase 27.7 acceptance rows are recorded.
