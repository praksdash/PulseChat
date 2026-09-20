export type CommunityPollEvent = {
  communityId: string;
  pollId: string;
  changeType: 'created' | 'vote_recorded';
  changedAt: string;
};

type Listener = (event: CommunityPollEvent) => void;
const listeners = new Set<Listener>();

export function emitCommunityPollEvent(event: CommunityPollEvent) {
  for (const listener of listeners) listener(event);
}

export function subscribeToCommunityPollEvents(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
