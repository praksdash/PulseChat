import { supabase } from '@/lib/supabase';
import { emitConversationActivity } from '@/services/conversation-events';
import { applyPersonalChatHistoryCache } from '@/services/offline-cache-service';
import { listPendingTextMessages } from '@/services/offline-outbox-service';
import { emitPersonalChatHistory, type PersonalChatHistoryState } from '@/services/personal-chat-history-events';
const pendingChats = new Set<string>();
export function trackPendingChatMessages(userId: string, conversationId: string, pending: boolean) {
  const key = `${userId}:${conversationId}`;
  if (pending) pendingChats.add(key); else pendingChats.delete(key);
}
export async function syncAllPersonalChatHistory(userId: string, isCurrent: () => boolean = () => true, signal?: AbortSignal) {
  let request = supabase.rpc('list_my_chat_history_states', {});
  if (signal) request = request.abortSignal(signal);
  const { data, error, status } = await request;
  if (error) throw Object.assign(new Error(error.message), { code: error.code, status });
  for (const state of data ?? []) {
    if (!isCurrent()) return;
    await applyPersonalChatHistory(userId, state as PersonalChatHistoryState, isCurrent);
  }
}

export async function applyPersonalChatHistory(userId: string, state: PersonalChatHistoryState, isCurrent: () => boolean = () => true) {
  if (!isCurrent()) return;
  const changed = await applyPersonalChatHistoryCache(userId, state);
  if (changed && state.cleared_at && isCurrent()) {
    emitPersonalChatHistory({ ...state, userId });
    emitConversationActivity({ type: 'read', conversationId: state.conversation_id });
  }
}

export async function syncPersonalChatHistory(userId: string, conversationId: string) {
  const { data, error } = await supabase.rpc('get_my_chat_history_state', {
    target_conversation_id: conversationId,
  });
  if (error) throw new Error(error.message);
  if (data) await applyPersonalChatHistory(userId, data as PersonalChatHistoryState);
}

export async function changePersonalChatHistory(userId: string, conversationId: string, action: 'clear' | 'delete') {
  // Queued messages remain the user's drafts. Do not silently discard them or
  // allow a background retry to immediately recreate a just-deleted chat.
  const pending = await listPendingTextMessages(userId, conversationId);
  if (pending.length > 0 || pendingChats.has(`${userId}:${conversationId}`)) throw new Error('Send or retry your pending messages before clearing or deleting this chat.');
  const { data, error } = await supabase.rpc('set_my_chat_history', {
    target_conversation_id: conversationId,
    delete_chat: action === 'delete',
  });
  if (error) throw new Error(error.message);
  if (!data) throw new Error('Unable to update this chat. Please try again.');
  await applyPersonalChatHistory(userId, data as PersonalChatHistoryState);
}
