PulseChat Phase 30.3 — private complaints and service requests

ONE OBJECTIVE
Approved residents submit structured complaints/service requests privately;
the submitter sees their own items and approved owners/admins see the inbox.

INSTALL AND CHECK
1. npm ci
2. npm run qa:phase30-3

DEPLOY DATABASE
Apply after all earlier migrations:
  supabase/migrations/202609200037_phase30_3_community_service_requests.sql

VERIFY DATABASE
Run:
  supabase/phase30_3_verify.sql
Every final value must be true.

DEVICE CHECK
- Approved resident submits a Complaint and a Service request.
- That resident sees both with Submitted state.
- Another ordinary resident sees only their own submissions.
- Owner/admin sees the whole community inbox.
- Pending member remains denied.
- Close/reopen both apps and confirm durable state remains.

No Edge Function deployment is required.

GIT COMMIT MESSAGE
feat(communities): add private complaints and requests

Stop before Phase 30.4 until live verification and device testing pass.
