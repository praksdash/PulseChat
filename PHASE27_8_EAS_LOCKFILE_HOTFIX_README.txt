PulseChat Phase 27.8 — EAS npm 10 lockfile hotfix
================================================

Problem fixed
-------------
EAS stopped during Install dependencies with:

  Missing: typescript@5.9.3 from lock file

The npm 11-generated lock omitted an optional nested peer that EAS npm 10
requires. The corrected package-lock.json contains:

- app compiler: node_modules/typescript 6.0.3
- EAS peer: node_modules/eas-cli/node_modules/typescript 5.9.3

Apply and verify
----------------
Set-Location C:\Users\pdash\AndroidStudioProjects\PulseChat
Expand-Archive -Path "$env:USERPROFILE\Downloads\PulseChat-Phase27.8-EAS-Lockfile-Hotfix.zip" -DestinationPath . -Force

npx --yes npm@10.9.4 ci --include=dev
npm run qa:phase27-8
npx eas build --platform android --profile preview --clear-cache

This hotfix changes no app code, camera behavior, database migration, or secret.

Commit message
--------------
fix(build): restore npm 10 EAS TypeScript lock entry
