import { createClient } from 'npm:@supabase/supabase-js@2.111.0';
import { readLimitedText } from '../_shared/read-call-request.mjs';

type CallRow = {
  id: string;
  caller_user_id: string;
  callee_user_id: string;
  call_type: 'voice' | 'video';
  status: string;
  ring_expires_at: string;
};

type PushClaim = {
  user_id: string;
  expo_push_token: string;
};

type ExpoTicket = {
  status?: 'ok' | 'error';
  id?: string;
  message?: string;
  details?: { error?: string };
};

const EXPO_PUSH_ENDPOINT = 'https://exp.host/--/api/v2/push/send';
const EXPO_RETRY_DELAYS_MS = [500, 1_500];
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...CORS_HEADERS },
  });
}

function isUuid(value: unknown): value is string {
  return typeof value === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function getAdminKey() {
  const direct = Deno.env.get('SUPABASE_SECRET_KEY')
    ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (direct) return direct;

  const namedSecrets = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (namedSecrets) {
    try {
      const parsed = JSON.parse(namedSecrets) as Record<string, string>;
      const value = Object.values(parsed).find((candidate) => candidate?.length > 0);
      if (value) return value;
    } catch {
      // Fall through to the explicit configuration error below.
    }
  }
  throw new Error('Supabase server secret is unavailable.');
}

function getPublicKey() {
  return Deno.env.get('SUPABASE_ANON_KEY')
    ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY')
    ?? Deno.env.get('SB_PUBLISHABLE_KEY')
    ?? null;
}

async function postExpoMessages(messages: Record<string, unknown>[]) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Accept-Encoding': 'gzip, deflate',
  };
  const accessToken = Deno.env.get('EXPO_ACCESS_TOKEN');
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  for (let attempt = 0; attempt <= EXPO_RETRY_DELAYS_MS.length; attempt += 1) {
    const response = await fetch(EXPO_PUSH_ENDPOINT, {
      method: 'POST',
      headers,
      body: JSON.stringify(messages),
      signal: AbortSignal.timeout(8000),
    });
    if (response.ok) {
      const result = await response.json() as { data?: ExpoTicket[] };
      return Array.isArray(result.data) ? result.data : [];
    }

    const retryable = response.status === 429 || response.status >= 500;
    if (!retryable || attempt >= EXPO_RETRY_DELAYS_MS.length) {
      throw new Error(`Expo Push Service HTTP ${response.status}.`);
    }
    await new Promise((resolve) => setTimeout(resolve, EXPO_RETRY_DELAYS_MS[attempt]));
  }
  return [];
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (req.method !== 'POST') return jsonResponse({ ok: false, error: 'Method not allowed.' }, 405);

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const publicKey = getPublicKey();
    const authorization = req.headers.get('Authorization');
    if (!supabaseUrl || !publicKey || !authorization) {
      return jsonResponse({ ok: false, error: 'Authentication required.' }, 401);
    }

    const body = await readLimitedText(req).catch(() => null);
    let payload: { callSessionId?: unknown } | null;
    try { payload = body ? JSON.parse(body) : null; } catch { payload = null; }
    if (!isUuid(payload?.callSessionId)) {
      return jsonResponse({ ok: false, error: 'A valid call session is required.' }, 400);
    }

    const authClient = createClient(supabaseUrl, publicKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: authorization } },
    });
    const { data: userData, error: userError } = await authClient.auth.getUser();
    if (userError || !userData.user) {
      return jsonResponse({ ok: false, error: 'Authentication required.' }, 401);
    }

    const { data: callData, error: callError } = await authClient
      .from('call_sessions')
      .select('id,caller_user_id,callee_user_id,call_type,status,ring_expires_at')
      .eq('id', payload.callSessionId)
      .maybeSingle();
    const call = callData as CallRow | null;
    if (
      callError
      || !call
      || call.caller_user_id !== userData.user.id
      || call.status !== 'ringing'
      || (call.call_type !== 'voice' && call.call_type !== 'video')
      || Date.parse(call.ring_expires_at) <= Date.now()
    ) {
      return jsonResponse({ ok: false, error: 'Ringing call unavailable.' }, 403);
    }

    const admin = createClient(supabaseUrl, getAdminKey(), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const [{ data: profile }, { data: preferences, error: preferenceError }, { data: claims, error: claimError }] = await Promise.all([
      admin
        .from('profiles')
        .select('display_name')
        .eq('id', call.caller_user_id)
        .maybeSingle(),
      admin.from('call_preferences').select('show_caller_on_lock_screen').eq('user_id', call.callee_user_id).maybeSingle(),
      admin.rpc('claim_call_push_deliveries', {
        target_call_session_id: call.id,
      }),
    ]);
    if (claimError) throw new Error('Unable to claim call notification delivery.');

    const claimed = (claims ?? []) as PushClaim[];
    if (claimed.length === 0) {
      return jsonResponse({ ok: true, sent: 0, errors: 0, skipped: 'already sent or no Android token' });
    }

    const callerName = typeof profile?.display_name === 'string' && profile.display_name.trim()
      ? profile.display_name.trim().slice(0, 80)
      : 'PulseChat contact';
    const ttl = Math.max(1, Math.min(45, Math.ceil((Date.parse(call.ring_expires_at) - Date.now()) / 1000)));
    const messages = claimed.map((claim) => ({
      to: claim.expo_push_token,
      sound: 'incoming_call.wav',
      title: !preferenceError && preferences?.show_caller_on_lock_screen === true ? `${callerName} is calling` : 'Incoming PulseChat call',
      body: call.call_type === 'video' ? 'Incoming video call' : 'Incoming voice call',
      data: {
        type: 'incoming_call',
        callSessionId: call.id,
        callType: call.call_type,
      },
      channelId: 'calls_v2',
      categoryId: 'incoming_call',
      collapseId: `pulsechat-call-${call.id}`,
      tag: `pulsechat-call-${call.id}`,
      priority: 'high',
      ttl,
    }));

    const tickets = await postExpoMessages(messages);
    let sent = 0;
    let errors = 0;
    const invalidTokens: string[] = [];
    const updates = claimed.map((claim, index) => {
      const ticket = tickets[index];
      const ok = ticket?.status === 'ok';
      if (ok) sent += 1;
      else errors += 1;
      if (ticket?.details?.error === 'DeviceNotRegistered') {
        invalidTokens.push(claim.expo_push_token);
      }
      return {
        call_session_id: call.id,
        user_id: claim.user_id,
        expo_push_token: claim.expo_push_token,
        status: ok ? 'ticketed' : 'error',
        ticket_id: ticket?.id ?? null,
        error_code: ticket?.details?.error ?? (ticket ? 'EXPO_TICKET_ERROR' : 'MISSING_TICKET'),
        error_message: ok ? null : (ticket?.message ?? 'Expo Push Service returned no ticket.').slice(0, 500),
        updated_at: new Date().toISOString(),
      };
    });

    await admin
      .from('call_push_delivery_log')
      .upsert(updates, { onConflict: 'call_session_id,expo_push_token' });
    if (invalidTokens.length > 0) {
      await admin
        .from('push_tokens')
        .update({ enabled: false, updated_at: new Date().toISOString() })
        .in('expo_push_token', invalidTokens);
    }

    return jsonResponse({ ok: errors === 0, sent, errors });
  } catch {
    console.error('PulseChat call push dispatch failed safely.');
    return jsonResponse({ ok: false, error: 'Call notification dispatch failed.' }, 500);
  }
});
