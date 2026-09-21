export type CommunityMembershipEvent = {
  communityId: string;
  status: 'approved' | 'rejected' | 'suspended';
  version: number;
};

export type CommunityIdentityVerificationEvent = {
  communityId: string;
  status: 'verified' | 'unverified';
  version: number;
};

type Listener = (event: CommunityMembershipEvent) => void;
const listeners = new Set<Listener>();
type VerificationListener = (event: CommunityIdentityVerificationEvent) => void;
const verificationListeners = new Set<VerificationListener>();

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

export function emitCommunityIdentityVerificationEvent(event: CommunityIdentityVerificationEvent) {
  verificationListeners.forEach((listener) => {
    try {
      listener(event);
    } catch (error) {
      console.warn('Community verification listener failed:', error);
    }
  });
}

export function subscribeToCommunityIdentityVerificationEvents(listener: VerificationListener) {
  verificationListeners.add(listener);
  return () => {
    verificationListeners.delete(listener);
  };
}
