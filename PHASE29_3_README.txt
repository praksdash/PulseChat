PulseChat Phase 29.3 — controlled membership requests
======================================================

Outcome
-------
Approved owners/administrators can generate a one-time-view community join
code. A resident can submit a pending request with building/block and unit
labels, then see their own status. The resident cannot self-approve or open
the private community profile.

Local verification
------------------
Run:
  npm ci
  npm run qa:phase29-3

Live Supabase verification
--------------------------
1. Back up the project database using the existing recovery runbook.
2. Run in Supabase SQL Editor:
   supabase/migrations/202609190031_phase29_3_membership_requests.sql
3. Run:
   supabase/phase29_3_verify.sql
4. Confirm the final row contains six true values.

Android verification with two accounts
--------------------------------------
1. Build/install the updated preview APK or run the development build.
2. Account A: Profile > Communities > open its community.
3. Generate a join code, record it, and leave this screen.
4. Account B: Communities > Join with code.
5. Enter the code, building/block, unit, and optional relationship.
6. Confirm Account B sees “Awaiting administrator review”.
7. Confirm Account B cannot open the community profile.
8. Account A: replace the join code.
9. Confirm the old code produces the same invalid/replaced message as any
   unknown code and the new code can submit a request.

Do not insert memberships, claims, or codes manually. Phase 29.3 does not
contain approval controls.

Approval required before Phase 29.4
-----------------------------------
I applied Phase 29.3, confirmed all six verification values are true, tested
the two-account pending workflow, confirmed no self-approval/profile access,
and approve Phase 29.4.

Recommended commit
------------------
feat(community): add controlled membership requests
