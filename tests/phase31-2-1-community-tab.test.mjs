import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { auditCommunityTab } from '../scripts/phase31-2-1-community-tab-audit.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Phase 31.2.1 community-tab audit has no static findings', () => {
  assert.deepEqual(auditCommunityTab(root), []);
});

test('Phase 31.2.1 keeps the four primary tabs in product order', () => {
  const layout = fs.readFileSync(path.join(root, 'src/app/(app)/(tabs)/_layout.tsx'), 'utf8');
  const orderedNames = [...layout.matchAll(/<Tabs\.Screen\s+name="([^"]+)"/g)]
    .map((match) => match[1]);
  assert.deepEqual(orderedNames, ['chats', 'search', 'communities', 'profile']);
});

test('Phase 31.2.1 has one route owner for the communities index', () => {
  assert.equal(fs.existsSync(path.join(root, 'src/app/(app)/(tabs)/communities.tsx')), true);
  assert.equal(fs.existsSync(path.join(root, 'src/app/(app)/communities/index.tsx')), false);
});
