# PulseChat Database

## Core model

```text
auth.users
   │
   ├── profiles
   ├── conversation_members ─── conversations
   └── messages ────────────────┬── message_receipts
                                └── attachments
```

## `public.messages`
Durable message source of truth. Important guarantees:
- `UNIQUE(sender_id, client_message_id)` for retry idempotency
- `(conversation_id, created_at DESC, id DESC)` for cursor pagination
- member-only read RLS
- sender-self/member-only insert RLS

## `public.message_receipts`
One row per message recipient.

Fields:
- `message_id`
- `user_id` recipient
- `delivered_at`
- `read_at`
- audit timestamps

Rules:
- sender does not get their own receipt row
- read requires delivered
- one row per `(message_id, user_id)`
- `message_receipts_user_unread_idx` accelerates own unread lookup

Phase 10 `create_message_receipts` trigger populates recipient rows after message insert and the migration backfills prior Phase 9 messages.

## Phase 10 RPCs

### `list_conversation_messages(...)`
Returns the Phase 9 page plus `delivery_status` for caller-owned outgoing messages:
- `sent`
- `delivered`
- `read`

For multiple recipients, delivered/read becomes true only when every receipt row reaches that state.

### `list_my_conversations(result_limit)`
Returns the existing conversation summary plus `unread_count` calculated from current-user receipt rows where `read_at IS NULL`.

### `get_my_total_unread_count()`
Lightweight total unread count for the Chats tab badge.

### `mark_conversation_delivered(conversation_id)`
Batch-fills current user's pending `delivered_at` values and emits one receipt cursor event.

### `mark_conversation_read(conversation_id)`
Batch-fills delivered/read, advances current membership `last_read_at`, and emits one read cursor event.

### `mark_all_pending_delivered()`
Startup/reconnect reconciliation for messages persisted while no WebSocket session existed.

## Realtime
Message INSERT remains durable first. The Phase 9 trigger is extended in Phase 10 to additionally send minimal `inbox_message` events to each recipient's private `user:<uuid>` topic.

## Phase 11 — Presence

`public.user_presence` stores only durable `last_seen_at` and `updated_at` timestamps. It does not store an `is_online` flag because online/offline is ephemeral and comes from Supabase Realtime Presence.

Direct table access is revoked from mobile roles. The app uses `touch_my_last_seen()` for its own heartbeat and `get_user_last_seen(target_user_id)` only for users that share a conversation with the caller.

## Phase 12 attachment/media architecture

`public.attachments` is now active for image messages. One Phase 12 image message has one attachment row with:
- `message_id`
- uploader
- private `chat-media` bucket/path
- MIME type
- original file name
- compressed byte size
- width/height

The durable database stores only the private object path, never a permanent public URL. `list_conversation_messages` projects the attachment fields alongside each message; the client then requests a temporary signed URL through Storage RLS.

Image DB creation is performed by `create_image_message`, which uses the existing `(sender_id, client_message_id)` uniqueness guarantee for idempotent retry.

## Phase 13 message actions

### message_reactions

One active reaction per user per message:
- `message_id` → messages
- `user_id` → auth.users
- `emoji`
- `created_at`
- `updated_at`

Primary key: `(message_id, user_id)`.
Allowed MVP reactions: 👍 ❤️ 😂 😮 😢 🙏.

### Message mutation RPCs

- `edit_message(message_id, body)` — derives actor from `auth.uid()` and permits only the sender.
- `delete_message(message_id)` — sender-only soft delete, clears content and attachment metadata.
- `set_message_reaction(message_id, emoji)` — current-user reaction set/remove.
- `get_message_detail(message_id)` — one-row authorized projection for realtime reconciliation.

`list_conversation_messages` now returns reply preview and aggregate reaction state with each row.

## Phase 14 group chats

Groups reuse the existing `conversations` + `conversation_members` model; there is no duplicate group-message table.

- `conversations.kind = 'group'`
- `conversations.title` stores the group name
- `conversations.avatar_path` stores the `group-avatars` object path
- `conversation_members.role` is `owner`, `admin`, or `member`

Group mutations use narrow authenticated RPCs rather than direct membership INSERT/DELETE privileges:
- `create_group_conversation`
- `list_group_members`
- `add_group_members`
- `remove_group_member`
- `set_group_member_role`
- `transfer_group_ownership`
- `leave_group_conversation`
- `update_group_profile`

The message projection now includes sender display name/avatar and reply-sender display name so group bubbles can identify incoming authors without exposing auth email data.

