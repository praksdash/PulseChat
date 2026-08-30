import type { CallSessionStatus } from '@/types/call';

export type CallSignalEvent = {
  type: 'incoming_call' | 'call_state_changed';
  callSessionId: string;
  conversationId: string;
  callerUserId: string;
  calleeUserId: string;
  callType: 'voice' | 'video';
  status: CallSessionStatus;
  ringExpiresAt: string;
  version: number;
};

type CallSignalListener = (event: CallSignalEvent) => void;

const listeners = new Set<CallSignalListener>();

export function emitCallSignal(event: CallSignalEvent) {
  listeners.forEach((listener) => {
    try {
      listener(event);
    } catch (error) {
      console.warn('PulseChat call-signal listener failed:', error);
    }
  });
}

export function subscribeToCallSignals(listener: CallSignalListener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

