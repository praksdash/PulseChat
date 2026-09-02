export type CallSessionStatus =
  | 'ringing'
  | 'accepted'
  | 'active'
  | 'declined'
  | 'cancelled'
  | 'missed'
  | 'ended'
  | 'failed';

export type CallType = 'voice' | 'video';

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

export type OutgoingVideoCall = Omit<OutgoingVoiceCall, 'call_type'> & {
  call_type: 'video';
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

export type IncomingVideoCall = Omit<IncomingVoiceCall, 'call_type'> & {
  call_type: 'video';
};

export type IncomingCall = IncomingVoiceCall | IncomingVideoCall;

export type VoiceCallState = {
  call_session_id: string;
  status: CallSessionStatus;
  answered_at: string | null;
  connected_at: string | null;
  ended_at: string | null;
  version: number;
};

export type VoiceCallRoom = {
  disconnect: () => Promise<void>;
  setMicrophoneMuted: (muted: boolean) => Promise<void>;
  setSpeakerEnabled: (enabled: boolean) => Promise<void>;
};

export type OutgoingVoiceRoom = VoiceCallRoom;

// Track references stay opaque outside the native adapter so Web/static
// rendering never imports LiveKit or React Native WebRTC types.
export type CallVideoTrackReference = unknown;

export type CallVideoTracks = {
  local: CallVideoTrackReference | null;
  remote: CallVideoTrackReference | null;
};

export type VideoCallRoom = VoiceCallRoom & {
  setCameraEnabled: (enabled: boolean) => Promise<void>;
  switchCamera: () => Promise<'front' | 'back'>;
  subscribeVideoTracks: (
    listener: (tracks: CallVideoTracks) => void,
  ) => () => void;
};
