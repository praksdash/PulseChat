import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTypeScript } from './helpers/load-typescript.mjs';

const recovery = loadTypeScript('src/utils/password-recovery.ts', { 'react-native-url-polyfill/auto': {} }, { URL, URLSearchParams });
const presentation = loadTypeScript('src/utils/chat-presentation.ts');
const validation = loadTypeScript('src/utils/auth-validation.ts');
const callback = 'pulsechat://auth/reset-password';
function service(factory) {
  return loadTypeScript('src/services/password-recovery-service.ts', {
    '@supabase/supabase-js': { createClient: factory },
    '@/utils/password-recovery': recovery,
    '@/utils/auth-validation': validation,
  }, { process: { env: { EXPO_PUBLIC_SUPABASE_URL: 'https://example.supabase.co', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'public-test-key' } } });
}

test('Fallback display names use known usernames and preserve named groups and unavailable accounts', () => {
  assert.equal(presentation.conversationDisplayName({ display_name: 'PulseChat User', username: 'prakash', kind: 'direct' }), '@prakash');
  assert.equal(presentation.conversationDisplayName({ display_name: 'Prakash', username: 'prakash', kind: 'direct' }), 'Prakash');
  assert.equal(presentation.conversationDisplayName({ display_name: 'Family', username: null, kind: 'group' }), 'Family');
  assert.equal(presentation.conversationDisplayName({ display_name: '', username: null, kind: 'direct' }), 'PulseChat User');
});

test('Avatar initials handle punctuation and Unicode; fallback palettes remain readable with white text', () => {
  assert.equal(presentation.avatarInitials('Tanvra · General'), 'TG');
  assert.equal(presentation.avatarInitials('ପ୍ରକାଶ Dash'), 'ପD');
  assert.equal(presentation.avatarInitials('  '), 'P');
  assert.equal(presentation.avatarColor(' FAMILY '), presentation.avatarColor('family'));
  const luminance = hex => {
    const channels = hex.slice(1).match(/../g).map(x => parseInt(x, 16) / 255).map(x => x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
    return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
  };
  for (const color of presentation.AVATAR_COLORS) assert.ok(1.05 / (luminance(color) + .05) >= 4.5, color);
});

test('Recovery accepts only app recovery links with complete session or token-hash credentials', () => {
  const session = recovery.parsePasswordRecovery(callback + '#type=recovery&access_token=test-access&refresh_token=test-refresh');
  assert.equal(session.kind, 'session');
  assert.equal(session.accessToken, 'test-access');
  assert.equal(recovery.parsePasswordRecovery(callback + '?type=recovery&token_hash=test-hash').kind, 'token-hash');
  for (const url of [
    'https://untrusted.example/auth/reset-password?type=recovery&token_hash=test',
    'pulsechat://auth/confirm?type=recovery&token_hash=test',
    callback + '?type=signup&token_hash=test',
    callback + '#type=recovery&access_token=test',
    callback + '?type=recovery#type=signup&token_hash=test',
    callback + '?type=recovery&error=expired&token_hash=test',
    callback + '?type=recovery&token_hash=' + 'x'.repeat(17000),
  ]) assert.throws(() => recovery.parsePasswordRecovery(url), url);
});

test('Password validation requires a matching password without silently trimming it', () => {
  assert.match(recovery.validateRecoveryPassword('short', 'short'), /8 characters/);
  assert.match(recovery.validateRecoveryPassword('password123', 'different'), /match/);
  assert.equal(recovery.validateRecoveryPassword('  pass phrase  ', '  pass phrase  '), null);
});

test('Reset requests normalize email and use the recovery redirect; failures remain generic', async () => {
  const calls = []; let status = null;
  const api = service((url, key, options) => {
    assert.equal(options.auth.persistSession, false);
    assert.equal(options.auth.detectSessionInUrl, false);
    return { auth: { resetPasswordForEmail: async (...args) => { calls.push(args); return { error: status ? { status, message: 'private server detail' } : null }; } } };
  });
  await assert.rejects(api.requestPasswordRecovery('invalid-email'), /valid email/);
  assert.equal(calls.length, 0);
  await api.requestPasswordRecovery(' user@example.com ');
  assert.equal(calls[0][0], 'user@example.com');
  assert.equal(calls[0][1].redirectTo, callback);
  status = 429;
  await assert.rejects(api.requestPasswordRecovery('user@example.com'), /wait/);
  status = 500;
  await assert.rejects(api.requestPasswordRecovery('user@example.com'), /Check your connection/);
});

test('Only verified recovery authorizes update; simultaneous recoveries stay on their own isolated client', async () => {
  const calls = []; let count = 0;
  const api = service((url, key, options) => {
    const id = ++count;
    assert.match(options.auth.storageKey, /^pulsechat-password-recovery:\d+$/);
    assert.equal(options.auth.persistSession, false);
    assert.equal(options.auth.autoRefreshToken, false);
    return { auth: {
      verifyOtp: async args => { calls.push({ id, verify: args }); return { data: { session: {} }, error: null }; },
      setSession: async args => { calls.push({ id, session: args }); return { data: { session: {} }, error: null }; },
      updateUser: async args => { calls.push({ id, update: args }); return { error: null }; },
    } };
  });
  await assert.rejects(api.beginPasswordRecovery(callback + '?type=signup&token_hash=x'), /reset link/);
  assert.equal(count, 0);
  const a = await api.beginPasswordRecovery(callback + '?type=recovery&token_hash=test-hash');
  const b = await api.beginPasswordRecovery(callback + '#type=recovery&access_token=test-access&refresh_token=test-refresh');
  await assert.rejects(a.updatePassword('short', 'short'), /8 characters/);
  assert.equal(calls.filter(x => x.update).length, 0);
  await b.updatePassword('  new phrase  ', '  new phrase  ');
  await a.updatePassword('another-password', 'another-password');
  assert.equal(calls.filter(x => x.update)[0].id, 2);
  assert.equal(calls.filter(x => x.update)[0].update.password, '  new phrase  ');
  assert.equal(calls.filter(x => x.update)[1].id, 1);
  await assert.rejects(a.updatePassword('another-password', 'another-password'), /no longer available/);
});

test('Expired or rejected recovery never exposes an update operation', async () => {
  let updates = 0;
  const api = service(() => ({ auth: {
    verifyOtp: async () => ({ data: { session: null }, error: { message: 'expired' } }),
    updateUser: async () => { updates++; return { error: null }; },
  } }));
  await assert.rejects(api.beginPasswordRecovery(callback + '?type=recovery&token_hash=test'), /expired/);
  assert.equal(updates, 0);
});

test('An in-flight password update rejects duplicate submits and allows retry after server failure', async () => {
  let resolveUpdate; let attempts = 0;
  const pending = new Promise(resolve => { resolveUpdate = resolve; });
  const api = service(() => ({ auth: {
    verifyOtp: async () => ({ data: { session: {} }, error: null }),
    updateUser: async () => { attempts++; return attempts === 1 ? pending : { error: null }; },
  } }));
  const authorized = await api.beginPasswordRecovery(callback + '?type=recovery&token_hash=test');
  const first = authorized.updatePassword('new-password', 'new-password');
  await assert.rejects(authorized.updatePassword('new-password', 'new-password'), /no longer available/);
  resolveUpdate({ error: { message: 'server failure' } });
  await assert.rejects(first, /Unable to update/);
  await authorized.updatePassword('new-password', 'new-password');
  assert.equal(attempts, 2);
});
