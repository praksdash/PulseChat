# Phase 31.2.2 acceptance — Personal Delete chat / Clear chat

## Implemented behavior

| Action | Existing history for caller | Chats row | Other members | Group membership |
| --- | --- | --- | --- | --- |
| Clear chat | Hidden from all supported reads | Kept | Keep history | Kept |
| Delete chat | Hidden from all supported reads | Hidden until a new message or explicit direct-chat restart | Keep history | Kept |

Both actions require a connection and a destructive confirmation. They preserve
request acceptance, mute preferences, shared media, ownership and participant
roles. Pending outgoing messages block the action with an actionable error.
The menu remains accessible on web, Android and iOS through visible buttons;
long-press is an additional shortcut on the chat list.

## Automated evidence

- [x] Actual PostgreSQL-compatible migration tests exercise direct and group
  membership, caller isolation, outsider/anonymous rejection and table privileges.
- [x] Chat list/search previews and unread counts reflect the personal cutoff.
- [x] Timeline pages, detail, search windows, message search, raw message reads
  and attachment authorization suppress old history for the caller.
- [x] New messages reappear; replies do not expose a cleared message body.
- [x] Server timestamps after the insert lock keep post-action messages visible,
  including requests carrying a backdated client timestamp.
- [x] Repeat actions advance a version; delayed lower versions are ignored.
- [x] Encrypted offline caches enforce a durable, account-scoped cutoff even
  when a stale request writes after the action; microseconds remain distinct.
- [x] Mutation service does not emit success events on RPC failure, and blocks
  persistent drafts and in-memory image/text sends.
- [x] TypeScript, lint, 261 tests (261 passed, 0 failed), secret scan and
  Android/web production exports via `npm run qa:phase31-2-2`.

## Owner deployment and device checks (pending)

1. Apply `supabase/migrations/202610080044_phase31_2_2_personal_chat_history.sql`
   after Phase 31.2. Run `supabase/phase31_2_2_verify.sql`; all flags must be true.
2. Build/install a fresh preview APK. Confirm Chats, Search, Communities,
   Profile remain in order and chat/header menus fit a narrow phone.
3. Use accounts A and B with a direct chat containing text, images and replies.
   Cancel Clear/Delete first; history and row must remain.
4. Clear as A. A sees an empty timeline and zero old unread messages; B keeps
   the messages and images. Old message search hits disappear for A.
5. Delete as A. The row disappears from A's list/chat search and stays visible
   for B. Send a fresh message from B; the row returns for A with only new history.
6. Restart the direct chat from People; verify the same conversation is reused
   and A's old history does not return.
7. Repeat with a group owner/member. Verify the action does not leave the group,
   remove anyone or alter roles; B keeps the group's history.
8. On the action device, go offline/relaunch. Cleared messages must not return.
   Attempt the action offline; it must show a connection error without mutation.
9. Keep two devices signed into A. Clear on one and verify the connected second
   device drops old timeline, search and reply/viewer state. Reconnect a previously
   offline device and verify it reconciles before caching refreshed history.
10. Verify queued/failed/image sends block personal actions until resolved;
    force an RPC error and verify the modal reports failure and retains the chat.

Physical-device testing, live Supabase application and a preview APK build were
not performed in the source-package workflow. An offline second device retains
its last known view until reconnect. Previously downloaded media and existing
signed links are not revoked by a personal clear/delete action.

## Scope

Personal history management only. This phase does not implement permanent
shared-message deletion, leaving groups, blocking users, community General
creation, announcement changes or moderation history.
