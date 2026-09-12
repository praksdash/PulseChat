import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, BackHandler, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  VideoCallControls,
  VideoCallStage,
  type VideoCallBusyControl,
} from '@/components/calls';
import { AppButton, AppText } from '@/components/ui';
import { connectOutgoingVideoRoom } from '@/services/call-room-runtime';
import {
  cancelMyOutgoingCall,
  endMyVideoCall,
  issueCallJoinCredentials,
  markMyVideoCallConnected,
} from '@/services/call-service';
import { monitorMyVoiceCall } from '@/services/call-state-monitor';
import { useAppTheme } from '@/theme';
import type {
  CallSessionStatus,
  CallVideoTracks,
  VideoCallRoom,
} from '@/types/call';

type CallStage = 'connecting' | 'calling' | 'joining' | 'active' | 'ending' | 'error';

const terminalStatuses = new Set<CallSessionStatus>([
  'declined',
  'cancelled',
  'missed',
  'ended',
  'failed',
]);

const emptyTracks: CallVideoTracks = { local: null, remote: null };

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default function VideoCallScreen() {
  const theme = useAppTheme();
  const params = useLocalSearchParams<{
    callSessionId?: string | string[];
    conversationId?: string | string[];
    peerName?: string | string[];
    ringExpiresAt?: string | string[];
  }>();
  const callSessionId = firstParam(params.callSessionId);
  const conversationId = firstParam(params.conversationId);
  const peerName = firstParam(params.peerName) ?? 'PulseChat contact';
  const ringExpiresAt = firstParam(params.ringExpiresAt);

  const [stage, setStage] = useState<CallStage>('connecting');
  const [callStatus, setCallStatus] = useState<CallSessionStatus>('ringing');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [controlError, setControlError] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeakerEnabled, setIsSpeakerEnabled] = useState(true);
  const [isCameraEnabled, setIsCameraEnabled] = useState(true);
  const [frontCamera, setFrontCamera] = useState(true);
  const [busyControl, setBusyControl] = useState<VideoCallBusyControl>(null);
  const [tracks, setTracks] = useState<CallVideoTracks>(emptyTracks);
  const roomRef = useRef<VideoCallRoom | null>(null);
  const unsubscribeTracksRef = useRef<(() => void) | null>(null);
  const callStatusRef = useRef<CallSessionStatus>('ringing');
  const cameraEnabledRef = useRef(true);
  const backgroundPausedCameraRef = useRef(false);
  const finalizingRef = useRef(false);
  const connectionRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  const returnToConversation = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    if (conversationId) {
      router.replace({
        pathname: '/chat/[conversationId]',
        params: { conversationId, name: peerName },
      });
      return;
    }
    router.replace('/chats');
  }, [conversationId, peerName]);

  const disconnectRoom = useCallback(async () => {
    connectionRef.current?.abort();
    unsubscribeTracksRef.current?.();
    unsubscribeTracksRef.current = null;
    const room = roomRef.current;
    roomRef.current = null;
    if (mountedRef.current) setTracks(emptyTracks);
    await room?.disconnect().catch(() => undefined);
  }, []);

  const finishFromRemote = useCallback(async () => {
    if (finalizingRef.current) return;
    finalizingRef.current = true;
    if (mountedRef.current) setStage('ending');
    await disconnectRoom();
    if (mountedRef.current) returnToConversation();
  }, [disconnectRoom, returnToConversation]);

  const finishByUser = useCallback(async () => {
    if (finalizingRef.current) return;
    finalizingRef.current = true;
    if (mountedRef.current) {
      setBusyControl('end');
      setStage('ending');
    }
    await disconnectRoom();

    if (callSessionId) {
      if (callStatusRef.current === 'ringing') {
        await cancelMyOutgoingCall(callSessionId)
          .catch(() => endMyVideoCall(callSessionId))
          .catch(() => undefined);
      } else {
        await endMyVideoCall(callSessionId).catch(() => undefined);
      }
    }
    if (mountedRef.current) returnToConversation();
  }, [callSessionId, disconnectRoom, returnToConversation]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!callSessionId) {
      setErrorMessage('This video-call link is invalid.');
      setStage('error');
      return undefined;
    }

    return monitorMyVoiceCall(callSessionId, ({ status }) => {
      callStatusRef.current = status;
      setCallStatus(status);
      if (terminalStatuses.has(status)) {
        void finishFromRemote();
      } else if (status === 'active') {
        setStage('active');
      } else if (status === 'accepted') {
        setStage('joining');
      } else if (roomRef.current) {
        setStage('calling');
      }
    });
  }, [callSessionId, finishFromRemote]);

  useEffect(() => {
    if (!callSessionId) return undefined;

    let disposed = false;
    const connection = new AbortController();
    connectionRef.current = connection;
    void (async () => {
      try {
        const credentials = await issueCallJoinCredentials(callSessionId);
        const room = await connectOutgoingVideoRoom(credentials, connection.signal);
        if (disposed || finalizingRef.current) {
          await room.disconnect();
          return;
        }
        roomRef.current = room;
        unsubscribeTracksRef.current = room.subscribeVideoTracks((nextTracks) => {
          if (!disposed && mountedRef.current) setTracks(nextTracks);
        });
        await room.setSpeakerEnabled(true).catch(() => undefined);
        const state = await markMyVideoCallConnected(callSessionId);
        if (disposed || finalizingRef.current) return;
        if (terminalStatuses.has(state.status)) { await finishFromRemote(); return; }
        callStatusRef.current = state.status;
        setCallStatus(state.status);
        setStage(
          state.status === 'active'
            ? 'active'
            : state.status === 'accepted'
              ? 'joining'
              : 'calling',
        );
      } catch (error) {
        if (disposed || finalizingRef.current) return;
        await disconnectRoom();
        await endMyVideoCall(callSessionId).catch(() => undefined);
        setErrorMessage(
          error instanceof Error ? error.message : 'Unable to connect this video call.',
        );
        setStage('error');
      }
    })();

    return () => {
      disposed = true;
      connection.abort();
      unsubscribeTracksRef.current?.();
      unsubscribeTracksRef.current = null;
      const room = roomRef.current;
      roomRef.current = null;
      void room?.disconnect();
    };
  }, [callSessionId, disconnectRoom, finishFromRemote]);

  useEffect(() => {
    if (!ringExpiresAt || callStatus !== 'ringing') return undefined;
    const deadline = Date.parse(ringExpiresAt);
    if (!Number.isFinite(deadline)) return undefined;
    const timer = setTimeout(
      () => void finishByUser(),
      Math.max(0, deadline - Date.now()) + 150,
    );
    return () => clearTimeout(timer);
  }, [callStatus, finishByUser, ringExpiresAt]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      void finishByUser();
      return true;
    });
    return () => subscription.remove();
  }, [finishByUser]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      const room = roomRef.current;
      if (!room || finalizingRef.current) return;

      if (state !== 'active') {
        if (!cameraEnabledRef.current) return;
        backgroundPausedCameraRef.current = true;
        cameraEnabledRef.current = false;
        if (mountedRef.current) setIsCameraEnabled(false);
        void room.setCameraEnabled(false).catch(() => undefined);
        return;
      }

      if (!backgroundPausedCameraRef.current) return;
      backgroundPausedCameraRef.current = false;
      void room.setCameraEnabled(true).then(() => {
        cameraEnabledRef.current = true;
        if (mountedRef.current) setIsCameraEnabled(true);
      }).catch(() => {
        if (mountedRef.current) setControlError('Tap Camera to resume video.');
      });
    });
    return () => subscription.remove();
  }, []);

  const toggleMute = useCallback(async () => {
    const room = roomRef.current;
    if (!room || busyControl) return;
    const nextMuted = !isMuted;
    setBusyControl('mute');
    setControlError(null);
    try {
      await room.setMicrophoneMuted(nextMuted);
      setIsMuted(nextMuted);
    } catch {
      setControlError('Unable to change the microphone right now.');
    } finally {
      setBusyControl(null);
    }
  }, [busyControl, isMuted]);

  const toggleSpeaker = useCallback(async () => {
    const room = roomRef.current;
    if (!room || busyControl) return;
    const nextSpeaker = !isSpeakerEnabled;
    setBusyControl('speaker');
    setControlError(null);
    try {
      await room.setSpeakerEnabled(nextSpeaker);
      setIsSpeakerEnabled(nextSpeaker);
    } catch {
      setControlError('That audio output is unavailable on this phone.');
    } finally {
      setBusyControl(null);
    }
  }, [busyControl, isSpeakerEnabled]);

  const toggleCamera = useCallback(async () => {
    const room = roomRef.current;
    if (!room || busyControl) return;
    const nextEnabled = !isCameraEnabled;
    setBusyControl('camera');
    setControlError(null);
    try {
      await room.setCameraEnabled(nextEnabled);
      cameraEnabledRef.current = nextEnabled;
      backgroundPausedCameraRef.current = false;
      setIsCameraEnabled(nextEnabled);
    } catch {
      setControlError('Unable to change the camera right now.');
    } finally {
      setBusyControl(null);
    }
  }, [busyControl, isCameraEnabled]);

  const switchCamera = useCallback(async () => {
    const room = roomRef.current;
    if (!room || busyControl || !isCameraEnabled) return;
    setBusyControl('switch');
    setControlError(null);
    try {
      const facing = await room.switchCamera();
      setFrontCamera(facing === 'front');
    } catch {
      setControlError('Unable to switch cameras on this phone.');
    } finally {
      setBusyControl(null);
    }
  }, [busyControl, isCameraEnabled]);

  const statusLabel = stage === 'connecting'
    ? 'Connecting securely…'
    : stage === 'calling'
      ? 'Calling…'
      : stage === 'joining'
        ? 'Connecting video…'
        : stage === 'active'
          ? 'Video call connected'
          : 'Ending call…';

  if (stage === 'error') {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.colors.background }]}> 
        <View style={styles.errorContent}>
          <AppText variant="title" style={styles.centerText}>{peerName}</AppText>
          <AppText tone="danger" style={styles.centerText} accessibilityRole="alert">
            {errorMessage ?? 'Unable to connect this video call.'}
          </AppText>
          <View style={styles.errorAction}>
            <AppButton label="Back to chat" variant="secondary" onPress={returnToConversation} />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.colors.background }]}> 
      <View style={styles.content}>
        <VideoCallStage
          tracks={tracks}
          peerName={peerName}
          cameraEnabled={isCameraEnabled}
          frontCamera={frontCamera}
        />

        <View style={[styles.statusOverlay, { backgroundColor: theme.colors.surface }]}> 
          <AppText variant="bodyStrong" numberOfLines={1}>{peerName}</AppText>
          <View style={styles.statusRow} accessibilityLiveRegion="polite">
            {stage === 'connecting' || stage === 'joining' ? (
              <ActivityIndicator size="small" color={theme.colors.primary} />
            ) : null}
            <AppText tone={stage === 'active' ? 'success' : 'secondary'}>{statusLabel}</AppText>
          </View>
          {controlError ? (
            <AppText tone="danger" variant="caption" accessibilityRole="alert">
              {controlError}
            </AppText>
          ) : null}
        </View>

        <View style={[styles.controlsOverlay, { backgroundColor: theme.colors.surface }]}> 
          <VideoCallControls
            isMuted={isMuted}
            isSpeakerEnabled={isSpeakerEnabled}
            isCameraEnabled={isCameraEnabled}
            mediaDisabled={stage !== 'active'}
            busyControl={busyControl}
            onToggleMute={() => void toggleMute()}
            onToggleSpeaker={() => void toggleSpeaker()}
            onToggleCamera={() => void toggleCamera()}
            onSwitchCamera={() => void switchCamera()}
            onEnd={() => void finishByUser()}
          />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { flex: 1 },
  centerText: { textAlign: 'center' },
  errorContent: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 18, paddingHorizontal: 28 },
  errorAction: { width: '100%', maxWidth: 300, marginTop: 12 },
  statusOverlay: {
    position: 'absolute',
    top: 14,
    left: 16,
    right: 142,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 4,
  },
  statusRow: { minHeight: 22, flexDirection: 'row', alignItems: 'center', gap: 8 },
  controlsOverlay: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 18,
    borderRadius: 22,
    paddingHorizontal: 12,
    paddingVertical: 14,
  },
});
