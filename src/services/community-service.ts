import { supabase } from '@/lib/supabase';
import type {
  CommunityMembershipRequest,
  CommunityMembershipRequestResult,
  CommunityMembershipDecision,
  CommunityMembershipDecisionResult,
  CommunityMemberVerification,
  CommunityMemberVerificationResult,
  CommunityMemberAccess,
  CommunityMemberSuspensionResult,
  CommunityAnnouncement,
  CommunityAnnouncementPinResult,
  CommunityEmergencyAlert,
  CommunityEvent,
  CommunityPoll,
  CommunityPollRow,
  CommunityPollVoteResult,
  CommunityServiceRequest,
  CommunityServiceRequestNextStatus,
  CommunityServiceRequestStatusResult,
  CommunityProfile,
  CreateCommunityInput,
  CreateCommunityEventInput,
  CreateCommunityPollInput,
  MyCommunityIdentity,
  PendingCommunityMembershipRequest,
  PinnedCommunityAnnouncement,
  PublishCommunityAnnouncementInput,
  PublishCommunityEmergencyAlertInput,
  RequestCommunityMembershipInput,
  SubmitCommunityServiceRequestInput,
} from '@/types/community';

const DEFAULT_COMMUNITY_LIMIT = 20;

function safeCreationError(message: string) {
  const normalized = message.toLowerCase();
  if (normalized.includes('community name must contain')) {
    return 'Community name must contain 2 to 100 characters.';
  }
  if (normalized.includes('community description must contain')) {
    return 'Community description must contain at most 500 characters.';
  }
  if (normalized.includes('community location must contain')) {
    return 'Community location must contain at most 160 characters.';
  }
  if (normalized.includes('too many requests')) {
    return 'Too many community creation attempts. Please wait and try again.';
  }
  if (normalized.includes('at most 5 active communities')) {
    return 'You can own at most 5 active communities.';
  }
  if (normalized.includes('authentication required') || normalized.includes('permission denied')) {
    return 'Your secure session could not be verified. Please sign out and sign in again.';
  }
  return 'PulseChat could not create this community. Please try again.';
}

export async function createCommunity(input: CreateCommunityInput): Promise<string> {
  const { data, error } = await supabase.rpc('create_my_community', {
    community_name: input.name.trim(),
    community_description: input.description?.trim() || null,
    community_location_label: input.locationLabel?.trim() || null,
  });

  if (error) throw new Error(safeCreationError(error.message));
  if (!data) throw new Error('PulseChat could not create this community. Please try again.');
  return data;
}

