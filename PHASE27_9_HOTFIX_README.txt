PulseChat Phase 27.9 hotfix — camera switching and Android call alerts

FIXES
- Camera flip now awaits a physical LiveKit front/rear track restart and checks
  the resolved camera before changing preview mirroring.
- Incoming-call alerts use a fresh Android calls_v2 channel so old immutable
  channel settings cannot suppress ringtone/lock-screen behavior.
- Profile > Settings > Notifications includes a five-second local lock-screen
  call-alert test.
- The call-push function retries transient Expo 429/5xx responses.

APPLY
1. Overlay this ZIP at the PulseChat project root.
2. Run: npm ci
3. Run: npm run qa:phase27-9
4. Redeploy: npx supabase functions deploy send-call-push --no-verify-jwt
5. Verify the EAS FCM V1 Google service-account credential as documented in
   docs/PHASE27_9_HOTFIX.md. google-services.json alone is not sufficient.
6. Build and install a fresh preview APK on both phones.

TEST
Follow docs/PHASE27_9_ACCEPTANCE.md. First verify physical front/rear camera
switching. Next run Test lock-screen call alert and lock the phone. Then test
remote push and a real two-phone incoming call.

NO NEW SQL MIGRATION
The existing Phase 27.9 migration remains authoritative.

SUGGESTED COMMIT
fix(calls): restore camera switching and lock-screen alerts
