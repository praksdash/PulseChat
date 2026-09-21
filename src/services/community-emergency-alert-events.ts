export type CommunityEmergencyAlertCreatedEvent = {
  communityId: string;
  alertId: string;
  publishedAt: string;
  expiresAt: string;
};

type Listener = (event: CommunityEmergencyAlertCreatedEvent) => void;
const listeners = new Set<Listener>();

export function emitCommunityEmergencyAlertCreated(event: CommunityEmergencyAlertCreatedEvent) {
  for (const listener of listeners) listener(event);
}

export function subscribeToCommunityEmergencyAlertCreatedEvents(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
