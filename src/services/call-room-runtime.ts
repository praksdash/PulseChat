import type { CallJoinCredentials, OutgoingVoiceRoom } from '@/types/call';

// Metro selects call-room-runtime.native.ts for Android. Keeping this fallback
// free of LiveKit imports preserves static Web rendering and the Android-only
// scope selected in Phase 27.1.
export async function connectOutgoingVoiceRoom(
  _credentials: CallJoinCredentials,
): Promise<OutgoingVoiceRoom> {
  throw new Error('Voice calls are supported only in the PulseChat Android build.');
}
