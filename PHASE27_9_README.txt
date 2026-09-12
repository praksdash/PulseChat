PulseChat Phase 27.9 — Android background call package

OBJECTIVE
Deliver incoming voice/video alerts when PulseChat is backgrounded, locked, or
terminated, and preserve connected audio with a native Android foreground
service. Video camera pauses in background and resumes on return.

APPLY
1. Overlay this package at the PulseChat project root.
2. Run npm ci.
3. Apply supabase/migrations/202609020026_phase27_9_background_calls.sql.
4. Run supabase/phase27_9_verify.sql; all four results must be true.
5. Deploy: npx supabase functions deploy send-call-push --no-verify-jwt
6. Run: npm run qa:phase27-9
7. Build a fresh APK: npx eas build --platform android --profile preview

TEST
Follow docs/PHASE27_9_ACCEPTANCE.md with two phones. Test background, lock screen,
swipe-away termination, Answer, Decline, 30-second voice background audio, video
camera pause/restore, and remote end. Android Force stop intentionally prevents
notification delivery until the app is manually opened again.

BOUNDARY
No full-screen intent/CallKeep, DND bypass, background camera, call history,
group calls, recording, or Phase 27.11 abuse-control expansion is included.

SUGGESTED COMMIT
feat(calls): support Android background and lock-screen calls
