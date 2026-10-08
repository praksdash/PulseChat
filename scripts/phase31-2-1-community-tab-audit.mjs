#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function read(root, relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

export function auditCommunityTab(root = defaultRoot) {
  const failures = [];
  const requiredFiles = [
    'src/app/(app)/(tabs)/_layout.tsx',
    'src/app/(app)/(tabs)/communities.tsx',
    'src/app/(app)/(tabs)/profile.tsx',
    'src/app/(app)/_layout.tsx',
    'tests/phase31-2-1-community-tab.test.mjs',
    'docs/PHASE31_2_1_ACCEPTANCE.md',
    'PHASE31_2_1_README.txt',
  ];

  for (const file of requiredFiles) {
    const target = path.join(root, file);
    if (!fs.existsSync(target) || !fs.statSync(target).size) failures.push(`Missing ${file}.`);
  }
  if (failures.length) return failures;

  const tabsLayout = read(root, 'src/app/(app)/(tabs)/_layout.tsx');
  const communities = read(root, 'src/app/(app)/(tabs)/communities.tsx');
  const profile = read(root, 'src/app/(app)/(tabs)/profile.tsx');
  const appLayout = read(root, 'src/app/(app)/_layout.tsx');
  const packageJson = JSON.parse(read(root, 'package.json'));

  const tabPositions = ['chats', 'search', 'communities', 'profile']
    .map((name) => tabsLayout.indexOf(`name="${name}"`));
  if (tabPositions.some((position) => position < 0)
      || tabPositions.some((position, index) => index > 0 && position <= tabPositions[index - 1])) {
    failures.push('Primary tabs must be ordered Chats, Search, Communities, Profile.');
  }
  if (!tabsLayout.includes("title: 'Communities'")
      || !tabsLayout.includes("android: 'apartment'")) {
    failures.push('Communities tab must expose a clear label and apartment icon.');
  }
  if (!communities.includes('listMyCommunities()')
      || !communities.includes('listMyCommunityRequests()')
      || !communities.includes("router.push('/communities/new')")
      || !communities.includes("router.push('/communities/join')")) {
    failures.push('Communities tab must preserve list, request, create and join behavior.');
  }
  if (communities.includes('Back to profile') || communities.includes('router.replace(\'/profile\')')) {
    failures.push('A primary tab must not render stack-style back-to-profile navigation.');
  }
  if (fs.existsSync(path.join(root, 'src/app/(app)/communities/index.tsx'))
      || appLayout.includes('name="communities/index"')) {
    failures.push('The obsolete duplicate communities stack index route must be removed.');
  }
  if (!appLayout.includes('name="communities/new"')
      || !appLayout.includes('name="communities/join"')
      || !appLayout.includes('name="communities/[communityId]"')) {
    failures.push('Community child routes must remain registered.');
  }
  if (profile.includes('title="Communities"') || profile.includes("router.push('/communities')")) {
    failures.push('Communities must be a primary destination instead of a Profile settings row.');
  }
  if (packageJson.scripts?.['audit:navigation:community-tab']
      !== 'node scripts/phase31-2-1-community-tab-audit.mjs') {
    failures.push('package.json must expose the Phase 31.2.1 navigation audit.');
  }
  if (!packageJson.scripts?.['check:android:phase31-2-1']
      || !packageJson.scripts?.['check:web:phase31-2-1']
      || !packageJson.scripts?.['qa:phase31-2-1']) {
    failures.push('package.json must expose focused Android, web and QA commands.');
  }

  return failures;
}

function run() {
  const failures = auditCommunityTab();
  for (const failure of failures) process.stdout.write(`[FAIL] ${failure}\n`);
  if (!failures.length) {
    process.stdout.write('[PASS] Primary tabs are Chats, Search, Communities and Profile.\n');
    process.stdout.write('[PASS] Existing community routes and actions remain reachable without a duplicate index route.\n');
  }
  process.stdout.write(`Phase 31.2.1 community-tab audit: ${failures.length} failure(s).\n`);
  if (failures.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) run();
