import { router, type Href } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';

import { useAuth } from '@/hooks/use-auth';
import { subscribeToCallSignals } from '@/services/call-events';
import {
  getMyIncomingVideoCall,
  getMyIncomingVoiceCall,
} from '@/services/call-service';

export function IncomingCallBridge() {
  const { user } = useAuth();
  const activeCallIdRef = useRef<string | null>(null);
  const refreshInFlightRef = useRef<Promise<void> | null>(null);

  const openCurrentIncomingCall = useCallback(async () => {
    if (!user?.id || Platform.OS !== 'android' || AppState.currentState !== 'active') return;
    if (refreshInFlightRef.current) return refreshInFlightRef.current;

    const refresh = (async () => {
      try {
        const [voiceCall, videoCall] = await Promise.all([
          getMyIncomingVoiceCall(),
          getMyIncomingVideoCall(),
        ]);
        const call = voiceCall ?? videoCall;
        if (!call) {
          activeCallIdRef.current = null;
          return;
        }
        if (activeCallIdRef.current === call.call_session_id) return;

        activeCallIdRef.current = call.call_session_id;
        router.push({
          pathname: call.call_type === 'video'
            ? '/incoming-video-call/[callSessionId]'
            : '/incoming-call/[callSessionId]',
          params: { callSessionId: call.call_session_id },
        } as unknown as Href);
      } catch (error) {
        console.warn('Unable to reconcile incoming voice call:', error);
      }
    })();

    refreshInFlightRef.current = refresh;
    try {
      await refresh;
    } finally {
      if (refreshInFlightRef.current === refresh) refreshInFlightRef.current = null;
    }
  }, [user?.id]);

  useEffect(() => {
    activeCallIdRef.current = null;
    if (!user?.id || Platform.OS !== 'android') return undefined;

    const unsubscribeSignals = subscribeToCallSignals((event) => {
      if (event.type === 'incoming_call' && event.calleeUserId === user.id) {
        void openCurrentIncomingCall();
        return;
      }

      if (
        event.type === 'call_state_changed'
        && event.callSessionId === activeCallIdRef.current
        && event.status !== 'ringing'
      ) {
        activeCallIdRef.current = null;
      }
    });

    void openCurrentIncomingCall();
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void openCurrentIncomingCall();
    });

    return () => {
      unsubscribeSignals();
      appStateSubscription.remove();
      activeCallIdRef.current = null;
    };
  }, [openCurrentIncomingCall, user?.id]);

  return null;
}
