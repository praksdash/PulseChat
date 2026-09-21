#!/usr/bin/env node

import path from 'node:path';
import process from 'node:process';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const platform = process.argv[2];
const outputDirectory = process.argv[3];
const isLegacyScopedOutput = /^dist-phase(?:24|25|26|27-(?:4|5|6|7|8|9)|27-(?:10|11|12))-[a-z0-9-]+$/i.test(outputDirectory ?? '');
const isCommunityScopedOutput = /^dist-phase29-2-[a-z0-9-]+$/i.test(outputDirectory ?? '');
const isCommunityRequestScopedOutput = /^dist-phase29-3-[a-z0-9-]+$/i.test(outputDirectory ?? '');
const isCommunityApprovalScopedOutput = /^dist-phase29-4-[a-z0-9-]+$/i.test(outputDirectory ?? '');
const isCommunityVerificationScopedOutput = /^dist-phase29-5-[a-z0-9-]+$/i.test(outputDirectory ?? '');
const isMessageRequestScopedOutput = /^dist-phase29-6-[a-z0-9-]+$/i.test(outputDirectory ?? '');
const isCommunityAnnouncementScopedOutput = /^dist-phase30-1-[a-z0-9-]+$/i.test(outputDirectory ?? '');
const isPinnedNoticeScopedOutput = /^dist-phase30-2-[a-z0-9-]+$/i.test(outputDirectory ?? '');
const isCommunityServiceRequestScopedOutput = /^dist-phase30-3-[a-z0-9-]+$/i.test(outputDirectory ?? '');
const isCommunityRequestStatusScopedOutput = /^dist-phase30-4-[a-z0-9-]+$/i.test(outputDirectory ?? '');
const isCommunityPollScopedOutput = /^dist-phase30-5-[a-z0-9-]+$/i.test(outputDirectory ?? '');
const isCommunityEventScopedOutput = /^dist-phase30-6-[a-z0-9-]+$/i.test(outputDirectory ?? '');
const isCommunityEmergencyAlertScopedOutput = /^dist-phase30-7-[a-z0-9-]+$/i.test(outputDirectory ?? '');
const isCommunityDocumentScopedOutput = /^dist-phase31-1-[a-z0-9-]+$/i.test(outputDirectory ?? '');
const isCommunityMemberSuspensionScopedOutput = /^dist-phase31-2-[a-z0-9-]+$/i.test(outputDirectory ?? '');

if (!['android', 'web'].includes(platform)
    || (!isLegacyScopedOutput && !isCommunityScopedOutput
      && !isCommunityRequestScopedOutput && !isCommunityApprovalScopedOutput
      && !isCommunityVerificationScopedOutput && !isMessageRequestScopedOutput
      && !isCommunityAnnouncementScopedOutput && !isPinnedNoticeScopedOutput
      && !isCommunityServiceRequestScopedOutput && !isCommunityRequestStatusScopedOutput
      && !isCommunityPollScopedOutput && !isCommunityEventScopedOutput
      && !isCommunityEmergencyAlertScopedOutput && !isCommunityDocumentScopedOutput
      && !isCommunityMemberSuspensionScopedOutput)) {
  process.stderr.write('Usage: node scripts/phase24-expo-export.mjs <android|web> <dist-phase24-*|dist-phase25-*|dist-phase26-*|dist-phase27-4-*|dist-phase27-5-*|dist-phase27-6-*|dist-phase27-7-*|dist-phase27-8-*|dist-phase27-9-*|dist-phase27-10-*|dist-phase27-11-*|dist-phase27-12-*|dist-phase29-2-*|dist-phase29-3-*|dist-phase29-4-*|dist-phase29-5-*|dist-phase29-6-*|dist-phase30-1-*|dist-phase30-2-*|dist-phase30-3-*|dist-phase30-4-*|dist-phase30-5-*|dist-phase30-6-*|dist-phase30-7-*|dist-phase31-1-*|dist-phase31-2-* directory>\n');
  process.exit(1);
}

const expoCli = path.join(projectRoot, 'node_modules', 'expo', 'bin', 'cli');
const result = spawnSync(process.execPath, [
  expoCli,
  'export',
  '--platform',
  platform,
  '--output-dir',
  outputDirectory,
], {
  cwd: projectRoot,
  env: {
    ...process.env,
    EXPO_NO_TELEMETRY: '1',
    EXPO_OFFLINE: '1',
  },
  stdio: 'inherit',
});

if (result.error) {
  throw new Error(`Unable to start Expo ${platform} export: ${result.error.message}`);
}
process.exit(result.status ?? 1);
