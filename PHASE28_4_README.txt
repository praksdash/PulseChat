PulseChat Phase 28.4 — prioritised community feature gaps
==========================================================

Outcome
-------
Phase 28.4 converts the approved apartment-society strategy into one
dependency-aware build priority. Secure membership comes first, followed by
notices and requests, community decisions, documents/moderation, and only then
evidence-led language and AI work.

No interview findings are invented. Because Phase 28.3 interview evidence is
not present in the repository, later optional priorities remain provisional.

Files
-----
- docs/PHASE28_4_FEATURE_GAP_PRIORITY.md
- docs/ROADMAP.md
- PHASE28_4_README.txt

No src, migration, Edge Function, dependency, lockfile, Expo/EAS, Android,
Firebase, Supabase client, signing, secret, name or logo file changes.

Focused verification
--------------------
1. Confirm the document includes cross-cutting privacy requirements, existing
   capability reuse, priorities 0–5, exact owning micro-phases, evidence gates,
   corrected phase numbering, exclusions and approval gate.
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

Approval required before Phase 29.1
-----------------------------------
I approve the provisional Phase 28.4 community feature priority, its privacy
and evidence gates, and Phase 29.1 as the next micro-phase. I understand that
interview and pilot evidence may change later optional priorities.

Recommended commit
------------------
docs(strategy): prioritise community MVP gaps for Phase 28.4
