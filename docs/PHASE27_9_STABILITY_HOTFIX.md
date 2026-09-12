# PulseChat Phase 27.9 stability hotfix

This source-only hotfix addresses the two regressions reported during Android
device QA:

- bottom tabs overlapping Android gesture or three-button navigation;
- a black screen after completing repeated voice/video calls.

The tab bar now uses the measured Android bottom safe-area inset. The native
call runtime now reuses one serialized LiveKit room, detaches video listeners,
and prevents a late teardown from an older screen from stopping a newer call.

## Apply on Windows PowerShell

From `C:\Users\pdash\AndroidStudioProjects\PulseChat`:

```powershell
Expand-Archive -Path "$env:USERPROFILE\Downloads\PulseChat-Phase27.9-Stability-Hotfix.zip" -DestinationPath . -Force
npm run qa:phase27-9
npm run build:android:preview
```

Install the newly built APK on both phones. An existing APK cannot receive
these native call-lifecycle changes.

## Focused device checks

1. Open Chats, Search and Profile with gesture navigation. Every tab icon and
   label must remain above the gesture pill.
2. Switch one test phone to three-button navigation and repeat. Nothing in the
   PulseChat tab bar may overlap Recents, Home or Back.
3. Complete and end three video calls in sequence, alternating which phone
   starts the call. Return to Chats after every call.
4. Start a fourth video call. Local and remote video, camera switching, mute,
   speaker and End must still work. No black screen may appear.
5. Recheck one background and one lock-screen incoming call.

If an older build becomes black, use Android Settings → Apps → PulseChat →
**Force stop**, then reopen the app. Do not use Clear storage/data: force stop
preserves the current login and all granted permissions.

Phase 27.10 must not start until both navigation modes and the repeated-call
test pass on the fresh APK.
