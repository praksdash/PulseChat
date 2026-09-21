export type CommunityEventCreatedEvent = {
  communityId: string;
  eventId: string;
  startsAt: string;
};

type Listener = (event: CommunityEventCreatedEvent) => void;
const listeners = new Set<Listener>();

export function emitCommunityEventCreated(event: CommunityEventCreatedEvent) {
  for (const listener of listeners) listener(event);
}

export function subscribeToCommunityEventCreatedEvents(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
