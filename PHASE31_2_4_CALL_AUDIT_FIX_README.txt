PulseChat Phase 31.2.4 — call chooser audit correction

Your full project verification reported 281/282 passing tests. TypeScript and
lint passed. The one failure came from the Phase 27.5 audit searching for the
old native Alert Voice call text. The accessible header/action now opens the
CallTypeModal sheet, so that legacy source check no longer matched the design.

Copy the contents of this ZIP's PulseChat folder over your existing project.
This replaces ONLY the audit script and adds regression tests plus this readme.
No app/runtime, dependency, EAS, Firebase, SQL or signing changes are included.

The revised audit checks the accessible header, opening/mounting the chooser,
the Voice call button, modal accessibility, and wiring to startVoiceCall.
It still recognizes the original wired Alert chooser for older source layouts.
Negative tests reject missing labels/roles, handlers, visibility and components.
A full controlled audit fixture verifies the current call source and required
keyboard setting; removing the sheet produces the expected failure.

VALIDATED HERE
- 3 audit regression tests + 9 call/chat hotfix tests: 12 passed, 0 failed.
- Targeted lint on the audit and new tests: PASS.
- No live device/audio validation or full configured-project pass is claimed.

RUN AGAIN (PowerShell)
cd C:\Users\pdash\AndroidStudioProjects\PulseChat
npm run verify

If verification passes, build the pending updated app:
npm run build:android:preview

The audit-only change itself does not change an APK. If you have not yet built
and installed the preceding call/chat UI hotfix, its app changes still require
that preview build and two-phone testing.

Suggested commit message:
test(calls): recognize accessible call chooser sheet
