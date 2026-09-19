# PulseChat Phase 28.4 — prioritised community feature gaps

Date: 2026-09-19 UTC  
Status: **PROVISIONAL PRIORITY COMPLETE — OWNER APPROVAL REQUIRED BEFORE PHASE 29.1**

## One small objective

Turn the approved apartment-society positioning, users, workflow, and pilot
measures into one dependency-aware feature priority for the community MVP.

This phase decides build order only. It does not implement community features,
claim research findings, or change application code, database objects, Edge
Functions, dependencies, permissions, Firebase, Supabase, EAS, Android
identity, branding, or release assets.

## Evidence status

The priority uses:

- the current PulseChat 1.0.1 (25) source capabilities;
- the approved Phase 28.1 positioning and primary problem;
- the Phase 28.2 resident, administrator, privacy, and workflow decisions; and
- the Phase 28.3 research and success-measure contract.

No completed Phase 28.3 interview evidence is present in the repository. The
priority is therefore **provisional product judgment**, not validated market
evidence. Interview findings may change ordering, wording, or scope, but must
not weaken the privacy and community-isolation requirements.

## Prioritisation rules

A gap ranks earlier when it:

1. is required to prevent unauthorised community access or contact-data
   exposure;
2. enables a dependency needed by several later features;
3. directly solves official-notice or resident-request organisation;
4. is required to measure a Phase 28.3 safety or product-value target;
5. reuses the stable messaging, notification, search, moderation, and
   observability foundations; and
6. can be shipped and tested as one independent micro-phase.

Novelty, artificial intelligence, and marketing appeal do not outrank access
control, membership trust, notices, or request resolution.

## Non-negotiable cross-cutting requirements

These requirements apply to every community micro-phase rather than becoming
optional backlog items:

- ordinary members and community administrators cannot see another member's
  login email or phone number by default;
- every community read, write, and administrative action is scoped by
  server-enforced membership and role checks;
- no client-supplied user ID can replace the authenticated actor;
- membership and moderation decisions record actor and timestamp;
- push notifications and search results must recheck current membership;
- analytics and diagnostics contain metadata only, never message/request/
  document content or raw authentication data;
- accessibility, offline/error handling, rate limits, bounded pagination, and
  account-change cleanup remain release requirements; and
- no government ID is collected for the first pilot.

Failure of any requirement blocks the owning micro-phase.

## Existing foundation to reuse

| Existing PulseChat capability | Community reuse |
| --- | --- |
| Authenticated accounts, profiles, usernames, avatars | Member identity without publishing phone numbers |
| Direct and group messaging | General discussion and private follow-up foundation |
| Realtime, push, unread/read state, offline outbox | Timely notices and resilient communication |
| Search and message history | Retrieval foundation for community information |
| Blocking, reporting, rate limits, privacy settings | Abuse-prevention foundation |
| Calls | Optional resident-to-resident or admin follow-up; not a community MVP blocker |
| Diagnostics, retention, release and Play audits | Operational and release foundation |

Existing groups are not treated as communities. They do not provide society-
scoped membership states, administrator authority, verified units, official
notices, private request tracking, or community isolation.

## Prioritised feature-gap list

### Priority 0 — secure membership foundation

These gaps must be completed before any official community communication is
enabled.

| Order | Gap | Why it comes here | Planned owner |
| ---: | --- | --- | --- |
| 1 | Community data model and RLS | Establishes the isolation boundary used by every later feature | Phase 29.1 |
| 2 | Community creation and profile | Creates the controlled society container and initial administrator | Phase 29.2 |
| 3 | Membership requests | Prevents open/self-approved entry and captures minimum unit claims | Phase 29.3 |
| 4 | Administrator approval and rejection | Makes membership decisions explicit, attributable, and community-scoped | Phase 29.4 |
| 5 | Verified resident/unit identity | Lets approved members distinguish genuine community participants without contact exposure | Phase 29.5 |

### Priority 1 — core organised communication

These gaps directly solve the approved primary problem and define the smallest
useful community workflow.

| Order | Gap | Why it comes here | Planned owner |
| ---: | --- | --- | --- |
| 6 | Official announcement space | Separates authoritative information from general chat | Phase 30.1 |
| 7 | Pinned important notices | Keeps current critical information easy to recover | Phase 30.2 |
| 8 | Structured complaints and requests | Replaces scattered calls and private messages with an owned record | Phase 30.3 |
| 9 | Request status tracking | Makes acknowledgement, progress, and resolution visible to the resident | Phase 30.4 |

The product is not ready for a real community pilot after Priority 1 alone;
documents and moderation safeguards below remain required.

### Priority 2 — community decisions and urgent coordination

| Order | Gap | Why it follows the core workflow | Planned owner |
| ---: | --- | --- | --- |
| 10 | Polls | Provides a structured, auditable way to gather community opinion | Phase 30.5 |
| 11 | Events | Keeps dates and participation separate from chat history | Phase 30.6 |
| 12 | Emergency alerts | Adds an urgent, permissioned communication path with anti-abuse limits | Phase 30.7 |

Emergency alerts come after secure membership and announcement permissions;
shipping them earlier would amplify impersonation, spam, and alert-fatigue
risk.

### Priority 3 — documents and administrative safety

| Order | Gap | Why it is required before pilot expansion | Planned owner |
| ---: | --- | --- | --- |
| 13 | Private PDF/document sharing | Supports circulars, meeting records, and notices using bounded private storage | Phase 31.1 |
| 14 | Member suspension | Gives administrators a reversible response to abuse without deleting evidence | Phase 31.2 |
| 15 | Moderation history | Makes sensitive admin actions attributable and reviewable | Phase 31.3 |
| 16 | Administrator spam controls | Protects notices, requests, invitations, polls, and alerts from misuse | Phase 31.4 |

