import { Room, RoomEvent, Track } from 'livekit-client';

import {
  initializeCallMediaRuntime,
  setCallSpeakerEnabled,
  startCallAudioSession,
  stopCallAudioSession,
} from '@/services/call-media-runtime';
import {
  startCallForegroundService,
  stopCallForegroundService,
} from '@/services/call-background-runtime';
import type {
  CallJoinCredentials,
  CallVideoTracks,
  OutgoingVoiceRoom,
  VideoCallRoom,
} from '@/types/call';

type ActiveRoomLease = {
  id: number;
  kind: 'voice' | 'video';
  detachListeners: () => void;
};

// Reuse one Room for the process lifetime. Creating a Room for every call can
// leave Android WebRTC network callbacks and video renderers waiting for GC.
// The lifecycle queue also prevents a late teardown from an unmounted screen
// from stopping the audio/video session owned by a newer call.
let sharedRoom: Room | null = null;
function getSharedRoom(): Room {
  initializeCallMediaRuntime();
  sharedRoom ??= new Room({ adaptiveStream: true, dynacast: true });
  return sharedRoom;
}
let nextRoomLeaseId = 0;
let activeRoomLease: ActiveRoomLease | null = null;
let roomLifecycleTail: Promise<void> = Promise.resolve();

function runRoomLifecycle<T>(operation: () => Promise<T>): Promise<T> {
  const result = roomLifecycleTail.then(operation, operation);
  roomLifecycleTail = result.then(() => undefined, () => undefined);
  return result;
}

function assertActiveRoom(leaseId: number, label: string) {
  if (activeRoomLease?.id !== leaseId) throw new Error(`This ${label} call has ended.`);
}

function roomControl<T>(leaseId: number, operation: () => Promise<T>) {
  return runRoomLifecycle(async () => { assertActiveRoom(leaseId, 'current'); return operation(); });
}

async function stopRoomMedia(kind: 'voice' | 'video') {
  if (!sharedRoom) return;
  if (kind === 'video') {
    await sharedRoom.localParticipant.setCameraEnabled(false).catch(() => undefined);
  }
  await sharedRoom.localParticipant.setMicrophoneEnabled(false).catch(() => undefined);
  await sharedRoom.disconnect().catch(() => undefined);
  await stopCallForegroundService().catch(() => undefined);
  await stopCallAudioSession().catch(() => undefined);
}

async function releaseActiveRoom(leaseId: number) {
  await runRoomLifecycle(async () => {
    if (activeRoomLease?.id !== leaseId) return;
    const lease = activeRoomLease;
    activeRoomLease = null;
    lease.detachListeners();
    await stopRoomMedia(lease.kind);
  });
}

function attachRoomListeners(leaseId: number, detachListeners: () => void) {
  if (activeRoomLease?.id !== leaseId) {
    detachListeners();
    return;
  }
  activeRoomLease.detachListeners = detachListeners;
}

async function acquireRoom(
  credentials: CallJoinCredentials,
  kind: 'voice' | 'video',
  signal?: AbortSignal,
): Promise<{ leaseId: number; room: Room }> {
  return runRoomLifecycle(async () => {
    if (signal?.aborted) throw new Error('Call connection was cancelled.');
    // A duplicate route must not steal an active call's media.
    if (activeRoomLease) {
      throw new Error('A call is already open on this device.');
    }

    const room = getSharedRoom();
    const cancelConnect = () => { void room.disconnect().catch(() => undefined); };
    signal?.addEventListener('abort', cancelConnect, { once: true });
    try {
      await startCallAudioSession();
      if (signal?.aborted) throw new Error('Call connection was cancelled.');
      await startCallForegroundService();
      await room.connect(credentials.serverUrl, credentials.token, { autoSubscribe: true });
      if (signal?.aborted) throw new Error('Call connection was cancelled.');
      await room.localParticipant.setMicrophoneEnabled(true);
      if (kind === 'video') {
        await room.localParticipant.setCameraEnabled(true, { facingMode: 'user' });
      }
      if (signal?.aborted) throw new Error('Call connection was cancelled.');
    } catch (error) {
      await stopRoomMedia(kind);
      throw error;
    } finally {
      signal?.removeEventListener('abort', cancelConnect);
    }

    const leaseId = ++nextRoomLeaseId;
    activeRoomLease = { id: leaseId, kind, detachListeners: () => undefined };
    return { leaseId, room };
  });
}

