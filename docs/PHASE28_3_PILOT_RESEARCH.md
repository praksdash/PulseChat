# PulseChat Phase 28.3 — pilot interviews and success measures

Date: 2026-09-19 UTC  
Status: **PLAN COMPLETE — OWNER APPROVAL REQUIRED BEFORE PHASE 28.4**

## One small objective

Define a small, ethical discovery-interview plan and measurable success gates
for PulseChat's first apartment-society pilot.

This phase creates the research and measurement contract only. It does not
claim that interviews, a pilot, analytics events, community features, or
physical-device tests have occurred. It does not change application code,
database objects, dependencies, permissions, Firebase, Supabase, EAS, Android
identity, branding, or release assets.

## Approved starting point

Phase 28.1 selected apartment and housing societies as the first-launch
segment. Phase 28.2 defined one resident, one community administrator, the
phone-privacy boundary, and the intended pilot workflow.

Research must test this primary problem rather than merely ask whether people
like a new messaging application:

> **Housing-society residents and committees lack one private, reliable place
> where official notices, resident requests, and community decisions remain
> organised without exposing every member's phone number.**

## Questions the research must answer

1. Do residents actually miss or struggle to recover important society
   information in their current communication channels?
2. Do administrators spend meaningful time repeating notices, verifying
   residents, and manually following up requests?
3. Is phone-number privacy important enough to affect joining or participation?
4. Which identity information is genuinely required to approve a resident?
5. Can residents and administrators understand the proposed separation between
   official notices, discussion, and private requests?
6. What would prevent a real society from running a four-week pilot?

## Discovery interview sample

Complete **at least 10 interviews** before locking the Phase 28.4 feature-gap
priority:

| Participant | Minimum | Required variation |
| --- | ---: | --- |
| Society administrators or committee members | 4 | At least two societies; include people who currently publish notices or handle requests |
| Residents | 6 | Include owners and tenants, different age/technical-comfort levels, and at least two people who prefer Hindi or Odia over English |

At least half of the participants should not be close family members or close
friends. Family and friends can test usability, but relying only on them would
create strong courtesy and familiarity bias.

Interviews should last 20–30 minutes and may be conducted in English, Hindi,
or Odia. Participants must be adults. The first discovery round must not
involve children or collect information about individual minors.

## Recruitment screen

Before scheduling, confirm only the following:

- the participant lives in or helps administer an apartment/housing society;
- the participant currently receives or manages society communication;
- resident or administrator role;
- preferred interview language; and
- consent to take anonymised notes.

Do not request a government ID, maintenance bill, login password, exact phone
number for research analysis, or screenshots containing unrelated residents'
personal information.

## Interview method

1. Explain that PulseChat is being researched and that several community
   features do not yet exist.
2. Ask permission before taking notes or recording. Do not record when consent
   is absent.
3. Ask about the participant's most recent real experience before showing the
   proposed workflow.
4. Avoid leading questions such as “Wouldn't private phone numbers be better?”
5. Ask for concrete examples, frequency, workarounds, consequences, and current
   alternatives.
6. Show the Phase 28.2 workflow only after the current behaviour is understood.
7. Record findings with participant codes such as `A01` and `R01`, not names,
   emails, phone numbers, unit numbers, or message contents.
8. Separate direct participant statements from the researcher's inference.

## Administrator interview guide

Ask these questions in natural conversation:

1. Tell me about the last important notice you sent. Where did you send it, and
   what happened afterward?
2. How do you know whether residents saw or understood an official notice?
3. Tell me about the last complaint or request that was difficult to track.
4. How many channels do residents currently use to contact the committee?
5. How do you confirm that a person genuinely belongs to the society?
6. What minimum information do you need for that confirmation?
7. Which resident information should other residents never see?
8. Who should be allowed to publish official notices or approve members?
9. What mistakes or misuse would make you stop using a community application?
10. What would need to be true for you to run a four-week pilot?

## Resident interview guide

Ask these questions in natural conversation:

1. Tell me about the last society notice you needed to find again.
2. Have you missed an important update? What happened?
3. Tell me about the last complaint or request you raised with the society.
4. How did you learn its status or resolution?
5. What do you like and dislike about the current society chat group?
6. How do you feel about all group members seeing your phone number?
7. Which identity details would you share to prove that you belong to the
   society, and which would you refuse to share?
8. Would you prefer official notices, discussions, and private requests to be
   separate? Why?
9. Which language would make the application easiest to use?
10. What would make you join, continue using, mute, or uninstall this product?

Do not count a polite statement such as “Yes, I would use it” as validation
unless it is supported by a specific past problem or later pilot behaviour.

## Research evidence record

For each interview, record:

| Field | Rule |
| --- | --- |
| Participant code | `A01` for administrator or `R01` for resident |
| Date and language | No contact details |
| Role and broad context | Do not record exact unit/address |
| Recent problem example | Paraphrase; remove names and message content |
| Current workaround | Channels and process, not private conversations |
| Frequency/severity | Participant estimate, clearly labelled |
| Privacy concern | Minimum necessary summary |
| Workflow reaction | Confusing, useful, unnecessary, or missing step |
| Evidence classification | Direct observation, participant statement, or researcher inference |

