PulseChat Phase 27.8 — Android physical-camera switch hotfix
===========================================================

Problem fixed
-------------
The first Phase 27.8 package used generic media-track constraints. On some
Android phones this changed preview mirroring/facing metadata without changing
the physical front/rear camera.

The corrected adapter uses LiveKit `restartTrack({ facingMode })`. It stops the
old capture, acquires the selected physical front/rear camera, and replaces the
published sender track. No database migration, dependency, secret, or
permission change is required.

Apply the hotfix
----------------
Set-Location C:\Users\pdash\AndroidStudioProjects\PulseChat
Expand-Archive -Path "$env:USERPROFILE\Downloads\PulseChat-Phase27.8-Camera-Switch-Hotfix.zip" -DestinationPath . -Force

npm run qa:phase27-8
npx eas build --platform android --profile preview

Install the fresh APK on both phones. During a connected video call, press the
camera-switch control and confirm that the physical view changes between the
front-facing and rear-facing cameras. A left/right mirrored preview alone is
not a pass.

Commit message
--------------
fix(calls): switch the physical Android video camera
