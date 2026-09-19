# PulseChat Phase 28.2 — target users and pilot workflow

Date: 2026-09-19 UTC  
Status: **DECISION COMPLETE — OWNER APPROVAL REQUIRED BEFORE PHASE 28.3**

## One small objective

Define the primary resident, the primary society administrator, their privacy
boundary, and one end-to-end workflow for PulseChat's first apartment-society
pilot.

This is a documentation-and-decision phase. It does not change application
code, dependencies, database objects, Edge Functions, permissions, Android
identity, Firebase, Supabase, EAS configuration, branding, or release assets.

## Approved starting point

Phase 28.1 selected this positioning:

> **PulseChat is a private, organised messenger for Indian apartment and
> housing-society communities.**

The primary problem remains:

> **Housing-society residents and committees lack one private, reliable place
> where official notices, resident requests, and community decisions remain
> organised without exposing every member's phone number.**

Phase 28.2 narrows that decision into two users and one pilot workflow. It does
not claim that the workflow is already implemented.

## Primary resident

The first resident user is an adult owner or tenant who lives in the pilot
apartment community and uses an Android phone as their main device.

### Resident context

- already depends on noisy general-purpose chat groups for society updates;
- may be comfortable with English, Hindi, Odia, or a mixture of languages;
- wants important notices without reading every discussion message;
- wants to raise a maintenance or community request and know its status;
- does not want a mobile number exposed to every other resident; and
- needs a simple experience that does not require technical training.

### Resident job

> Let me join my real housing community, reliably find official information,
> raise a request, and communicate with neighbours without publishing my phone
> number to the whole society.

### Resident responsibilities

- provide an accurate display name and unit claim when requesting membership;
- follow the community's communication and conduct rules;
- use emergency communication only for genuine urgent situations; and
- report abuse or incorrect membership information.

## Primary administrator

The first administrator user is an authorised RWA, association, or managing-
committee member responsible for communication in the pilot society. This is a
community-scoped role, not access to PulseChat's infrastructure or other
communities.

### Administrator context

- needs a dependable way to identify who belongs to the community;
- repeatedly answers the same questions because notices disappear in chat;
- receives complaints through calls, direct messages, and informal groups;
- needs to distinguish official communication from resident discussion; and
- has limited time and should not need database or technical knowledge.

### Administrator job

> Let me approve genuine community members, publish clearly official
> information, and track resident requests without managing multiple informal
> channels or exposing residents' private contact details.

### Administrator responsibilities

- confirm membership using proportionate society records or offline knowledge;
- approve or reject requests consistently;
- publish accurate official notices and correct mistakes transparently;
- respond to resident requests without exposing private content; and
- use moderation powers only within the administrator's own community.

## Identity and privacy boundary

The first pilot should use the minimum information needed for community trust.

| Information | Resident sees | Community administrator sees | Product rule |
| --- | --- | --- | --- |
| Display name and avatar | Other approved members | Yes | Community-visible identity |
| Username | Other approved members | Yes | Used for private communication and discovery |
| Building/block and unit label | Approved members in the same community, subject to the later visibility design | Yes | Needed to establish community context |
| Owner/tenant/resident relationship | Not public by default | Yes, if supplied for verification | Do not use it to create social ranking |
| Membership status | Own status; verified badge for approved peers | Yes | Must distinguish pending, approved, rejected, suspended, and left states later |
| Login email | No | No | Authentication data is not a society directory |
| Mobile number | No | No by default | Never expose it merely because users share a community |
| Government ID | No | No | Do not collect it in the first pilot |
| Verification note/evidence | No | Only the reviewing administrator when strictly needed | Prefer offline verification; avoid storing sensitive documents |

Phone-number privacy means hidden from other residents and community
administrators by default. It does not mean PulseChat can hide data required by
its authentication provider, lawful process, abuse prevention, or essential
service operation. Those uses remain governed by the privacy policy and
security controls.

## First-pilot workflow

This is the single workflow that later implementation phases should enable and
test:

1. **Create:** an authorised committee member creates the society community
   with its name and basic location label and becomes its initial administrator.
2. **Request:** a resident finds the community through a controlled invitation
   or community code and submits a membership request with display name,
   building/block, unit label, and resident relationship.
