PulseChat Phase 30.7 — private community emergency alerts

ONE OBJECTIVE
Owners/admins publish immutable 24-hour in-app emergency instructions;
approved members read the active alert feed.

INSTALL AND CHECK
1. npm ci
2. npm run qa:phase30-7

DEPLOY DATABASE
Apply after all earlier migrations:
  supabase/migrations/202609210041_phase30_7_community_emergency_alerts.sql

VERIFY DATABASE
Run:
  supabase/phase30_7_verify.sql
Every final value must be true.

DEVICE CHECK
- Owner/admin reviews the confirmation and publishes an alert.
- Approved resident sees title, instructions and 24-hour expiry.
- Ordinary member has no publish form; pending member cannot open alerts.
- A second approved phone refreshes after publication.
- Confirm the UI says in-app only and not an emergency-services replacement.

No Edge Function deployment is required.

GIT COMMIT MESSAGE
feat(communities): add expiring emergency alerts

Stop before Phase 31.1 until live verification and device testing pass.