export async function listMyCommunities(
  limit = DEFAULT_COMMUNITY_LIMIT,
): Promise<CommunityProfile[]> {
  const { data, error } = await supabase.rpc('list_my_communities', {
    result_limit: limit,
  });
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function getMyCommunityProfile(
  communityId: string,
): Promise<CommunityProfile | null> {
  if (!communityId) return null;
  const { data, error } = await supabase.rpc('get_my_community_profile', {
    target_community_id: communityId,
  });
  if (error) throw new Error(error.message);
  return data?.[0] ?? null;
}

export async function rotateCommunityJoinCode(communityId: string): Promise<string> {
  const { data, error } = await supabase.rpc('rotate_my_community_join_code', {
    target_community_id: communityId,
  });
  if (error) {
    const normalized = error.message.toLowerCase();
    if (normalized.includes('administrator access')) {
      throw new Error('Only a community owner or administrator can generate a join code.');
    }
    if (normalized.includes('too many requests')) {
      throw new Error('Too many join-code changes. Please wait and try again.');
    }
    throw new Error(error.message);
  }
  if (!data) throw new Error('PulseChat could not generate a join code. Please try again.');
  return data;
}

export async function requestCommunityMembership(
  input: RequestCommunityMembershipInput,
): Promise<CommunityMembershipRequestResult> {
  const { data, error } = await supabase.rpc('request_community_membership', {
    join_code: input.joinCode,
    building_label: input.buildingLabel.trim(),
    unit_label: input.unitLabel.trim(),
    resident_relationship: input.residentRelationship ?? null,
  });
  if (error) {
    const normalized = error.message.toLowerCase();
    if (normalized.includes('too many requests')) {
      throw new Error('Too many membership attempts. Please wait and try again.');
    }
    if (normalized.includes('building or block')) {
      throw new Error('Enter a building or block label using at most 80 characters.');
    }
    if (normalized.includes('unit label')) {
      throw new Error('Enter a unit label using at most 40 characters.');
    }
    throw new Error(error.message);
  }

  const result = data?.[0];
  if (!result) throw new Error('PulseChat could not submit this request. Please try again.');
  if (result.result_code === 'invalid_code') {
    throw new Error('This community code is invalid or has been replaced.');
  }
  if (result.result_code === 'too_many_pending') {
    throw new Error('You already have 10 pending community requests. Wait for a decision before joining another.');
  }
  if (result.result_code === 'already_member') {
    throw new Error('You are already an approved member of this community.');
  }
  if (result.result_code === 'membership_unavailable') {
    throw new Error('This membership cannot be requested. Contact the community administrator.');
  }
  return result;
}

export async function listMyCommunityRequests(
  limit = DEFAULT_COMMUNITY_LIMIT,
): Promise<CommunityMembershipRequest[]> {
  const { data, error } = await supabase.rpc('list_my_community_requests', {
    result_limit: limit,
  });
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function listPendingCommunityMembershipRequests(
  communityId: string,
  limit = 50,
): Promise<PendingCommunityMembershipRequest[]> {
  const { data, error } = await supabase.rpc('list_pending_community_membership_requests', {
    target_community_id: communityId,
    result_limit: limit,
  });
  if (error) {
    if (error.message.toLowerCase().includes('administrator access')) {
      throw new Error('Only a community owner or administrator can review membership requests.');
    }
    throw new Error(error.message);
  }
  return data ?? [];
}

export async function decideCommunityMembershipRequest(input: {
  communityId: string;
  userId: string;
  expectedVersion: number;
  decision: CommunityMembershipDecision;
}): Promise<CommunityMembershipDecisionResult> {
  const { data, error } = await supabase.rpc('decide_community_membership_request', {
    target_community_id: input.communityId,
    target_user_id: input.userId,
    expected_membership_version: input.expectedVersion,
    decision: input.decision,
  });
  if (error) {
    const normalized = error.message.toLowerCase();
    if (normalized.includes('administrator access')) {
      throw new Error('Only a community owner or administrator can decide membership requests.');
    }
    if (normalized.includes('too many requests')) {
      throw new Error('Too many membership decisions. Please wait and try again.');
    }
    throw new Error(error.message);
  }

  const result = data?.[0];
  if (!result || result.result_code === 'unavailable') {
    throw new Error('This membership request is no longer available.');
  }
  if (result.result_code === 'stale') {
    throw new Error('This request changed since it was loaded. Refresh the list before deciding.');
  }
  return result;
}

export async function getMyCommunityIdentity(
  communityId: string,
): Promise<MyCommunityIdentity | null> {
  if (!communityId) return null;
  const { data, error } = await supabase.rpc('get_my_community_identity', {
    target_community_id: communityId,
  });
  if (error) throw new Error(error.message);
  return data?.[0] ?? null;
}

export async function listCommunityMemberVerifications(
  communityId: string,
  limit = 50,
): Promise<CommunityMemberVerification[]> {
  const { data, error } = await supabase.rpc('list_community_member_verifications', {
    target_community_id: communityId,
    result_limit: limit,
  });
  if (error) {
    if (error.message.toLowerCase().includes('administrator access')) {
      throw new Error('Only a community owner or administrator can review resident verification.');
    }
    throw new Error(error.message);
  }
  return data ?? [];
}

export async function setCommunityMemberVerification(input: {
  communityId: string;
  userId: string;
  expectedVersion: number;
  verified: boolean;
}): Promise<CommunityMemberVerificationResult> {
  const { data, error } = await supabase.rpc('set_community_member_verification', {
    target_community_id: input.communityId,
    target_user_id: input.userId,
    expected_verification_version: input.expectedVersion,
    verified: input.verified,
  });
  if (error) {
    const normalized = error.message.toLowerCase();
    if (normalized.includes('cannot verify their own')) {
      throw new Error('Administrators cannot verify their own resident claim.');
    }
    if (normalized.includes('administrator access')) {
      throw new Error('Only a community owner or administrator can change resident verification.');
    }
    if (normalized.includes('too many requests')) {
      throw new Error('Too many verification changes. Please wait and try again.');
    }
    throw new Error(error.message);
  }

  const result = data?.[0];
  if (!result || result.result_code === 'unavailable') {
    throw new Error('This resident claim is no longer available for verification.');
  }
  if (result.result_code === 'stale') {
    throw new Error('This verification changed since it was loaded. Refresh before deciding.');
  }
  return result;
}

export async function listCommunityMemberAccess(
  communityId: string,
  limit = 50,
): Promise<CommunityMemberAccess[]> {
  const { data, error } = await supabase.rpc('list_community_member_access', {
    target_community_id: communityId,
    result_limit: limit,
  });
  if (error) {
    if (error.message.toLowerCase().includes('administrator access')) {
      throw new Error('Only a community owner or administrator can manage member access.');
    }
    throw new Error(error.message);
  }
  return data ?? [];
}

export async function setCommunityMemberSuspension(input: {
  communityId: string;
  userId: string;
  expectedVersion: number;
  suspended: boolean;
}): Promise<CommunityMemberSuspensionResult> {
  const { data, error } = await supabase.rpc('set_community_member_suspension', {
    target_community_id: input.communityId,
    target_user_id: input.userId,
    expected_membership_version: input.expectedVersion,
    suspended: input.suspended,
  });
  if (error) {
    const normalized = error.message.toLowerCase();
    if (normalized.includes('cannot suspend themselves')) {
      throw new Error('Administrators cannot suspend themselves.');
    }
    if (normalized.includes('administrator access')) {
      throw new Error('Only a community owner or administrator can change member access.');
    }
    if (normalized.includes('too many requests')) {
      throw new Error('Too many member-access changes. Please wait and try again.');
    }
    throw new Error(error.message);
  }

  const result = data?.[0];
  if (!result || result.result_code === 'unavailable') {
    throw new Error('This member is no longer available for this action.');
  }
  if (result.result_code === 'stale') {
    throw new Error('This membership changed since it was loaded. Refresh before continuing.');
  }
  return result;
}

export async function listCommunityAnnouncements(
  communityId: string,
  cursor?: Pick<CommunityAnnouncement, 'published_at' | 'announcement_id'>,
  limit = 30,
): Promise<CommunityAnnouncement[]> {
  const { data, error } = await supabase.rpc('list_community_announcements', {
    target_community_id: communityId,
    before_published_at: cursor?.published_at ?? null,
    before_announcement_id: cursor?.announcement_id ?? null,
    result_limit: limit,
  });
  if (error) {
    const normalized = error.message.toLowerCase();
    if (normalized.includes('approved community membership')) {
      throw new Error('Only approved members can read community announcements.');
    }
    throw new Error(error.message);
  }
  return data ?? [];
}

export async function publishCommunityAnnouncement(
  input: PublishCommunityAnnouncementInput,
): Promise<string> {
  const { data, error } = await supabase.rpc('publish_community_announcement', {
    target_community_id: input.communityId,
    announcement_title: input.title.trim(),
    announcement_body: input.body.trim(),
  });
  if (error) {
    const normalized = error.message.toLowerCase();
    if (normalized.includes('administrator access')) {
      throw new Error('Only a community owner or administrator can publish announcements.');
    }
    if (normalized.includes('title must contain')) {
      throw new Error('Announcement title must contain 2 to 120 characters.');
    }
    if (normalized.includes('body must contain')) {
      throw new Error('Announcement message must contain 1 to 2,000 characters.');
    }
    if (normalized.includes('too many requests')) {
      throw new Error('Too many announcements were published. Please wait and try again.');
    }
    throw new Error(error.message);
  }
  if (!data) throw new Error('PulseChat could not publish this announcement. Please try again.');
  return data;
}

export async function listPinnedCommunityAnnouncements(
  communityId: string,
): Promise<PinnedCommunityAnnouncement[]> {
  const { data, error } = await supabase.rpc('list_pinned_community_announcements', {
    target_community_id: communityId,
  });
  if (error) {
    if (error.message.toLowerCase().includes('approved community membership')) {
      throw new Error('Only approved members can read pinned community notices.');
    }
    throw new Error(error.message);
  }
  return data ?? [];
}

export async function setCommunityAnnouncementPinned(input: {
  communityId: string;
  announcementId: string;
  pinned: boolean;
}): Promise<CommunityAnnouncementPinResult> {
  const { data, error } = await supabase.rpc('set_community_announcement_pinned', {
    target_community_id: input.communityId,
    target_announcement_id: input.announcementId,
    pinned: input.pinned,
  });
  if (error) {
    const normalized = error.message.toLowerCase();
    if (normalized.includes('administrator access')) {
      throw new Error('Only a community owner or administrator can change pinned notices.');
    }
    if (normalized.includes('at most 3 announcements')) {
      throw new Error('A community can pin at most 3 important notices. Unpin one before adding another.');
    }
    if (normalized.includes('too many requests')) {
      throw new Error('Too many pin changes. Please wait and try again.');
    }
    if (normalized.includes('announcement is unavailable')) {
      throw new Error('This announcement is no longer available.');
    }
    throw new Error(error.message);
  }
  const result = data?.[0];
  if (!result) throw new Error('PulseChat could not update this pinned notice. Please try again.');
  return result;
}

export async function listCommunityServiceRequests(
  communityId: string,
  cursor?: Pick<CommunityServiceRequest, 'created_at' | 'request_id'>,
  limit = 30,
): Promise<CommunityServiceRequest[]> {
  const { data, error } = await supabase.rpc('list_community_service_requests', {
    target_community_id: communityId,
    before_created_at: cursor?.created_at ?? null,
    before_request_id: cursor?.request_id ?? null,
    result_limit: limit,
  });
  if (error) {
    const normalized = error.message.toLowerCase();
    if (normalized.includes('approved community membership')) {
      throw new Error('Only approved members can access community requests and complaints.');
    }
    throw new Error(error.message);
  }
  return data ?? [];
}

export async function submitCommunityServiceRequest(
  input: SubmitCommunityServiceRequestInput,
): Promise<string> {
  const { data, error } = await supabase.rpc('submit_community_service_request', {
    target_community_id: input.communityId,
    request_kind: input.kind,
    request_category: input.category,
    request_title: input.title.trim(),
    request_details: input.details.trim(),
  });
  if (error) {
    const normalized = error.message.toLowerCase();
    if (normalized.includes('approved community membership')) {
      throw new Error('Only approved members can submit community requests and complaints.');
    }
    if (normalized.includes('request title must contain')) {
      throw new Error('Title must contain 2 to 120 characters.');
    }
    if (normalized.includes('request details must contain')) {
      throw new Error('Details must contain 1 to 2,000 characters.');
    }
    if (normalized.includes('request kind') || normalized.includes('request category')) {
      throw new Error('Choose a valid request type and category.');
    }
    if (normalized.includes('too many requests')) {
      throw new Error('Too many submissions. Please wait and try again.');
    }
    throw new Error(error.message);
  }
  if (!data) throw new Error('PulseChat could not submit this item. Please try again.');
  return data;
}

export async function setCommunityServiceRequestStatus(input: {
  communityId: string;
  requestId: string;
  expectedVersion: number;
  status: CommunityServiceRequestNextStatus;
}): Promise<CommunityServiceRequestStatusResult> {
  const { data, error } = await supabase.rpc('set_community_service_request_status', {
    target_community_id: input.communityId,
    target_request_id: input.requestId,
    expected_status_version: input.expectedVersion,
    requested_status: input.status,
  });
  if (error) {
    const normalized = error.message.toLowerCase();
    if (normalized.includes('administrator access')) {
      throw new Error('Only a community owner or administrator can update request status.');
    }
    if (normalized.includes('invalid community request status transition')) {
      throw new Error('That status change is not allowed. Refresh the inbox and try again.');
    }
    if (normalized.includes('too many requests')) {
      throw new Error('Too many status changes. Please wait and try again.');
    }
    throw new Error(error.message);
  }
  const result = data?.[0];
  if (!result || result.result_code === 'unavailable') {
    throw new Error('This community request is no longer available.');
  }
  if (result.result_code === 'stale') {
    throw new Error('This status changed since it was loaded. Refresh before trying again.');
  }
  return result;
}

export async function listCommunityPolls(
  communityId: string,
  cursor?: Pick<CommunityPoll, 'createdAt' | 'pollId'>,
  limit = 20,
): Promise<CommunityPoll[]> {
  const { data, error } = await supabase.rpc('list_community_polls', {
    target_community_id: communityId,
    before_created_at: cursor?.createdAt ?? null,
    before_poll_id: cursor?.pollId ?? null,
    result_limit: limit,
  });
  if (error) {
    const normalized = error.message.toLowerCase();
    if (normalized.includes('approved community membership')) {
      throw new Error('Only approved members can access community polls.');
    }
    throw new Error(error.message);
  }

  const polls = new Map<string, CommunityPoll>();
  for (const row of (data ?? []) as CommunityPollRow[]) {
    let poll = polls.get(row.poll_id);
    if (!poll) {
      poll = {
        pollId: row.poll_id,
        question: row.question,
        createdByUserId: row.created_by_user_id,
        creatorDisplayName: row.creator_display_name,
        createdAt: row.created_at,
        options: [],
        totalVotes: Number(row.total_votes),
        myOptionId: row.my_option_id,
      };
      polls.set(row.poll_id, poll);
    }
    poll.options.push({
      id: row.option_id,
      label: row.option_label,
      position: row.option_position,
      voteCount: Number(row.vote_count),
    });
  }
  return [...polls.values()].map((poll) => ({
    ...poll,
    options: [...poll.options].sort((left, right) => left.position - right.position),
  }));
}

export async function createCommunityPoll(input: CreateCommunityPollInput): Promise<string> {
  const { data, error } = await supabase.rpc('create_community_poll', {
    target_community_id: input.communityId,
    poll_question: input.question.trim(),
    poll_options: input.options.map((option) => option.trim()),
  });
  if (error) {
    const normalized = error.message.toLowerCase();
    if (normalized.includes('administrator access')) {
      throw new Error('Only a community owner or administrator can create polls.');
    }
    if (normalized.includes('poll question')) {
      throw new Error('Poll question must contain 5 to 200 characters.');
    }
    if (normalized.includes('between 2 and 6')) {
      throw new Error('Add between 2 and 6 poll options.');
    }
    if (normalized.includes('poll option')) {
      throw new Error('Each poll option must contain 1 to 100 characters.');
    }
    if (normalized.includes('unique')) {
      throw new Error('Poll options must be different from each other.');
    }
    if (normalized.includes('too many requests')) {
      throw new Error('Too many polls were created. Please wait and try again.');
    }
    throw new Error(error.message);
  }
  if (!data) throw new Error('PulseChat could not create this poll. Please try again.');
  return data;
}

export async function voteInCommunityPoll(input: {
  communityId: string;
  pollId: string;
  optionId: string;
}): Promise<CommunityPollVoteResult> {
  const { data, error } = await supabase.rpc('vote_in_community_poll', {
    target_community_id: input.communityId,
    target_poll_id: input.pollId,
    target_option_id: input.optionId,
  });
  if (error) {
    const normalized = error.message.toLowerCase();
    if (normalized.includes('approved community membership')) {
      throw new Error('Only approved members can vote in community polls.');
    }
    if (normalized.includes('too many requests')) {
      throw new Error('Too many vote attempts. Please wait and try again.');
    }
    throw new Error(error.message);
  }
  const result = data?.[0];
  if (!result || result.result_code === 'unavailable') {
    throw new Error('This poll or option is no longer available.');
  }
  return result;
}

export async function listCommunityEvents(
  communityId: string,
  cursor?: Pick<CommunityEvent, 'starts_at' | 'event_id'>,
  limit = 20,
): Promise<CommunityEvent[]> {
  const { data, error } = await supabase.rpc('list_community_events', {
    target_community_id: communityId,
    after_starts_at: cursor?.starts_at ?? null,
    after_event_id: cursor?.event_id ?? null,
    result_limit: limit,
  });
  if (error) {
    if (error.message.toLowerCase().includes('approved community membership')) {
      throw new Error('Only approved members can access community events.');
    }
    throw new Error(error.message);
  }
  return data ?? [];
}

export async function createCommunityEvent(input: CreateCommunityEventInput): Promise<string> {
  const { data, error } = await supabase.rpc('create_community_event', {
    target_community_id: input.communityId,
    event_title: input.title.trim(),
    event_details: input.details.trim(),
    event_location_label: input.locationLabel?.trim() || null,
    event_starts_at: input.startsAt,
    event_ends_at: input.endsAt,
  });
  if (error) {
    const normalized = error.message.toLowerCase();
    if (normalized.includes('administrator access')) {
      throw new Error('Only a community owner or administrator can create events.');
    }
    if (normalized.includes('event title')) {
      throw new Error('Event title must contain 2 to 120 characters.');
    }
    if (normalized.includes('event details')) {
      throw new Error('Event details must contain 1 to 2,000 characters.');
    }
    if (normalized.includes('event location')) {
      throw new Error('Event location must contain at most 160 characters.');
    }
    if (normalized.includes('event start')) {
      throw new Error('Event start must be within the next year.');
    }
    if (normalized.includes('event end')) {
      throw new Error('Event end must follow start and be within seven days.');
    }
    if (normalized.includes('too many requests')) {
      throw new Error('Too many events were created. Please wait and try again.');
    }
    throw new Error(error.message);
  }
  if (!data) throw new Error('PulseChat could not create this event. Please try again.');
  return data;
}

export async function listCommunityEmergencyAlerts(
  communityId: string,
  cursor?: Pick<CommunityEmergencyAlert, 'published_at' | 'alert_id'>,
  limit = 20,
): Promise<CommunityEmergencyAlert[]> {
  const { data, error } = await supabase.rpc('list_community_emergency_alerts', {
    target_community_id: communityId,
    before_published_at: cursor?.published_at ?? null,
    before_alert_id: cursor?.alert_id ?? null,
    result_limit: limit,
  });
  if (error) {
    if (error.message.toLowerCase().includes('approved community membership')) {
      throw new Error('Only approved members can access community emergency alerts.');
    }
    throw new Error(error.message);
  }
  return data ?? [];
}

export async function publishCommunityEmergencyAlert(
  input: PublishCommunityEmergencyAlertInput,
): Promise<string> {
  const { data, error } = await supabase.rpc('publish_community_emergency_alert', {
    target_community_id: input.communityId,
    alert_title: input.title.trim(),
    alert_instructions: input.instructions.trim(),
  });
  if (error) {
    const normalized = error.message.toLowerCase();
    if (normalized.includes('administrator access')) {
      throw new Error('Only a community owner or administrator can publish emergency alerts.');
    }
    if (normalized.includes('emergency title')) {
      throw new Error('Emergency title must contain 2 to 100 characters.');
    }
    if (normalized.includes('emergency instructions')) {
      throw new Error('Emergency instructions must contain 1 to 1,000 characters.');
    }
    if (normalized.includes('too many requests')) {
      throw new Error('Too many emergency alerts were published. Please wait and try again.');
    }
    throw new Error(error.message);
  }
  if (!data) throw new Error('PulseChat could not publish this emergency alert. Please try again.');
  return data;
}
