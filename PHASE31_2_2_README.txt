PulseChat Phase 31.2.2 — Personal Delete chat / Clear chat

This is the complete source package, based on Phase 31.2.1.

Behavior
--------
Clear chat removes existing history for your account and keeps the chat row.
Delete chat also removes the row from your Chats list and chat search.
A new message brings a deleted row back. Starting the same direct chat again
from People also brings it back, with the old personal cutoff preserved.
Other participants keep their history. Shared messages/media are not deleted.
Group membership, ownership, mute settings and message-request status remain.
Both actions require an online connection and an explicit confirmation.
Pending outgoing messages must be sent/retried before either action.

Controls
--------
Chats: tap the three-dot button beside a row, or long-press the row.
Conversation: tap the three-dot header button. View info remains available
inside this menu for the peer profile or group info.

REQUIRED DATABASE STEP BEFORE USING THE NEW APP
---------------------------------------------
After all existing migrations through Phase 31.2 have been applied, run:
  supabase/migrations/202610080044_phase31_2_2_personal_chat_history.sql
Then run:
  supabase/phase31_2_2_verify.sql
The verifier must complete and its four result columns must all be true.
Supabase CLI users can apply pending migrations with their normal db-push flow.
No new Edge Function, environment variable or native dependency is required.
Do not run the old setup/migrations again against an existing project.

Local verification / build
--------------------------
npm ci
npm run qa:phase31-2-2
npm run build:android:preview

Validation and device checklist are in docs/PHASE31_2_2_ACCEPTANCE.md.
Automated exports are not an installed APK or evidence of a live deployment.

Synchronization
---------------
Personal state is stored on the server and synchronized through the private
user inbox, on reconnect, when loading Chats, and when reconciling a timeline.
Cleared history is excluded from pages, raw message reads, message details,
reply previews, message search, search windows, media authorization and unread
counts. Durable local cutoff state rejects delayed cache writes and events.
A device that is completely offline cannot learn of an action performed on
another device until it reconnects. Existing downloaded media or previously
issued signed links are not recalled by personal history management.

Git commit message
------------------
feat(chat): add account-scoped clear and delete chat controls
