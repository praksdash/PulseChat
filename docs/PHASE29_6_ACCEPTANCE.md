# PulseChat Phase 29.6 — first-contact message requests

Status: **SOURCE COMPLETE — LIVE SUPABASE AND TWO-ACCOUNT DEVICE VERIFICATION REQUIRED**

## One small objective

Protect users from unsolicited full direct-chat access while still allowing a
new person to explain who they are through at most five short introductions.

## Acceptance criteria

- [x] established direct conversations remain accepted and unchanged;
- [x] a newly created direct conversation starts as pending;
- [x] only its requester can send before acceptance;
- [x] introductions are plain text, at most 200 characters, with no replies;
- [x] the database serializes and caps introductions at five;
- [x] only the recipient can Accept, Decline, or Block;
- [x] decisions are locked, version checked, attributed and rate limited;
- [x] Accept unlocks normal messages, media, actions, presence, typing and calls;
- [x] Decline closes the request without creating a global user block;
- [x] Block closes the request and creates the existing directional block;
- [x] direct table access is revoked and realtime decisions are metadata-only;
- [x] TypeScript, lint, focused PostgreSQL tests and source audit pass;
- [ ] apply the migration and run `supabase/phase29_6_verify.sql` live;
- [ ] verify the lifecycle with two Android accounts;
- [ ] approve Phase 29.6 before Phase 30.1.

## Exact files changed

- `supabase/migrations/202609190034_phase29_6_direct_message_requests.sql`
- `supabase/phase29_6_verify.sql`
- `src/services/direct-message-request-service.ts`
- `src/services/direct-message-request-events.ts`
- `src/services/inbox-realtime-service.ts`
- `src/services/offline-cache-service.ts`
- `src/types/direct-message-request.ts`
- `src/types/database.ts`
- `src/components/ui/message-actions-modal.tsx`
- `src/app/(app)/chat/[conversationId].tsx`
- `tests/helpers/direct-message-request-database.mjs`
- `tests/phase29-6-direct-message-requests.test.mjs`
- `scripts/phase29-6-direct-message-request-audit.mjs`
- `scripts/phase24-expo-export.mjs`
- `package.json`
- `docs/PHASE29_6_ACCEPTANCE.md`
- `PHASE29_6_README.txt`

## Deferred

Request inbox filters, request deletion, moderation dashboards, document
sharing, suspension and spam controls remain separate later objectives.
