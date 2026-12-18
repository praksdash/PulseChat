import { listMyConversations } from '@/services/conversation-service';
import { syncCommunityDiscussionAccess } from '@/services/community-discussion-service';
import { syncAllPersonalChatHistory } from '@/services/personal-chat-history-service';
import { filterCurrentConversationList } from '@/services/offline-cache-service';
import { getErrorText, isRetryableNetworkError, isSessionAuthorizationError } from '@/services/network-error-service';

export function isTransientChatReadError(error: unknown): boolean {
  const metadata = error as { status?: number; code?: string } | null;
  if (isSessionAuthorizationError(error) || metadata?.status === 401 || metadata?.status === 403) return false;
  return [0, 408, 429, 500, 502, 503, 504].includes(metadata?.status ?? 0)
    || metadata?.code === 'PGRST003'
    || isRetryableNetworkError(error)
    || /service unavailable|bad gateway|gateway timeout|too many requests|rate limit/i.test(getErrorText(error));
}

export class ChatListReadError extends Error {
  constructor(public readonly stage: string, public readonly original: unknown) {
    super(getErrorText(original));
    this.name = 'ChatListReadError';
  }
}

export function chatListFailureDetails(error: unknown) {
  const failure = error instanceof ChatListReadError ? error : null;
  const source = (failure?.original ?? error) as { code?: unknown; status?: unknown } | null;
  return {
    stage: failure?.stage ?? 'cache',
    code: typeof source?.code === 'string' && /^[A-Z0-9_]{1,32}$/.test(source.code) ? source.code : undefined,
    status: typeof source?.status === 'number' ? source.status : undefined,
    transient: isTransientChatReadError(failure?.original ?? error),
  };
}

async function readWithRetry<T>(stage: string, task: (signal: AbortSignal) => Promise<T>, isCurrent: () => boolean): Promise<T | undefined> {
  for (let attempt = 0; attempt < 2 && isCurrent(); attempt++) {
    const controller = new AbortController();
    let timeout: ReturnType<typeof setTimeout>;
    const deadline = new Promise<never>((_, reject) => {
      timeout = setTimeout(() => { controller.abort(); reject(new Error('Request timed out.')); }, 8_000);
    });
    try {
      const value = await Promise.race([task(controller.signal), deadline]);
      if (!isCurrent()) return undefined;
      if (controller.signal.aborted) throw new Error('Request timed out.');
      return value;
    } catch (error) {
      if (!isCurrent()) return undefined;
      const cause = controller.signal.aborted ? new Error('Request timed out.') : error;
      if (attempt === 1 || !isTransientChatReadError(cause)) throw new ChatListReadError(stage, cause);
    } finally { clearTimeout(timeout!); }
    await new Promise<void>(resolve => setTimeout(resolve, 350));
  }
  return undefined;
}

export async function loadAuthorizedChatList(userId: string, isCurrent: () => boolean) {
  // The list RPC already enforces membership and personal history on the server.
  // Transient auxiliary sync failures must not make an authorized list disappear.
  const results = await Promise.allSettled([
    readWithRetry('conversations', signal => listMyConversations(50, signal), isCurrent),
    readWithRetry('community-access', signal => syncCommunityDiscussionAccess(userId, () => isCurrent() && !signal.aborted, signal), isCurrent),
    readWithRetry('personal-history', signal => syncAllPersonalChatHistory(userId, () => isCurrent() && !signal.aborted, signal), isCurrent),
  ]);
  if (!isCurrent()) return null;
  const [list, ...checks] = results;
  if (list.status === 'rejected') throw list.reason;
  const warnings = checks.filter((entry): entry is PromiseRejectedResult => entry.status === 'rejected');
  // Missing RPCs, permission errors and invalid sessions remain fail-closed.
  for (const warning of warnings) {
    const cause = warning.reason instanceof ChatListReadError ? warning.reason.original : warning.reason;
    if (!isTransientChatReadError(cause)) throw warning.reason;
  }
  const conversations = await filterCurrentConversationList(userId, list.value ?? []);
  if (!isCurrent()) return null;
  return { conversations, cacheReady: warnings.length === 0, warnings: warnings.map(entry => chatListFailureDetails(entry.reason)) };
}
