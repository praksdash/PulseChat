PulseChat Phase 28.1 — first-launch segment decision
====================================================

Outcome
-------
PulseChat 1.0.1 (25) remains the technical baseline. Phase 28.1 selects
apartment and housing societies as the first-launch segment and defines the
primary problem: official notices, resident requests and community decisions
need one organised, reliable place that does not expose every member's phone
number.

This is a documentation decision. It does not claim that community spaces,
member approval, phone-visibility enforcement, Indian-language assistance or
AI summaries already exist.

Files
-----
- docs/PHASE28_1_POSITIONING.md
- docs/ROADMAP.md
- PHASE28_1_README.txt

No src, migration, Edge Function, dependency, lockfile, Expo/EAS, Android,
Firebase, Supabase client, signing, secret, name or logo file changes.

Focused verification
--------------------
1. Confirm the decision document contains the target, single problem, segment
   comparison, current feature map, gaps, scope boundaries and approval gate.
2. Compare source/configuration fingerprints captured before and after this
   phase; they must be identical.
3. Run:
     npm run typecheck
     npm run lint
     npm run release:audit:source
     npm run ops:audit:source

Existing owner-evidence warnings may remain warnings. Any failure must be fixed
before approval.

Approval required before Phase 28.2
-----------------------------------
I approve apartment and housing societies as PulseChat's first-launch segment,
focused on keeping official notices, resident requests, and community decisions
organised while ordinary members' phone numbers remain private.

Recommended commit
------------------
docs(strategy): select housing societies for Phase 28.1

