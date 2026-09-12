import type { CallJoinCredentials, OutgoingVoiceRoom, VideoCallRoom } from '@/types/call';

// Metro selects call-room-runtime.native.ts for Android. Keeping this fallback
// free of LiveKit imports preserves static Web rendering and the Android-only
// scope selected in Phase 27.1.
export async function connectOutgoingVoiceRoom(
  _credentials: CallJoinCredentials,
  _signal?: AbortSignal,
): Promise<OutgoingVoiceRoom> {
  throw new Error('Voice calls are supported only in the PulseChat Android build.');
}

export async function connectOutgoingVideoRoom(
  _credentials: CallJoinCredentials,
  _signal?: AbortSignal,
): Promise<VideoCallRoom> {
  throw new Error('Video calls are supported only in the PulseChat Android build.');
}
