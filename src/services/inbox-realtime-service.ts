import { syncCommunityDiscussionAccess } from '@/services/community-discussion-service';
import { applyPersonalChatHistory, syncAllPersonalChatHistory } from '@/services/personal-chat-history-service';
import type { RealtimeChannel } from '@supabase/supabase-js';

import { emitConversationActivity } from '@/services/conversation-events';
import { emitCallSignal, type CallSignalEvent } from '@/services/call-events';
import { emitInboxMessage, type InboxMessageEvent } from '@/services/inbox-message-events';
import { emitGroupMembershipEvent } from '@/services/group-membership-events';
import { emitDirectMessageRequestEvent } from '@/services/direct-message-request-events';
import {
  emitCommunityAnnouncementEvent,
  type CommunityAnnouncementEvent,
} from '@/services/community-announcement-events';
import {
  emitCommunityServiceRequestEvent,
  type CommunityServiceRequestEvent,
} from '@/services/community-service-request-events';
import {
  emitCommunityPollEvent,
  type CommunityPollEvent,
} from '@/services/community-poll-events';
import {
  emitCommunityEventCreated,
  type CommunityEventCreatedEvent,
} from '@/services/community-event-events';
import {
  emitCommunityEmergencyAlertCreated,
  type CommunityEmergencyAlertCreatedEvent,
} from '@/services/community-emergency-alert-events';
import {
  emitCommunityDocumentCreated,
  type CommunityDocumentCreatedEvent,
} from '@/services/community-document-events';
import {
  emitCommunityIdentityVerificationEvent,
  emitCommunityMembershipEvent,
  type CommunityIdentityVerificationEvent,
  type CommunityMembershipEvent,
} from '@/services/community-membership-events';
import { markAllPendingDelivered, markConversationDelivered } from '@/services/receipt-service';
import { supabase } from '@/lib/supabase';

function extractPayload(event: unknown): Record<string, unknown> | null {
  if (!event || typeof event !== 'object') return null;
  const root = event as Record<string, unknown>;
  const payload = root.payload;
  return payload && typeof payload === 'object' ? payload as Record<string, unknown> : null;
}

function parseInboxMessage(event: unknown): InboxMessageEvent | null {
  const payload = extractPayload(event);
  if (!payload) return null;

  const conversationId = payload.conversation_id;
  const messageId = payload.message_id;
  const senderId = payload.sender_id;
  const createdAt = payload.created_at;

  if (
    typeof conversationId !== 'string'
    || typeof messageId !== 'string'
    || (senderId !== null && typeof senderId !== 'string')
    || typeof createdAt !== 'string'
  ) {
    return null;
  }

  return {
    conversationId,
    messageId,
    senderId,
    createdAt,
  };
}

function parseCallSignal(
  event: unknown,
  type: CallSignalEvent['type'],
): CallSignalEvent | null {
  const payload = extractPayload(event);
  if (!payload) return null;

  const callSessionId = payload.call_session_id;
  const conversationId = payload.conversation_id;
  const callerUserId = payload.caller_user_id;
  const calleeUserId = payload.callee_user_id;
  const callType = payload.call_type;
  const status = payload.status;
  const ringExpiresAt = payload.ring_expires_at;
  const version = payload.version;
  const allowedStatuses = new Set([
    'ringing', 'accepted', 'active', 'declined', 'cancelled', 'missed', 'ended', 'failed',
  ]);

  if (
    typeof callSessionId !== 'string'
    || typeof conversationId !== 'string'
    || typeof callerUserId !== 'string'
    || typeof calleeUserId !== 'string'
    || (callType !== 'voice' && callType !== 'video')
    || typeof status !== 'string'
    || !allowedStatuses.has(status)
    || typeof ringExpiresAt !== 'string'
    || typeof version !== 'number'
    || !Number.isSafeInteger(version)
  ) {
    return null;
  }

  return {
    type,
    callSessionId,
    conversationId,
    callerUserId,
    calleeUserId,
    callType,
    status: status as CallSignalEvent['status'],
    ringExpiresAt,
    version,
  };
}

function parseCommunityMembershipEvent(event: unknown): CommunityMembershipEvent | null {
  const payload = extractPayload(event);
  if (!payload) return null;

  const communityId = payload.community_id;
  const status = payload.status;
  const version = payload.version;
  if (
    typeof communityId !== 'string'
    || (status !== 'approved' && status !== 'rejected' && status !== 'suspended')
    || typeof version !== 'number'
    || !Number.isSafeInteger(version)
  ) {
    return null;
  }
  return { communityId, status, version };
}

