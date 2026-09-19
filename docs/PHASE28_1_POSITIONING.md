# PulseChat Phase 28.1 — first-launch segment decision

Date: 2026-09-12 UTC  
Status: **DECISION COMPLETE — OWNER APPROVAL REQUIRED BEFORE PHASE 28.2**

## One small objective

Select one first-launch community segment for PulseChat and state the single
most important problem the product should solve for that segment.

This is a documentation-and-decision phase. It does not change application
code, dependencies, database objects, Edge Functions, permissions, Android
identity, Firebase, Supabase, EAS configuration, branding, or release assets.

## Verified stable source state

The inspected repository identifies the current Android application as
**PulseChat 1.0.1 (25)** with package name
`com.prakashdash.pulsechat`. The existing Supabase, Firebase, EAS, and signing
boundaries remain in place.

The source currently provides:

- email/password accounts, profiles, direct chats, and small group chats;
- realtime text and image messaging, replies, edits, deletion, reactions,
  unread/read state, typing, presence, search, and an offline outbox;
- privacy settings, blocking, reporting, notification preferences, and push;
- one-to-one Android voice and video calls, incoming-call notifications,
  call controls, camera switching, history, and call privacy controls;
- accessibility, release, security, Play-readiness, and privacy-safe operations
  audits; and
- Android build and two-phone QA runbooks.

The Phase 27.9–27.12 validation report records 127 passing automated tests,
passing Android/Web exports, passing call audits, and no high/critical npm
audit finding in that run. The supplied repository report still labels its
physical-device evidence as pending. The owner has separately reported Phase
27 complete. This decision does not manufacture or replace signed APK, Play,
deployment, or device evidence.

## Product direction

The selected direction is:

> **PulseChat is a private, organised messenger for Indian apartment and
> housing-society communities.**

PulseChat will first serve apartment residents, owners, tenants, resident
welfare associations, and housing-society committees. It will begin with one
small real community rather than targeting every Indian community segment at
launch.

This is a positioning decision, not a claim that every promised community
feature already exists.

## Segment comparison

The ratings below are product judgments for choosing a first pilot. They are
relative assessments, not market-size forecasts.

| Candidate segment | Problem urgency | Fit with current app | Clear administrator | Pilot practicality | Main obstacle | Decision |
| --- | --- | --- | --- | --- | --- | --- |
| Apartment and housing societies | High | High | High | High | Established society-management competitors | **Selected** |
| Schools and parent groups | High | Medium | High | Low–medium | Child safety, school-system integration, and institutional sales | Later |
| Coaching centres | Medium–high | Medium | High | Medium–high | Needs class, attendance, homework, and fee workflows | Later |
| Local clubs and organisations | Medium | High | Medium | High | Lower urgency and willingness to pay | Possible pilot fallback |
| Small businesses and employee groups | Medium | Medium | High | Medium | Crowded by workplace and general messaging tools | Later |
| Village and neighbourhood communities | High social value | Medium | Medium | Medium | Identity, moderation, language, onboarding, and monetisation complexity | Later |

### Why housing societies are first

1. The communication problem is frequent and concrete: official notices,
   complaints, events, emergency messages, documents, and resident discussion
   compete inside the same chat stream.
2. A society or RWA committee gives the pilot a clear administrator who can
   approve members, publish official information, and judge whether the
   product saves time.
3. PulseChat's existing groups, direct messages, search, push notifications,
   read state, privacy controls, moderation foundation, and calls provide a
   useful starting base.
4. Current apartment platforms publicly promote announcements, helpdesk
   tracking, polls, documents, resident directories, and community
   communication. This validates the workflow while also showing that
   PulseChat must stay focused on private communication and organisation rather
   than attempt to reproduce a complete visitor, accounting, payment, and
   facility-management suite.
5. Schools have a similarly serious communication need, but established school
   platforms combine messaging with learning, attendance, parent, teacher, and
   administration systems. That makes a credible first version materially
   larger and harder to pilot safely.

## Single most important problem

> **Housing-society residents and committees lack one private, reliable place
> where official notices, resident requests, and community decisions remain
> organised without exposing every member's phone number.**

This is the decision that later phases must test. Features should be rejected
or deferred when they do not materially help solve this problem for the first
pilot.

## Existing support and confirmed gaps

| Need | Current support | Gap before the positioning is a truthful product claim |
| --- | --- | --- |
| Private member communication | Accounts, profiles, direct/group chat, blocking, reporting | Community membership and directory visibility rules do not exist |
| Reliable conversation | Realtime messaging, offline outbox, push, unread/read state | No community-specific delivery or admin oversight |
| Find important information | Search and conversation history | No separate official announcement or notice space |
| Resident requests | Messages and replies | No request category, status, assignment, or resolution history |
| Community administration | Group creation plus existing moderation foundations | No society owner/admin/moderator/member model or member approval |
| Events, polls, emergency alerts, and documents | General messages and images only | No structured community objects or permission model |
| Indian-language communication | Unicode messages | No Hindi/Odia interface, translation, or language assistance |
| Busy-group summaries | None | No consented AI summary, decision, date, action, or pending-issue extraction |

## Focus boundaries

The initial community product should concentrate on communication, privacy,
organisation, and administration. Visitor entry, maintenance billing,
accounting, payments, facility booking, classifieds, ads, reels, and unrelated
content feeds are outside the first pilot decision.

The working product remains named PulseChat. Name research and a logo decision
start only after the positioning, target user, problem, and feature gap are
approved in their owning micro-phases.

## External evidence reviewed

- MyGate's apartment-management material lists resident communication,
  announcements, complaint/helpdesk tracking, billing, visitors, and other
  society workflows: <https://mygate.com/apartment-management-system/>.
- MyGate's resident material explicitly positions persistent official messages
  as an alternative to information being lost in WhatsApp groups:
  <https://mygate.in/community-management/residents/>.
- The MyGate resident listing also shows polls, notices, discussions,
  complaints, and document storage as established category expectations:
  <https://apps.apple.com/in/app/mygate-premium/id1101762651>.
- Teachmint's public LMS material shows the wider learning and administration
  surface expected in the school segment:
  <https://www.teachmint.com/en-us/learning-management-system>.

These sources demonstrate demand and competition. They do not prove PulseChat
has product-market fit; that requires a real pilot.

## Exact files changed

- `docs/PHASE28_1_POSITIONING.md` — repository review, segment comparison,
  target decision, problem statement, boundaries, and approval gate.
- `docs/ROADMAP.md` — moves the source roadmap to Phase 28.1 while retaining
  earlier release-evidence obligations.
- `PHASE28_1_README.txt` — concise handoff, verification, and commit message.

No application source or configuration file is allowed to change in this
phase.

## Acceptance criteria

- [x] the existing repository and Phase 27 source evidence were inspected;
- [x] the current stable source capabilities and evidence limitation are
  recorded;
- [x] all six candidate first-launch segments were compared;
- [x] apartment and housing societies are selected as the sole first segment;
- [x] one primary problem statement is recorded;
- [x] current supporting features and material gaps are identified;
- [x] initial focus boundaries prevent a full property-management expansion;
- [x] PulseChat's current name and technical identity are preserved;
- [x] application source and configuration fingerprints remain unchanged;
- [x] focused documentation and existing source audits pass; and
- [ ] the owner approves this positioning before Phase 28.2 starts.

## Owner approval gate

Approve this exact statement to start Phase 28.2:

> I approve apartment and housing societies as PulseChat's first-launch
> segment, focused on keeping official notices, resident requests, and
> community decisions organised while ordinary members' phone numbers remain
> private.

