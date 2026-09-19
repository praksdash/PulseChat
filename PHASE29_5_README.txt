PulseChat Phase 29.5 — verified resident/unit identity

Objective
---------
An approved community owner/administrator can verify another approved
resident's submitted building and unit claim after checking society records
offline. The resident sees only their own community-confirmed status.

Local verification
------------------
1. Extract this patch over the Phase 29.4 project.
2. Run: npm ci
3. Run: npm run qa:phase29-5

Live Supabase verification
--------------------------
1. Apply in SQL Editor:
   supabase/migrations/202609190033_phase29_5_resident_verification.sql
2. Then run:
   supabase/phase29_5_verify.sql
3. Confirm all six returned values are true.

No Edge Function deployment is required for Phase 29.5.

Android verification with two accounts
--------------------------------------
1. Account A must be an owner/admin. Account B must be an approved member with
   a building/unit claim from the Phase 29.3 join flow.
2. Account A opens the community and taps Review resident verification.
3. Confirm Account A sees B's name, building, unit and relationship, but no
   phone number, login email, ID document, private note or full address.
4. Account A verifies B after an offline society-record check.
5. Account B opens the community and confirms Community-verified resident is
   visible with the claimed building/unit.
6. Account A removes verification; confirm B's approved membership remains and
   B's badge changes to Unit identity not verified.
7. If Account A also has a submitted claim, confirm its own row has no verify
   button and says another administrator must verify it.
8. Restart both apps and confirm durable state restores without clearing data.

Approval required before Phase 30.1
-----------------------------------
I applied Phase 29.5, confirmed all six verification values are true, tested
verify/remove/self-blocking with two Android accounts, confirmed no contact or
document exposure, and approve Phase 30.1.

Suggested commit
----------------
feat(community): add resident unit verification
