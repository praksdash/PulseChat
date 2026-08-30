PulseChat Phase 27.6 — incoming call signaling and ringtone
===========================================================

This package adds only foreground Android incoming-call signaling and a
bounded ringtone screen. It does not add answer or decline yet; those controls
are Phase 27.7.

1. Apply this package at the PulseChat project root.

2. Install the exact lockfile:

   npm ci

   expo-audio is a new native dependency, so a new APK is required. Do not run
   npm audit fix --force.

3. In the Supabase SQL editor, run:

   supabase/migrations/202608300023_phase27_6_incoming_call_signaling.sql

4. Then run:

   supabase/phase27_6_verify.sql

   All four result columns must be true.

5. Run the source/native checks:

   npm run qa:phase27-6

6. Build and install the new preview APK on BOTH test phones:

   npm run build:android:preview

Focused two-phone test
----------------------

- Sign in with different accounts on Phone A and Phone B.
- Keep both PulseChat apps open in the foreground.
- On Phone A, open the direct chat with Phone B and tap the phone icon.
- Phone B should show Phone A's name/avatar and ring/vibrate.
- Tap Silence on Phone B: sound/vibration stops but the call keeps ringing.
- Cancel on Phone A: Phone B's incoming screen closes.
- Repeat and wait 45 seconds: Phone B closes and the call row becomes missed.
- Answer/Decline are intentionally absent until Phase 27.7.
- Background/lock-screen/terminated-app ringing is intentionally absent until
  Phase 27.9.

If Phone B does not ring
------------------------

- Confirm Phase 27.6 verification returned four true values.
- Confirm both accounts can use the existing private user Realtime channel.
- Keep both apps open; background delivery is not in this phase.
- Capture Android ReactNativeJS logs from both devices without sharing tokens.

Recommended commit message
--------------------------

feat(calls): add Phase 27.6 incoming call signaling

