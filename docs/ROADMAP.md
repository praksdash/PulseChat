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

## Current milestone

Phase 28.3 defines the discovery-interview sample and guides, ethical evidence
rules, a four-week controlled-pilot shape, measurable privacy and product-value
thresholds, and proceed/revise/stop rules. It does not claim that interviews,
the pilot, instrumentation, or community features have been completed.

See `docs/PHASE28_3_PILOT_RESEARCH.md`. Phase 28.4 must not begin until the
owner approves the research and measurement plan. No application code,
branding, name, logo, package identity, Firebase, Supabase, or EAS setting
changes in Phase 28.3.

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
