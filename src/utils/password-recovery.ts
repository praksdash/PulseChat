import 'react-native-url-polyfill/auto';

export const PASSWORD_RECOVERY_REDIRECT = 'pulsechat://auth/reset-password';
export type RecoveryPayload =
  | { kind: 'session'; accessToken: string; refreshToken: string }
  | { kind: 'token-hash'; tokenHash: string };

export function isPasswordRecoveryUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'pulsechat:' && !url.username && !url.password && !url.port
      && ((url.hostname === 'auth' && url.pathname === '/reset-password')
        || (!url.hostname && url.pathname === '/auth/reset-password'));
  } catch { return false; }
}

export function parsePasswordRecovery(value: string): RecoveryPayload {
  if (value.length > 16_384 || !isPasswordRecoveryUrl(value)) {
    throw new Error('This reset link is not valid for PulseChat. Request a new email.');
  }
  const url = new URL(value);
  const query = new URLSearchParams(url.search);
  const fragment = new URLSearchParams(url.hash.replace(/^#/, ''));
  // Conflicting query/fragment values must not change the meaning of a link.
  for (const [key, entry] of fragment) {
    if (query.has(key) && query.get(key) !== entry) throw new Error('This reset link is invalid. Request a new email.');
    query.set(key, entry);
  }
  if (query.has('error') || query.has('error_description')) {
    throw new Error('This reset link has expired or was already used. Request a new email.');
  }
  if (query.get('type') !== 'recovery') throw new Error('Use the password reset link from your email.');
  const accessToken = query.get('access_token');
  const refreshToken = query.get('refresh_token');
  if (accessToken && refreshToken) return { kind: 'session', accessToken, refreshToken };
  const tokenHash = query.get('token_hash');
  if (tokenHash) return { kind: 'token-hash', tokenHash };
  throw new Error('This reset link is incomplete. Request a new email.');
}

export function validateRecoveryPassword(password: string, confirmation: string): string | null {
  if (password.length < 8) return 'Use at least 8 characters.';
  if (password !== confirmation) return 'Passwords do not match.';
  return null;
}
