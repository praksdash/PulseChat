# Phase 31.2.3 acceptance — Community General discussion

This restored upgrade requires the complete existing project configuration.
Follow the root phase README before using it. Live deployment/device testing
remains pending; source checks alone do not satisfy release acceptance.

## Device checklist

1. Merge into the existing project. Run the explicit route cleanup and install
   dependencies. Verify Chats, Search, Communities, Profile stay in order.
2. Apply the General migration only if it has not already been applied. Run both
   General and personal-history SQL verifiers; check no exceptions/false flags.
3. Install a fresh preview APK on administrator A and resident B phones.
4. Open an existing community: General and official Announcements appear near
   the top. A and B enter the same General. Repeated opens create no duplicates.
5. Create a community: its approved creator can immediately enter General.
6. Pending/outsider C cannot open General. Approve C through the existing request
   screen; General becomes available automatically.
7. Exchange text, images, replies and reactions. Check sender identities, unread,
   receipts, message/chat search, notification preferences and actual push.
8. A can publish official announcements; B can read and cannot publish. Existing
   documents, polls, events and service-request routes still work.
9. General View info opens the community profile. Deep generic group info must
   offer Open community and omit generic management/leave controls.
10. Clear/Delete as B; A retains shared history. New messages return a deleted
    row. B's personal cutoff persists through relaunch and suspension/restoration.
11. Suspend B with General open: B exits and cannot read, search, send or reopen
    via old links. Online reconciliation removes affected cached content/drafts.
12. Restore B: the same conversation returns; history before B's personal cutoff
    stays hidden. Discussion after that cutoff, including during suspension,
    becomes available. No suspension-period unread receipt backfill is added.
13. On a device offline during suspension, reconnect/relaunch and check access
    reconciliation. Stale cache responses must not restore revoked content.
14. Test existing direct contacts, pending first-contact requests, normal groups,
    personal actions, narrow-screen layout, large fonts and accessibility labels.

## Access semantics

Approved community membership controls General. Each participant has the chat
member role, including community administrators. Generic group management RPCs
cannot mutate General. Archive removes all conversation members; reactivation
restores approved members. Community rename updates the bounded General title;
community deletion removes its conversation.

Offline devices retain their last known authorization until reconnect. Already
downloaded images and previously issued signed links cannot be recalled.
The server checks General sends independently of client UI, including privileged
message insert paths. Personal history is account scoped and does not delete
shared messages or alter membership.

Next: Phase 31.3 moderation history, followed by Phase 31.4 spam controls.
