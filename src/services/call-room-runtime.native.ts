import { Room } from 'livekit-client';

import { startCallAudioSession, stopCallAudioSession } from '@/services/call-media-runtime';
import type { CallJoinCredentials, OutgoingVoiceRoom } from '@/types/call';

export async function connectOutgoingVoiceRoom(
  credentials: CallJoinCredentials,
): Promise<OutgoingVoiceRoom> {
  await startCallAudioSession();

  const room = new Room({ adaptiveStream: true, dynacast: true });
  try {
    await room.connect(credentials.serverUrl, credentials.token, { autoSubscribe: true });
    await room.localParticipant.setMicrophoneEnabled(true);
  } catch (error) {
    await room.disconnect().catch(() => undefined);
    await stopCallAudioSession().catch(() => undefined);
    throw error;
  }

  let disconnected = false;
  return {
    disconnect: async () => {
      if (disconnected) return;
      disconnected = true;
      await room.localParticipant.setMicrophoneEnabled(false).catch(() => undefined);
      await room.disconnect().catch(() => undefined);
      await stopCallAudioSession().catch(() => undefined);
    },
  };
}
