PulseChat Phase 30.4 — complaint and request status tracking

ONE OBJECTIVE
Approved owners/admins advance a private request through Submitted,
Acknowledged, In progress and Resolved; its resident sees the current state.

INSTALL AND CHECK
1. npm ci
2. npm run qa:phase30-4

DEPLOY DATABASE
Apply after all earlier migrations:
  supabase/migrations/202609200038_phase30_4_community_request_status.sql

VERIFY DATABASE
Run:
  supabase/phase30_4_verify.sql
Every final value must be true.

DEVICE CHECK
- Resident submits an item and sees Submitted.
- Owner/admin advances it to Acknowledged, In progress and Resolved.
- Resident receives each state after refresh/realtime.
- Ordinary resident has no controls and cannot see another resident's item.
- Two stale admin actions cannot overwrite each other.
- Close/reopen and confirm Resolved remains durable.

No Edge Function deployment is required.

GIT COMMIT MESSAGE
feat(communities): add request status tracking

Stop before Phase 30.5 until live verification and device testing pass.
