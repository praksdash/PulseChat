PulseChat Phase 29.4 — administrator membership approval
========================================================

Outcome
-------
An approved community owner/administrator can privately review pending claims
and approve or reject them. Approval grants normal member access only.
Rejection grants no access and stores no private reason. Version checks prevent
stale or double decisions.

Local verification
------------------
Run:
  npm ci
  npm run qa:phase29-4

Live Supabase verification
--------------------------
1. Back up the project database using the existing recovery runbook.
2. Run in Supabase SQL Editor:
   supabase/migrations/202609190032_phase29_4_membership_approval.sql
3. Run:
   supabase/phase29_4_verify.sql
4. Confirm the final row contains six true values.

Android verification with two accounts
--------------------------------------
1. Install/run the new build on two Android accounts.
2. Account B submits a join request as tested in Phase 29.3.
3. Account A opens its community and taps Review membership requests.
4. Confirm Account A sees display name, username (when present), building,
   unit and optional relationship—but no phone or login email.
5. Approve Account B and confirm the request disappears.
6. Account B refreshes Communities and confirms the community now opens.
7. Confirm Account B is Member, not Administrator or Owner.
8. Submit/reapply a request from another account, reject it, and confirm that
   account sees Request not approved and cannot open the community.

Do not update membership rows manually and do not add rejection notes.

Approval required before Phase 29.5
-----------------------------------
I applied Phase 29.4, confirmed all six verification values are true, tested
approval and rejection using separate Android accounts, confirmed member-only
access, and approve Phase 29.5.

Recommended commit
------------------
feat(community): add administrator membership approval
