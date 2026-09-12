import { supabase } from '@/lib/supabase';
import { getConversationSummary } from '@/services/conversation-service';
import type {
  CallJoinCredentials,
  CallSessionStatus,
  IncomingVideoCall,
  IncomingVoiceCall,
  OutgoingVideoCall,
  OutgoingVoiceCall,
  VoiceCallState,
} from '@/types/call';

const callStatuses = new Set<CallSessionStatus>([
  'ringing',
  'accepted',
  'active',
  'declined',
  'cancelled',
  'missed',
  'ended',
  'failed',
]);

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
    'Too many call attempts. Please wait and try again.',
  ];
  return allowedMessages.includes(message)
    ? message
    : 'Unable to start this voice call right now.';
}

function isCallSessionStatus(value: unknown): value is CallSessionStatus {
  return typeof value === 'string' && callStatuses.has(value as CallSessionStatus);
}

function safeCallActionError(message: string | undefined) {
  const allowedMessages = [
    'Authentication required.',
    'Incoming call unavailable.',
    'Voice call unavailable.',
    'Video call unavailable.',
    'This call has already been answered.',
    'Answer the call before joining.',
  ];
  return message && allowedMessages.includes(message)
    ? message
    : 'Unable to update this voice call right now.';
}

function parseCallState(value: unknown, callSessionId: string): VoiceCallState {
  const row = value as Partial<VoiceCallState> | null | undefined;
  if (
    !row
    || row.call_session_id !== callSessionId
    || !isCallSessionStatus(row.status)
    || typeof row.version !== 'number'
  ) {
    throw new Error('PulseChat received an invalid voice-call state.');
  }
  return {
    call_session_id: row.call_session_id,
    status: row.status,
    answered_at: isNonEmptyString(row.answered_at) ? row.answered_at : null,
    connected_at: isNonEmptyString(row.connected_at) ? row.connected_at : null,
    ended_at: isNonEmptyString(row.ended_at) ? row.ended_at : null,
    version: row.version,
  };
}

function dispatchIncomingCallPush(callSessionId: string) {
  void supabase.functions.invoke('send-call-push', {
    body: { callSessionId },
  }).then(({ error }) => {
    if (error) console.warn('Unable to dispatch the incoming-call alert.');
  }).catch(() => {
    console.warn('Unable to dispatch the incoming-call alert.');
  });
}

async function runCallAction(
  action:
    | 'accept_my_incoming_voice_call'
    | 'decline_my_incoming_voice_call'
    | 'mark_my_voice_call_connected'
    | 'end_my_voice_call',
  callSessionId: string,
) {
  if (!callSessionId) throw new Error('A call session is required.');
  const { data, error } = await supabase.rpc(action, {
    target_call_session_id: callSessionId,
  });
  if (error) throw new Error(safeCallActionError(error.message));
  return parseCallState(data?.[0], callSessionId);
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
  dispatchIncomingCallPush(call.call_session_id);
  return call;
}

export async function startOutgoingVideoCall(
  conversationId: string,
): Promise<OutgoingVideoCall> {
  if (!conversationId) throw new Error('A direct conversation is required.');

  const { data, error } = await supabase.rpc('start_outgoing_video_call', {
    target_conversation_id: conversationId,
  });
  if (error) throw new Error(safeCallStartError(error.message));

  const call = data?.[0];
  if (!call || call.call_type !== 'video' || call.status !== 'ringing') {
    throw new Error('PulseChat could not start this video call.');
  }
  dispatchIncomingCallPush(call.call_session_id);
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

export async function getMyIncomingVideoCall(): Promise<IncomingVideoCall | null> {
  const { data, error } = await supabase.rpc('get_my_incoming_video_call', {});
  if (error) throw new Error('Unable to check incoming video calls right now.');

  const call = data?.[0];
  if (!call) return null;
  if (
    !isNonEmptyString(call.call_session_id)
    || !isNonEmptyString(call.conversation_id)
    || !isNonEmptyString(call.caller_user_id)
    || !isNonEmptyString(call.callee_user_id)
    || call.call_type !== 'video'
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

export async function acceptMyIncomingVoiceCall(callSessionId: string) {
  return runCallAction('accept_my_incoming_voice_call', callSessionId);
}

export async function declineMyIncomingVoiceCall(callSessionId: string) {
  return runCallAction('decline_my_incoming_voice_call', callSessionId);
}

export async function markMyVoiceCallConnected(callSessionId: string) {
  return runCallAction('mark_my_voice_call_connected', callSessionId);
}

export async function endMyVoiceCall(callSessionId: string) {
  return runCallAction('end_my_voice_call', callSessionId);
}

async function runVideoCallAction(
  action:
    | 'accept_my_incoming_video_call'
    | 'decline_my_incoming_video_call'
    | 'mark_my_video_call_connected'
    | 'end_my_video_call',
  callSessionId: string,
) {
  if (!callSessionId) throw new Error('A call session is required.');
  const { data, error } = await supabase.rpc(action, {
    target_call_session_id: callSessionId,
  });
  if (error) throw new Error(safeCallActionError(error.message));
  return parseCallState(data?.[0], callSessionId);
}

export async function acceptMyIncomingVideoCall(callSessionId: string) {
  return runVideoCallAction('accept_my_incoming_video_call', callSessionId);
}

export async function declineMyIncomingVideoCall(callSessionId: string) {
  return runVideoCallAction('decline_my_incoming_video_call', callSessionId);
}

export async function markMyVideoCallConnected(callSessionId: string) {
  return runVideoCallAction('mark_my_video_call_connected', callSessionId);
}

export async function endMyVideoCall(callSessionId: string) {
  return runVideoCallAction('end_my_video_call', callSessionId);
}

export async function getMyVoiceCallState(
  callSessionId: string,
): Promise<VoiceCallState | null> {
  if (!callSessionId) return null;
  const { data, error } = await supabase
    .from('call_sessions')
    .select('id, status, answered_at, connected_at, ended_at, version')
    .eq('id', callSessionId)
    .maybeSingle();
  if (error) throw new Error('Unable to check this voice call right now.');
  if (!data) return null;
  return parseCallState({ ...data, call_session_id: data.id }, callSessionId);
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
