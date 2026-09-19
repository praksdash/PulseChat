import type { DirectMessageRequestEvent } from '@/types/direct-message-request';

type Listener = (event: DirectMessageRequestEvent) => void;
const listeners = new Set<Listener>();

export function emitDirectMessageRequestEvent(event: DirectMessageRequestEvent) {
  listeners.forEach((listener) => {
    try {
      listener(event);
    } catch (error) {
      console.warn('Direct-message request listener failed:', error);
    }
  });
}

export function subscribeToDirectMessageRequestEvents(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
