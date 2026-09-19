PulseChat Phase 28.3 — pilot interviews and success measures
============================================================

Outcome
-------
Phase 28.3 defines whom to interview, unbiased interview guides, consent and
anonymisation rules, the controlled-pilot shape, numeric success thresholds,
measurement privacy, and proceed/revise/stop rules. It records no fabricated
interview or pilot evidence and makes no application change.

Files
-----
- docs/PHASE28_3_PILOT_RESEARCH.md
- docs/ROADMAP.md
- PHASE28_3_README.txt

No src, migration, Edge Function, dependency, lockfile, Expo/EAS, Android,
Firebase, Supabase client, signing, secret, name or logo file changes.

Focused verification
--------------------
1. Confirm the plan includes the research questions, sample, recruitment
   screen, both interview guides, evidence rules, pilot shape, safety gates,
   product metrics, measurement privacy and decision rule.
2. Confirm source/configuration fingerprints are unchanged.
3. Run:
     npm run typecheck
     npm run lint
     npm run test:unit
     npm run secrets:check
     npm run release:audit:source
     npm run ops:audit:source

Existing owner-evidence warnings may remain warnings. Any failure must be fixed
before approval.

Approval required before Phase 28.4
-----------------------------------
I approve the Phase 28.3 discovery-interview plan, privacy rules, pilot shape,
success thresholds, and proceed/revise/stop decision rule.

Recommended commit
------------------
docs(strategy): define pilot evidence gates for Phase 28.3
