PulseChat Phase 31.2 — ordinary-member suspension

ONE OBJECTIVE
Approved owners/admins suspend or restore ordinary members without deleting
membership records. Owners, admins and self-targets remain protected.

INSTALL AND CHECK
1. npm ci
2. npm run qa:phase31-2

DEPLOY DATABASE
Apply after all earlier migrations:
  supabase/migrations/202609210043_phase31_2_member_suspension.sql

VERIFY DATABASE
Run:
  supabase/phase31_2_verify.sql
Every final value must be true.

DEVICE CHECK
- Use two approved accounts: one owner/admin and one ordinary member.
- Owner/admin opens Community profile > Member access.
- Suspend the ordinary member and confirm the destructive prompt.
- On the member phone, return to Communities; the community must disappear.
- Direct community links and community content must be denied.
- Owner/admin restores the member.
- The community must return on refresh/reopen.
- If the resident was verified before suspension, confirm the badge stays
  unverified until the administrator verifies the unit claim again.
- Confirm ordinary members cannot open Member access.

No Edge Function or new native dependency is required. The existing APK can
exercise the deployed database rules only after the Phase 31.2 JavaScript is
delivered through a fresh development/preview build.

GIT COMMIT MESSAGE
feat(communities): add reversible member suspension

Stop before Phase 31.3 until live verification and device testing pass.
