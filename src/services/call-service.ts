import { supabase } from '@/lib/supabase';
import { getConversationSummary } from '@/services/conversation-service';
import type { CallJoinCredentials, IncomingVoiceCall, OutgoingVoiceCall } from '@/types/call';

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function safeCallStartError(message: string | undefined) {
  if (!message) return 'Unable to start this voice call right now.';
  const allowedMessages = [
    'You or this contact is already in a call.',
    'Calling is unavailable for this contact.',
    'Direct conversation unavailable.',
    'Call recipient unavailable.',
    'Authentication required.',
  ];
  return allowedMessages.includes(message)
    ? message
    : 'Unable to start this voice call right now.';
}

export async function startOutgoingVoiceCall(
  conversationId: string,
): Promise<OutgoingVoiceCall> {
  if (!conversationId) throw new Error('A direct conversation is required.');

  const { data, error } = await supabase.rpc('start_outgoing_voice_call', {
    target_conversation_id: conversationId,
  });
  if (error) throw new Error(safeCallStartError(error.message));

  const call = data?.[0];
  if (!call || call.call_type !== 'voice' || call.status !== 'ringing') {
    throw new Error('PulseChat could not start this voice call.');
  }
  return call;
}

export async function cancelMyOutgoingCall(callSessionId: string) {
  if (!callSessionId) return;

  const { error } = await supabase.rpc('cancel_my_outgoing_call', {
    target_call_session_id: callSessionId,
  });
  if (error) throw new Error(error.message);
}

export async function getMyIncomingVoiceCall(): Promise<IncomingVoiceCall | null> {
  const { data, error } = await supabase.rpc('get_my_incoming_voice_call', {});
  if (error) throw new Error('Unable to check incoming calls right now.');

  const call = data?.[0];
  if (!call) return null;
  if (
    !isNonEmptyString(call.call_session_id)
    || !isNonEmptyString(call.conversation_id)
    || !isNonEmptyString(call.caller_user_id)
    || !isNonEmptyString(call.callee_user_id)
    || call.call_type !== 'voice'
    || call.status !== 'ringing'
    || !isNonEmptyString(call.ring_expires_at)
    || Date.parse(call.ring_expires_at) <= Date.now()
  ) {
    return null;
  }

  const summary = await getConversationSummary(call.conversation_id);
  if (
    !summary
    || summary.kind !== 'direct'
    || summary.peer_user_id !== call.caller_user_id
    || !isNonEmptyString(summary.display_name)
  ) {
    return null;
  }

  return {
    ...call,
    caller_display_name: summary.display_name,
    caller_avatar_path: summary.avatar_path,
  };
}

export async function issueCallJoinCredentials(
  callSessionId: string,
): Promise<CallJoinCredentials> {
  if (!callSessionId) throw new Error('A call session is required.');

  const { data, error } = await supabase.functions.invoke('issue-call-token', {
    body: { callSessionId },
  });
  if (error) {
    throw new Error(
      isNonEmptyString(data?.error) ? data.error : 'Unable to connect this call securely.',
    );
  }

  if (
    data?.ok !== true
    || !isNonEmptyString(data.callSessionId)
    || data.callSessionId !== callSessionId
    || !isNonEmptyString(data.roomName)
    || !isNonEmptyString(data.serverUrl)
    || !data.serverUrl.startsWith('wss://')
    || !isNonEmptyString(data.token)
    || !isNonEmptyString(data.expiresAt)
  ) {
    throw new Error(
      isNonEmptyString(data?.error) ? data.error : 'Invalid calling-service response.',
    );
  }

  return {
    callSessionId: data.callSessionId,
    roomName: data.roomName,
    serverUrl: data.serverUrl,
    token: data.token,
    expiresAt: data.expiresAt,
  };
}
