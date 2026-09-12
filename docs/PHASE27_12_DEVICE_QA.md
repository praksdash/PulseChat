# Phase 27.12 — two-phone release verification

Status: **device verification pending**. Automated tests exercise production logic with native/network boundaries mocked, and actual PostgreSQL call migrations with prerequisite fixtures. They cannot establish that an installed Android APK rings, displays correctly, captures audio or recovers on your phones.

Use two physical Android phones, two separate test accounts and the same preview APK, version **1.0.1 (25)**. Install as an update using the existing signing key. Do not clear data, reinstall from scratch or reset permissions between runs: that would hide the reported reopen failure. Finish the migration, Edge Function and minute-worker setup in the runbook first.

## Record each result

Use the exact IDs below in `release/calls/device-evidence.json`. Keep the tested APK and your dated notes, screenshots or logs inside `release/calls/evidence/`. Use test accounts and keep credentials/tokens out of logs. These local files are excluded from Git and EAS uploads.

| Case ID | Minimum runs | What to do and expected result |
| --- | ---: | --- |
| cold-reopen-signed-in | 20 | Alternate background/resume and swiping away/reopening after calls. App shows chats or an actionable retry, preserves login and does not require clearing data. Include offline startup. |
| repeat-voice-video-calls | 10 | Complete five voice and five video calls, alternating caller and callee. End normally. The next call works; camera/mic indicators stop after each call. Respect the five-starts/minute budget. |
| foreground-answer-decline | 2 | Answer one and decline one on the other phone. Both screens agree; no immediate involuntary disconnect. |
| background-incoming | 2 | Callee app in background, phone unlocked. Notification arrives; Answer opens the correct live call; Decline ends it. |
| locked-incoming | 2 | Lock callee phone. With notifications allowed, an incoming-call alert appears. Test Answer and Decline; Android may require unlocking before foreground microphone/camera use. |
| process-killed-not-force-stopped | 2 | Swipe the callee app away using Recents, then call it. Notification opens the app, restores login and reconciles the current invitation. OEM battery restrictions must be recorded. |
| force-stop-limitation | 1 | Use Android Force stop, call, then reopen. No promise of delivery while force-stopped; on reopening, no expired invitation may connect. Test a new call after reopening. |
| microphone-camera-denied | 1 | Deny mic, then deny camera in separate attempts. Show an actionable permission message; no stuck service or phantom active call. Re-enable through Android Settings and retry. |
| mute-speaker-bluetooth | 1 | Verify mute at the other phone, speaker/earpiece changes, and Bluetooth connect/disconnect. Controls reflect successful changes. |
| physical-camera-switch | 2 | Place different objects in front of front/back cameras. Switch twice and verify on the OTHER phone that the physical scene changes; left/right mirroring alone does not pass. |
| video-background-camera-off | 2 | During video, background and lock each phone in turn. Camera pauses; audio follows the foreground-service policy. Resume without creating a second room or leaving a black screen. |
| wifi-mobile-reconnect | 2 | Switch Wi-Fi/mobile data during voice and video. Recover audio/video, or show a clear end state after the grace period. No duplicate call or endless spinner. |
| airplane-recovery | 1 | Disconnect one phone, then reconnect. Test a short interruption and one longer than the worker grace period. A completed/failed call cannot silently resume. |
| caller-cancels-while-answering | 2 | Cancel as the callee presses Answer. Both settle on a terminal state; no microphone/camera is left running. |
| history-all-outcomes | 1 | Produce completed, missed, declined, cancelled and failed calls; compare each account's direction and connected duration. |
| history-pagination | 1 | Accumulate more than 30 calls over multiple sessions, respecting rate limits. Load older, refresh and verify no duplicates/skips. |
| history-account-switch | 1 | Sign out and switch to an unrelated test account. Previous history and pending incoming-call actions disappear. |
| privacy-calls-off | 1 | Disable incoming calls on callee. Voice/video starts fail; a ringing invitation is cancelled. Enable again. Caller-name notification setting works both ways. |
| block-mid-call | 1 | Block before a call, and block during an active call. Both directions are refused; existing session ends and provider cleanup is queued. |
| worker-revokes-room | 1 | Confirm worker HTTP 200 after cancellation/blocking, cleanup completion and provider room removal. Verify an old invitation cannot reopen it. Record times; allow the next minute run/retry. |
| navigation-and-keyboard | 2 | Use one gesture-navigation and one three-button-navigation configuration. Tabs stay above system buttons. Login/password and multiline message input remain visible with keyboard open. Test large text. |
| chat-regression | 1 | Direct/group text, image, reply/edit/delete, unread/read state, search, offline queue, blocking and message push still work. |

For each case, record date, phone aliases, steps, observed behavior and supporting files. Do not mark skipped or untested cases as pass. A written observation is acceptable evidence, but the automated gate only checks its presence and consistency; a person must review its contents.

## Evidence form and gate

Copy `release/calls/device-evidence.example.json` to `release/calls/device-evidence.json`. Set the tested date to an actual ISO timestamp and list devices as objects with `alias`, `model`, `androidVersion` (strings) and `physical: true`. Aliases can be Phone A/Phone B; serial numbers are unnecessary.

Set `sourceFingerprint` from `npm run calls:source-fingerprint` (the final 64-character hash). Put the APK under `release/calls/evidence/`, set `apkFile` to its filename, and obtain `apkSha256` using PowerShell `Get-FileHash -Algorithm SHA256`. Use lowercase for the checksum. Fill each required case with its actual `status`, integer `runs`, and `evidenceFile` relative to that directory. For example, use `notes/locked-incoming.txt` only after creating that real test record. Deployment confirmations must describe the environment actually tested.

Run:

```powershell
npm run calls:release:gate
```

This command deliberately fails while device evidence is absent, stale, incomplete or tied to different source/APK bytes. `npm run qa:phase27-12` is the automated source gate and can pass before physical-device QA. Production launch also retains the existing owner operations/Play requirements; a family preview is not a Play approval.

## If the blank screen returns

Do not clear app storage. Record the APK version, account state and exact sequence. Try the visible retry if offered. Capture native crashes as well as JavaScript logs; `Running "main"` alone does not diagnose the cause:

```powershell
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
& $adb logcat -b crash -d
& $adb logcat ReactNativeJS:V AndroidRuntime:E "*:S"
```

USB debugging is only for collecting logs. Family/friends can install and run the preview APK normally, without developer mode, Expo Go or a Metro server. Android force-stop and some OEM battery restrictions prevent background delivery; record that limitation rather than repeatedly wiping the app.
