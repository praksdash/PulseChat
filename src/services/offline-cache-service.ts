import {
  localVaultGet,
  localVaultGetAllKeys,
  localVaultMultiRemove,
  localVaultSet,
} from '@/services/local-vault-service';

import type { ConversationListItem, ConversationSummary } from '@/types/conversation';
import type { MessagePageRow } from '@/types/message';
import type { DirectMessageRequestState } from '@/types/direct-message-request';
import { isAfterHistoryCutoff, type PersonalChatHistoryState } from '@/services/personal-chat-history-events';

const CACHE_PREFIX = 'pulsechat.cache.v1';
const MAX_CACHED_CONVERSATIONS = 60;
const MAX_CACHED_MESSAGES = 60;
const MAX_WRITE_FINGERPRINTS = 160;
const lastWrittenPayload = new Map<string, string>();
const writeQueueByKey = new Map<string, Promise<void>>();
const historyQueues = new Map<string, Promise<unknown>>();
const accessQueues = new Map<string, Promise<unknown>>();
function accessKey(userId: string) { return `${CACHE_PREFIX}:discussion-access:${userId}`; }
async function accessStates(userId: string) {
 return (await readEnvelope<Record<string, import('@/services/community-discussion-service').CommunityDiscussionAccess>>(accessKey(userId)))?.data ?? {};
}
async function canCacheConversation(userId: string, conversationId: string) {
 return (await accessStates(userId))[conversationId]?.allowed !== false;
}
async function accessibleRows(userId: string, rows: ConversationListItem[]) {
 const states = await accessStates(userId);
 return rows.filter((row) => states[row.conversation_id]?.allowed !== false);
}
export async function applyCommunityDiscussionAccessCache(userId: string, state: import('@/services/community-discussion-service').CommunityDiscussionAccess): Promise<boolean> {
 const previous = accessQueues.get(userId) ?? Promise.resolve();
 const operation = previous.catch(() => undefined).then(async () => {
  const states = await accessStates(userId);
  const old = states[state.conversation_id];
  if (old && !isAfterHistoryCutoff(state.changed_at, old.changed_at)) return false;
  states[state.conversation_id] = state;
  await localVaultSet(accessKey(userId), JSON.stringify({ savedAt: new Date().toISOString(), data: states }));
  if (!state.allowed) {
   const keys = [messageListKey(userId, state.conversation_id), conversationSummaryKey(userId, state.conversation_id), directMessageRequestKey(userId, state.conversation_id)];
   await Promise.all(keys.map((key) => writeQueueByKey.get(key) ?? Promise.resolve()));
   await localVaultMultiRemove(keys);
   keys.forEach((key) => lastWrittenPayload.delete(key));
  }
  const list = await readEnvelope<ConversationListItem[]>(conversationListKey(userId));
  if (list) await cacheConversationList(userId, list.data);
  return old?.allowed !== state.allowed;
 });
 accessQueues.set(userId, operation);
 try { return await operation; } finally { if (accessQueues.get(userId) === operation) accessQueues.delete(userId); }
}
function historyKey(userId: string) { return `${CACHE_PREFIX}:history:${userId}`; }
async function historyStates(userId: string) {
  return (await readEnvelope<Record<string, PersonalChatHistoryState>>(historyKey(userId)))?.data ?? {};
}

function filterPersonalConversations(rows: ConversationListItem[], states: Record<string, PersonalChatHistoryState>) {
  return rows.flatMap((row) => {
    const state = states[row.conversation_id];
    if (!state?.cleared_at) return [row];
    const hasNewMessage = row.last_message_created_at && isAfterHistoryCutoff(row.last_message_created_at, state.cleared_at);
    if (state.hidden && !hasNewMessage) return [];
    return [hasNewMessage ? row : { ...row, last_message_preview: null, last_message_created_at: null,
      last_message_sender_id: null, last_message_sender_name: null, unread_count: 0 }];
  });
}

