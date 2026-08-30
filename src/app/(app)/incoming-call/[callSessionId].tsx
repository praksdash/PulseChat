import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Platform, Pressable, StyleSheet, Vibration, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton, AppIcon, AppText, Avatar } from '@/components/ui';
import { subscribeToCallSignals } from '@/services/call-events';
import { getMyIncomingVoiceCall } from '@/services/call-service';
import { getAvatarPublicUrl } from '@/services/profile-service';
import { useAppTheme } from '@/theme';
import type { IncomingVoiceCall } from '@/types/call';

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default function IncomingVoiceCallScreen() {
  const theme = useAppTheme();
  const params = useLocalSearchParams<{ callSessionId?: string | string[] }>();
  const callSessionId = firstParam(params.callSessionId);
  const [call, setCall] = useState<IncomingVoiceCall | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSilenced, setIsSilenced] = useState(false);
  const ringtoneRef = useRef<AudioPlayer | null>(null);

  const returnToPrevious = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace('/chats');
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
    if (!call || isSilenced || Platform.OS !== 'android') return undefined;

    const ringtone = createAudioPlayer(
      require('../../../../assets/audio/incoming-call.wav'),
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
  }, [call, isSilenced]);

  useEffect(() => {
    if (!call) return undefined;
    const deadline = Date.parse(call.ring_expires_at);
    if (!Number.isFinite(deadline)) return undefined;

    const timer = setTimeout(() => {
      void getMyIncomingVoiceCall().finally(returnToPrevious);
    }, Math.max(0, deadline - Date.now()) + 150);
    return () => clearTimeout(timer);
  }, [call, returnToPrevious]);

  useEffect(() => subscribeToCallSignals((event) => {
    if (
      event.type === 'call_state_changed'
      && event.callSessionId === callSessionId
      && event.status !== 'ringing'
    ) {
      returnToPrevious();
    }
  }), [callSessionId, returnToPrevious]);

  const silenceRingtone = useCallback(() => {
    setIsSilenced(true);
    const ringtone = ringtoneRef.current;
    ringtone?.pause();
    void ringtone?.seekTo(0).catch(() => undefined);
    Vibration.cancel();
  }, []);

  useEffect(() => {
    if (!call) return undefined;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') silenceRingtone();
    });
    return () => subscription.remove();
  }, [call, silenceRingtone]);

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
          <AppText tone="secondary" accessibilityLiveRegion="polite">
            {isSilenced ? 'Incoming voice call · silenced' : 'Incoming voice call…'}
          </AppText>
        </View>

        <View style={styles.callActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Silence incoming call ringtone"
            accessibilityState={{ disabled: isSilenced }}
            disabled={isSilenced}
            onPress={silenceRingtone}
            style={({ pressed }) => [
              styles.silenceButton,
              {
                backgroundColor: theme.colors.surfaceMuted,
                borderColor: theme.colors.border,
                opacity: isSilenced ? 0.55 : pressed ? 0.76 : 1,
              },
            ]}>
            <AppIcon
              name={{ ios: 'speaker.slash.fill', android: 'volume_off', web: 'volume_off' }}
              size={30}
              color={theme.colors.primary}
            />
          </Pressable>
          <AppText variant="caption" tone="secondary">
            {isSilenced ? 'Silenced' : 'Silence'}
          </AppText>
        </View>

        <AppText variant="micro" tone="tertiary" style={styles.scopeNote}>
          Private one-to-one voice call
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
  callActions: { alignItems: 'center', gap: 10 },
  silenceButton: { width: 76, height: 76, borderRadius: 38, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  backAction: { width: '100%', maxWidth: 300, marginTop: 12 },
  scopeNote: { textAlign: 'center' },
});
