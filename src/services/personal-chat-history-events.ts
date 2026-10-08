export type PersonalChatHistoryState = {
  conversation_id: string;
  cleared_at: string | null;
  hidden: boolean;
  version: number;
};
export type PersonalChatHistoryEvent = PersonalChatHistoryState & { userId: string };
const listeners = new Set<(event: PersonalChatHistoryEvent) => void>();
export function emitPersonalChatHistory(event: PersonalChatHistoryEvent) {
  listeners.forEach((listener) => listener(event));
}
export function subscribeToPersonalChatHistory(listener: (event: PersonalChatHistoryEvent) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

// PostgreSQL retains microseconds; Date alone rounds two nearby messages to
// the same millisecond. Preserve that precision at a personal history cutoff.
export function isAfterHistoryCutoff(timestamp: string, cutoff: string | null): boolean {
  if (!cutoff) return true;
  const micros = (value: string) => {
    const millis = Date.parse(value);
    const fraction = value.match(/\.(\d+)/)?.[1] ?? '';
    return BigInt(millis) * 1000n + BigInt(fraction.padEnd(6, '0').slice(3, 6));
  };
  return micros(timestamp) > micros(cutoff);
}