export async function applyPersonalChatHistoryCache(userId: string, state: PersonalChatHistoryState): Promise<boolean> {
  const previous = historyQueues.get(userId) ?? Promise.resolve();
  const operation = previous.catch(() => undefined).then(async () => {
    const states = await historyStates(userId);
    const old = states[state.conversation_id];
    if (old && old.version >= state.version) return false;
    states[state.conversation_id] = state;
    const key = historyKey(userId);
    const payload = JSON.stringify(states);
    await localVaultSet(key, JSON.stringify({ savedAt: new Date().toISOString(), data: states }));
    rememberWrittenPayload(key, payload);
    // Reads and late writes also consult the durable cutoff. Removing old
    // snapshots alone would allow an in-flight request to restore them.
    if (state.cleared_at) {
      const messages = await loadCachedConversationMessages(userId, state.conversation_id);
      await writeEnvelope(messageListKey(userId, state.conversation_id), messages?.data ?? []);
    }
    const list = await readEnvelope<ConversationListItem[]>(conversationListKey(userId));
    if (list) await cacheConversationList(userId, list.data);
    return true;
  });
  historyQueues.set(userId, operation);
  try { return await operation; } finally {
    if (historyQueues.get(userId) === operation) historyQueues.delete(userId);
  }
}

type CacheEnvelope<T> = {
  savedAt: string;
  data: T;
};

function conversationListKey(userId: string) {
  return `${CACHE_PREFIX}:conversations:${userId}`;
}

function messageListKey(userId: string, conversationId: string) {
  return `${CACHE_PREFIX}:messages:${userId}:${conversationId}`;
}

function conversationSummaryKey(userId: string, conversationId: string) {
  return `${CACHE_PREFIX}:summary:${userId}:${conversationId}`;
}

function directMessageRequestKey(userId: string, conversationId: string) {
  return `${CACHE_PREFIX}:direct-request:${userId}:${conversationId}`;
}

