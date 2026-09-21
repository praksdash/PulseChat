# Phase 31.2 acceptance — ordinary-member suspension

## One objective

Allow an approved community owner/administrator to suspend or restore an
approved ordinary member without deleting the membership record.

## Why this is needed

Apartment-community administrators need a reversible way to remove access when
a resident leaves, violates community rules, or must be reviewed. Deleting the
row would erase useful lifecycle attribution; changing roles is outside this
micro-phase.

## Security boundary

- The actor is always derived from `auth.uid()`.
- Only an approved owner/admin in the same active community may list or change
  member access.
- Only `role = member` rows in `approved` or `suspended` state are exposed.
- Self, owner and administrator targets are protected.
- Mutations lock and version-check the membership row.
- Authenticated clients retain no direct membership `UPDATE`/`DELETE` access.
- Rate limits bound repeated suspension/restoration attempts.
- The target receives only community ID, status and version on a private user
  topic; no profile, unit, reason or moderator identity is broadcast.

## Product behavior

- Suspension immediately removes every capability guarded by approved
  community membership.
- The membership record and existing content remain durable.
- The existing verification lifecycle clears a verified-resident badge when
  access is suspended.
- Restoration returns approved-member access but does not silently restore the
  previous verification badge.
- Owners/admins use a dedicated **Member access** screen with destructive
  confirmation for suspension and an explicit restoration confirmation.

## Explicit exclusions

- no membership deletion;
- no owner/admin suspension or role changes;
- no moderator reason, note or evidence attachment;
- no automatic expiry;
- no append-only moderation history (Phase 31.3); and
- no spam scoring or automatic enforcement (Phase 31.4).

## Acceptance criteria

- [x] `list_community_member_access(...)` is admin-only and returns only
  approved/suspended ordinary members with a bounded minimal projection.
- [x] `set_community_member_suspension(...)` is non-self, role-protected,
  locked, version-checked and rate-limited.
- [x] A suspended user immediately fails approved-member authorization.
- [x] Restoration returns membership access while verification remains reset.
- [x] Direct authenticated membership mutations remain denied.
- [x] Private realtime reconciliation accepts the `suspended` status.
- [x] Focused PostgreSQL tests cover denial, suspension, access loss, stale
  versions, restoration, verification reset and private event shape.
- [x] TypeScript, lint, audit, Android export and web export pass.
- [ ] Owner applies the live migration and all verifier booleans return true.
- [ ] Owner completes the two-account Android test and approves Phase 31.2.

## Files

- Migration: `supabase/migrations/202609210043_phase31_2_member_suspension.sql`
- Verification: `supabase/phase31_2_verify.sql`
- Device instructions: `PHASE31_2_README.txt`

Stop before Phase 31.3 until the two owner-side acceptance items are complete.
