import 'react-native-url-polyfill/auto';

export const AUTH_CONFIRMATION_REDIRECT_URL = 'pulsechat://auth/confirm';

const EMAIL_OTP_TYPES = new Set([
  'signup',
  'invite',
  'magiclink',
  'recovery',
  'email_change',
  'email',
] as const);

export type AuthCallbackPayload =
  | { kind: 'session'; accessToken: string; refreshToken: string }
  | { kind: 'token-hash'; tokenHash: string; type: 'signup' | 'invite' | 'magiclink' | 'recovery' | 'email_change' | 'email' }
  | { kind: 'error'; message: string };

function callbackParameters(url: URL) {
  const parameters = new URLSearchParams(url.search);
  const fragment = new URLSearchParams(url.hash.replace(/^#/, ''));
  fragment.forEach((value, key) => {
    if (!parameters.has(key)) parameters.set(key, value);
  });
  return parameters;
}

function isExpectedCallback(url: URL) {
  return url.protocol === 'pulsechat:'
    && ((url.hostname === 'auth' && url.pathname === '/confirm')
      || (!url.hostname && url.pathname === '/auth/confirm'));
}

export function parseAuthCallbackUrl(value: string): AuthCallbackPayload {
  if (!value || value.length > 16_384) {
    return { kind: 'error', message: 'This confirmation link is invalid.' };
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { kind: 'error', message: 'This confirmation link is invalid.' };
  }

  if (!isExpectedCallback(url)) {
    return { kind: 'error', message: 'This confirmation link is not for PulseChat.' };
  }

  const parameters = callbackParameters(url);
  const callbackError = parameters.get('error_description') ?? parameters.get('error');
  if (callbackError) {
    return {
      kind: 'error',
      message: /expired/i.test(callbackError)
        ? 'This confirmation link has expired. Request a new confirmation email.'
        : 'PulseChat could not confirm this email address.',
    };
  }

  const accessToken = parameters.get('access_token');
  const refreshToken = parameters.get('refresh_token');
  if (accessToken && refreshToken) {
    return { kind: 'session', accessToken, refreshToken };
  }

  const tokenHash = parameters.get('token_hash');
  const type = parameters.get('type');
  if (tokenHash && type && EMAIL_OTP_TYPES.has(type as never)) {
    return {
      kind: 'token-hash',
      tokenHash,
      type: type as Extract<AuthCallbackPayload, { kind: 'token-hash' }>['type'],
    };
  }

  return {
    kind: 'error',
    message: 'This confirmation link is incomplete or has already been used.',
  };
}
