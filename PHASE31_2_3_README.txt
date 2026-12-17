PulseChat Phase 31.2.3 — Community General discussion (restored upgrade)

IMPORTANT: COPY OVER YOUR EXISTING PROJECT
-----------------------------------------
This upgrade was reconstructed from the source ZIP you supplied. That ZIP did
not include the project's root app/EAS/Metro/Babel/TypeScript/lint configuration,
CSS support files or previous root phase readmes. This is an upgrade package,
not a standalone replacement for your complete configured project.

Copy the contents of the PulseChat folder in this ZIP into:
  C:\Users\pdash\AndroidStudioProjects\PulseChat
Keep your existing root configuration, styles, environment, Firebase, signing,
Git and owner/release files. Do not delete or replace the entire project folder.
No new native dependency or Edge Function is required.

FEATURES
--------
One General discussion per community, created for existing and new communities.
Approved residents and administrators join automatically. Pending residents
cannot open it. Suspension removes access; restoration reuses the same chat.
The existing General chat screen supports text/images/replies/reactions and
personal Clear/Delete chat. A personal cutoff survives suspension/restoration.
Restored members may read discussion posted after their personal cutoff,
including messages posted while they were suspended.
General participants use ordinary chat member roles. Administration follows the
community; generic group add/remove/role/owner/leave/profile RPCs reject General.
General and official Announcements are adjacent near the community profile top.
View info opens the community profile. Announcements retain their existing
approved-member reading and administrator publishing behavior.

UPGRADE AND RUN (PowerShell)
----------------------------
cd C:\Users\pdash\AndroidStudioProjects\PulseChat
npm run upgrade:phase31-2-3
npm ci

The explicit upgrade command removes ONLY the obsolete route:
  src/app/(app)/communities/index.tsx
It first saves it under upgrade-backups/phase31-2-3/. Keep upgrade-backups out
of Git/EAS. The primary Communities tab and all child routes are preserved.

REQUIRED DATABASE STEP BEFORE USING THE APP
-----------------------------------------
Check your Supabase migration history first. If Phase 31.2.3 was already applied,
do not run it again; run the verifier below against the existing deployment.
If not applied, apply all predecessors (including Phase 31.2.2), then:
  supabase/migrations/202610080045_phase31_2_3_community_general.sql
Run:
  supabase/phase31_2_3_verify.sql
  supabase/phase31_2_2_verify.sql
The General verifier must finish without exceptions and return the community
count. The personal-history verifier's flags must all be true.
Do not rerun previously applied migrations. This package has not connected to
or changed your live Supabase database.

TEST
----
npm run test:community-general
npm run qa:phase31-2-3

The full QA command needs your original root configuration, styles, assets and
historical runbooks. See PHASE31_2_3_VALIDATION.txt for the checks performed here
and the known missing-file limitations in the uploaded source.

Android development client (existing installed development app):
npx expo start --dev-client --clear

Web:
npm run web

BUILD AN ANDROID APP
--------------------
Keep your original EAS project, app identity, environment and Firebase settings.
After merging the upgrade and completing QA:
npm run qa:preflight
npm run release:gate:configured
npx eas login
npm run build:android:preview

Download the APK from the successful EAS build link and install it on both test
phones. Preview runs without Metro. If you need a development client instead:
npm run build:android:development
npx expo start --dev-client --clear

For a Play Console AAB after release/device gates:
npm run build:android:production
Use the next unused android.versionCode in your original app configuration
before another Play submission. No signed APK/AAB was built in this workflow.

COMMIT
------
git status --short
git diff --stat
Review and stage the listed source changes plus the obsolete-route deletion.
Exclude upgrade-backups, private credentials and generated output. Then:
git diff --cached --stat
npm run secrets:check
git commit -m "feat(communities): add managed General discussions"

NEXT
----
31.3 moderation history; 31.4 spam controls; controlled community pilot;
32 localisation/Hindi/Odia/translation; 33 voice notes/transcription/summaries/
actions; 34 final QA, pilot and Play beta.