Phase 10 receipt rows were already group-ready: every non-sender member receives one receipt row for messages created while they are a member. Removing/leaving a group deletes that user's receipt rows for the group so aggregate sender status reflects remaining recipients.

## Phase 15 push notifications

### `public.push_tokens`
One row per Expo push token. Important fields: `user_id`, `expo_push_token`, `platform`, `device_name`, `app_version`, `enabled`, `last_registered_at`.

Direct writes are denied. `register_my_push_token()` derives ownership from `auth.uid()` and safely moves a token to the currently authenticated account if the same installation changes account. `disable_my_push_token()` can disable only the caller's own token.

### `public.push_delivery_log`
Server-only idempotency/ticket ledger. `UNIQUE(message_id, expo_push_token)` prevents a Database Webhook retry from generating duplicate notifications for the same physical registration.

### Service-only RPCs
- `claim_push_deliveries(message_id, deliveries_json)` atomically claims only enabled token/recipient pairs that have a real message receipt.
- `get_push_unread_counts(user_ids)` returns aggregate durable unread counts for notification badges.

Clients cannot execute these two dispatcher RPCs.


## Phase 16 search
New database functions:
- `search_my_conversations(search_term, result_limit)`
- `search_my_messages(search_term, before_created_at, before_id, result_limit)`
- `get_message_window(focus_message_id, before_count, after_count)`

Indexes:
- `messages_body_search_trgm_idx` — partial GIN trigram index over `lower(messages.body)` for non-deleted rows.
- `conversations_title_search_trgm_idx` — partial GIN trigram index for group titles.

Message search is cursor-paginated by `(created_at, id)` and only searches durable message body/caption text.


## Phase 17 block/report/privacy

### `public.user_privacy_settings`
One row per user with `discoverable_by_search`, `allow_new_direct_messages`, and `show_activity_status`. Rows are created for existing profiles and automatically for future profiles. Client access goes through narrow authenticated RPCs.

### `public.blocked_users`
Composite primary key `(blocker_id, blocked_user_id)`. The row is directional, but direct-contact authorization treats a block in either direction as closing the pair. Historical direct messages remain stored/readable; new direct sends are denied.

### `public.reports`
Private moderation evidence with reporter, reported user, optional conversation/message, reason/details and moderation status. App clients cannot directly SELECT/INSERT this table; submissions go through `report_user_or_message()`.

A before-insert message trigger protects all direct message creation paths, including SECURITY DEFINER media RPCs.

## Phase 18 settings

### `public.notification_preferences`
One row per account with server-enforced message-notification choices:
- `direct_messages`
- `group_messages`
- `show_message_preview`
- `browser_notifications`

The app does not receive direct table write access. `get_my_notification_preferences()` lazily ensures the caller's row exists and `update_my_notification_preferences(...)` updates only `auth.uid()`.

### Per-chat mute
`conversation_members.muted_until` remains the durable source of truth. Phase 18 exposes only caller-scoped RPCs:
- `get_my_conversation_notification_state(conversation_id)`
- `set_my_conversation_muted(conversation_id, muted)`

Both resolve the membership row using `(conversation_id, auth.uid())`, so a group member cannot accidentally read or modify another member's mute state.

## Phase 19 database impact

No schema migration. PostgreSQL remains authoritative. Phase 19 relies on the existing unique sender/client-message constraint for idempotent retry and uses local device persistence only as a temporary cache/outbox.

## Phase 21 security hardening

`pulsechat_private.rate_limit_state` retains one fixed-window counter per authenticated actor/action. Only trusted trigger/RPC code can call `pulsechat_private.enforce_rate_limit()`.

New/changed database boundaries:

- `public.messages` has a fresh-message limiter trigger while preserving existing sender/client idempotency.
- `public.report_user_or_message()` retains Phase 17 membership/sender checks and limits only new report rows.
- `public.update_my_profile()` replaces direct profile UPDATE and validates avatar Storage metadata.
- `pulsechat_private.can_upload_chat_media_object()` enforces the canonical JPEG object path for new uploads.
- `public.create_image_message()` verifies the actual private object MIME/size before creating attachment metadata.
- `public.claim_my_push_test()` limits authenticated remote notification diagnostics.

Migration: `supabase/migrations/202608280017_phase21_security_hardening.sql`  
Verification: `supabase/phase21_verify.sql`

## Phase 26 observability and recovery metadata

### `public.client_diagnostics`

