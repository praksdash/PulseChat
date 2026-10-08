PulseChat Phase 31.2 baseline — email confirmation + request UI hotfix

WHAT CHANGED
- Android signup confirmation returns to pulsechat://auth/confirm.
- PulseChat validates the callback and establishes the Supabase session.
- Web signup still uses the configured GitHub Pages Site URL.
- Accept / Decline / Block are compact and equal-width.
- The call icon visibly remains disabled until a message request is accepted.

INSTALL AND CHECK
1. npm ci
2. npm run qa:auth-confirmation-ui-hotfix

SUPABASE DASHBOARD
Authentication > URL Configuration:
- Site URL: https://praksdash.github.io/PulseChat/
- Additional Redirect URL: pulsechat://auth/confirm

No SQL migration or Edge Function deployment is required.

BUILD
npx eas build --platform android --profile preview

PHONE TEST
1. Install the newly built APK.
2. Register with a fresh email address.
3. Open the confirmation email on the same Android phone.
4. Tap Confirm email address and choose PulseChat if Android asks.
5. Confirm the app shows Email confirmed.
6. Tap Continue to PulseChat and confirm the account opens normally.
7. From another fresh account, send one introduction message.
8. On the recipient phone, confirm Accept / Decline / Block are equal-width,
   compact and usable, and the call icon is visibly disabled.

GIT COMMIT MESSAGE
fix(auth): open email confirmation in app and polish request actions

This hotfix preserves the Phase 31.2 database baseline and does not start
Phase 31.3.
