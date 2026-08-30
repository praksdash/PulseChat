export type CallSessionStatus =
  | 'ringing'
  | 'accepted'
  | 'active'
  | 'declined'
  | 'cancelled'
  | 'missed'
  | 'ended'
  | 'failed';

export type OutgoingVoiceCall = {
  call_session_id: string;
  conversation_id: string;
  caller_user_id: string;
  callee_user_id: string;
  call_type: 'voice';
  status: CallSessionStatus;
  ring_expires_at: string;
  created_at: string;
  version: number;
};

export type CallJoinCredentials = {
  callSessionId: string;
  roomName: string;
  serverUrl: string;
  token: string;
  expiresAt: string;
};

export type IncomingVoiceCall = {
  call_session_id: string;
  conversation_id: string;
  caller_user_id: string;
  callee_user_id: string;
  call_type: 'voice';
  status: 'ringing';
  ring_expires_at: string;
  created_at: string;
  version: number;
  caller_display_name: string;
  caller_avatar_path: string | null;
};

export type OutgoingVoiceRoom = {
  disconnect: () => Promise<void>;
};