function parseCommunityVerificationEvent(event: unknown): CommunityIdentityVerificationEvent | null {
  const payload = extractPayload(event);
  if (!payload) return null;

  const communityId = payload.community_id;
  const status = payload.status;
  const version = payload.version;
  if (
    typeof communityId !== 'string'
    || (status !== 'verified' && status !== 'unverified')
    || typeof version !== 'number'
    || !Number.isSafeInteger(version)
  ) {
    return null;
  }
  return { communityId, status, version };
}

function parseDirectMessageRequestEvent(event: unknown) {
  const payload = extractPayload(event);
  if (!payload) return null;
  const conversationId = payload.conversation_id;
  const status = payload.status;
  const version = payload.version;
  if (
    typeof conversationId !== 'string'
    || !['pending', 'accepted', 'declined', 'blocked'].includes(String(status))
    || typeof version !== 'number'
    || !Number.isSafeInteger(version)
  ) return null;
  return {
    conversationId,
    status: status as 'pending' | 'accepted' | 'declined' | 'blocked',
    version,
  };
}

function parseCommunityAnnouncementEvent(
  event: unknown,
  changeType: CommunityAnnouncementEvent['changeType'],
): CommunityAnnouncementEvent | null {
  const payload = extractPayload(event);
  if (!payload) return null;
  const communityId = payload.community_id;
  const announcementId = payload.announcement_id;
  const changedAt = changeType === 'created' ? payload.published_at : payload.changed_at;
  const isPinned = payload.is_pinned;
  if (
    typeof communityId !== 'string'
    || typeof announcementId !== 'string'
    || typeof changedAt !== 'string'
    || (changeType === 'pin_changed' && typeof isPinned !== 'boolean')
  ) return null;
  return {
    communityId,
    announcementId,
    changeType,
    changedAt,
    ...(changeType === 'pin_changed' ? { isPinned: isPinned as boolean } : {}),
  };
}

function parseCommunityServiceRequestEvent(event: unknown): CommunityServiceRequestEvent | null {
  const payload = extractPayload(event);
  if (!payload) return null;
  const communityId = payload.community_id;
  const requestId = payload.request_id;
  const createdAt = payload.created_at;
  if (
    typeof communityId !== 'string'
    || typeof requestId !== 'string'
    || typeof createdAt !== 'string'
  ) return null;
  return { changeType: 'created', communityId, requestId, changedAt: createdAt };
}

function parseCommunityServiceRequestStatusEvent(event: unknown): CommunityServiceRequestEvent | null {
  const payload = extractPayload(event);
  if (!payload) return null;
  const communityId = payload.community_id;
  const requestId = payload.request_id;
  const status = payload.status;
  const statusVersion = payload.status_version;
  const changedAt = payload.changed_at;
  if (
    typeof communityId !== 'string'
    || typeof requestId !== 'string'
    || !['submitted', 'acknowledged', 'in_progress', 'resolved'].includes(String(status))
    || typeof statusVersion !== 'number'
    || !Number.isSafeInteger(statusVersion)
    || typeof changedAt !== 'string'
  ) return null;
  return {
    changeType: 'status_changed',
    communityId,
    requestId,
    status: status as 'submitted' | 'acknowledged' | 'in_progress' | 'resolved',
    statusVersion,
    changedAt,
  };
}

function parseCommunityPollEvent(
  event: unknown,
  changeType: CommunityPollEvent['changeType'],
): CommunityPollEvent | null {
  const payload = extractPayload(event);
  if (!payload) return null;
  const communityId = payload.community_id;
  const pollId = payload.poll_id;
  const changedAt = payload.changed_at;
  if (
    typeof communityId !== 'string'
    || typeof pollId !== 'string'
    || typeof changedAt !== 'string'
  ) return null;
  return { communityId, pollId, changeType, changedAt };
}

function parseCommunityEventCreated(event: unknown): CommunityEventCreatedEvent | null {
  const payload = extractPayload(event);
  if (!payload) return null;
  const communityId = payload.community_id;
  const eventId = payload.event_id;
  const startsAt = payload.starts_at;
  if (
    typeof communityId !== 'string'
    || typeof eventId !== 'string'
    || typeof startsAt !== 'string'
  ) return null;
  return { communityId, eventId, startsAt };
}

