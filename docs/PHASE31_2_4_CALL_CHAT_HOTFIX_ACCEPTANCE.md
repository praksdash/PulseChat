# Phase 31.2.4 call/chat hotfix acceptance

## Automated behavior

The focused suite tests partial transient sync failure with an authorized list,
transient retry, mandatory auth/schema rejection, list failure without false
empty success, account/request changes, application of current cache guards,
read deadlines even when an SDK ignores cancellation, duration formatting,
and timer/server-read cleanup. See the root validation report for exact results.

The chat list RPC remains the authority for conversation membership/history.
Auxiliary settings failures are tolerated only for transient failures and never
authorize a fresh durable cache snapshot. Missing migrations/privileges and
invalid sessions fail the fresh load. Existing account-scoped filtered cache
may still be shown as last-known data. No shared history or membership is changed.

## Device checks — pending

- [ ] Install the new signed preview APK on two phones over the existing app.
- [ ] Open the call menu in light/dark and with large text. It should show the
      branded sheet, Voice/Video choices and Cancel rather than the system alert.
- [ ] Dismiss by backdrop, Cancel and Android Back; no call should start.
- [ ] Rapidly tap one choice; only one call should start. Existing microphone/
      camera permissions and unavailable-contact checks still apply.
- [ ] Make an outgoing and incoming voice call. Check connecting/ringing/joining/
      active/ending/error layouts, the timer, mute, speaker and remote hang-up.
- [ ] Background/resume an active call and confirm the elapsed display catches up.
- [ ] Test narrow/landscape screens and large text. All controls must remain
      reachable through scrolling; Android Back still ends/cancels the call.
- [ ] Verify the video option still starts the existing video-call flow.
- [ ] Open Chats after a cold launch, app resume, brief network loss and network
      return. Saved chats should remain visible when available; refreshes recover.
- [ ] Exercise temporary backend/settings failures in a test project. A successful
      authorized list may show a settings-sync warning; Retry sync reconciles it.
- [ ] In that test environment, verify missing RPCs, permission errors and invalid
      sessions are not treated as a successful freshly synchronized list.
- [ ] Clear/delete on another device while refreshing; old rows/previews must not
      return. Suspend/restore a General member during refresh and verify access.
- [ ] Sign out/switch accounts during a delayed request; no former account's
      rows, unread count or queued refresh should be applied to the new account.
- [ ] Check direct/group messaging, General, Announcements, personal actions,
      unread/receipts and existing offline drafts.

## Limits

The exact production cause of the intermittent unavailable screen was not
observable from screenshots. This patch addresses a confirmed loading weakness,
adds bounded recovery and narrows safe diagnostics; it cannot fix a persistent
Supabase outage or configuration error. Physical call/audio, realtime, email,
APK and rendered UI checks remain owner-side acceptance steps.
