# Phase 31.2.1 acceptance — Communities primary tab

## One objective

Make Communities a first-class bottom-tab destination in the exact order
**Chats, Search, Communities, Profile**.

## Why this is needed

PulseChat is becoming a private, organised messenger for Indian communities.
Hiding Communities inside Profile makes the product's primary purpose feel
secondary and makes repeated resident access unnecessarily indirect.

## Product behavior

- Communities is the third primary tab and uses the apartment icon.
- The existing `/communities` URL continues to open the community list.
- The community list still supports refresh, membership-request status,
  create, join and approved-community navigation.
- Community creation, join and detail screens remain stack destinations above
  the tabs.
- The duplicate Profile settings shortcut and stack-style back button are
  removed.

## Explicit exclusions

- no database, RLS or Supabase changes;
- no chat-clear or chat-delete behavior (Phase 31.2.2);
- no community General discussion group (Phase 31.2.3);
- no change to announcements, membership or suspension; and
- no branding or package-identity change.

## Acceptance criteria

- [x] Bottom tabs are ordered Chats, Search, Communities, Profile.
- [x] Only one Expo Router screen owns the `/communities` index path.
- [x] Existing create, join and community-detail routes remain registered.
- [x] The community list no longer has an inappropriate Back to profile button.
- [x] Profile no longer duplicates Communities as a settings destination.
- [x] Focused tests, TypeScript, lint and navigation audit pass.
- [x] Android and web production exports pass.
- [ ] Owner installs the Android build and verifies all four tabs on a narrow
  phone as well as create, join and community-detail navigation.

## Files

- Tab navigator: `src/app/(app)/(tabs)/_layout.tsx`
- Community tab: `src/app/(app)/(tabs)/communities.tsx`
- Stack navigator: `src/app/(app)/_layout.tsx`
- Profile cleanup: `src/app/(app)/(tabs)/profile.tsx`
- Audit: `scripts/phase31-2-1-community-tab-audit.mjs`
- Tests: `tests/phase31-2-1-community-tab.test.mjs`

Stop before Phase 31.2.2 until the owner approves the installed navigation.
