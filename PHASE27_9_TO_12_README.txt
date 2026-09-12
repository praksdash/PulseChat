PulseChat Phase 27.9–27.12 source package — version 1.0.1 (25)

START HERE: docs/PHASE27_9_TO_12_RUNBOOK.md

1. Back up your source, extract to staging, and copy the reviewed files into your existing project.
2. Keep your local .env, google-services.json and existing signing credentials.
3. With Node 22.22+ (22.x) or Node 24: npm ci --include=dev; then npm run qa:phase27-12.
4. Apply the two new SQL migrations 027 then 028. Run their verification SQL.
5. Redeploy issue-call-token and send-call-push; deploy reconcile-call-rooms and schedule its minute job.
6. Build: npx eas build --platform android --profile preview.
7. Install the same APK as an update on two phones. Do NOT clear app data between tests.
8. Follow docs/PHASE27_12_DEVICE_QA.md and record real evidence before calls:release:gate can pass.

New history and privacy settings: Profile > Calls.
This is source code, not a prebuilt APK. Physical-device release verification remains pending.
