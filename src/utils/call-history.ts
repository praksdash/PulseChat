import type { CallHistoryEntry } from '@/types/call-history';
export const CALL_HISTORY_PAGE_SIZE = 30;
export function callHistoryCursor(last?: CallHistoryEntry) {
  // Keep PostgreSQL microseconds; converting through Date can skip records.
  return { before_created_at: last?.created_at, before_call_id: last?.call_session_id };
}
export function callHistoryLabel(entry: CallHistoryEntry) {
  if (entry.status === 'ended') return entry.duration_seconds === null ? 'Ended before connecting' : 'Completed';
  if (entry.status === 'cancelled') return entry.direction === 'incoming' ? 'Cancelled by caller' : 'Cancelled';
  if (entry.status === 'declined') return entry.direction === 'incoming' ? 'Declined by you' : 'Declined';
  return entry.status === 'missed' ? 'Missed' : 'Could not connect';
}
export function formatCallDuration(seconds: number | null) {
  if (seconds === null) return '';
  const safe = Math.max(0, Math.floor(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}
export function mergeCallHistory(current: CallHistoryEntry[], next: CallHistoryEntry[]) {
  const seen = new Set(current.map(entry => entry.call_session_id));
  return [...current, ...next.filter(entry => { if (seen.has(entry.call_session_id)) return false; seen.add(entry.call_session_id); return true; })];
}
