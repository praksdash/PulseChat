export type IncomingCallNotificationAction = {
  callSessionId: string;
  action: 'open' | 'answer';
  receivedAt: number;
};

type Listener = (action: IncomingCallNotificationAction) => void;

const listeners = new Set<Listener>();
const pendingActions = new Map<string, IncomingCallNotificationAction>();
const ACTION_TTL_MS = 60_000;

function pruneExpiredActions(now = Date.now()) {
  for (const [callSessionId, action] of pendingActions) {
    if (now - action.receivedAt > ACTION_TTL_MS) pendingActions.delete(callSessionId);
  }
}

export function queueIncomingCallNotificationAction(
  action: Omit<IncomingCallNotificationAction, 'receivedAt'>,
) {
  pruneExpiredActions();
  const queued = { ...action, receivedAt: Date.now() };
  pendingActions.set(action.callSessionId, queued);
  listeners.forEach((listener) => listener(queued));
}

export function peekIncomingCallNotificationAction(callSessionId: string) {
  pruneExpiredActions();
  return pendingActions.get(callSessionId) ?? null;
}

export function consumeIncomingCallNotificationAction(callSessionId: string) {
  const action = peekIncomingCallNotificationAction(callSessionId);
  if (action) pendingActions.delete(callSessionId);
  return action;
}

export function subscribeToIncomingCallNotificationActions(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function clearIncomingCallNotificationActions() {
  pendingActions.clear();
}