Private 30-day metadata ledger for `crash`, `startup`, and sampled/slow/error
`api_latency` events. It stores a sanitized operation, duration/status,
platform/version/build profile, outcome and optional one-way error fingerprint.
There is no column for message/profile content, URL/body, token or raw stack.
Authenticated clients insert only through `record_client_diagnostics(jsonb)`
and cannot select the table.

### `public.push_delivery_log`

The status lifecycle is now `claimed -> ticketed -> delivered` or `error`.
Receipt-attempt, last-check and confirmed-delivery timestamps support the
scheduled worker. A 30-day retention window bounds this operational ledger.

### `public.operational_jobs` and `public.operational_alerts`

Server-only tables record scheduled-job freshness/outcome and current evaluated
alert state. They contain aggregate codes/counts, not app content, and have no
normal client policies.

### Private dashboards

- `pulsechat_private.rate_limit_dashboard` aggregates recent limiter activity.
- `pulsechat_private.storage_dashboard` aggregates object count/bytes for the
  private `avatars` and `chat-media` buckets.

Migration: `supabase/migrations/202608290019_phase26_observability.sql`  
Verification: `supabase/phase26_verify.sql`

## Phase 29.1 community foundation

`public.communities` is the apartment/housing-society container. It stores
bounded profile metadata and lifecycle state but no resident contact details.

`public.community_memberships` stores one community-scoped role and lifecycle
state per user. Roles are `member`, `admin`, or `owner`; states are `pending`,
`approved`, `rejected`, `suspended`, or `left`.

RLS exposes a community only to an approved member. Direct membership reads
return only the signed-in user's own row. Anonymous reads and every direct
authenticated write are revoked; later phases must use narrow caller-bound
RPCs. No phone, login email, government ID, password, token, unit claim,
message, request, or document content is stored by this foundation.

Migration: `supabase/migrations/202609190029_phase29_1_community_foundation.sql`  
Verification: `supabase/phase29_1_verify.sql`

## Phase 29.2 community creation and profile

`public.create_my_community(name, description, location)` derives the creator
from `auth.uid()`, validates bounded public profile fields, enforces shared
fixed-window limits plus a five-active-community owner cap, and inserts the
community with its approved owner membership atomically.

`public.list_my_communities(limit)` and
`public.get_my_community_profile(community_id)` return only active communities
where the authenticated user has an approved membership. They expose the
community profile, the caller's role, and an aggregate approved-member count;
they do not expose another member's workflow row or contact data.

Migration: `supabase/migrations/202609190030_phase29_2_community_creation.sql`  
Verification: `supabase/phase29_2_verify.sql`

## Phase 29.3 controlled membership requests

`public.community_join_codes` stores only a unique SHA-256 digest for the
current community code. An approved owner/administrator rotates the code using
`rotate_my_community_join_code(community_id)`; plaintext is returned once and
never stored.

`public.community_membership_claims` stores the requester's bounded
building/block, unit label, and optional resident relationship. It contains no
phone, email, government ID, full address, or document. Both new tables have
RLS enabled and no direct authenticated table privileges.

`request_community_membership(...)` derives the requester from `auth.uid()`,
rate-limits guesses, and can create only a pending member row.
`list_my_community_requests(limit)` returns only the caller's pending/rejected
requests. Pending residents still cannot use approved-member community reads.

Migration: `supabase/migrations/202609190031_phase29_3_membership_requests.sql`  
Verification: `supabase/phase29_3_verify.sql`

## Phase 29.4 administrator membership approval

`list_pending_community_membership_requests(community_id, limit)` returns the
minimum pending resident identity and unit claim only to an approved owner or
administrator of that active community. It does not project authentication
contacts, documents, government ID, full address, or review notes.

`decide_community_membership_request(community_id, user_id, version, decision)`
locks the pending row, verifies the caller's loaded version, and permits only
`approve` or `reject`. Approval preserves role `member`; rejection grants no
access. Both outcomes record the authenticated administrator and fresh state
timestamp through the existing membership trigger. Direct client updates stay
revoked.

A successful decision emits a best-effort private metadata-only refresh event
to the applicant's existing user topic. Durable membership state remains the
source of truth when Realtime is unavailable.

Migration: `supabase/migrations/202609190032_phase29_4_membership_approval.sql`  
Verification: `supabase/phase29_4_verify.sql`

## Phase 29.5 community-confirmed resident/unit identity

`public.community_member_verifications` stores only community/user identity,
`unverified` or `verified` state, administrator/time attribution, timestamps
and a monotonic version. It references the existing private membership claim
and has RLS enabled with no direct authenticated table privileges. It contains
no phone, login email, government ID, document, full address, note or reason.

