import { useActiveCallTime } from '@/hooks/use-active-call-time';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { VoiceCallControls } from '@/components/calls';
import { AppButton, AppIcon, AppText, Avatar } from '@/components/ui';
import { connectOutgoingVoiceRoom } from '@/services/call-room-runtime';
import {
  cancelMyOutgoingCall,
  endMyVoiceCall,
  issueCallJoinCredentials,
  markMyVoiceCallConnected,
} from '@/services/call-service';
import { monitorMyVoiceCall } from '@/services/call-state-monitor';
import { useAppTheme } from '@/theme';
import type { CallSessionStatus, VoiceCallRoom } from '@/types/call';

type CallStage = 'connecting' | 'calling' | 'joining' | 'active' | 'ending' | 'error';
type BusyControl = 'mute' | 'speaker' | 'end' | null;

const terminalStatuses = new Set<CallSessionStatus>([
  'declined',
  'cancelled',
  'missed',
  'ended',
  'failed',
]);

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default function OutgoingVoiceCallScreen() {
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
  const elapsed = useActiveCallTime(callSessionId, stage === 'active');
  const [callStatus, setCallStatus] = useState<CallSessionStatus>('ringing');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [controlError, setControlError] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeakerEnabled, setIsSpeakerEnabled] = useState(false);
  const [busyControl, setBusyControl] = useState<BusyControl>(null);
  const roomRef = useRef<VoiceCallRoom | null>(null);
  const callStatusRef = useRef<CallSessionStatus>('ringing');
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
    const room = roomRef.current;
    roomRef.current = null;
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
          .catch(() => endMyVoiceCall(callSessionId))
          .catch(() => undefined);
      } else {
        await endMyVoiceCall(callSessionId).catch(() => undefined);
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
      setErrorMessage('This call link is invalid.');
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
        const room = await connectOutgoingVoiceRoom(credentials, connection.signal);
        if (disposed || finalizingRef.current) {
          await room.disconnect();
          return;
        }
        roomRef.current = room;
        const state = await markMyVoiceCallConnected(callSessionId);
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
        await endMyVoiceCall(callSessionId).catch(() => undefined);
        setErrorMessage(
          error instanceof Error ? error.message : 'Unable to connect this voice call.',
        );
        setStage('error');
      }
    })();

    return () => {
      disposed = true;
      connection.abort();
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

  const statusLabel = stage === 'connecting'
    ? 'Connecting securely…'
    : stage === 'calling'
      ? 'Calling…'
      : stage === 'joining'
        ? 'Connecting audio…'
        : stage === 'active'
          ? 'Voice call connected'
          : 'Ending call…';

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.colors.background }]}> 
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.identity}>
          <Avatar name={peerName} size={96} />
          <AppText variant="title" numberOfLines={2} style={styles.centerText}>
            {peerName}
          </AppText>
          {stage === 'error' ? (
            <AppText tone="danger" style={styles.centerText} accessibilityRole="alert">
              {errorMessage ?? 'Unable to start this voice call.'}
            </AppText>
          ) : (
            <View style={styles.statusRow} accessibilityLiveRegion="polite">
              {stage === 'connecting' || stage === 'joining' ? (
                <ActivityIndicator size="small" color={theme.colors.primary} />
              ) : null}
              <AppText style={styles.statusText} tone={stage === 'active' ? 'success' : 'secondary'}>
                {statusLabel}
              </AppText>
            </View>
          )}
          {elapsed ? <AppText variant="heading" tone="secondary" style={styles.timer}>{elapsed}</AppText> : null}
          {controlError ? (
            <AppText tone="danger" variant="caption" accessibilityRole="alert">
              {controlError}
            </AppText>
          ) : null}
        </View>

        {stage === 'error' ? (
          <View style={styles.errorAction}>
            <AppButton label="Back to chat" variant="secondary" onPress={returnToConversation} />
          </View>
        ) : stage === 'joining' || stage === 'active' ? (
          <VoiceCallControls
            isMuted={isMuted}
            isSpeakerEnabled={isSpeakerEnabled}
            mediaDisabled={stage !== 'active'}
            busyControl={busyControl}
            onToggleMute={() => void toggleMute()}
            onToggleSpeaker={() => void toggleSpeaker()}
            onEnd={() => void finishByUser()}
          />
        ) : (
          <View style={styles.callActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cancel voice call"
              accessibilityState={{ disabled: stage === 'ending', busy: stage === 'ending' }}
              disabled={stage === 'ending'}
              onPress={() => void finishByUser()}
              style={({ pressed }) => [
                styles.endButton,
                { backgroundColor: theme.colors.danger, opacity: pressed ? 0.78 : 1 },
              ]}>
              {stage === 'ending' ? (
                <ActivityIndicator color={theme.colors.onDanger} />
              ) : (
                <AppIcon
                  name={{ ios: 'phone.down.fill', android: 'call_end', web: 'call_end' }}
                  size={32}
                  color={theme.colors.onDanger}
                />
              )}
            </Pressable>
            <AppText variant="caption" tone="secondary">Cancel</AppText>
          </View>
        )}

        <AppText variant="micro" tone="tertiary" style={styles.scopeNote}>
          Private one-to-one voice call
        </AppText>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { flexGrow: 1, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 28, gap: 32 },
  identity: { alignItems: 'center', gap: 12, paddingTop: 32, width: '100%' },
  centerText: { textAlign: 'center' },
  timer: { fontVariant: ['tabular-nums'] },
  statusText: { textAlign: 'center', flexShrink: 1 },
  statusRow: { width: '100%', minHeight: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  callActions: { alignItems: 'center', gap: 10 },
  endButton: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center' },
  errorAction: { width: '100%', maxWidth: 300 },
  scopeNote: { textAlign: 'center' },
});
