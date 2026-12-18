# PulseChat Prototype V1 roadmap

## Current UI upgrade
Phase 31.2.4 polishes Chats, Profile, sign-in, personal chat actions and their
loading/error states. It adds a working password-recovery route and readable
fallback avatars. No database migration is needed; live Auth redirect setup and
device acceptance are documented in `docs/PHASE31_2_4_ACCEPTANCE.md`.
Next: **31.3 moderation history**, then **31.4 spam controls**.

## Calling baseline

Phase 27 is the stable development baseline: PulseChat 1.0.1 (25) includes
private one-to-one Android voice/video calling, background incoming-call
handling, controls, history, privacy/security enforcement, provider cleanup,
and release verification. Automated validation is recorded in
`docs/PHASE27_12_VALIDATION.md`; physical acceptance remains governed by
`docs/PHASE27_12_DEVICE_QA.md` and its committed evidence record.

Phase 22–26 signed-build, physical-device, Play, monitoring, backup, and restore
records remain independent release gates. Later product work does not waive
them.

## Completed community decisions

Phase 28.1 is a documentation-only positioning decision. It selects apartment
and housing societies as the first-launch segment for the direction **“a
private, organised messenger for Indian communities.”** The primary problem is
that official notices, resident requests, and community decisions need one
organised, reliable place without exposing every member's phone number.

The owner approved this direction before Phase 28.2 began. See
`docs/PHASE28_1_POSITIONING.md`.

Phase 28.2 defines the primary resident and society administrator, their
minimum identity and phone-privacy boundary, and one end-to-end pilot workflow.
The owner approved these definitions before Phase 28.3 began. See
`docs/PHASE28_2_USERS_AND_WORKFLOW.md`.

Phase 28.3 defines discovery interviews, ethical evidence rules, the controlled
pilot shape, numeric success thresholds, and proceed/revise/stop decisions.
The owner approved this research contract before Phase 28.4 began. See
`docs/PHASE28_3_PILOT_RESEARCH.md`.

Phase 28.4 converts those decisions into a provisional dependency-aware
feature priority and corrects community phase numbering after the completed
Phase 27 calling programme. The owner approved Phase 29.1 as the first
implementation micro-phase. See `docs/PHASE28_4_FEATURE_GAP_PRIORITY.md`.

## Current milestone

Phase 29.1 established the community and membership-state isolation boundary.
Phase 29.2 added authenticated community creation and approved-member profiles.
Phase 29.3 added digest-only join codes and pending resident requests. Phase
29.4 added private administrator approval/rejection. Phase 29.5 adds only
community-confirmed building/unit verification for approved residents, with
non-self, version-safe administrator decisions and the resident's own badge.
Phase 29.6 adds a cross-cutting first-contact safety gate: new direct contacts
receive five short introductions before the recipient accepts, declines, or
blocks; established direct conversations are preserved as accepted. Phase
30.1 adds one private official-announcement feed per active community, readable
by approved members and publishable only by approved owners/administrators.
Phase 30.2 adds up to three administrator-controlled pinned important notices
without changing or duplicating announcement content.
Phase 30.3 adds private structured complaints/service requests: ordinary
residents see only their own submissions while approved owners/administrators
receive the community inbox. Items remain immutable `Submitted` records.
Phase 30.4 adds monotonic, version-safe administrator status changes through
`Submitted`, `Acknowledged`, `In progress`, and `Resolved`, visible to the
submitting resident without exposing the item to other residents.
Phase 30.5 adds administrator-created single-choice polls. Approved members
receive one immutable vote, see aggregate counts, and never receive voter
identities.
Phase 30.6 adds administrator-created scheduled activities with bounded local
date/time input and a chronological approved-member feed.
Phase 30.7 adds administrator-created, immutable in-app emergency alerts that
remain visible to approved members for 24 hours with an explicit publish
confirmation and no claim of contacting emergency services.
Phase 31.1 adds a private PDF library: approved owners/administrators upload
bounded documents and approved members open them through short-lived signed
links without exposing the Storage bucket publicly.
Phase 31.2 adds reversible ordinary-member suspension: approved owners/admins
can suspend or restore only `member` roles through a locked, version-checked
RPC while privileged roles and direct table mutations remain protected.
Phase 31.2.1 makes Communities the third primary tab, ordered after Chats and
Search and before Profile, while preserving the existing community URL and
all child routes without a duplicate community index screen.
Phase 31.2.2 adds personal Clear chat and Delete chat: existing history is
hidden for the caller across reads, search, unread counts and device caches;
Delete also hides the chat row until a new message or direct-chat restart.
Shared messages, media, participant roles and group membership remain intact.
See `docs/PHASE31_2_2_ACCEPTANCE.md` for migration and device verification.

See `docs/PHASE31_2_ACCEPTANCE.md`. Phase 31.3 must not begin until the Phase
31.2 migration is applied, live verification returns all true, the two-account
suspend/restore flow is tested on Android, and the owner approves the result.
Deletion, role changes, moderator notes, automatic expiry and moderation
history remain absent.

## Approved implementation sequence after Phase 28.4

- Phase 29.1–29.6: community model, creation, membership, approval, verified
  resident/unit identity, and first-contact message-request safety;
- Phase 30.1–30.7: announcements, pinned notices, requests, status, polls,
  events, and emergency alerts;
- Phase 31.1–31.4: documents, suspension, moderation history, and spam control;
- controlled-pilot evidence checkpoint;
- Phase 32.1–32.4: localisation, Hindi, Odia, and translation when evidence
  supports them;
- Phase 33.1–33.4: voice notes, transcription, summaries, and action extraction
  when privacy, quality, and demand gates pass; and
- Phase 34.1–34.3: complete workflow QA, pilot expansion, blocker fixes, and
  Play beta release.

## Post-V1 backlog

Except for the narrowly documented Android one-to-one calling decision in
Phase 27.1, the following remain deliberately uncommitted and must not delay
Prototype V1: iOS production release, desktop/multi-device synchronization,
group calls, secret-chat E2EE, audio/video/files, stories, bots, channels,
broadcasts, and Telegram-scale infrastructure.

Do not mark Phase 24 accepted until `docs/PHASE24_ACCEPTANCE.md` is signed for a
clean-source EAS preview APK. Phase 22 and Phase 23 remain independently
unaccepted until their records are completed; automated exports, native
prebuilds, and an unsigned package satisfy no physical-device gate.

Do not mark Phase 25 accepted from source artifacts. Its exact production AAB,
Play policy forms, internal-track/pre-launch evidence and controlled beta must
be recorded in `docs/PHASE25_ACCEPTANCE.md`.

Do not mark Phase 26 accepted until its deployed receipt worker/schedule,
external alert path, database plus private-Storage backup, isolated restore
drill, incident exercise and physical candidate evidence are recorded in
`docs/PHASE26_ACCEPTANCE.md`.
