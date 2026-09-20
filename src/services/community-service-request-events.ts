import type { CommunityServiceRequestStatus } from '@/types/community';

export type CommunityServiceRequestEvent =
  | {
    changeType: 'created';
    communityId: string;
    requestId: string;
    changedAt: string;
  }
  | {
    changeType: 'status_changed';
    communityId: string;
    requestId: string;
    status: CommunityServiceRequestStatus;
    statusVersion: number;
    changedAt: string;
  };

type Listener = (event: CommunityServiceRequestEvent) => void;
const listeners = new Set<Listener>();

export function emitCommunityServiceRequestEvent(event: CommunityServiceRequestEvent) {
  for (const listener of listeners) listener(event);
}

export function subscribeToCommunityServiceRequestEvents(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