function parseCommunityEmergencyAlertCreated(
  event: unknown,
): CommunityEmergencyAlertCreatedEvent | null {
  const payload = extractPayload(event);
  if (!payload) return null;
  const communityId = payload.community_id;
  const alertId = payload.alert_id;
  const publishedAt = payload.published_at;
  const expiresAt = payload.expires_at;
  if (
    typeof communityId !== 'string'
    || typeof alertId !== 'string'
    || typeof publishedAt !== 'string'
    || typeof expiresAt !== 'string'
  ) return null;
  return { communityId, alertId, publishedAt, expiresAt };
}

function parseCommunityDocumentCreated(event: unknown): CommunityDocumentCreatedEvent | null {
  const payload = extractPayload(event);
  if (!payload) return null;
  const communityId = payload.community_id;
  const documentId = payload.document_id;
  const createdAt = payload.created_at;
  if (
    typeof communityId !== 'string'
    || typeof documentId !== 'string'
    || typeof createdAt !== 'string'
  ) return null;
  return { communityId, documentId, createdAt };
}

export function subscribeToUserInbox(userId: string) {
  let disposed = false;
  let channel: RealtimeChannel | null = null;
  const deliveryTimers = new Map<string, ReturnType<typeof setTimeout>>();

  void (async () => {
    try {
      await supabase.realtime.setAuth();
      if (disposed) return;

      channel = supabase
        .channel(`user:${userId}`, {
          config: { private: true },
        })
        .on('broadcast', { event: 'personal_chat_history_changed' }, (event: unknown) => {
          const state = extractPayload(event);
          if (disposed || !state || typeof state.conversation_id !== 'string'
            || typeof state.cleared_at !== 'string' || typeof state.hidden !== 'boolean'
            || typeof state.version !== 'number' || !Number.isSafeInteger(state.version)) return;
          void applyPersonalChatHistory(userId, { conversation_id: state.conversation_id,
            cleared_at: state.cleared_at, hidden: state.hidden, version: state.version })
            .catch((error) => console.warn('Unable to sync personal chat history:', error));
        })
        .on('broadcast', { event: 'inbox_message' }, (event: unknown) => {
          const inboxMessage = parseInboxMessage(event);
          if (!inboxMessage || disposed) return;

          // Refresh local chat-list/unread UI immediately. Delivery state is then
          // persisted server-side; if that network call fails, reconnect/startup
          // reconciliation calls mark_all_pending_delivered again.
          emitConversationActivity({
            type: 'message',
            conversationId: inboxMessage.conversationId,
          });
          emitInboxMessage(inboxMessage);

          if (!deliveryTimers.has(inboxMessage.conversationId)) {
            const timer = setTimeout(() => {
              deliveryTimers.delete(inboxMessage.conversationId);
              void markConversationDelivered(inboxMessage.conversationId).catch((error) => {
                console.warn('Unable to mark incoming message delivered:', error);
              });
            }, 80);
            deliveryTimers.set(inboxMessage.conversationId, timer);
          }
        })
        .on('broadcast', { event: 'group_membership_changed' }, (event: unknown) => {
          void syncCommunityDiscussionAccess(userId).catch(console.warn);
          const payload = extractPayload(event);
          const conversationId = payload?.conversation_id;
          const changeType = payload?.change_type;
          if (disposed) return;

          emitConversationActivity({
            type: 'message',
            conversationId: typeof conversationId === 'string' ? conversationId : undefined,
          });
          if (typeof conversationId === 'string' && typeof changeType === 'string') {
            emitGroupMembershipEvent({ conversationId, changeType });
          }
        })
        .on('broadcast', { event: 'community_membership_changed' }, (event: unknown) => {
          const membershipEvent = parseCommunityMembershipEvent(event);
          if (membershipEvent && !disposed) emitCommunityMembershipEvent(membershipEvent);
        })
        .on('broadcast', { event: 'community_identity_verification_changed' }, (event: unknown) => {
          const verificationEvent = parseCommunityVerificationEvent(event);
          if (verificationEvent && !disposed) {
            emitCommunityIdentityVerificationEvent(verificationEvent);
          }
        })
        .on('broadcast', { event: 'community_announcement_created' }, (event: unknown) => {
          const announcementEvent = parseCommunityAnnouncementEvent(event, 'created');
          if (announcementEvent && !disposed) emitCommunityAnnouncementEvent(announcementEvent);
        })
        .on('broadcast', { event: 'community_announcement_pin_changed' }, (event: unknown) => {
          const announcementEvent = parseCommunityAnnouncementEvent(event, 'pin_changed');
          if (announcementEvent && !disposed) emitCommunityAnnouncementEvent(announcementEvent);
        })
        .on('broadcast', { event: 'community_service_request_created' }, (event: unknown) => {
          const requestEvent = parseCommunityServiceRequestEvent(event);
          if (requestEvent && !disposed) emitCommunityServiceRequestEvent(requestEvent);
        })
        .on('broadcast', { event: 'community_service_request_status_changed' }, (event: unknown) => {
          const requestEvent = parseCommunityServiceRequestStatusEvent(event);
          if (requestEvent && !disposed) emitCommunityServiceRequestEvent(requestEvent);
        })
        .on('broadcast', { event: 'community_poll_created' }, (event: unknown) => {
          const pollEvent = parseCommunityPollEvent(event, 'created');
          if (pollEvent && !disposed) emitCommunityPollEvent(pollEvent);
        })
        .on('broadcast', { event: 'community_poll_vote_recorded' }, (event: unknown) => {
          const pollEvent = parseCommunityPollEvent(event, 'vote_recorded');
          if (pollEvent && !disposed) emitCommunityPollEvent(pollEvent);
        })
        .on('broadcast', { event: 'community_event_created' }, (event: unknown) => {
          const communityEvent = parseCommunityEventCreated(event);
          if (communityEvent && !disposed) emitCommunityEventCreated(communityEvent);
        })
        .on('broadcast', { event: 'community_emergency_alert_created' }, (event: unknown) => {
          const alertEvent = parseCommunityEmergencyAlertCreated(event);
          if (alertEvent && !disposed) emitCommunityEmergencyAlertCreated(alertEvent);
        })
        .on('broadcast', { event: 'community_document_created' }, (event: unknown) => {
          const documentEvent = parseCommunityDocumentCreated(event);
          if (documentEvent && !disposed) emitCommunityDocumentCreated(documentEvent);
        })
        .on('broadcast', { event: 'direct_message_request_changed' }, (event: unknown) => {
          const requestEvent = parseDirectMessageRequestEvent(event);
          if (!requestEvent || disposed) return;
          emitDirectMessageRequestEvent(requestEvent);
          emitConversationActivity({
            type: 'message',
            conversationId: requestEvent.conversationId,
          });
        })
        .on('broadcast', { event: 'inbox_message_changed' }, (event: unknown) => {
          const payload = extractPayload(event);
          const conversationId = payload?.conversation_id;
          if (typeof conversationId !== 'string' || disposed) return;

          emitConversationActivity({
            type: 'message',
            conversationId,
          });
        })
        .on('broadcast', { event: 'incoming_call' }, (event: unknown) => {
          const signal = parseCallSignal(event, 'incoming_call');
          if (signal && !disposed) emitCallSignal(signal);
        })
        .on('broadcast', { event: 'call_state_changed' }, (event: unknown) => {
          const signal = parseCallSignal(event, 'call_state_changed');
          if (signal && !disposed) emitCallSignal(signal);
        })
        .subscribe((status: string, error?: Error) => {
          if (disposed) return;

          if (status === 'SUBSCRIBED') {
            void syncCommunityDiscussionAccess(userId).catch(console.warn);
            void syncAllPersonalChatHistory(userId).catch((error) => console.warn('Unable to sync personal chat history:', error));
            // Messages received while the app was closed/offline were persisted,
            // but no WebSocket existed to mark them delivered. Reconcile now.
            void markAllPendingDelivered()
              .then(() => {
                emitConversationActivity({ type: 'message' });
              })
              .catch((markError) => {
                console.warn('Unable to reconcile pending deliveries:', markError);
              });
            return;
          }

          if ((status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') && error) {
            console.warn('PulseChat inbox Realtime channel:', error);
          }
        });
    } catch (error) {
      if (!disposed) {
        console.warn('Unable to subscribe to PulseChat inbox:', error);
      }
    }
  })();

  return () => {
    disposed = true;
    deliveryTimers.forEach((timer) => clearTimeout(timer));
    deliveryTimers.clear();
    if (channel) {
      void supabase.removeChannel(channel);
    }
  };
}
