# Email confirmation and message-request UI hotfix acceptance

## Objectives

1. Keep web signup confirmation on the configured Supabase Site URL while
   returning Android signup confirmation to the installed PulseChat app.
2. Make Accept, Decline and Block compact, equal-width and visually consistent,
   and make the locked call action visibly disabled until acceptance.

## Security boundary

- Only the exact `pulsechat://auth/confirm` callback is accepted.
- Access tokens, refresh tokens and token hashes are never logged.
- Both Supabase session-fragment and token-hash callbacks are supported.
- Invalid, expired, reused and foreign callbacks fail closed.
- The callback route is available before authentication and delegates session
  validation to Supabase Auth.
- Web registration continues to use the project Site URL.

## Acceptance criteria

- [x] Native signup includes `emailRedirectTo: pulsechat://auth/confirm`.
- [x] Web signup does not override the configured Site URL.
- [x] A cold or already-open Android build can receive the callback.
- [x] The callback validates its scheme/route before setting a session.
- [x] Successful confirmation presents a clear Continue action.
- [x] Invalid/expired callbacks present a safe sign-in fallback.
- [x] Request decisions use three equal columns and a 44dp minimum target.
- [x] The call icon is muted while the message request is unaccepted.
- [x] Focused parser/audit tests, TypeScript and lint pass.
- [ ] Owner confirms `pulsechat://auth/confirm` remains in Supabase Additional Redirect URLs.
- [ ] Owner completes fresh-email Android testing with the new preview APK.

## Explicit exclusions

- No database migration or Edge Function.
- No change to request decisions or the five-introduction server rules.
- No password-recovery flow.
- No universal/app-link domain association; the existing private custom scheme
  is retained for this Android hotfix.
- Phase 31.3 does not begin in this package.