The research summary may contain aggregated counts and short anonymised
paraphrases. It must not be committed with recordings, contact lists, message
screenshots, access credentials, or personal identifiers.

## Pilot shape to measure later

The first controlled pilot should be small enough to support closely:

- one real apartment or housing society;
- at least two authorised administrators to avoid single-admin lockout;
- a target of at least 20 activated adult residents;
- four continuous weeks after member onboarding; and
- one defined support contact and incident path.

An **activated resident** is an approved member who has opened the community
home and viewed at least one official notice. Installation or account creation
alone is not activation.

These are measurement targets, not evidence that the pilot has happened.

## Success measures

### Safety gates — every gate is mandatory

| Measure | Success threshold |
| --- | --- |
| Phone/login-contact privacy | Zero exposure of another member's phone number or login email through community UI, API, notifications, exports, or logs |
| Community isolation | Zero cross-community data reads or administrative actions in security tests and pilot reports |
| Administrator attribution | Every membership decision and official administrative action records the acting user and timestamp |
| Serious incidents | Zero unresolved severity-1 or severity-2 privacy, security, data-loss, or lockout defects at pilot completion |
| Consent and deletion | Research notes follow the data-minimisation rules and participants can request removal of their interview record |

Any failed safety gate blocks expansion regardless of engagement numbers.

### Product-value measures

| Measure | Definition | Four-week target |
| --- | --- | ---: |
| Resident activation | Approved residents who open the community and view an official notice / approved residents invited to activate | At least 70% |
| Sustained resident use | Activated residents who perform a useful community action in at least 3 of 4 pilot weeks / activated residents | At least 60% |
| Notice reach | Approved residents who view an official notice within 48 hours / approved residents eligible when it was published | At least 75% median across notices |
| Request acknowledgement | Resident requests acknowledged by an administrator within 24 hours / submitted valid requests | At least 70% |
| Findability outcome | Surveyed residents agreeing that important society information is easier to find than before | At least 70%, with at least 10 responses |
| Administrator value | Pilot administrators reporting reduced repeated follow-up and choosing to continue for another month | Both administrators |

A **useful community action** is viewing an official notice, submitting or
checking a request, participating in a community decision, or completing an
administrator task. Opening the application without an action does not count.

## Measurement privacy

Later instrumentation may record opaque user/community identifiers, event
type, status, and timestamps needed for the measures above. It must not copy
message bodies, request descriptions, document contents, phone numbers, login
emails, access tokens, or raw diagnostic traces into analytics.

Metric queries and dashboards must remain access-controlled and follow the
bounded-retention approach already established by Phase 26.

## Decision rule after the pilot

- **Proceed:** all safety gates pass and at least five of the six product-value
  measures meet their targets.
- **Revise and repeat:** all safety gates pass, but only three or four product-
  value measures meet their targets. Fix the demonstrated workflow problems
  before expanding.
- **Stop expansion:** any safety gate fails, or fewer than three product-value
  measures meet their targets. Resolve the cause and revalidate the problem
  before adding more community features or societies.

Do not change a threshold after seeing results merely to declare success. Any
pre-pilot threshold change must be documented with a reason and approved
before participant onboarding.

## Exact files changed

- `docs/PHASE28_3_PILOT_RESEARCH.md` — interview sample, guides, evidence rules,
  pilot shape, success measures, privacy constraints, and decision rule.
- `docs/ROADMAP.md` — records Phase 28.2 approval and makes Phase 28.3 the
  current decision gate.
- `PHASE28_3_README.txt` — concise handoff, verification, and commit message.

No application source or configuration file is allowed to change in this
phase.

## Acceptance criteria

- [x] the approved positioning, users, privacy boundary, and workflow remain
  unchanged;
- [x] research questions are tied to the primary housing-society problem;
- [x] the minimum interview sample covers administrators, residents, societies,
  languages, ownership types, ages, and technical-comfort levels;
- [x] administrator and resident interview guides focus on real past behaviour;
- [x] consent, anonymisation, and prohibited-data rules are explicit;
- [x] the controlled pilot population and duration are defined;
- [x] every metric has a definition and numeric threshold;
- [x] privacy/security gates can block expansion;
- [x] proceed, revise, and stop rules are defined before evidence is collected;
- [x] no interview or pilot result is fabricated;
- [x] application source and configuration remain unchanged;
- [x] focused documentation checks and existing source audits pass; and
- [ ] the owner approves this research and measurement plan before Phase 28.4.

## Owner approval gate

Approve this exact statement to begin Phase 28.4:

> I approve the Phase 28.3 discovery-interview plan, privacy rules, pilot
> shape, success thresholds, and proceed/revise/stop decision rule.