Completion of Phase 31.4 creates the first **community MVP candidate**, not an
automatic public release. It must pass the Phase 28.3 safety gates and a
controlled pilot checkpoint before optional expansion.

### Priority 4 — evidence-led Indian-language expansion

| Order | Gap | Entry condition | Planned owner |
| ---: | --- | --- | --- |
| 17 | Localisation foundation | Phase 31 community MVP remains stable and interviews/pilot confirm language need | Phase 32.1 |
| 18 | Hindi interface | The selected pilot has a material Hindi preference | Phase 32.2 |
| 19 | Odia interface | The selected pilot has a material Odia preference | Phase 32.3 |
| 20 | Message translation | Consent, provider privacy, cost, accuracy disclosure, and abuse controls are approved | Phase 32.4 |

Unicode messaging already permits users to type Indian languages. Interface
localisation and translation are distinct features and must not be claimed
until implemented and tested.

### Priority 5 — evidence-led voice and AI assistance

| Order | Gap | Entry condition | Planned owner |
| ---: | --- | --- | --- |
| 21 | Voice notes | Pilot evidence shows text is insufficient and private-storage limits are defined | Phase 33.1 |
| 22 | Voice transcription | Consent, supported languages, retention, provider boundary, and accuracy UX are approved | Phase 33.2 |
| 23 | Group summaries | Source scope, permissions, consent, cost, retention, and hallucination controls are approved | Phase 33.3 |
| 24 | Decisions, dates, and assigned-action extraction | Summary quality is proven and every extraction links back to source messages | Phase 33.4 |

AI features must never become a prerequisite for reading original notices or
messages. Generated output must be labelled, permission-scoped, correctable,
and linked to source material.

## Phase numbering after the calling baseline

Phase 27 is already the completed calling programme. To prevent the earlier
community concept from colliding with that shipped work, the community roadmap
is numbered as follows:

| Phase | Micro-phases | Objective |
| --- | ---: | --- |
| Phase 28 | 28.1–28.4 | Positioning, users/workflow, research measures, and gap priority |
| Phase 29 | 29.1–29.5 | Community foundation and verified membership |
| Phase 30 | 30.1–30.7 | Organised notices, requests, polls, events, and alerts |
| Phase 31 | 31.1–31.4 | Documents, suspension, moderation history, and spam controls |
| Phase 32 | 32.1–32.4 | Localisation, Hindi, Odia, and translation after evidence gate |
| Phase 33 | 33.1–33.4 | Voice notes, transcription, and AI assistance after evidence gate |
| Phase 34 | 34.1–34.3 | Complete workflow QA, society pilot expansion, fixes, and Play beta |

This preserves the originally discussed 31 community micro-phases while
keeping Phase 27's completed call implementation intact.

## Build and evidence gates

1. Each future micro-phase has one objective, focused tests, its relevant
   security/accessibility/release audit, and an owner approval stop.
2. Phase 29.1 must begin with the database/RLS boundary; screens cannot precede
   enforceable access control.
3. A limited controlled-pilot checkpoint follows Phase 31.4. Phase 32 and
   Phase 33 require evidence from Phase 28.3 interviews and that checkpoint.
4. Phase 34 performs the complete workflow QA and wider 1–3 society Play beta;
   it does not retroactively excuse missing security or pilot evidence.
5. A failed safety gate stops expansion even when engagement targets pass.

## Explicitly deferred or rejected

The community MVP does not include visitor gates, maintenance billing,
payments, accounting, facility booking, classifieds, domestic-help tracking,
vehicle tracking, advertisements, reels, public feeds, group calls, or
government-ID collection.

These features may be reconsidered only from real evidence. They are not
allowed to enter a micro-phase as an unrelated addition.

PulseChat's name, logo, package name, Firebase project, Supabase project, and
existing authentication model remain unchanged.

## Exact files changed

- `docs/PHASE28_4_FEATURE_GAP_PRIORITY.md` — dependency-aware priority,
  community phase numbering, evidence gates, and exclusions.
- `docs/ROADMAP.md` — closes the strategy sequence and sets Phase 29.1 as the
  next implementation gate after approval.
- `PHASE28_4_README.txt` — concise handoff, verification, and commit message.

No application source or configuration file is allowed to change in this
phase.

## Acceptance criteria

- [x] current reusable PulseChat capabilities are distinguished from missing
  community features;
- [x] non-negotiable privacy, isolation, attribution, and data-minimisation
  rules are explicit;
- [x] every gap has one priority order and one future owning micro-phase;
- [x] secure community membership precedes community communication;
- [x] notices and resident requests precede optional language and AI work;
- [x] moderation and document controls are required before pilot expansion;
- [x] Phase 27 calling and the community roadmap no longer share phase numbers;
- [x] language and AI features require evidence rather than assumption;
- [x] out-of-scope property-management and content-feed features remain
  excluded;
- [x] missing interview evidence is disclosed and no result is fabricated;
- [x] application source and configuration remain unchanged;
- [x] focused documentation checks and existing source audits pass; and
- [ ] the owner approves this priority before Phase 29.1 starts.

## Owner approval gate

Approve this exact statement to begin the first implementation micro-phase:

> I approve the provisional Phase 28.4 community feature priority, its privacy
> and evidence gates, and Phase 29.1 as the next micro-phase. I understand that
> interview and pilot evidence may change later optional priorities.