export async function connectOutgoingVoiceRoom(
  credentials: CallJoinCredentials,
  signal?: AbortSignal,
): Promise<OutgoingVoiceRoom> {
  const { leaseId, room } = await acquireRoom(credentials, 'voice', signal);

  let disconnected = false;
  let disconnectPromise: Promise<void> | undefined;
  return {
    setMicrophoneMuted: async (muted) => {
      if (disconnected) throw new Error('This voice call has ended.');
      assertActiveRoom(leaseId, 'voice');
      await roomControl(leaseId, () => room.localParticipant.setMicrophoneEnabled(!muted));
    },
    setSpeakerEnabled: async (enabled) => {
      if (disconnected) throw new Error('This voice call has ended.');
      assertActiveRoom(leaseId, 'voice');
      await roomControl(leaseId, () => setCallSpeakerEnabled(enabled));
    },
    disconnect: () => {
      if (disconnectPromise) return disconnectPromise;
      disconnected = true;
      disconnectPromise = releaseActiveRoom(leaseId);
      return disconnectPromise;
    },
  };
}

export async function connectOutgoingVideoRoom(
  credentials: CallJoinCredentials,
  signal?: AbortSignal,
): Promise<VideoCallRoom> {
  const { leaseId, room } = await acquireRoom(credentials, 'video', signal);

  let disconnected = false;
  let disconnectPromise: Promise<void> | undefined;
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

  const observedRoomEvents = [
    RoomEvent.LocalTrackPublished,
    RoomEvent.LocalTrackUnpublished,
    RoomEvent.TrackSubscribed,
    RoomEvent.TrackUnsubscribed,
    RoomEvent.TrackMuted,
    RoomEvent.TrackUnmuted,
    RoomEvent.ParticipantConnected,
    RoomEvent.ParticipantDisconnected,
  ];
  for (const event of observedRoomEvents) {
    room.on(event, publishTracks);
  }
  const detachRoomListeners = () => {
    observedRoomEvents.forEach((event) => room.off(event, publishTracks));
    trackListeners.clear();
  };
  attachRoomListeners(leaseId, detachRoomListeners);

  return {
    setMicrophoneMuted: async (muted) => {
      if (disconnected) throw new Error('This video call has ended.');
      assertActiveRoom(leaseId, 'video');
      await roomControl(leaseId, () => room.localParticipant.setMicrophoneEnabled(!muted));
    },
    setSpeakerEnabled: async (enabled) => {
      if (disconnected) throw new Error('This video call has ended.');
      assertActiveRoom(leaseId, 'video');
      await roomControl(leaseId, () => setCallSpeakerEnabled(enabled));
    },
    setCameraEnabled: async (enabled) => {
      if (disconnected) throw new Error('This video call has ended.');
      assertActiveRoom(leaseId, 'video');
      await roomControl(leaseId, () => room.localParticipant.setCameraEnabled(enabled, {
        facingMode: facingMode === 'front' ? 'user' : 'environment',
      }));
      publishTracks();
    },
    switchCamera: () => roomControl(leaseId, async () => {
      if (disconnected) throw new Error('This video call has ended.');
      assertActiveRoom(leaseId, 'video');
      const publication = room.localParticipant.getTrackPublication(Track.Source.Camera);
      const cameraTrack = publication?.videoTrack;
      if (!cameraTrack || publication.isMuted) {
        throw new Error('Turn on the camera before switching it.');
      }
      const nextFacingMode = facingMode === 'front' ? 'back' : 'front';
      const expectedNativeFacing = nextFacingMode === 'front' ? 'user' : 'environment';

      // Await LiveKit's public restart operation. React Native WebRTC's private
      // `_switchCamera()` returns before its async constraint change completes,
      // which allowed the UI mirror state to change even when Android kept the
      // same physical camera. restartTrack reacquires the requested camera and
      // replaces the published sender track before this method reports success.
      await cameraTrack.restartTrack({ facingMode: expectedNativeFacing });

      const resolvedNativeFacing = cameraTrack.mediaStreamTrack.getSettings().facingMode;
      if (resolvedNativeFacing && resolvedNativeFacing !== expectedNativeFacing) {
        throw new Error('Android did not switch to the requested physical camera.');
      }
      facingMode = nextFacingMode;
      publishTracks();
      return facingMode;
    }),
    subscribeVideoTracks: (listener) => {
      trackListeners.add(listener);
      listener(currentTracks());
      return () => trackListeners.delete(listener);
    },
    disconnect: () => {
      if (disconnectPromise) return disconnectPromise;
      disconnected = true;
      detachRoomListeners();
      disconnectPromise = releaseActiveRoom(leaseId);
      return disconnectPromise;
    },
  };
}
