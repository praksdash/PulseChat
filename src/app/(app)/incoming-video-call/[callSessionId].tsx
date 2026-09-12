import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  Platform,
  Pressable,
  StyleSheet,
  Vibration,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton, AppIcon, AppText, Avatar } from '@/components/ui';
import {
  consumeIncomingCallNotificationAction,
  subscribeToIncomingCallNotificationActions,
} from '@/services/call-notification-actions';
import { requestCallPermissions } from '@/services/call-media-runtime';
import {
  acceptMyIncomingVideoCall,
  declineMyIncomingVideoCall,
  endMyVideoCall,
  getMyIncomingVideoCall,
} from '@/services/call-service';
import { monitorMyVoiceCall } from '@/services/call-state-monitor';
import { getAvatarPublicUrl } from '@/services/profile-service';
import { useAppTheme } from '@/theme';
import type { CallSessionStatus, IncomingVideoCall } from '@/types/call';

type IncomingCallStage = 'ringing' | 'answering' | 'ending' | 'error';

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

export default function IncomingVideoCallScreen() {
  const theme = useAppTheme();
  const params = useLocalSearchParams<{ callSessionId?: string | string[] }>();
  const callSessionId = firstParam(params.callSessionId);
  const [call, setCall] = useState<IncomingVideoCall | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [stage, setStage] = useState<IncomingCallStage>('ringing');
  const [isSilenced, setIsSilenced] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const ringtoneRef = useRef<AudioPlayer | null>(null);
  const stageRef = useRef<IncomingCallStage>('ringing');
  const localAnswerRef = useRef(false);
  const finalizingRef = useRef(false);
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

  const finishFromRemote = useCallback(() => {
    if (finalizingRef.current) return;
    finalizingRef.current = true;
    updateStage('ending');
    silenceRingtone();
    if (mountedRef.current) returnToPrevious();
  }, [returnToPrevious, silenceRingtone, updateStage]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    void getMyIncomingVideoCall()
      .then((incomingCall) => {
        if (!active) return;
        setCall(
          incomingCall?.call_session_id === callSessionId
            ? incomingCall
            : null,
        );
      })
      .catch((error) => {
        if (active) console.warn('Unable to load incoming video call:', error);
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
      console.warn('Unable to play incoming video-call ringtone:', error);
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
      void getMyIncomingVideoCall().finally(finishFromRemote);
    }, Math.max(0, deadline - Date.now()) + 150);
    return () => clearTimeout(timer);
  }, [call, finishFromRemote, stage]);

  useEffect(() => {
    if (!callSessionId || !call) return undefined;
    return monitorMyVoiceCall(callSessionId, ({ status }) => {
      if (terminalStatuses.has(status)) {
        finishFromRemote();
      } else if ((status === 'accepted' || status === 'active') && !localAnswerRef.current) {
        finishFromRemote();
      }
    });
  }, [call, callSessionId, finishFromRemote]);

  useEffect(() => {
    if (!call) return undefined;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active' && stageRef.current === 'ringing') silenceRingtone();
    });
    return () => subscription.remove();
  }, [call, silenceRingtone]);

  const declineCall = useCallback(async () => {
    if (!callSessionId || finalizingRef.current || stageRef.current !== 'ringing') return;
    finalizingRef.current = true;
    updateStage('ending');
    silenceRingtone();
    setErrorMessage(null);
    try {
      await declineMyIncomingVideoCall(callSessionId);
      if (mountedRef.current) returnToPrevious();
    } catch (error) {
      finalizingRef.current = false;
      setErrorMessage(
        error instanceof Error ? error.message : 'Unable to decline this video call.',
      );
      updateStage('ringing');
    }
  }, [callSessionId, returnToPrevious, silenceRingtone, updateStage]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      void declineCall();
      return true;
    });
    return () => subscription.remove();
  }, [declineCall]);

  const answerCall = useCallback(async () => {
    if (!callSessionId || !call || finalizingRef.current || stageRef.current !== 'ringing') return;
    localAnswerRef.current = true;
    updateStage('answering');
    silenceRingtone();
    setErrorMessage(null);

    let accepted = false;
    try {
      const permission = await requestCallPermissions('video');
      if (!permission.canStart) {
        localAnswerRef.current = false;
        updateStage('ringing');
        setErrorMessage(
          permission.camera === 'blocked' || permission.microphone === 'blocked'
            ? 'Allow Camera and Microphone in Android Settings to answer video calls.'
            : 'Camera and Microphone permissions are required to answer this video call.',
        );
        return;
      }

      const acceptedState = await acceptMyIncomingVideoCall(callSessionId);
      if (acceptedState.status !== 'accepted' && acceptedState.status !== 'active') {
        throw new Error('This incoming video call is no longer available.');
      }
      accepted = true;

      finalizingRef.current = true;
      router.replace({
        pathname: '/video-call/[callSessionId]',
        params: {
          callSessionId,
          conversationId: call.conversation_id,
          peerName: call.caller_display_name,
        },
      });
    } catch (error) {
      if (accepted) await endMyVideoCall(callSessionId).catch(() => undefined);
      localAnswerRef.current = false;
      setErrorMessage(
        error instanceof Error ? error.message : 'Unable to answer this video call.',
      );
      updateStage('error');
    }
  }, [call, callSessionId, silenceRingtone, updateStage]);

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

  if (isLoading) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.colors.background }]}> 
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
          <AppText tone="secondary">Checking incoming video call…</AppText>
        </View>
      </SafeAreaView>
    );
  }

  if (!call) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.colors.background }]}> 
        <View style={styles.centered}>
          <AppIcon
            name={{ ios: 'video.slash.fill', android: 'videocam_off', web: 'videocam_off' }}
            size={52}
            color={theme.colors.textSecondary}
          />
          <AppText variant="title" style={styles.centerText}>Call no longer available</AppText>
          <AppText tone="secondary" style={styles.centerText}>
            This video call was cancelled or has expired.
          </AppText>
          <View style={styles.backAction}>
            <AppButton label="Back to chats" variant="secondary" onPress={returnToPrevious} />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  const callStatusText = stage === 'ringing'
    ? isSilenced ? 'Incoming video call · silenced' : 'Incoming video call…'
    : stage === 'answering'
      ? 'Preparing camera and microphone…'
      : stage === 'ending'
        ? 'Ending call…'
        : 'Unable to answer this video call';

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.colors.background }]}> 
      <View style={styles.content}>
        <View style={styles.identity}>
          <Avatar
            name={call.caller_display_name}
            uri={getAvatarPublicUrl(call.caller_avatar_path)}
            size={112}
          />
          <AppText variant="title" numberOfLines={2} style={styles.centerText}>
            {call.caller_display_name}
          </AppText>
          <View style={styles.statusRow} accessibilityLiveRegion="polite">
            {stage === 'answering' ? (
              <ActivityIndicator size="small" color={theme.colors.primary} />
            ) : null}
            <AppText tone="secondary">{callStatusText}</AppText>
          </View>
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
                accessibilityLabel="Decline incoming video call"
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
                accessibilityLabel="Silence incoming video call ringtone"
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
                accessibilityLabel="Answer incoming video call"
                onPress={() => void answerCall()}
                style={({ pressed }) => [
                  styles.roundAction,
                  { backgroundColor: theme.colors.success, opacity: pressed ? 0.78 : 1 },
                ]}>
                <AppIcon
                  name={{ ios: 'video.fill', android: 'videocam', web: 'videocam' }}
                  size={30}
                  color={theme.colors.onPrimary}
                />
              </Pressable>
              <AppText variant="caption" tone="secondary">Answer</AppText>
            </View>
          </View>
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
          Private one-to-one video call
        </AppText>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { flex: 1, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 24, paddingVertical: 56 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, paddingHorizontal: 28 },
  identity: { alignItems: 'center', gap: 14, marginTop: 72 },
  centerText: { textAlign: 'center' },
  statusRow: { minHeight: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  incomingActions: { width: '100%', maxWidth: 360, flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-around', gap: 12 },
  incomingAction: { minWidth: 78, alignItems: 'center', gap: 9 },
  roundAction: { width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center' },
  backAction: { width: '100%', maxWidth: 300, marginTop: 12 },
  workingAction: { height: 76, alignItems: 'center', justifyContent: 'center' },
  scopeNote: { textAlign: 'center' },
});