async function readEnvelope<T>(key: string): Promise<CacheEnvelope<T> | null> {
  try {
    const raw = await localVaultGet(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEnvelope<T>;
    if (!parsed || typeof parsed !== 'object' || !('data' in parsed)) return null;
    return parsed;
  } catch (error) {
    console.warn('Unable to read PulseChat offline cache:', error);
    return null;
  }
}

function rememberWrittenPayload(key: string, payload: string) {
  lastWrittenPayload.delete(key);
  if (lastWrittenPayload.size >= MAX_WRITE_FINGERPRINTS) {
    const oldestKey = lastWrittenPayload.keys().next().value as string | undefined;
    if (oldestKey) lastWrittenPayload.delete(oldestKey);
  }
  lastWrittenPayload.set(key, payload);
}

function writeEnvelope<T>(key: string, data: T, canWrite?: () => Promise<boolean>) {
  const serializedData = JSON.stringify(data);
  const previousWrite = writeQueueByKey.get(key) ?? Promise.resolve();

  // Serialize each cache key so overlapping refreshes cannot finish out of
  // order and overwrite a newer snapshot with an older one.
  const operation = previousWrite.catch(() => undefined).then(async () => {
    try {
      if (canWrite && !await canWrite()) return;
      if (lastWrittenPayload.get(key) === serializedData) return;
      const savedAt = JSON.stringify(new Date().toISOString());
      await localVaultSet(key, `{"savedAt":${savedAt},"data":${serializedData}}`);
      rememberWrittenPayload(key, serializedData);
    } catch (error) {
      console.warn('Unable to write PulseChat offline cache:', error);
    }
  });

  writeQueueByKey.set(key, operation);
  return operation.finally(() => {
    if (writeQueueByKey.get(key) === operation) writeQueueByKey.delete(key);
  });
}

export async function cacheConversationList(userId: string, conversations: ConversationListItem[]) {
  if (!userId) return;
  await writeEnvelope(conversationListKey(userId), filterPersonalConversations(await accessibleRows(userId, conversations), await historyStates(userId)).slice(0, MAX_CACHED_CONVERSATIONS));
}

export async function loadCachedConversationList(userId: string) {
  if (!userId) return null;
  const cached = await readEnvelope<ConversationListItem[]>(conversationListKey(userId));
  return cached ? { ...cached, data: filterPersonalConversations(await accessibleRows(userId, cached.data), await historyStates(userId)) } : null;
}


export async function cacheConversationSummary(
  userId: string,
  conversationId: string,
  summary: ConversationSummary,
) {
  if (!userId || !conversationId) return;
  await writeEnvelope(conversationSummaryKey(userId, conversationId), summary, () => canCacheConversation(userId, conversationId));
}

export async function loadCachedConversationSummary(userId: string, conversationId: string) {
  if (!userId || !conversationId || !await canCacheConversation(userId, conversationId)) return null;
  return readEnvelope<ConversationSummary>(conversationSummaryKey(userId, conversationId));
}

export async function cacheDirectMessageRequestState(
  userId: string,
  conversationId: string,
  state: DirectMessageRequestState,
) {
  if (!userId || !conversationId) return;
  await writeEnvelope(directMessageRequestKey(userId, conversationId), state, () => canCacheConversation(userId, conversationId));
}

export async function loadCachedDirectMessageRequestState(userId: string, conversationId: string) {
  if (!userId || !conversationId || !await canCacheConversation(userId, conversationId)) return null;
  return readEnvelope<DirectMessageRequestState>(directMessageRequestKey(userId, conversationId));
}

export async function cacheConversationMessages(
  userId: string,
  conversationId: string,
  messages: MessagePageRow[],
) {
  if (!userId || !conversationId) return;
  // Signed URLs are bearer-style delivery artifacts. Persist only the durable
  // attachment path; an authorized online client must mint a fresh URL.
  const state = (await historyStates(userId))[conversationId];
  const durableRows = messages.filter((message) => isAfterHistoryCutoff(message.created_at, state?.cleared_at ?? null)).slice(0, MAX_CACHED_MESSAGES).map((message) => ({
    ...message,
    signed_media_url: null,
  }));
  await writeEnvelope(messageListKey(userId, conversationId), durableRows, () => canCacheConversation(userId, conversationId));
}

export async function loadCachedConversationMessages(userId: string, conversationId: string) {
  if (!userId || !conversationId || !await canCacheConversation(userId, conversationId)) return null;
  const state = (await historyStates(userId))[conversationId];
  const cached = await readEnvelope<MessagePageRow[]>(messageListKey(userId, conversationId));
  return cached ? { ...cached, data: cached.data.filter((row) => isAfterHistoryCutoff(row.created_at, state?.cleared_at ?? null)) } : null;
}

export async function clearUserOfflineCache(userId: string) {
  if (!userId) return;
  try {
    const belongsToUser = (key: string) => (
      key === conversationListKey(userId)
      || key === accessKey(userId)
      || key === historyKey(userId)
      || key.startsWith(`${CACHE_PREFIX}:messages:${userId}:`)
      || key.startsWith(`${CACHE_PREFIX}:summary:${userId}:`)
      || key.startsWith(`${CACHE_PREFIX}:direct-request:${userId}:`)
    );

    const pendingWrites = [...writeQueueByKey.entries()]
      .filter(([key]) => belongsToUser(key))
      .map(([, operation]) => operation);
    if (pendingWrites.length > 0) await Promise.all(pendingWrites);

    const keys = await localVaultGetAllKeys();
    const userKeys = keys.filter(belongsToUser);
    if (userKeys.length > 0) {
      await localVaultMultiRemove(userKeys);
      userKeys.forEach((key: string) => lastWrittenPayload.delete(key));
    }
  } catch (error) {
    console.warn('Unable to clear PulseChat offline cache:', error);
  }
}

export async function filterCurrentConversationList(userId: string, rows: ConversationListItem[]) {
  return filterPersonalConversations(await accessibleRows(userId, rows), await historyStates(userId));
}
