# Phase 31.2.4 acceptance — UI polish

## Implemented

Chats has a compact header, readable timestamps, group badges and tighter rows.
Fallback avatars use a stable palette with at least 4.5:1 contrast against their
foreground. Real names/photos remain preferred; available usernames replace the
server's generic direct-chat label. The chat header and action menu use the same
fallback name. Groups retain their names and receive no invented resident data.

Personal chat actions use a scrolling bottom sheet on small screens and a
centered sheet on wider screens. Delete uses red text; its final confirmation
retains the destructive button and account-only behavior. Existing network,
pending-message, double-submit and cutoff safeguards remain in place. Final
confirmations scroll and stack actions for narrow screens/large text.

Profile has a smaller identity card with an inline Edit action, no fabricated
online indicator, a light Sign out action, and no backend/session explanatory
copy. Sign-in has a smaller brand block, simpler copy and password recovery.
Font scaling remains enabled and interactive controls retain >=44-point targets.

## Recovery setup and checks — pending live acceptance

Add `pulsechat://auth/reset-password` to Supabase Auth's redirect allowlist.
The Reset Password email template must use its ConfirmationURL/RedirectTo,
without sending the user to the old confirmation screen or website. Keep the
existing signup confirmation configuration. No database migration is required.

- [ ] Request a reset for a real test account and open its email on the device.
- [ ] Verify the new-password form remains visible after the link is verified.
- [ ] Check short passwords, mismatch, duplicate submit and network/server failure.
- [ ] Save a valid password; the old password fails and the new one signs in.
- [ ] Expired/used/incomplete/foreign links do not authorize a password update.
- [ ] Recovery does not switch or modify another account already signed in.
- [ ] Test email quota/rate-limit handling and a non-existent email's neutral message.
- [ ] Confirm ordinary signup confirmation and sign-in continue to work.

The recovery client is isolated, uses an ephemeral storage key, disables session
persistence, auto-refresh and automatic URL session detection, and updates only
the verified recovery client's user. Recovery tokens/passwords are not logged.
Backend password policies, SMTP setup and server-session invalidation still apply.

## Visual and messaging checks — pending on device

- [ ] Install the rebuilt preview APK over the existing signed app.
- [ ] Inspect Chats, Profile, sign-in, chat actions and confirmations in light/dark.
- [ ] Test a narrow phone, landscape and 200% system text. Scroll where needed;
      controls, labels, dialog actions and password visibility must remain usable.
- [ ] Test TalkBack names, focus isolation, Back dismissal and tap targets.
- [ ] Verify real avatars, fallback initials, group badges, timestamps and unread.
- [ ] Open a generic-name direct chat with an available username; its list/header/
      action-sheet name should agree. Preserve a fallback for unavailable users.
- [ ] Cancel Clear/Delete, then perform them on two accounts: other participants
      retain history, group membership stays, fresh messages restore deleted rows.
- [ ] Test pending-send and offline errors, retries, cached chat list and no-results.
- [ ] Verify General, Announcements, direct requests, normal groups, send/reply/
      image/reaction/unread and notification behavior still work.
- [ ] Test Profile edit/sign out success, server failure and loading states.

## Automated checks and limits

See the root validation report for the exact counts. Functional recovery tests,
presentation tests, TypeScript, targeted lint and the existing accessibility audit
pass. The wider suite retains the supplied source's missing-file failures.
A web layout harness bundled successfully, but browser preview could not reach
the local server. No rendered visual QA, native/device testing, live password
reset, signed APK or cloud deployment is claimed.

Next: **Phase 31.3 moderation history**, then **31.4 spam controls**.
