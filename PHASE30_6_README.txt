PulseChat Phase 30.6 — private community events

ONE OBJECTIVE
Owners/admins publish bounded scheduled activities; approved members read them
in chronological order without exposing contact information.

INSTALL AND CHECK
1. npm ci
2. npm run qa:phase30-6

DEPLOY DATABASE
Apply after all earlier migrations:
  supabase/migrations/202609200040_phase30_6_community_events.sql

VERIFY DATABASE
Run:
  supabase/phase30_6_verify.sql
Every final value must be true.

DEVICE CHECK
- Owner/admin publishes tomorrow's event using local phone date/time.
- Approved resident sees the correct schedule and location.
- Ordinary member has no publish form; pending member cannot open events.
- A second approved phone refreshes after publication.
- Close/reopen and confirm the event remains durable.

No Edge Function deployment is required.

GIT COMMIT MESSAGE
feat(communities): add scheduled community events

Stop before Phase 30.7 until live verification and device testing pass.
