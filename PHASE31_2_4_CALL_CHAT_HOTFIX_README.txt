PulseChat Phase 31.2.4 — Call UI and chat loading hotfix
18 December 2026

INSTALL OVER THE WORKING PHASE 31.2.4 PROJECT
--------------------------------------------
Back up your work, then copy the contents of this ZIP's PulseChat folder into:
  C:\Users\pdash\AndroidStudioProjects\PulseChat
Replace the matching source files. Do not replace the entire project folder.
This is a focused overlay requiring the earlier 31.2.3/31.2.4 source and database.
It excludes package.json, lockfiles, EAS/app/Firebase/environment/signing settings.
Your npm 11.9.0 build hook and working native configuration are preserved.
No new dependency, SQL migration, Edge Function or Supabase setting is needed.

CALL UI
-------
The native system call-type alert is replaced by a theme-aware scrolling sheet
with Voice call, Video call and Cancel. A selection ref prevents double-tapping
from dispatching two choices. Existing calling/permission/relationship checks
still run through the original handlers.
Outgoing/incoming voice screens have less empty top space, a smaller avatar,
scrollable content, wrapping status labels and a connected-call elapsed timer.
The timer uses connected_at from the authorized server state when available;
it falls back to the time the active screen started if that optional read fails.
It never controls billing, call lifecycle or server timestamps. Timer/read
callbacks stop updating UI after cleanup. Mute, speaker and End retain their
existing media handlers. This patch does not replace the video media UI.

WHY CHATS COULD BECOME UNAVAILABLE
--------------------------------
The prior loader required two settings-sync requests to succeed before even
requesting the chat list. A temporary failure there could hide otherwise
available conversations. Screenshots alone do not prove the production cause;
this patch fixes that loading weakness and improves diagnostics/recovery.

The new loader:
- coalesces overlapping refreshes into at most one active and one trailing run;
- gives each read an 8-second deadline and at most one transient retry;
- requests the server-authorized list and settings in parallel;
- may show a fresh authorized list if ONLY auxiliary sync has a transient failure;
- does not create a new durable snapshot until all settings checks succeed;
- still blocks fresh publication for missing-RPC, permission and invalid-session
  errors, instead of ignoring incomplete database/authentication setup;
- filters all returned/fallback rows through current account-scoped access and
  personal cutoff state, including delayed responses;
- preserves filtered in-memory/saved conversations during a failed refresh;
- refreshes on foreground resume and rejects stale account/request responses;
- shows a retryable settings-sync banner when partial reconciliation is delayed;
- replaces the misleading offline icon/zero-count header on generic API failure;
- logs only failure stage, bounded error code, HTTP status and retryability.

A real database outage, invalid session or missing migration can still produce
an unavailable state when there is no usable authorized/saved data. The app must
not invent an empty successful list or bypass authorization to conceal an error.
Offline devices still have only their last known authorization until reconnect.

RUN / BUILD (PowerShell)
-------------------------
cd C:\Users\pdash\AndroidStudioProjects\PulseChat
node --no-warnings --test tests/phase31-2-4-call-chat-hotfix.test.mjs
npm run verify

After your configured project's verification passes:
npm run build:android:preview

Download the successful EAS APK and install over the existing app using the same
signing credentials. This patch requires a new APK or an installed development
client running the new source. For the latter:
npx expo start --dev-client --clear

No signed APK, native device run, live Supabase call or rendered visual QA was
performed here. Use the included acceptance checklist on both test phones.

IF CHATS STILL FAILS
-------------------
Record whether retry/resume recovers it. Note the failure time and inspect
Supabase API logs for the corresponding RPC error. The app's sanitized console
warning identifies conversations/community-access/personal-history plus an
error code and HTTP status when available. Do not send access/refresh tokens.
The existing realtime/database outage may require a separate server fix.

COMMIT
------
git status --short
git diff --stat
Review/stage the paths in PHASE31_2_4_CALL_CHAT_HOTFIX_CHANGED_FILES.txt, then:
git diff --cached --stat
npm run secrets:check
git commit -m "fix(chat): recover transient loads and polish call controls"

Next planned implementation remains Phase 31.3 — moderation history.