`get_my_community_identity(community_id)` returns only the authenticated
approved member's own building/unit claim and verification state.
`list_community_member_verifications(community_id, limit)` is a bounded private
administrator projection. `set_community_member_verification(...)` rejects
self-verification, locks/version-checks the row, rate-limits the actor and
requires the target to remain approved.

When approved membership ends, a trigger resets active verification. A change
also sends a best-effort private metadata-only refresh event to the affected
member; durable database state remains authoritative.

Migration: `supabase/migrations/202609190033_phase29_5_resident_verification.sql`  
Verification: `supabase/phase29_5_verify.sql`

## Phase 29.6 first-contact direct-message requests

`public.direct_message_requests` stores one private lifecycle row for every
direct conversation. Existing direct chats are backfilled `accepted`; a newly
created direct chat starts `pending` with its authenticated requester and
recipient. Direct table privileges remain revoked.

While pending, a serialized insert guard permits only the requester to send up
to five text introductions of at most 200 characters. Media, replies, message
actions, typing, presence and calls require `accepted`. The recipient alone can
accept, decline, or block using a locked, version-checked and rate-limited RPC.
Decline does not create a user block; Block reuses `public.blocked_users`.

Migration: `supabase/migrations/202609190034_phase29_6_direct_message_requests.sql`  
Verification: `supabase/phase29_6_verify.sql`

## Phase 30.1 private community announcements

`public.community_announcements` stores immutable bounded plain-text titles and
bodies attributed to the publishing administrator. Direct authenticated table
access is revoked. It stores no member contacts, comments, reactions,
attachments, read receipts or recipient lists.

`list_community_announcements(...)` requires approved membership and returns a
bounded keyset-paginated newest-first feed. `publish_community_announcement(...)`
derives the actor from `auth.uid()`, requires an approved owner/administrator,
validates and rate-limits the publication, then emits private metadata-only
refresh events to approved members. Durable rows remain authoritative if
Realtime delivery fails.

Migration: `supabase/migrations/202609200035_phase30_1_community_announcements.sql`  
Verification: `supabase/phase30_1_verify.sql`

## Phase 30.2 pinned important notices

`public.community_pinned_announcements` stores only community/announcement
pointers and pin attribution. It does not copy announcement content or store
recipient/contact data. Direct authenticated table access is revoked.

`list_pinned_community_announcements(community_id)` returns no more than three
notices to approved members. `set_community_announcement_pinned(...)` is an
idempotent owner/admin-only operation. It locks the active community row before
checking capacity, validates same-community ownership, rate-limits changes and
emits private metadata-only refresh events.

Migration: `supabase/migrations/202609200036_phase30_2_pinned_community_notices.sql`  
Verification: `supabase/phase30_2_verify.sql`

## Phase 30.3 private complaints and service requests

`public.community_service_requests` stores one immutable complaint or service
request with a bounded category, title, details, authenticated submitter and
creation time. It stores no phone, login email, status workflow, assignee,
comment or attachment. Direct authenticated table privileges are revoked.

`submit_community_service_request(...)` requires approved membership, derives
the submitter from `auth.uid()`, validates the structured fields and applies
per-minute/day rate limits. `list_community_service_requests(...)` uses bounded
keyset pagination: an ordinary approved resident receives only their own rows,
while an approved owner/administrator receives the private community inbox.

Successful creation emits only community/request IDs and creation time to the
submitter and approved administrators on private user topics. Durable database
state remains authoritative when Realtime delivery fails.

Migration: `supabase/migrations/202609200037_phase30_3_community_service_requests.sql`  
Verification: `supabase/phase30_3_verify.sql`

## Phase 30.4 complaint and request status tracking

`public.community_service_requests` gains current `status`, monotonic
`status_version`, change time and authenticated administrator attribution. A
trigger preserves immutable request content and enforces only forward movement
from `submitted` through `acknowledged`, `in_progress`, and `resolved`.

`set_community_service_request_status(...)` requires an approved owner/admin,
locks the target row, checks the caller's expected version, rate-limits the
actor and advances exactly one version. The existing private listing adds the
current status fields without changing resident/admin visibility boundaries.

Successful changes emit only request/community IDs, status, version and change
time to the submitter and approved administrators on private user topics.
Durable database state remains authoritative when Realtime delivery fails.

Migration: `supabase/migrations/202609200038_phase30_4_community_request_status.sql`  
Verification: `supabase/phase30_4_verify.sql`

## Phase 30.5 private community polls

