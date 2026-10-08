import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { transform } from 'esbuild';

import { auditAuthConfirmationUiHotfix } from '../scripts/auth-confirmation-ui-hotfix-audit.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function loadParser() {
  const source = fs.readFileSync(path.join(root, 'src/utils/auth-callback.ts'), 'utf8')
    .replace("import 'react-native-url-polyfill/auto';", '');
  const transformed = await transform(source, { loader: 'ts', format: 'esm', target: 'node22' });
  return import(`data:text/javascript;base64,${Buffer.from(transformed.code).toString('base64')}`);
}

test('Auth confirmation/UI hotfix source audit has no findings', () => {
  assert.deepEqual(auditAuthConfirmationUiHotfix(root), []);
});

test('Android confirmation callback accepts a Supabase session fragment', async () => {
  const { parseAuthCallbackUrl } = await loadParser();
  assert.deepEqual(
    parseAuthCallbackUrl('pulsechat://auth/confirm#access_token=access-secret&refresh_token=refresh-secret&type=signup'),
    { kind: 'session', accessToken: 'access-secret', refreshToken: 'refresh-secret' },
  );
});

test('Android confirmation callback accepts a verified token-hash link', async () => {
  const { parseAuthCallbackUrl } = await loadParser();
  assert.deepEqual(
    parseAuthCallbackUrl('pulsechat://auth/confirm?token_hash=confirmation-secret&type=email'),
    { kind: 'token-hash', tokenHash: 'confirmation-secret', type: 'email' },
  );
});

test('Android confirmation callback rejects foreign, incomplete and expired links safely', async () => {
  const { parseAuthCallbackUrl } = await loadParser();
  assert.match(parseAuthCallbackUrl('https://example.com/auth/confirm#access_token=a&refresh_token=b').message, /not for PulseChat/);
  assert.match(parseAuthCallbackUrl('pulsechat://auth/confirm').message, /incomplete|used/);
  const expired = parseAuthCallbackUrl('pulsechat://auth/confirm#error=access_denied&error_description=Token%20expired');
  assert.match(expired.message, /expired/);
  assert.equal(JSON.stringify(expired).includes('access_denied'), false);
});
