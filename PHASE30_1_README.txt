PulseChat Phase 30.1 — community announcements

ONE OBJECTIVE
Approved community members read an organised announcement feed; only approved
owners/administrators publish bounded immutable plain-text announcements.

INSTALL AND CHECK
1. npm ci
2. npm run qa:phase30-1

DEPLOY DATABASE
Apply in order after all prior migrations:
  supabase/migrations/202609200035_phase30_1_community_announcements.sql

VERIFY DATABASE
Run:
  supabase/phase30_1_verify.sql
Every final result must be true.

DEVICE CHECK
- Owner/admin: Community profile > Open announcements > publish.
- Approved member: open the same feed and confirm the update appears.
- Ordinary member has no publish form.
- Pending/non-member access is denied.
- Pull-to-refresh and Load older announcements work.

No Edge Function deployment is required. Do not proceed to Phase 30.2 until
these checks pass and the owner approves Phase 30.1.
