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

export type MyCommunityIdentity =
  Database['public']['Functions']['get_my_community_identity']['Returns'][number];

export type CommunityMemberVerification =
  Database['public']['Functions']['list_community_member_verifications']['Returns'][number];

export type CommunityMemberVerificationResult =
  Database['public']['Functions']['set_community_member_verification']['Returns'][number];

export type CommunityMemberAccess =
  Database['public']['Functions']['list_community_member_access']['Returns'][number];

export type CommunityMemberSuspensionResult =
  Database['public']['Functions']['set_community_member_suspension']['Returns'][number];

export type CommunityAnnouncement =
  Database['public']['Functions']['list_community_announcements']['Returns'][number];

export type PublishCommunityAnnouncementInput = {
  communityId: string;
  title: string;
  body: string;
};

export type PinnedCommunityAnnouncement =
  Database['public']['Functions']['list_pinned_community_announcements']['Returns'][number];

export type CommunityAnnouncementPinResult =
  Database['public']['Functions']['set_community_announcement_pinned']['Returns'][number];

export type CommunityServiceRequestKind = 'complaint' | 'service_request';

export type CommunityServiceRequestCategory =
  | 'maintenance'
  | 'security'
  | 'cleanliness'
  | 'noise'
  | 'facilities'
  | 'other';

export type CommunityServiceRequestStatus =
  | 'submitted'
  | 'acknowledged'
  | 'in_progress'
  | 'resolved';

export type CommunityServiceRequestNextStatus = Exclude<CommunityServiceRequestStatus, 'submitted'>;

export type CommunityServiceRequest =
  Database['public']['Functions']['list_community_service_requests']['Returns'][number];

export type SubmitCommunityServiceRequestInput = {
  communityId: string;
  kind: CommunityServiceRequestKind;
  category: CommunityServiceRequestCategory;
  title: string;
  details: string;
};

export type CommunityServiceRequestStatusResult =
  Database['public']['Functions']['set_community_service_request_status']['Returns'][number];

export type CommunityPollRow =
  Database['public']['Functions']['list_community_polls']['Returns'][number];

export type CommunityPollOption = {
  id: string;
  label: string;
  position: number;
  voteCount: number;
};

export type CommunityPoll = {
  pollId: string;
  question: string;
  createdByUserId: string | null;
  creatorDisplayName: string;
  createdAt: string;
  options: CommunityPollOption[];
  totalVotes: number;
  myOptionId: string | null;
};

export type CreateCommunityPollInput = {
  communityId: string;
  question: string;
  options: string[];
};

export type CommunityPollVoteResult =
  Database['public']['Functions']['vote_in_community_poll']['Returns'][number];

export type CommunityEvent =
  Database['public']['Functions']['list_community_events']['Returns'][number];

export type CreateCommunityEventInput = {
  communityId: string;
  title: string;
  details: string;
  locationLabel?: string | null;
  startsAt: string;
  endsAt: string;
};

export type CommunityEmergencyAlert =
  Database['public']['Functions']['list_community_emergency_alerts']['Returns'][number];

export type PublishCommunityEmergencyAlertInput = {
  communityId: string;
  title: string;
  instructions: string;
};

export type CommunityDocument =
  Database['public']['Functions']['list_community_documents']['Returns'][number];

export type PendingCommunityDocument = {
  uri: string;
  fileName: string;
  fileSize: number;
  mimeType: 'application/pdf';
};

export type UploadCommunityDocumentInput = {
  communityId: string;
  userId: string;
  title: string;
  document: PendingCommunityDocument;
};
