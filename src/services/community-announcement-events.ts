export type CommunityAnnouncementEvent = {
  communityId: string;
  announcementId: string;
  changeType: 'created' | 'pin_changed';
  changedAt: string;
  isPinned?: boolean;
};

type Listener = (event: CommunityAnnouncementEvent) => void;
const listeners = new Set<Listener>();

export function emitCommunityAnnouncementEvent(event: CommunityAnnouncementEvent) {
  listeners.forEach((listener) => {
    try {
      listener(event);
    } catch (error) {
      console.warn('Community announcement listener failed:', error);
    }
  });
}

export function subscribeToCommunityAnnouncementEvents(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
