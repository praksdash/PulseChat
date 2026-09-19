# PulseChat Prototype V1 roadmap

## Current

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

## Current milestone

Phase 28.4 converts the approved strategy into a provisional, dependency-aware
feature priority. Secure community membership comes first, followed by
organised communication, documents/moderation, and only then evidence-led
language and AI work. Missing interview evidence is disclosed rather than
invented.

See `docs/PHASE28_4_FEATURE_GAP_PRIORITY.md`. Phase 29.1 must not begin until
the owner approves this priority and its gates. No application code,
branding, name, logo, package identity, Firebase, Supabase, or EAS setting
changes in Phase 28.4.

## Approved implementation sequence after Phase 28.4

- Phase 29.1–29.5: community model, creation, membership, approval, and
  verified resident/unit identity;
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
