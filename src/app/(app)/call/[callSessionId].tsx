import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton, AppIcon, AppText, Avatar } from '@/components/ui';
import { connectOutgoingVoiceRoom } from '@/services/call-room-runtime';
import { cancelMyOutgoingCall, issueCallJoinCredentials } from '@/services/call-service';
import { useAppTheme } from '@/theme';
import type { OutgoingVoiceRoom } from '@/types/call';

type CallStage = 'connecting' | 'calling' | 'ending' | 'error';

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
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const roomRef = useRef<OutgoingVoiceRoom | null>(null);
  const finalizingRef = useRef(false);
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

  const finishOutgoingCall = useCallback(async () => {
    if (finalizingRef.current) return;
    finalizingRef.current = true;
    if (mountedRef.current) setStage('ending');

    const room = roomRef.current;
    roomRef.current = null;
    await room?.disconnect().catch(() => undefined);

    if (callSessionId) {
      await cancelMyOutgoingCall(callSessionId).catch(() => undefined);
    }
    if (mountedRef.current) returnToConversation();
  }, [callSessionId, returnToConversation]);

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

    let disposed = false;
    void (async () => {
      try {
        const credentials = await issueCallJoinCredentials(callSessionId);
        const room = await connectOutgoingVoiceRoom(credentials);
        if (disposed) {
          await room.disconnect();
          return;
        }
        roomRef.current = room;
        setStage('calling');
      } catch (error) {
        if (disposed) return;
        await cancelMyOutgoingCall(callSessionId).catch(() => undefined);
        setErrorMessage(
          error instanceof Error ? error.message : 'Unable to connect this voice call.',
        );
        setStage('error');
      }
    })();

    return () => {
      disposed = true;
      const room = roomRef.current;
      roomRef.current = null;
      void room?.disconnect();
    };
  }, [callSessionId]);

  useEffect(() => {
    if (!ringExpiresAt || stage === 'error' || stage === 'ending') return undefined;
    const deadline = Date.parse(ringExpiresAt);
    if (!Number.isFinite(deadline)) return undefined;
    const timer = setTimeout(
      () => void finishOutgoingCall(),
      Math.max(0, deadline - Date.now()) + 150,
    );
    return () => clearTimeout(timer);
  }, [finishOutgoingCall, ringExpiresAt, stage]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      void finishOutgoingCall();
      return true;
    });
    return () => subscription.remove();
  }, [finishOutgoingCall]);

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.colors.background }]}>
      <View style={styles.content}>
        <View style={styles.identity}>
          <Avatar name={peerName} size={112} />
          <AppText variant="title" numberOfLines={2} style={styles.centerText}>
            {peerName}
          </AppText>
          {stage === 'error' ? (
            <AppText tone="danger" style={styles.centerText} accessibilityRole="alert">
              {errorMessage ?? 'Unable to start this voice call.'}
            </AppText>
          ) : (
            <View style={styles.statusRow} accessibilityLiveRegion="polite">
              {stage === 'connecting' ? (
                <ActivityIndicator size="small" color={theme.colors.primary} />
              ) : null}
              <AppText tone="secondary">
                {stage === 'connecting'
                  ? 'Connecting securely…'
                  : stage === 'ending'
                    ? 'Ending call…'
                    : 'Calling…'}
              </AppText>
            </View>
          )}
        </View>

        {stage === 'error' ? (
          <View style={styles.errorAction}>
            <AppButton label="Back to chat" variant="secondary" onPress={returnToConversation} />
          </View>
        ) : (
          <View style={styles.callActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cancel voice call"
              accessibilityState={{ disabled: stage === 'ending', busy: stage === 'ending' }}
              disabled={stage === 'ending'}
              onPress={() => void finishOutgoingCall()}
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
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { flex: 1, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 24, paddingVertical: 56 },
  identity: { alignItems: 'center', gap: 14, marginTop: 72 },
  centerText: { textAlign: 'center' },
  statusRow: { minHeight: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  callActions: { alignItems: 'center', gap: 10 },
  endButton: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center' },
  errorAction: { width: '100%', maxWidth: 300 },
  scopeNote: { textAlign: 'center' },
});
