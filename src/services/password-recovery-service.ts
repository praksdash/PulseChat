import { createClient } from '@supabase/supabase-js';
import { PASSWORD_RECOVERY_REDIRECT, parsePasswordRecovery, validateRecoveryPassword } from '@/utils/password-recovery';
import { validateLogin } from '@/utils/auth-validation';

let recoveryClientSequence = 0;

function recoveryClient() {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !key) throw new Error('Password recovery is unavailable. Please try again later.');
  // Recovery never replaces the main app session or writes tokens to disk.
  // A distinct client also prevents changing another signed-in account's password.
  return createClient(url, key, { auth: {
    persistSession: false, autoRefreshToken: false, detectSessionInUrl: false,
    storageKey: `pulsechat-password-recovery:${++recoveryClientSequence}`, flowType: 'implicit',
  } });
}

export async function requestPasswordRecovery(email: string): Promise<void> {
  const validation = validateLogin(email, 'unused');
  if (validation.email) throw new Error(validation.email);
  const { error } = await recoveryClient().auth.resetPasswordForEmail(email.trim(), {
    redirectTo: PASSWORD_RECOVERY_REDIRECT,
  });
  if (error) throw new Error(error.status === 429
    ? 'Please wait before requesting another reset email.'
    : 'Unable to send the reset email. Check your connection and try again.');
}

export type PasswordRecovery = { updatePassword: (password: string, confirmation: string) => Promise<void> };

export async function beginPasswordRecovery(url: string): Promise<PasswordRecovery> {
  const payload = parsePasswordRecovery(url);
  const client = recoveryClient();
  const result = payload.kind === 'session'
    ? await client.auth.setSession({ access_token: payload.accessToken, refresh_token: payload.refreshToken })
    : await client.auth.verifyOtp({ token_hash: payload.tokenHash, type: 'recovery' });
  if (result.error || !result.data.session) throw new Error('This reset link has expired or was already used. Request a new email.');
  let completed = false;
  let busy = false;
  return {
    async updatePassword(password, confirmation) {
      if (completed || busy) throw new Error('This password reset is no longer available.');
      const validation = validateRecoveryPassword(password, confirmation);
      if (validation) throw new Error(validation);
      busy = true;
      try {
        const { error } = await client.auth.updateUser({ password });
        if (error) throw new Error('Unable to update your password. Try again or request a new reset email.');
        completed = true;
      } finally { busy = false; }
    },
  };
}
