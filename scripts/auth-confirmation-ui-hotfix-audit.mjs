#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (root, file) => fs.readFileSync(path.join(root, file), 'utf8');

export function auditAuthConfirmationUiHotfix(root = defaultRoot) {
  const failures = [];
  const required = [
    'src/utils/auth-callback.ts',
    'src/services/auth-callback-service.ts',
    'src/app/auth/confirm.tsx',
    'src/providers/auth-provider.tsx',
    'src/app/(app)/chat/[conversationId].tsx',
    'tests/auth-confirmation-ui-hotfix.test.mjs',
    'docs/AUTH_CONFIRMATION_UI_HOTFIX_ACCEPTANCE.md',
    'AUTH_CONFIRMATION_UI_HOTFIX_README.txt',
  ];
  for (const file of required) {
    if (!fs.existsSync(path.join(root, file)) || !fs.statSync(path.join(root, file)).size) {
      failures.push(`Missing ${file}.`);
    }
  }
  if (failures.length) return failures;

  const appConfig = JSON.parse(read(root, 'app.json'));
  const callback = read(root, 'src/utils/auth-callback.ts');
  const callbackService = read(root, 'src/services/auth-callback-service.ts');
  const provider = read(root, 'src/providers/auth-provider.tsx');
  const rootLayout = read(root, 'src/app/_layout.tsx');
  const confirmationScreen = read(root, 'src/app/auth/confirm.tsx');
  const chat = read(root, 'src/app/(app)/chat/[conversationId].tsx');
  const button = read(root, 'src/components/ui/app-button.tsx');
  const packageJson = JSON.parse(read(root, 'package.json'));

  if (appConfig.expo?.scheme !== 'pulsechat'
      || !callback.includes("AUTH_CONFIRMATION_REDIRECT_URL = 'pulsechat://auth/confirm'")) {
    failures.push('The native confirmation URL must use the registered PulseChat scheme.');
  }
  if (!provider.includes('emailRedirectTo: AUTH_CONFIRMATION_REDIRECT_URL')
      || !provider.includes("Platform.OS === 'web' ? {}")) {
    failures.push('Native signup must request the app callback without replacing the web Site URL.');
  }
  if (!rootLayout.includes('<Stack.Screen name="auth/confirm" />')
      || !confirmationScreen.includes('Linking.useLinkingURL()')
      || !confirmationScreen.includes('completeEmailConfirmationCallback(linkingUrl)')) {
    failures.push('The unprotected confirmation route must handle cold and warm deep links.');
  }
  if (!callback.includes("url.protocol === 'pulsechat:'")
      || !callback.includes("url.hostname === 'auth'")
      || !callback.includes("url.pathname === '/confirm'")
      || !callbackService.includes('supabase.auth.setSession')
      || !callbackService.includes('supabase.auth.verifyOtp')) {
    failures.push('Confirmation processing must validate the callback and support session/token-hash links.');
  }
  if (/console\.(?:log|warn|error)\([^\n]*(?:accessToken|refreshToken|tokenHash|linkingUrl)/.test(
    `${callback}\n${callbackService}\n${confirmationScreen}`,
  )) {
    failures.push('Confirmation tokens must never be logged.');
  }
  if (!button.includes("type ButtonSize = 'default' | 'compact'")
      || !button.includes('minHeight: 44')
      || (chat.match(/size="compact"/g) ?? []).length !== 3
      || (chat.match(/style=\{styles\.requestActionCell\}/g) ?? []).length !== 3
      || !chat.includes('requestActionCell: { flex: 1, minWidth: 0 }')) {
    failures.push('Message-request decisions must use three equal-width compact accessible actions.');
  }
  if (!chat.includes('color={canStartDirectCall ? theme.colors.primary : theme.colors.textTertiary}')) {
    failures.push('Locked call controls must look disabled before request acceptance.');
  }
  if (packageJson.scripts?.['audit:auth-confirmation-ui-hotfix']
      !== 'node scripts/auth-confirmation-ui-hotfix-audit.mjs') {
    failures.push('package.json must expose the hotfix audit.');
  }
  return failures;
}

function run() {
  const failures = auditAuthConfirmationUiHotfix();
  for (const failure of failures) process.stdout.write(`[FAIL] ${failure}\n`);
  if (!failures.length) {
    process.stdout.write('[PASS] Android confirmation links are validated and completed inside PulseChat.\n');
    process.stdout.write('[PASS] Message-request decisions are compact, equal and state-correct.\n');
  }
  process.stdout.write(`Auth confirmation/UI hotfix audit: ${failures.length} failure(s).\n`);
  if (failures.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) run();
