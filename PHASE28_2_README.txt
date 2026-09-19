PulseChat Phase 28.2 — target users and pilot workflow
======================================================

Outcome
-------
Phase 28.2 defines the first apartment-society resident, the community
administrator, their privacy and permission boundary, and one end-to-end pilot
workflow. It preserves the approved Phase 28.1 positioning and does not change
or claim implementation of application features.

Files
-----
- docs/PHASE28_2_USERS_AND_WORKFLOW.md
- docs/ROADMAP.md
- PHASE28_2_README.txt

No src, migration, Edge Function, dependency, lockfile, Expo/EAS, Android,
Firebase, Supabase client, signing, secret, name or logo file changes.

Focused verification
--------------------
1. Confirm the decision document contains both target users, their jobs and
   responsibilities, the privacy boundary, role capability table, pilot
   workflow, product rules, non-goals and approval gate.
2. Confirm source/configuration fingerprints are unchanged.
3. Run:
     npm run typecheck
     npm run lint
     npm run release:audit:source
     npm run ops:audit:source

Existing owner-evidence warnings may remain warnings. Any failure must be fixed
before approval.

Approval required before Phase 28.3
-----------------------------------
I approve the Phase 28.2 resident, administrator, privacy boundary, and
first-pilot workflow as the basis for PulseChat's apartment-society product.

Recommended commit
------------------
docs(strategy): define society users and workflow for Phase 28.2
