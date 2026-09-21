export type CommunityDocumentCreatedEvent = {
  communityId: string;
  documentId: string;
  createdAt: string;
};

type Listener = (event: CommunityDocumentCreatedEvent) => void;
const listeners = new Set<Listener>();

export function emitCommunityDocumentCreated(event: CommunityDocumentCreatedEvent) {
  for (const listener of listeners) listener(event);
}

export function subscribeToCommunityDocumentCreatedEvents(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
