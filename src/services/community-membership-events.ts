export type CommunityMembershipEvent = {
  communityId: string;
  status: 'approved' | 'rejected';
  version: number;
};

type Listener = (event: CommunityMembershipEvent) => void;
const listeners = new Set<Listener>();

export function emitCommunityMembershipEvent(event: CommunityMembershipEvent) {
  listeners.forEach((listener) => {
    try {
      listener(event);
    } catch (error) {
      console.warn('Community membership listener failed:', error);
    }
  });
}

export function subscribeToCommunityMembershipEvents(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
