export type DirectMessageRequestStatus = 'pending' | 'accepted' | 'declined' | 'blocked';

export type DirectMessageRequestState = {
  status: DirectMessageRequestStatus;
  is_requester: boolean;
  intro_message_count: number;
  intro_message_limit: number;
  remaining_intro_messages: number;
  version: number;
};

export type DirectMessageRequestDecision = 'accept' | 'decline' | 'block';

export type DirectMessageRequestDecisionResult = {
  result_code: 'updated' | 'stale' | 'unavailable';
  status: DirectMessageRequestStatus;
  intro_message_count: number;
  version: number;
};

export type DirectMessageRequestEvent = {
  conversationId: string;
  status: DirectMessageRequestStatus;
  version: number;
};
