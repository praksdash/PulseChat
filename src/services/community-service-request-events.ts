export type CommunityServiceRequestEvent = {
  communityId: string;
  requestId: string;
  createdAt: string;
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