`public.community_polls` stores an immutable bounded question and administrator
creator. `public.community_poll_options` stores two to six ordered choices.
`public.community_poll_votes` uses `(poll_id, user_id)` as its primary key and a
composite foreign key to ensure the chosen option belongs to that poll.

`create_community_poll(...)` is owner/admin-only and rate-limited.
`vote_in_community_poll(...)` derives the approved member from `auth.uid()` and
uses conflict-safe insertion so a recorded choice cannot be changed.
`list_community_polls(...)` uses bounded poll-level keyset pagination and
returns aggregate option/total counts plus only the caller's own selected
option. It never projects voter identities. Direct authenticated access to all
three tables is revoked.

Successful creation and voting emit only community ID, poll ID, and timestamp
to approved members on private user topics. Questions, choices and voter IDs
are not broadcast; durable database state remains authoritative.

Migration: `supabase/migrations/202609200039_phase30_5_community_polls.sql`  
Verification: `supabase/phase30_5_verify.sql`

## Phase 30.6 private community events

`public.community_events` stores an immutable bounded title, details, optional
location, start/end timestamps, creator attribution and creation time. Its
constraint requires the end to follow the start by no more than seven days.
It stores no attendance, contact, reminder, recurrence or emergency data.

`create_community_event(...)` is owner/admin-only, accepts events scheduled
within the next year and applies per-minute/day limits.
`list_community_events(...)` uses stable ascending `(starts_at, id)` keyset
pagination and returns recent/upcoming activities only to approved members.
Direct authenticated table access is revoked.

Successful creation emits only community ID, event ID and start timestamp to
approved members on private user topics. Content and creator identity are not
broadcast; durable database state remains authoritative.

Migration: `supabase/migrations/202609200040_phase30_6_community_events.sql`  
Verification: `supabase/phase30_6_verify.sql`

## Phase 30.7 private community emergency alerts

`public.community_emergency_alerts` stores an immutable bounded title,
instructions, administrator attribution, publication timestamp and 24-hour
expiry. It stores no recipient/contact, location, acknowledgement or delivery
data. Direct authenticated table access is revoked.

`publish_community_emergency_alert(...)` is owner/admin-only and applies strict
per-minute/day limits. `list_community_emergency_alerts(...)` uses stable
descending `(published_at, id)` keyset pagination and returns only unexpired
alerts to approved members.

Successful publishing emits only community ID, alert ID, publication and expiry
timestamps to approved members on private user topics. Alert content and creator
identity are not broadcast; durable database state remains authoritative.

Migration: `supabase/migrations/202609210041_phase30_7_community_emergency_alerts.sql`  
Verification: `supabase/phase30_7_verify.sql`

## Phase 31.1 private community PDF documents

`public.community_documents` stores immutable, bounded metadata for PDFs in
the private `community-documents` Storage bucket. Object paths bind community,
administrator and client-generated document ID. The bucket accepts only
`application/pdf` files up to 10 MB.

Storage RLS permits reads only for approved members of the active community,
uploads only inside the approved owner/administrator's canonical folder, and
deletion only while the object has not been committed to document metadata.
`create_community_document(...)` verifies administrator authority, canonical
path, bounded fields and the actual uploaded object's MIME/size metadata before
an idempotent, rate-limited commit. `list_community_documents(...)` returns
bounded descending keyset pages only to approved members. Direct authenticated
table access is revoked.

Successful creation emits only community ID, document ID and creation time on
private user topics. File names, titles, paths, contents and uploader identity
are not broadcast. The client opens objects through five-minute signed URLs;
the bucket remains private.

Migration: `supabase/migrations/202609210042_phase31_1_community_documents.sql`  
Verification: `supabase/phase31_1_verify.sql`

## Phase 31.2 ordinary-member suspension

`list_community_member_access(...)` gives approved owners/administrators a
bounded minimal view of ordinary members whose membership is `approved` or
`suspended`. Owners and administrators never appear in this management list;
the result omits membership actor identifiers and login/contact data.

`set_community_member_suspension(...)` locks and version-checks one ordinary
membership row before moving it between `approved` and `suspended`. Self,
owner and administrator targets are protected, and fixed per-minute/day limits
bound attempts. Existing membership lifecycle triggers preserve attribution
and reset resident verification on suspension. Restoration does not restore
that badge automatically.

The target receives a private metadata-only membership event containing only
community ID, status and version. All community content continues to use the
existing approved-member checks, so suspension immediately revokes access.
Direct authenticated membership mutation remains denied.

Migration: `supabase/migrations/202609210043_phase31_2_member_suspension.sql`  
Verification: `supabase/phase31_2_verify.sql`
