PulseChat Phase 29.1 — community database and RLS foundation
================================================================

Outcome
-------
Phase 29.1 adds the server-authoritative community and membership-state model,
bounded lifecycle validation, indexes, RLS, and least-privilege grants.

Authenticated users can read a community only after approval and can query
only their own direct membership row. Anonymous reads and all direct
authenticated writes are denied. Later phases must introduce narrow
auth-bound RPCs one workflow at a time.

Timestamp defaults are safe in both UTC and non-UTC PostgreSQL sessions. The
migration can be rerun safely to repair defaults from the earlier draft.

Files
-----
- supabase/migrations/202609190029_phase29_1_community_foundation.sql
- supabase/phase29_1_verify.sql
- tests/helpers/community-database.mjs
- tests/phase29-1-community-foundation.test.mjs
- scripts/phase29-1-community-schema-audit.mjs
- docs/PHASE29_1_ACCEPTANCE.md
- docs/DATABASE.md
- docs/ROADMAP.md
- PHASE29_1_README.txt
- package.json

Local verification
------------------
Run:
  npm ci
  npm run qa:phase29-1

Live Supabase verification
--------------------------
1. Back up the project database according to the existing recovery runbook.
2. Run in Supabase SQL Editor:
   supabase/migrations/202609190029_phase29_1_community_foundation.sql
3. Then run:
   supabase/phase29_1_verify.sql
4. Confirm the final row contains six true values.

Do not run a database reset and do not manually grant table writes.

Approval required before Phase 29.2
-----------------------------------
I applied the Phase 29.1 migration, ran phase29_1_verify.sql, confirmed all six
values are true, and approve Phase 29.2.

Recommended commit
------------------
feat(community): add Phase 29.1 schema and RLS foundation
