import type { Database } from '@/types/database';

export type CommunityRole = 'member' | 'admin' | 'owner';
export type ResidentRelationship = 'owner' | 'tenant' | 'family_member' | 'other';

export type CommunityProfile =
  Database['public']['Functions']['list_my_communities']['Returns'][number];

export type CreateCommunityInput = {
  name: string;
  description?: string | null;
  locationLabel?: string | null;
};

export type CommunityMembershipRequest =
  Database['public']['Functions']['list_my_community_requests']['Returns'][number];

export type RequestCommunityMembershipInput = {
  joinCode: string;
  buildingLabel: string;
  unitLabel: string;
  residentRelationship?: ResidentRelationship | null;
};

export type CommunityMembershipRequestResult =
  Database['public']['Functions']['request_community_membership']['Returns'][number];

export type PendingCommunityMembershipRequest =
  Database['public']['Functions']['list_pending_community_membership_requests']['Returns'][number];

export type CommunityMembershipDecision = 'approve' | 'reject';

export type CommunityMembershipDecisionResult =
  Database['public']['Functions']['decide_community_membership_request']['Returns'][number];
