import type { Session } from '@supabase/supabase-js';

import { supabase } from '@/lib/supabase';
import { parseAuthCallbackUrl } from '@/utils/auth-callback';

export type AuthCallbackResult = {
  session: Session | null;
  error: string | null;
};

export async function completeEmailConfirmationCallback(url: string): Promise<AuthCallbackResult> {
  const callback = parseAuthCallbackUrl(url);
  if (callback.kind === 'error') return { session: null, error: callback.message };

  const response = callback.kind === 'session'
    ? await supabase.auth.setSession({
      access_token: callback.accessToken,
      refresh_token: callback.refreshToken,
    })
    : await supabase.auth.verifyOtp({
      token_hash: callback.tokenHash,
      type: callback.type,
    });

  if (response.error || !response.data.session) {
    return {
      session: null,
      error: response.error?.message.toLowerCase().includes('expired')
        ? 'This confirmation link has expired. Register again to receive a new email.'
        : 'PulseChat could not complete email confirmation. The link may have already been used.',
    };
  }

  return { session: response.data.session, error: null };
}
