PulseChat Phase 30.5 — private community polls

ONE OBJECTIVE
Owners/admins create bounded single-choice polls; each approved member submits
one immutable vote and sees aggregate results without voter identities.

INSTALL AND CHECK
1. npm ci
2. npm run qa:phase30-5

DEPLOY DATABASE
Apply after all earlier migrations:
  supabase/migrations/202609200039_phase30_5_community_polls.sql

VERIFY DATABASE
Run:
  supabase/phase30_5_verify.sql
Every final value must be true.
The verifier uses an exact poll-list output allowlist; `created_by_user_id` is
administrator attribution and is not a voter identity.

DEVICE CHECK
- Owner/admin creates a poll with 2–6 unique options.
- Two approved residents each submit one vote.
- Results update and show aggregate counts, not voter identities.
- A member cannot change their recorded vote.
- An ordinary resident has no create form; a pending member cannot open polls.
- Close/reopen and confirm polls and votes remain durable.

No Edge Function deployment is required.

GIT COMMIT MESSAGE
feat(communities): add private community polls

Stop before Phase 30.6 until live verification and device testing pass.
