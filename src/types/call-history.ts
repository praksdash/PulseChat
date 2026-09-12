export type CallHistoryEntry = {
  call_session_id: string; conversation_id: string; peer_user_id: string; peer_display_name: string;
  direction: 'incoming' | 'outgoing'; call_type: 'voice' | 'video';
  status: 'missed' | 'declined' | 'cancelled' | 'ended' | 'failed';
  created_at: string; ended_at: string; duration_seconds: number | null;
};
export type CallPreferences = { allow_incoming_calls: boolean; show_caller_on_lock_screen: boolean };
