PulseChat Phase 27.8 — Foreground one-to-one video calls
========================================================

This ZIP is a repository-root overlay. Extract it into your existing PulseChat
folder. It does not replace .env, google-services.json, signing credentials, or
deployed LiveKit secrets.

1. Extract from PowerShell
--------------------------
Set-Location C:\Users\pdash\AndroidStudioProjects\PulseChat
Expand-Archive -Path "$env:USERPROFILE\Downloads\PulseChat-Phase27.8.zip" -DestinationPath . -Force

2. Install the exact dependency lock
------------------------------------
node --version
npm ci

Use Node 22.22 or newer within the existing supported range if npm reports the
machina engine warning. Do not run `npm audit fix --force`; it can break Expo.
This overlay keeps eas-cli 23.2.0 pinned in both package.json and eas.json.

3. Apply the Phase 27.8 database migration
-------------------------------------------
In Supabase Dashboard > SQL Editor, run the entire file:

supabase/migrations/202609010025_phase27_8_one_to_one_video.sql

It must run after Phase 27.7 migration 024. Then run:

supabase/phase27_8_verify.sql

The verification block must finish without raising an exception, and its final
result row must show all Phase 27.8 checks as true.

4. Run the complete Phase 27.8 QA gate
--------------------------------------
npm run qa:phase27-8

Required result:
- TypeScript, ESLint, secret scan, Android native prebuild: pass
- all unit/static tests: pass
- Phase 22–27.8 source audits: zero failures
- Android and Web exports: pass

The source-only Phase 26 operations audit may retain its owner-evidence warning.
The known Expo transitive uuid advisory must not be force-fixed in this phase.

5. Build a fresh Android preview APK
------------------------------------
npx eas --version
npx eas build --platform android --profile preview

The CLI should report eas-cli/23.2.0. Install the new APK on both phones; an old
Phase 27.7 APK cannot test camera publication or the video routes.

6. Perform the physical test
----------------------------
Follow docs/PHASE27_8_ACCEPTANCE.md. At minimum verify:
- video start and incoming Decline;
- Answer connects two-way video and audio;
- front/rear switching works on both phones;
- switching changes the physical camera, not only left/right mirroring;
- Camera off/on retains audio;
- Mute, Speaker, and End still work;
- Home ends the foreground-only call; and
- denying Camera produces a clear permission message.

7. Commit only after database and device checks pass
----------------------------------------------------
git add .
git commit -m "feat(calls): add Phase 27.8 one-to-one video calls"

Do not begin Phase 27.9 until Phase 27.8 device acceptance is recorded.