3. **Review:** an administrator compares the claim with appropriate society
   records or offline knowledge. PulseChat does not require a government-ID
   upload for the first pilot.
4. **Decide:** the administrator approves or rejects the request. The resident
   receives a clear status and notification. Rejection must not reveal private
   administrative notes.
5. **Orient:** an approved resident enters a community home that clearly
   separates official information from general discussion.
6. **Inform:** an administrator publishes an official notice. Approved members
   receive it, can identify it as official, and can find it again later.
7. **Request help:** a resident submits a structured community request or
   complaint and can see its status without posting private details publicly.
8. **Resolve:** an administrator acknowledges, updates, and closes the request;
   the resident retains a simple resolution history.
9. **Protect:** either user can report abuse. Blocking private contact must not
   silently remove essential official community notices.
10. **Leave:** a resident can leave the community, while an administrator can
    suspend or remove membership with an auditable reason in a later moderation
    phase.

Only the user and workflow decisions are approved here. Community tables,
roles, permissions, screens, invitations, notices, and requests belong to
later independently tested micro-phases.

## Role boundary for the first pilot

| Capability | Resident | Community administrator |
| --- | --- | --- |
| Request community membership | Yes | Yes, if joining another community |
| View approved community identity | Yes | Yes |
| View another member's phone/login email | No | No by default |
| Read official notices after approval | Yes | Yes |
| Publish an official notice | No | Yes |
| Submit own request/complaint | Yes | Yes |
| View another resident's private request | No | Only when assigned or authorised later |
| Approve/reject membership | No | Yes, within own community |
| Suspend/remove a member | No | Intended for a later audited moderation phase |
| Access another community's administration | No | No |
| Access PulseChat infrastructure/secrets | No | No |

## Pilot product rules

1. Membership is community-scoped; approval in one society grants nothing in
   another society.
2. A user may belong to more than one community, but each membership has its
   own role and status.
3. Ordinary residents cannot self-verify or promote themselves.
4. The initial community creator becomes an administrator, but future design
   must allow at least one additional administrator to avoid lockout.
5. Official notices and general discussion must be visually and structurally
   distinct.
6. Private resident requests must not become public chat messages by default.
7. Authentication contact details must not become a resident directory.
8. The first pilot should collect no government ID, payment details, visitor
   records, maintenance billing, or unnecessary family information.

## Explicit non-goals

This phase does not define or implement visitor management, maintenance
billing, payments, accounting, facility booking, classifieds, domestic-help
tracking, vehicle tracking, government-ID verification, school workflows,
large neighbourhood discovery, advertisements, reels, or public content feeds.

It also does not introduce moderator, security-guard, vendor, committee,
property-manager, or platform-support roles. Those roles must be justified by
pilot evidence before they expand the first permission model.

## Exact files changed

- `docs/PHASE28_2_USERS_AND_WORKFLOW.md` — target users, jobs, identity/privacy
  boundary, role limits, and first-pilot workflow.
- `docs/ROADMAP.md` — records Phase 28.1 approval and makes Phase 28.2 the
  current decision gate.
- `PHASE28_2_README.txt` — concise handoff, verification, and commit message.

No application source or configuration file is allowed to change in this
phase.

## Acceptance criteria

- [x] the approved Phase 28.1 positioning and problem are preserved;
- [x] one primary resident and one primary administrator are defined;
- [x] each user has one clear job and explicit responsibilities;
- [x] phone number, login email, unit identity, and verification boundaries are
  documented;
- [x] one end-to-end pilot workflow is documented from creation through exit;
- [x] resident and administrator capabilities are separated;
- [x] community-scoped membership and administration rules are explicit;
- [x] sensitive-data and product-scope exclusions are explicit;
- [x] application source and configuration remain unchanged;
- [x] focused documentation checks and existing source audits pass; and
- [ ] the owner approves these user and workflow definitions before Phase 28.3.

## Owner approval gate

Approve this exact statement to begin Phase 28.3:

> I approve the Phase 28.2 resident, administrator, privacy boundary, and
> first-pilot workflow as the basis for PulseChat's apartment-society product.

