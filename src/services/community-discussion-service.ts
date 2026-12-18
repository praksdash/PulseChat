import { supabase } from '@/lib/supabase';
import { applyCommunityDiscussionAccessCache } from '@/services/offline-cache-service';
import { clearConversationPendingTextMessages } from '@/services/offline-outbox-service';
import { emitGroupMembershipEvent } from '@/services/group-membership-events';
import { emitConversationActivity } from '@/services/conversation-events';
export type CommunityDiscussion = { community_id: string; conversation_id: string; display_name: string };
export type CommunityDiscussionAccess = { conversation_id: string; allowed: boolean; changed_at: string };
export async function getMyCommunityGeneralConversation(communityId: string): Promise<CommunityDiscussion> {
 const { data, error } = await supabase.rpc('get_my_community_general_conversation', { target_community_id: communityId });
 if (error) throw new Error(error.message);
 if (!data) throw new Error('General is unavailable. Approved community membership is required.');
 return data as CommunityDiscussion;
}
export async function getMyCommunityDiscussionContext(conversationId: string): Promise<CommunityDiscussion | null> {
 const { data, error } = await supabase.rpc('get_my_community_discussion_context', { target_conversation_id: conversationId });
 if (error) throw new Error(error.message);
 return data as CommunityDiscussion | null;
}
export async function syncCommunityDiscussionAccess(userId: string, isCurrent: () => boolean = () => true, signal?: AbortSignal) {
 let request = supabase.rpc('list_my_community_discussion_access', {});
 if (signal) request = request.abortSignal(signal);
 const { data, error, status } = await request;
 if (error) throw Object.assign(new Error(error.message), { code: error.code, status });
 if (!isCurrent()) return;
 for (const row of data ?? []) {
  if (!isCurrent()) return;
  const state = row as CommunityDiscussionAccess;
  const changed = await applyCommunityDiscussionAccessCache(userId, state);
  if (!isCurrent()) return;
  if (!state.allowed && changed) await clearConversationPendingTextMessages(userId, state.conversation_id);
  if (changed) {
   emitGroupMembershipEvent({ conversationId: state.conversation_id, changeType: state.allowed ? 'added' : 'removed' });
   emitConversationActivity({ type: 'message', conversationId: state.conversation_id });
  }
 }
}
