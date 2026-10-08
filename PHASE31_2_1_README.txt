PulseChat Phase 31.2.1 — Communities primary tab

Objective
---------
Expose Communities in the bottom navigation as:
Chats | Search | Communities | Profile

No SQL migration or Supabase deployment is required for this phase.

Verification
------------
1. Run: npm ci
2. Run: npm run qa:phase31-2-1
3. Install the resulting preview APK.
4. Confirm all four bottom tabs are visible and ordered correctly.
5. Open Communities, pull to refresh, and test Join and Create.
6. Open an approved community and return; the Communities tab must remain
   available and no duplicate route warning or blank screen should appear.
7. Open Profile and confirm Communities is no longer duplicated under Settings.

Expected result
---------------
The Communities tab is the third primary destination. Existing community
creation, joining, membership requests, announcements and other community
features continue to behave as before.

Git commit message
------------------
feat(navigation): add communities to the primary tab bar
