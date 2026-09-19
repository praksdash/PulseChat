PulseChat Phase 29.2 — community creation and profile
=====================================================

Outcome
-------
An authenticated user can create a bounded society community and becomes its
approved owner atomically. Approved members can list and open basic community
profiles. Anonymous access and direct authenticated table writes remain denied.

Local verification
------------------
Run:
  npm ci
  npm run qa:phase29-2

Live Supabase verification
--------------------------
1. Back up the project database using the existing recovery runbook.
2. Run in Supabase SQL Editor:
   supabase/migrations/202609190030_phase29_2_community_creation.sql
3. Run:
   supabase/phase29_2_verify.sql
4. Confirm the final row contains six true values.

Android verification
--------------------
1. Build/install the updated preview APK or run the development build.
2. Sign in and open Profile > Communities.
3. Create a community with a name, optional area/city and description.
4. Confirm the profile opens and shows Owner plus 1 approved member.
5. Close and reopen PulseChat, then confirm the community still appears.

Do not create membership rows or grants manually.

Approval required before Phase 29.3
-----------------------------------
I applied Phase 29.2, confirmed all six verification values are true, created
and reopened a community on Android, and approve Phase 29.3.

Recommended commit
------------------
feat(community): add secure creation and profile flow
