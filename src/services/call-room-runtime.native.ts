import { Room, RoomEvent, Track } from 'livekit-client';

import {
  setCallSpeakerEnabled,
  startCallAudioSession,
  stopCallAudioSession,
} from '@/services/call-media-runtime';
import type {
  CallJoinCredentials,
  CallVideoTracks,
  OutgoingVoiceRoom,
  VideoCallRoom,
} from '@/types/call';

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
    setMicrophoneMuted: async (muted) => {
      if (disconnected) throw new Error('This voice call has ended.');
      await room.localParticipant.setMicrophoneEnabled(!muted);
    },
    setSpeakerEnabled: async (enabled) => {
      if (disconnected) throw new Error('This voice call has ended.');
      await setCallSpeakerEnabled(enabled);
    },
    disconnect: async () => {
      if (disconnected) return;
      disconnected = true;
      await room.localParticipant.setMicrophoneEnabled(false).catch(() => undefined);
      await room.disconnect().catch(() => undefined);
      await stopCallAudioSession().catch(() => undefined);
    },
  };
}

export async function connectOutgoingVideoRoom(
  credentials: CallJoinCredentials,
): Promise<VideoCallRoom> {
  await startCallAudioSession();

  const room = new Room({ adaptiveStream: true, dynacast: true });
  try {
    await room.connect(credentials.serverUrl, credentials.token, { autoSubscribe: true });
    await room.localParticipant.setMicrophoneEnabled(true);
    await room.localParticipant.setCameraEnabled(true, { facingMode: 'user' });
  } catch (error) {
    await room.disconnect().catch(() => undefined);
    await stopCallAudioSession().catch(() => undefined);
    throw error;
  }

  let disconnected = false;
  let facingMode: 'front' | 'back' = 'front';
  const trackListeners = new Set<(tracks: CallVideoTracks) => void>();

  const currentTracks = (): CallVideoTracks => {
    const localPublication = room.localParticipant.getTrackPublication(Track.Source.Camera);
    const remoteParticipant = room.remoteParticipants.values().next().value;
    const remotePublication = remoteParticipant?.getTrackPublication(Track.Source.Camera);
    return {
      local: localPublication
        ? {
            participant: room.localParticipant,
            publication: localPublication,
            source: Track.Source.Camera,
          }
        : null,
      remote: remoteParticipant && remotePublication
        ? {
            participant: remoteParticipant,
            publication: remotePublication,
            source: Track.Source.Camera,
          }
        : null,
    };
  };

  const publishTracks = () => {
    const tracks = currentTracks();
    trackListeners.forEach((listener) => listener(tracks));
  };

  for (const event of [
    RoomEvent.LocalTrackPublished,
    RoomEvent.LocalTrackUnpublished,
    RoomEvent.TrackSubscribed,
    RoomEvent.TrackUnsubscribed,
    RoomEvent.TrackMuted,
    RoomEvent.TrackUnmuted,
    RoomEvent.ParticipantConnected,
    RoomEvent.ParticipantDisconnected,
  ]) {
    room.on(event, publishTracks);
  }

  return {
    setMicrophoneMuted: async (muted) => {
      if (disconnected) throw new Error('This video call has ended.');
      await room.localParticipant.setMicrophoneEnabled(!muted);
    },
    setSpeakerEnabled: async (enabled) => {
      if (disconnected) throw new Error('This video call has ended.');
      await setCallSpeakerEnabled(enabled);
    },
    setCameraEnabled: async (enabled) => {
      if (disconnected) throw new Error('This video call has ended.');
      await room.localParticipant.setCameraEnabled(enabled, {
        facingMode: facingMode === 'front' ? 'user' : 'environment',
      });
      publishTracks();
    },
    switchCamera: async () => {
      if (disconnected) throw new Error('This video call has ended.');
      const publication = room.localParticipant.getTrackPublication(Track.Source.Camera);
      const cameraTrack = publication?.videoTrack;
      if (!cameraTrack || publication.isMuted) {
        throw new Error('Turn on the camera before switching it.');
      }
      const nextFacingMode = facingMode === 'front' ? 'back' : 'front';
      await cameraTrack.mediaStreamTrack.applyConstraints({
        facingMode: nextFacingMode === 'front' ? 'user' : 'environment',
      });
      facingMode = nextFacingMode;
      publishTracks();
      return facingMode;
    },
    subscribeVideoTracks: (listener) => {
      trackListeners.add(listener);
      listener(currentTracks());
      return () => trackListeners.delete(listener);
    },
    disconnect: async () => {
      if (disconnected) return;
      disconnected = true;
      trackListeners.clear();
      await room.localParticipant.setCameraEnabled(false).catch(() => undefined);
      await room.localParticipant.setMicrophoneEnabled(false).catch(() => undefined);
      await room.disconnect().catch(() => undefined);
      await stopCallAudioSession().catch(() => undefined);
    },
  };
}
