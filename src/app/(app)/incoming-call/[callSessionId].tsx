import { useActiveCallTime } from '@/hooks/use-active-call-time';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Vibration,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { VoiceCallControls } from '@/components/calls';
import { AppButton, AppIcon, AppText, Avatar } from '@/components/ui';
import {
  consumeIncomingCallNotificationAction,
  subscribeToIncomingCallNotificationActions,
} from '@/services/call-notification-actions';
import { requestCallPermissions } from '@/services/call-media-runtime';
import { connectOutgoingVoiceRoom } from '@/services/call-room-runtime';
import {
  acceptMyIncomingVoiceCall,
  declineMyIncomingVoiceCall,
  endMyVoiceCall,
  getMyIncomingVoiceCall,
  issueCallJoinCredentials,
  markMyVoiceCallConnected,
} from '@/services/call-service';
import { monitorMyVoiceCall } from '@/services/call-state-monitor';
import { getAvatarPublicUrl } from '@/services/profile-service';
import { useAppTheme } from '@/theme';
import type { CallSessionStatus, IncomingVoiceCall, VoiceCallRoom } from '@/types/call';

type IncomingCallStage = 'ringing' | 'answering' | 'joining' | 'active' | 'ending' | 'error';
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

export default function IncomingVoiceCallScreen() {
  const theme = useAppTheme();
  const params = useLocalSearchParams<{ callSessionId?: string | string[] }>();
  const callSessionId = firstParam(params.callSessionId);
  const [call, setCall] = useState<IncomingVoiceCall | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [stage, setStage] = useState<IncomingCallStage>('ringing');
  const elapsed = useActiveCallTime(callSessionId, stage === 'active');
  const [isSilenced, setIsSilenced] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeakerEnabled, setIsSpeakerEnabled] = useState(false);
  const [busyControl, setBusyControl] = useState<BusyControl>(null);
  const ringtoneRef = useRef<AudioPlayer | null>(null);
  const roomRef = useRef<VoiceCallRoom | null>(null);
  const stageRef = useRef<IncomingCallStage>('ringing');
  const localAnswerRef = useRef(false);
  const finalizingRef = useRef(false);
  const connectionRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  const updateStage = useCallback((nextStage: IncomingCallStage) => {
    stageRef.current = nextStage;
    if (mountedRef.current) setStage(nextStage);
  }, []);

  const returnToPrevious = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace('/chats');
  }, []);

  const silenceRingtone = useCallback(() => {
    setIsSilenced(true);
    const ringtone = ringtoneRef.current;
    ringtone?.pause();
    void ringtone?.seekTo(0).catch(() => undefined);
    Vibration.cancel();
  }, []);

  const disconnectRoom = useCallback(async () => {
    connectionRef.current?.abort();
    const room = roomRef.current;
    roomRef.current = null;
    await room?.disconnect().catch(() => undefined);
  }, []);

  const finishFromRemote = useCallback(async () => {
    if (finalizingRef.current) return;
    finalizingRef.current = true;
    updateStage('ending');
    silenceRingtone();
    await disconnectRoom();
    if (mountedRef.current) returnToPrevious();
  }, [disconnectRoom, returnToPrevious, silenceRingtone, updateStage]);

  const endByUser = useCallback(async () => {
    if (finalizingRef.current) return;
    finalizingRef.current = true;
    setBusyControl('end');
    updateStage('ending');
    silenceRingtone();
    await disconnectRoom();
    if (callSessionId) await endMyVoiceCall(callSessionId).catch(() => undefined);
    if (mountedRef.current) returnToPrevious();
  }, [callSessionId, disconnectRoom, returnToPrevious, silenceRingtone, updateStage]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      connectionRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    let active = true;
    void getMyIncomingVoiceCall()
      .then((incomingCall) => {
        if (!active) return;
        setCall(
          incomingCall?.call_session_id === callSessionId
            ? incomingCall
            : null,
        );
      })
      .catch((error) => {
        if (active) console.warn('Unable to load incoming voice call:', error);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [callSessionId]);

  useEffect(() => {
    if (!call || stage !== 'ringing' || isSilenced || Platform.OS !== 'android') {
      return undefined;
    }

    const ringtone = createAudioPlayer(
      require('../../../../assets/audio/incoming_call.wav'),
      { updateInterval: 1000, keepAudioSessionActive: false },
    );
    ringtoneRef.current = ringtone;
    ringtone.loop = true;
    ringtone.volume = 0.72;
    let active = true;
    void setAudioModeAsync({
      allowsRecording: false,
      interruptionMode: 'doNotMix',
      playsInSilentMode: true,
      shouldPlayInBackground: false,
    }).then(() => {
      if (active) ringtone.play();
    }).catch((error) => {
      console.warn('Unable to play incoming-call ringtone:', error);
    });
    Vibration.vibrate([0, 650, 450, 650, 1450], true);

    return () => {
      active = false;
      ringtone.pause();
      void ringtone.seekTo(0).catch(() => undefined);
      ringtone.remove();
      if (ringtoneRef.current === ringtone) ringtoneRef.current = null;
      Vibration.cancel();
    };
  }, [call, isSilenced, stage]);

  useEffect(() => {
    if (!call || stage !== 'ringing') return undefined;
    const deadline = Date.parse(call.ring_expires_at);
    if (!Number.isFinite(deadline)) return undefined;

    const timer = setTimeout(() => {
      void getMyIncomingVoiceCall().finally(() => void finishFromRemote());
    }, Math.max(0, deadline - Date.now()) + 150);
    return () => clearTimeout(timer);
  }, [call, finishFromRemote, stage]);

  useEffect(() => {
    if (!callSessionId || !call) return undefined;
    return monitorMyVoiceCall(callSessionId, ({ status }) => {
      if (terminalStatuses.has(status)) {
        void finishFromRemote();
      } else if (status === 'active') {
        if (localAnswerRef.current) updateStage('active');
        else void finishFromRemote();
      } else if (status === 'accepted') {
        if (localAnswerRef.current) updateStage('joining');
        else void finishFromRemote();
      }
    });
  }, [call, callSessionId, finishFromRemote, updateStage]);

  useEffect(() => {
    if (!call) return undefined;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active' && stageRef.current === 'ringing') silenceRingtone();
    });
    return () => subscription.remove();
  }, [call, silenceRingtone]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      void endByUser();
      return true;
    });
    return () => subscription.remove();
  }, [endByUser]);

  const answerCall = useCallback(async () => {
    if (!callSessionId || finalizingRef.current || stageRef.current !== 'ringing') return;
    localAnswerRef.current = true;
    updateStage('answering');
    silenceRingtone();
    setErrorMessage(null);
    let accepted = false;
    const connection = new AbortController();
    connectionRef.current = connection;

    try {
      const permission = await requestCallPermissions('voice');
      if (!mountedRef.current || finalizingRef.current || connection.signal.aborted) return;
      if (!permission.canStart) {
        localAnswerRef.current = false;
        updateStage('ringing');
        setErrorMessage(
          permission.microphone === 'blocked'
            ? 'Allow Microphone in Android Settings to answer calls.'
            : 'Microphone permission is required to answer this call.',
        );
        return;
      }

      const acceptedState = await acceptMyIncomingVoiceCall(callSessionId);
      if (acceptedState.status !== 'accepted' && acceptedState.status !== 'active') {
        throw new Error('This incoming call is no longer available.');
      }
      accepted = true;
      updateStage('joining');

      const credentials = await issueCallJoinCredentials(callSessionId);
      const room = await connectOutgoingVoiceRoom(credentials, connection.signal);
      if (!mountedRef.current || finalizingRef.current) {
        await room.disconnect();
        return;
      }
      roomRef.current = room;
      const connectedState = await markMyVoiceCallConnected(callSessionId);
      if (terminalStatuses.has(connectedState.status)) {
        await finishFromRemote();
        return;
      }
      updateStage(connectedState.status === 'active' ? 'active' : 'joining');
    } catch (error) {
      await disconnectRoom();
      if (accepted) await endMyVoiceCall(callSessionId).catch(() => undefined);
      if (!mountedRef.current || finalizingRef.current) return;
      localAnswerRef.current = false;
      setErrorMessage(
        error instanceof Error ? error.message : 'Unable to answer this voice call.',
      );
      updateStage('error');
    }
  }, [
    callSessionId,
    disconnectRoom,
    finishFromRemote,
    silenceRingtone,
    updateStage,
  ]);

  useEffect(() => {
    if (!call || !callSessionId) return undefined;
    const consumeAction = () => {
      const action = consumeIncomingCallNotificationAction(callSessionId);
      if (action?.action === 'answer') void answerCall();
    };
    consumeAction();
    return subscribeToIncomingCallNotificationActions((action) => {
      if (action.callSessionId === callSessionId) consumeAction();
    });
  }, [answerCall, call, callSessionId]);

  const declineCall = useCallback(async () => {
    if (!callSessionId || finalizingRef.current || stageRef.current !== 'ringing') return;
    finalizingRef.current = true;
    updateStage('ending');
    silenceRingtone();
    setErrorMessage(null);
    try {
      await declineMyIncomingVoiceCall(callSessionId);
      if (mountedRef.current) returnToPrevious();
    } catch (error) {
      finalizingRef.current = false;
      setErrorMessage(
        error instanceof Error ? error.message : 'Unable to decline this voice call.',
      );
      updateStage('ringing');
    }
  }, [callSessionId, returnToPrevious, silenceRingtone, updateStage]);

  const toggleMute = useCallback(async () => {
    const room = roomRef.current;
    if (!room || busyControl) return;
    const nextMuted = !isMuted;
    setBusyControl('mute');
    setErrorMessage(null);
    try {
      await room.setMicrophoneMuted(nextMuted);
      setIsMuted(nextMuted);
    } catch {
      setErrorMessage('Unable to change the microphone right now.');
    } finally {
      setBusyControl(null);
    }
  }, [busyControl, isMuted]);

  const toggleSpeaker = useCallback(async () => {
    const room = roomRef.current;
    if (!room || busyControl) return;
    const nextSpeaker = !isSpeakerEnabled;
    setBusyControl('speaker');
    setErrorMessage(null);
    try {
      await room.setSpeakerEnabled(nextSpeaker);
      setIsSpeakerEnabled(nextSpeaker);
    } catch {
      setErrorMessage('That audio output is unavailable on this phone.');
    } finally {
      setBusyControl(null);
    }
  }, [busyControl, isSpeakerEnabled]);

  if (isLoading) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.colors.background }]}> 
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
          <AppText tone="secondary">Checking incoming call…</AppText>
        </View>
      </SafeAreaView>
    );
  }

  if (!call) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.colors.background }]}> 
        <View style={styles.centered}>
          <AppIcon
            name={{ ios: 'phone.down.fill', android: 'phone_missed', web: 'phone_missed' }}
            size={52}
            color={theme.colors.textSecondary}
          />
          <AppText variant="title" style={styles.centerText}>Call no longer available</AppText>
          <AppText tone="secondary" style={styles.centerText}>
            This incoming call was cancelled or has expired.
          </AppText>
          <View style={styles.backAction}>
            <AppButton label="Back to chats" variant="secondary" onPress={returnToPrevious} />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  const callStatusText = stage === 'ringing'
    ? isSilenced ? 'Incoming voice call · silenced' : 'Incoming voice call…'
    : stage === 'answering'
      ? 'Preparing microphone…'
      : stage === 'joining'
        ? 'Connecting audio…'
        : stage === 'active'
          ? 'Voice call connected'
          : stage === 'ending'
            ? 'Ending call…'
            : 'Unable to connect this call';

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.colors.background }]}> 
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.identity}>
          <Avatar
            name={call.caller_display_name}
            uri={getAvatarPublicUrl(call.caller_avatar_path)}
            size={96}
          />
          <AppText variant="title" numberOfLines={2} style={styles.centerText}>
            {call.caller_display_name}
          </AppText>
          <View style={styles.statusRow} accessibilityLiveRegion="polite">
            {stage === 'answering' || stage === 'joining' ? (
              <ActivityIndicator size="small" color={theme.colors.primary} />
            ) : null}
            <AppText style={styles.statusText} tone={stage === 'active' ? 'success' : 'secondary'}>
              {callStatusText}
            </AppText>
          </View>
          {elapsed ? <AppText variant="heading" tone="secondary" style={styles.timer}>{elapsed}</AppText> : null}
          {errorMessage ? (
            <AppText tone="danger" variant="caption" style={styles.centerText} accessibilityRole="alert">
              {errorMessage}
            </AppText>
          ) : null}
        </View>

        {stage === 'ringing' ? (
          <View style={styles.incomingActions}>
            <View style={styles.incomingAction}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Decline incoming voice call"
                onPress={() => void declineCall()}
                style={({ pressed }) => [
                  styles.roundAction,
                  { backgroundColor: theme.colors.danger, opacity: pressed ? 0.78 : 1 },
                ]}>
                <AppIcon
                  name={{ ios: 'phone.down.fill', android: 'call_end', web: 'call_end' }}
                  size={30}
                  color={theme.colors.onDanger}
                />
              </Pressable>
              <AppText variant="caption" tone="secondary">Decline</AppText>
            </View>

            <View style={styles.incomingAction}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Silence incoming call ringtone"
                accessibilityState={{ disabled: isSilenced }}
                disabled={isSilenced}
                onPress={silenceRingtone}
                style={({ pressed }) => [
                  styles.roundAction,
                  {
                    backgroundColor: theme.colors.surfaceMuted,
                    borderColor: theme.colors.border,
                    borderWidth: 1,
                    opacity: isSilenced ? 0.5 : pressed ? 0.76 : 1,
                  },
                ]}>
                <AppIcon
                  name={{ ios: 'speaker.slash.fill', android: 'volume_off', web: 'volume_off' }}
                  size={28}
                  color={theme.colors.primary}
                />
              </Pressable>
              <AppText variant="caption" tone="secondary">
                {isSilenced ? 'Silenced' : 'Silence'}
              </AppText>
            </View>

            <View style={styles.incomingAction}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Answer incoming voice call"
                onPress={() => void answerCall()}
                style={({ pressed }) => [
                  styles.roundAction,
                  { backgroundColor: theme.colors.success, opacity: pressed ? 0.78 : 1 },
                ]}>
                <AppIcon
                  name={{ ios: 'phone.fill', android: 'call', web: 'call' }}
                  size={30}
                  color={theme.colors.onPrimary}
                />
              </Pressable>
              <AppText variant="caption" tone="secondary">Answer</AppText>
            </View>
          </View>
        ) : stage === 'joining' || stage === 'active' ? (
          <VoiceCallControls
            isMuted={isMuted}
            isSpeakerEnabled={isSpeakerEnabled}
            mediaDisabled={stage !== 'active'}
            busyControl={busyControl}
            onToggleMute={() => void toggleMute()}
            onToggleSpeaker={() => void toggleSpeaker()}
            onEnd={() => void endByUser()}
          />
        ) : stage === 'error' ? (
          <View style={styles.backAction}>
            <AppButton label="Back to chats" variant="secondary" onPress={returnToPrevious} />
          </View>
        ) : (
          <View style={styles.workingAction}>
            <ActivityIndicator size="large" color={theme.colors.primary} />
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
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, paddingHorizontal: 28 },
  identity: { alignItems: 'center', gap: 12, paddingTop: 32, width: '100%' },
  centerText: { textAlign: 'center' },
  timer: { fontVariant: ['tabular-nums'] },
  statusText: { textAlign: 'center', flexShrink: 1 },
  statusRow: { width: '100%', minHeight: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  incomingActions: { width: '100%', maxWidth: 360, flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-around', gap: 12 },
  incomingAction: { minWidth: 78, alignItems: 'center', gap: 9 },
  roundAction: { width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center' },
  backAction: { width: '100%', maxWidth: 300, marginTop: 12 },
  workingAction: { height: 76, alignItems: 'center', justifyContent: 'center' },
  scopeNote: { textAlign: 'center' },
});
