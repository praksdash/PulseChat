import { supabase } from '@/lib/supabase';
import type { CallHistoryEntry, CallPreferences } from '@/types/call-history';
import { CALL_HISTORY_PAGE_SIZE, callHistoryCursor } from '@/utils/call-history';
export async function listMyCallHistory(last?: CallHistoryEntry, signal?: AbortSignal): Promise<CallHistoryEntry[]> {
  const request = supabase.rpc('list_my_call_history', { page_size: CALL_HISTORY_PAGE_SIZE, ...callHistoryCursor(last) });
  const { data, error } = await (signal ? request.abortSignal(signal) : request);
  if (error) throw new Error('Unable to load call history. Check your connection and retry.');
  return data ?? [];
}
export async function getMyCallPreferences(): Promise<CallPreferences> {
  const { data, error } = await supabase.rpc('get_my_call_preferences', {});
  if (error || !data?.[0]) throw new Error('Call privacy settings are unavailable.');
  return data[0];
}
export async function updateMyCallPreferences(next: CallPreferences): Promise<CallPreferences> {
  const { data, error } = await supabase.rpc('update_my_call_preferences', { allow_calls: next.allow_incoming_calls, show_caller: next.show_caller_on_lock_screen });
  if (error || !data?.[0]) throw new Error('Unable to save call privacy settings.');
  return data[0];
}
