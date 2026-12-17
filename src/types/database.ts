export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          display_name: string;
          username: string | null;
          avatar_path: string | null;
          bio: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          display_name: string;
          username?: string | null;
          avatar_path?: string | null;
          bio?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          display_name?: string;
          username?: string | null;
          avatar_path?: string | null;
          bio?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      user_presence: {
        Row: {
          user_id: string;
          last_seen_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          last_seen_at?: string;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          last_seen_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      user_privacy_settings: {
        Row: {
          user_id: string;
          discoverable_by_search: boolean;
          allow_new_direct_messages: boolean;
          show_activity_status: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          discoverable_by_search?: boolean;
          allow_new_direct_messages?: boolean;
          show_activity_status?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          discoverable_by_search?: boolean;
          allow_new_direct_messages?: boolean;
          show_activity_status?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      notification_preferences: {
        Row: {
          user_id: string;
          direct_messages: boolean;
          group_messages: boolean;
          show_message_preview: boolean;
          browser_notifications: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          direct_messages?: boolean;
          group_messages?: boolean;
          show_message_preview?: boolean;
          browser_notifications?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          direct_messages?: boolean;
          group_messages?: boolean;
          show_message_preview?: boolean;
          browser_notifications?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      blocked_users: {
        Row: {
          blocker_id: string;
          blocked_user_id: string;
          created_at: string;
        };
        Insert: {
          blocker_id: string;
          blocked_user_id: string;
          created_at?: string;
        };
        Update: {
          blocker_id?: string;
          blocked_user_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      reports: {
        Row: {
          id: string;
          reporter_id: string;
          reported_user_id: string;
          conversation_id: string | null;
          message_id: string | null;
          reason: 'spam' | 'harassment' | 'impersonation' | 'sexual_content' | 'violence' | 'scam' | 'other';
          details: string | null;
          status: 'pending' | 'reviewing' | 'resolved' | 'dismissed';
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          reporter_id: string;
          reported_user_id: string;
          conversation_id?: string | null;
          message_id?: string | null;
          reason: 'spam' | 'harassment' | 'impersonation' | 'sexual_content' | 'violence' | 'scam' | 'other';
          details?: string | null;
          status?: 'pending' | 'reviewing' | 'resolved' | 'dismissed';
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          reporter_id?: string;
          reported_user_id?: string;
          conversation_id?: string | null;
          message_id?: string | null;
          reason?: 'spam' | 'harassment' | 'impersonation' | 'sexual_content' | 'violence' | 'scam' | 'other';
          details?: string | null;
          status?: 'pending' | 'reviewing' | 'resolved' | 'dismissed';
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      conversations: {
        Row: {
          id: string;
          kind: 'direct' | 'group';
          direct_key: string | null;
          title: string | null;
          avatar_path: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
          last_message_at: string;
        };
        Insert: {
          id?: string;
          kind: 'direct' | 'group';
          direct_key?: string | null;
          title?: string | null;
          avatar_path?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
          last_message_at?: string;
        };
        Update: {
          id?: string;
          kind?: 'direct' | 'group';
          direct_key?: string | null;
          title?: string | null;
          avatar_path?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
          last_message_at?: string;
        };
        Relationships: [];
      };
      communities: {
        Row: {
          id: string;
          name: string;
          description: string | null;
          location_label: string | null;
          avatar_path: string | null;
          status: 'active' | 'archived';
          created_by_user_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          description?: string | null;
          location_label?: string | null;
          avatar_path?: string | null;
          status?: 'active' | 'archived';
          created_by_user_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          description?: string | null;
          location_label?: string | null;
          avatar_path?: string | null;
          status?: 'active' | 'archived';
          created_by_user_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      community_memberships: {
        Row: {
          community_id: string;
          user_id: string;
          role: 'member' | 'admin' | 'owner';
          status: 'pending' | 'approved' | 'rejected' | 'suspended' | 'left';
          requested_at: string;
          approved_at: string | null;
          status_changed_at: string;
          status_changed_by_user_id: string;
          created_at: string;
          updated_at: string;
          version: number;
        };
        Insert: {
          community_id: string;
          user_id: string;
          role?: 'member' | 'admin' | 'owner';
          status?: 'pending' | 'approved' | 'rejected' | 'suspended' | 'left';
          requested_at?: string;
          approved_at?: string | null;
          status_changed_at?: string;
          status_changed_by_user_id: string;
          created_at?: string;
          updated_at?: string;
          version?: number;
        };
        Update: {
          community_id?: string;
          user_id?: string;
          role?: 'member' | 'admin' | 'owner';
          status?: 'pending' | 'approved' | 'rejected' | 'suspended' | 'left';
          requested_at?: string;
          approved_at?: string | null;
          status_changed_at?: string;
          status_changed_by_user_id?: string;
          created_at?: string;
          updated_at?: string;
          version?: number;
        };
        Relationships: [];
      };
      community_join_codes: {
        Row: {
          community_id: string;
          code_digest: string;
          rotated_by_user_id: string;
          created_at: string;
          rotated_at: string;
        };
        Insert: {
          community_id: string;
          code_digest: string;
          rotated_by_user_id: string;
          created_at?: string;
          rotated_at?: string;
        };
        Update: {
          community_id?: string;
          code_digest?: string;
          rotated_by_user_id?: string;
          created_at?: string;
          rotated_at?: string;
        };
        Relationships: [];
      };
      community_membership_claims: {
        Row: {
          community_id: string;
          user_id: string;
          building_label: string;
          unit_label: string;
          resident_relationship: 'owner' | 'tenant' | 'family_member' | 'other' | null;
          submitted_at: string;
          updated_at: string;
        };
        Insert: {
          community_id: string;
          user_id: string;
          building_label: string;
          unit_label: string;
          resident_relationship?: 'owner' | 'tenant' | 'family_member' | 'other' | null;
          submitted_at?: string;
          updated_at?: string;
        };
        Update: {
          building_label?: string;
          unit_label?: string;
          resident_relationship?: 'owner' | 'tenant' | 'family_member' | 'other' | null;
          submitted_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      community_announcements: {
        Row: {
          id: string;
          community_id: string;
          author_user_id: string | null;
          title: string;
          body: string;
          published_at: string;
        };
        Insert: {
          id?: string;
          community_id: string;
          author_user_id?: string | null;
          title: string;
          body: string;
          published_at?: string;
        };
        Update: {
          id?: string;
          community_id?: string;
          author_user_id?: string | null;
          title?: string;
          body?: string;
          published_at?: string;
        };
        Relationships: [];
      };
      community_pinned_announcements: {
        Row: {
          community_id: string;
          announcement_id: string;
          pinned_by_user_id: string | null;
          pinned_at: string;
        };
        Insert: {
          community_id: string;
          announcement_id: string;
          pinned_by_user_id?: string | null;
          pinned_at?: string;
        };
        Update: {
          community_id?: string;
          announcement_id?: string;
          pinned_by_user_id?: string | null;
          pinned_at?: string;
        };
        Relationships: [];
      };
      community_service_requests: {
        Row: {
          id: string;
          community_id: string;
          submitted_by_user_id: string | null;
          request_kind: 'complaint' | 'service_request';
          category: 'maintenance' | 'security' | 'cleanliness' | 'noise' | 'facilities' | 'other';
          title: string;
          details: string;
          status: 'submitted' | 'acknowledged' | 'in_progress' | 'resolved';
          status_version: number;
          status_changed_at: string;
          status_changed_by_user_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          community_id: string;
          submitted_by_user_id?: string | null;
          request_kind: 'complaint' | 'service_request';
          category: 'maintenance' | 'security' | 'cleanliness' | 'noise' | 'facilities' | 'other';
          title: string;
          details: string;
          status?: 'submitted' | 'acknowledged' | 'in_progress' | 'resolved';
          status_version?: number;
          status_changed_at?: string;
          status_changed_by_user_id?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          community_id?: string;
          submitted_by_user_id?: string | null;
          request_kind?: 'complaint' | 'service_request';
          category?: 'maintenance' | 'security' | 'cleanliness' | 'noise' | 'facilities' | 'other';
          title?: string;
          details?: string;
          status?: 'submitted' | 'acknowledged' | 'in_progress' | 'resolved';
          status_version?: number;
          status_changed_at?: string;
          status_changed_by_user_id?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      community_polls: {
        Row: {
          id: string;
          community_id: string;
          created_by_user_id: string | null;
          question: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          community_id: string;
          created_by_user_id?: string | null;
          question: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          community_id?: string;
          created_by_user_id?: string | null;
          question?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      community_poll_options: {
        Row: {
          id: string;
          poll_id: string;
          position: number;
          label: string;
        };
        Insert: {
          id?: string;
          poll_id: string;
          position: number;
          label: string;
        };
        Update: {
          id?: string;
          poll_id?: string;
          position?: number;
          label?: string;
        };
        Relationships: [];
      };
      community_poll_votes: {
        Row: {
          poll_id: string;
          user_id: string;
          option_id: string;
          created_at: string;
        };
        Insert: {
          poll_id: string;
          user_id: string;
          option_id: string;
          created_at?: string;
        };
        Update: {
          poll_id?: string;
          user_id?: string;
          option_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      community_events: {
        Row: {
          id: string;
          community_id: string;
          created_by_user_id: string | null;
          title: string;
          details: string;
          location_label: string | null;
          starts_at: string;
          ends_at: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          community_id: string;
          created_by_user_id?: string | null;
          title: string;
          details: string;
          location_label?: string | null;
          starts_at: string;
          ends_at: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          community_id?: string;
          created_by_user_id?: string | null;
          title?: string;
          details?: string;
          location_label?: string | null;
          starts_at?: string;
          ends_at?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      community_emergency_alerts: {
        Row: {
          id: string;
          community_id: string;
          created_by_user_id: string | null;
          title: string;
          instructions: string;
          published_at: string;
          expires_at: string;
        };
        Insert: {
          id?: string;
          community_id: string;
          created_by_user_id?: string | null;
          title: string;
          instructions: string;
          published_at: string;
          expires_at: string;
        };
        Update: {
          id?: string;
          community_id?: string;
          created_by_user_id?: string | null;
          title?: string;
          instructions?: string;
          published_at?: string;
          expires_at?: string;
        };
        Relationships: [];
      };
      community_documents: {
        Row: {
          id: string;
          community_id: string;
          uploaded_by_user_id: string | null;
          title: string;
          storage_bucket: 'community-documents';
          storage_path: string;
          file_name: string;
          mime_type: 'application/pdf';
          file_size: number;
          created_at: string;
        };
        Insert: {
          id: string;
          community_id: string;
          uploaded_by_user_id?: string | null;
          title: string;
          storage_bucket?: 'community-documents';
          storage_path: string;
          file_name: string;
          mime_type?: 'application/pdf';
          file_size: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          community_id?: string;
          uploaded_by_user_id?: string | null;
          title?: string;
          storage_bucket?: 'community-documents';
          storage_path?: string;
          file_name?: string;
          mime_type?: 'application/pdf';
          file_size?: number;
          created_at?: string;
        };
        Relationships: [];
      };
      call_sessions: {
        Row: {
          id: string;
          conversation_id: string;
          caller_user_id: string;
          callee_user_id: string;
          call_type: 'voice' | 'video';
          status: 'ringing' | 'accepted' | 'active' | 'declined' | 'cancelled' | 'missed' | 'ended' | 'failed';
          ring_expires_at: string;
          answered_at: string | null;
          connected_at: string | null;
          ended_at: string | null;
          ended_by_user_id: string | null;
          created_at: string;
          updated_at: string;
          version: number;
        };
        Insert: {
          id?: string;
          conversation_id: string;
          caller_user_id: string;
          callee_user_id: string;
          call_type?: 'voice' | 'video';
          status?: 'ringing' | 'accepted' | 'active' | 'declined' | 'cancelled' | 'missed' | 'ended' | 'failed';
          ring_expires_at?: string;
          answered_at?: string | null;
          connected_at?: string | null;
          ended_at?: string | null;
          ended_by_user_id?: string | null;
          created_at?: string;
          updated_at?: string;
          version?: number;
        };
        Update: {
          status?: 'ringing' | 'accepted' | 'active' | 'declined' | 'cancelled' | 'missed' | 'ended' | 'failed';
          answered_at?: string | null;
          connected_at?: string | null;
          ended_at?: string | null;
          ended_by_user_id?: string | null;
          updated_at?: string;
          version?: number;
        };
        Relationships: [];
      };
      call_participants: {
        Row: {
          call_session_id: string;
          user_id: string;
          participant_role: 'caller' | 'callee';
          joined_at: string | null;
          left_at: string | null;
          created_at: string;
        };
        Insert: {
          call_session_id: string;
          user_id: string;
          participant_role: 'caller' | 'callee';
          joined_at?: string | null;
          left_at?: string | null;
          created_at?: string;
        };
        Update: {
          joined_at?: string | null;
          left_at?: string | null;
        };
        Relationships: [];
      };
      conversation_members: {
        Row: {
          conversation_id: string;
          user_id: string;
          role: 'member' | 'admin' | 'owner';
          joined_at: string;
          last_read_at: string;
          muted_until: string | null;
        };
        Insert: {
          conversation_id: string;
          user_id: string;
          role?: 'member' | 'admin' | 'owner';
          joined_at?: string;
          last_read_at?: string;
          muted_until?: string | null;
        };
        Update: {
          conversation_id?: string;
          user_id?: string;
          role?: 'member' | 'admin' | 'owner';
          joined_at?: string;
          last_read_at?: string;
          muted_until?: string | null;
        };
        Relationships: [];
      };
      messages: {
        Row: {
          id: string;
          conversation_id: string;
          sender_id: string | null;
          client_message_id: string;
          message_type: 'text' | 'image' | 'video' | 'audio' | 'voice' | 'file' | 'system';
          body: string | null;
          reply_to_message_id: string | null;
          created_at: string;
          edited_at: string | null;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          conversation_id: string;
          sender_id?: string | null;
          client_message_id: string;
          message_type?: 'text' | 'image' | 'video' | 'audio' | 'voice' | 'file' | 'system';
          body?: string | null;
          reply_to_message_id?: string | null;
          created_at?: string;
          edited_at?: string | null;
          deleted_at?: string | null;
        };
        Update: {
          id?: string;
          conversation_id?: string;
          sender_id?: string | null;
          client_message_id?: string;
          message_type?: 'text' | 'image' | 'video' | 'audio' | 'voice' | 'file' | 'system';
          body?: string | null;
          reply_to_message_id?: string | null;
          created_at?: string;
          edited_at?: string | null;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      message_receipts: {
        Row: {
          message_id: string;
          user_id: string;
          delivered_at: string | null;
          read_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          message_id: string;
          user_id: string;
          delivered_at?: string | null;
          read_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          message_id?: string;
          user_id?: string;
          delivered_at?: string | null;
          read_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      message_reactions: {
        Row: {
          message_id: string;
          user_id: string;
          emoji: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          message_id: string;
          user_id: string;
          emoji: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          message_id?: string;
          user_id?: string;
          emoji?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      push_tokens: {
        Row: {
          id: string;
          user_id: string;
          expo_push_token: string;
          platform: 'android' | 'ios';
          device_name: string | null;
          app_version: string | null;
          enabled: boolean;
          last_registered_at: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          expo_push_token: string;
          platform: 'android' | 'ios';
          device_name?: string | null;
          app_version?: string | null;
          enabled?: boolean;
          last_registered_at?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          expo_push_token?: string;
          platform?: 'android' | 'ios';
          device_name?: string | null;
          app_version?: string | null;
          enabled?: boolean;
          last_registered_at?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      push_delivery_log: {
        Row: {
          id: number;
          message_id: string;
          user_id: string;
          expo_push_token: string;
          status: 'claimed' | 'ticketed' | 'delivered' | 'error';
          ticket_id: string | null;
          error_code: string | null;
          error_message: string | null;
          receipt_attempt_count: number;
          last_receipt_check_at: string | null;
          delivered_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: number;
          message_id: string;
          user_id: string;
          expo_push_token: string;
          status?: 'claimed' | 'ticketed' | 'delivered' | 'error';
          ticket_id?: string | null;
          error_code?: string | null;
          error_message?: string | null;
          receipt_attempt_count?: number;
          last_receipt_check_at?: string | null;
          delivered_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: number;
          message_id?: string;
          user_id?: string;
          expo_push_token?: string;
          status?: 'claimed' | 'ticketed' | 'delivered' | 'error';
          ticket_id?: string | null;
          error_code?: string | null;
          error_message?: string | null;
          receipt_attempt_count?: number;
          last_receipt_check_at?: string | null;
          delivered_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      attachments: {
        Row: {
          id: string;
          message_id: string;
          uploader_id: string | null;
          storage_bucket: string;
          storage_path: string;
          mime_type: string;
          file_name: string | null;
          file_size: number | null;
          width: number | null;
          height: number | null;
          duration_ms: number | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          message_id: string;
          uploader_id?: string | null;
          storage_bucket?: string;
          storage_path: string;
          mime_type: string;
          file_name?: string | null;
          file_size?: number | null;
          width?: number | null;
          height?: number | null;
          duration_ms?: number | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          message_id?: string;
          uploader_id?: string | null;
          storage_bucket?: string;
          storage_path?: string;
          mime_type?: string;
          file_name?: string | null;
          file_size?: number | null;
          width?: number | null;
          height?: number | null;
          duration_ms?: number | null;
          created_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      get_my_community_general_conversation: { Args: { target_community_id: string }; Returns: Json };
      get_my_community_discussion_context: { Args: { target_conversation_id: string }; Returns: Json };
      list_my_community_discussion_access: { Args: Record<string, never>; Returns: Json[] };
      list_my_chat_history_states: { Args: Record<PropertyKey, never>; Returns: Json[] };
      get_my_chat_history_state: {
        Args: { target_conversation_id: string };
        Returns: Json;
      };
      set_my_chat_history: {
        Args: { target_conversation_id: string; delete_chat?: boolean };
        Returns: Json;
      };
      list_my_call_history: { Args: { page_size?: number; before_created_at?: string; before_call_id?: string }; Returns: import('./call-history').CallHistoryEntry[]; };
      get_my_call_preferences: { Args: Record<string, never>; Returns: import('./call-history').CallPreferences[]; };
      update_my_call_preferences: { Args: { allow_calls: boolean; show_caller: boolean }; Returns: import('./call-history').CallPreferences[]; };
      record_client_diagnostics: {
        Args: { target_events: Json };
        Returns: number;
      };
      get_my_notification_preferences: {
        Args: Record<string, never>;
        Returns: Array<{
          direct_messages: boolean;
          group_messages: boolean;
          show_message_preview: boolean;
          browser_notifications: boolean;
        }>;
      };
      update_my_notification_preferences: {
        Args: {
          target_direct_messages: boolean;
          target_group_messages: boolean;
          target_show_message_preview: boolean;
          target_browser_notifications: boolean;
        };
        Returns: Array<{
          direct_messages: boolean;
          group_messages: boolean;
          show_message_preview: boolean;
          browser_notifications: boolean;
        }>;
      };
      get_my_conversation_notification_state: {
        Args: { target_conversation_id: string };
        Returns: Array<{
          muted_until: string | null;
          is_muted: boolean;
        }>;
      };
      set_my_conversation_muted: {
        Args: { target_conversation_id: string; target_muted: boolean };
        Returns: Array<{
          muted_until: string | null;
          is_muted: boolean;
        }>;
      };
      register_my_push_token: {
        Args: {
          target_expo_push_token: string;
          target_platform: string;
          target_device_name?: string | null;
          target_app_version?: string | null;
        };
        Returns: string;
      };
      disable_my_push_token: {
        Args: { target_expo_push_token: string };
        Returns: boolean;
      };
      touch_my_last_seen: {
        Args: Record<string, never>;
        Returns: string;
      };
      get_user_last_seen: {
        Args: { target_user_id: string };
        Returns: string | null;
      };
      is_username_available: {
        Args: { candidate: string };
        Returns: boolean;
      };
      update_my_profile: {
        Args: {
          target_display_name: string;
          target_username?: string | null;
          target_bio?: string | null;
          target_avatar_path?: string | null;
        };
        Returns: undefined;
      };
      search_profiles: {
        Args: { search_term: string; result_limit?: number };
        Returns: Array<{
          id: string;
          display_name: string;
          username: string | null;
          avatar_path: string | null;
          bio: string | null;
        }>;
      };
      get_public_profile: {
        Args: { target_user_id: string };
        Returns: Array<{
          id: string;
          display_name: string;
          username: string | null;
          avatar_path: string | null;
          bio: string | null;
        }>;
      };
      get_my_privacy_settings: {
        Args: Record<string, never>;
        Returns: Array<{
          discoverable_by_search: boolean;
          allow_new_direct_messages: boolean;
          show_activity_status: boolean;
        }>;
      };
      update_my_privacy_settings: {
        Args: {
          target_discoverable_by_search: boolean;
          target_allow_new_direct_messages: boolean;
          target_show_activity_status: boolean;
        };
        Returns: Array<{
          discoverable_by_search: boolean;
          allow_new_direct_messages: boolean;
          show_activity_status: boolean;
        }>;
      };
      get_user_relationship_state: {
        Args: { target_user_id: string };
        Returns: Array<{
          blocked_by_me: boolean;
          has_direct_conversation: boolean;
          can_start_direct: boolean;
          messaging_available: boolean;
          can_view_activity: boolean;
        }>;
      };
      block_user: {
        Args: { target_user_id: string };
        Returns: undefined;
      };
      unblock_user: {
        Args: { target_user_id: string };
        Returns: undefined;
      };
      list_my_blocked_users: {
        Args: Record<string, never>;
        Returns: Array<{
          user_id: string;
          display_name: string;
          username: string | null;
          avatar_path: string | null;
          blocked_at: string;
        }>;
      };
      report_user_or_message: {
        Args: {
          target_user_id: string;
          target_reason: 'spam' | 'harassment' | 'impersonation' | 'sexual_content' | 'violence' | 'scam' | 'other';
          target_details?: string | null;
          target_message_id?: string | null;
        };
        Returns: string;
      };
      create_or_get_direct_conversation: {
        Args: { target_user_id: string };
        Returns: string;
      };
      get_my_direct_message_request_state: {
        Args: { target_conversation_id: string };
        Returns: Array<{
          status: 'pending' | 'accepted' | 'declined' | 'blocked';
          is_requester: boolean;
          intro_message_count: number;
          intro_message_limit: number;
          remaining_intro_messages: number;
          version: number;
        }>;
      };
      decide_direct_message_request: {
        Args: {
          target_conversation_id: string;
          expected_request_version: number;
          target_decision: 'accept' | 'decline' | 'block';
        };
        Returns: Array<{
          result_code: 'updated' | 'stale' | 'unavailable';
          status: 'pending' | 'accepted' | 'declined' | 'blocked';
          intro_message_count: number;
          version: number;
        }>;
      };
      list_my_conversations: {
        Args: { result_limit?: number };
        Returns: Array<{
          conversation_id: string;
          kind: 'direct' | 'group';
          display_name: string;
          username: string | null;
          avatar_path: string | null;
          peer_user_id: string | null;
          member_count: number;
          my_role: 'member' | 'admin' | 'owner';
          last_message_preview: string | null;
          last_message_sender_id: string | null;
          last_message_sender_name: string | null;
          last_message_created_at: string | null;
          last_activity_at: string;
          unread_count: number;
        }>;
      };
      get_conversation_summary: {
        Args: { target_conversation_id: string };
        Returns: Array<{
          conversation_id: string;
          kind: 'direct' | 'group';
          display_name: string;
          username: string | null;
          avatar_path: string | null;
          peer_user_id: string | null;
          member_count: number;
          my_role: 'member' | 'admin' | 'owner';
          created_at: string;
          last_activity_at: string;
        }>;
      };
      list_conversation_messages: {
        Args: {
          target_conversation_id: string;
          before_created_at?: string | null;
          before_id?: string | null;
          result_limit?: number;
        };
        Returns: Array<{
          id: string;
          conversation_id: string;
          sender_id: string | null;
          sender_display_name: string | null;
          sender_avatar_path: string | null;
          client_message_id: string;
          message_type: 'text' | 'image' | 'video' | 'audio' | 'voice' | 'file' | 'system';
          body: string | null;
          reply_to_message_id: string | null;
          created_at: string;
          edited_at: string | null;
          deleted_at: string | null;
          delivery_status: 'sent' | 'delivered' | 'read' | null;
          attachment_id: string | null;
          attachment_storage_bucket: string | null;
          attachment_storage_path: string | null;
          attachment_mime_type: string | null;
          attachment_file_name: string | null;
          attachment_file_size: number | null;
          attachment_width: number | null;
          attachment_height: number | null;
          attachment_duration_ms: number | null;
          reply_sender_id: string | null;
          reply_sender_display_name: string | null;
          reply_message_type: 'text' | 'image' | 'video' | 'audio' | 'voice' | 'file' | 'system' | null;
          reply_body: string | null;
          reply_deleted_at: string | null;
          reaction_counts: Json;
          my_reaction: string | null;
        }>;
      };
      get_message_detail: {
        Args: { target_message_id: string };
        Returns: Array<{
          id: string;
          conversation_id: string;
          sender_id: string | null;
          sender_display_name: string | null;
          sender_avatar_path: string | null;
          client_message_id: string;
          message_type: 'text' | 'image' | 'video' | 'audio' | 'voice' | 'file' | 'system';
          body: string | null;
          reply_to_message_id: string | null;
          created_at: string;
          edited_at: string | null;
          deleted_at: string | null;
          delivery_status: 'sent' | 'delivered' | 'read' | null;
          attachment_id: string | null;
          attachment_storage_bucket: string | null;
          attachment_storage_path: string | null;
          attachment_mime_type: string | null;
          attachment_file_name: string | null;
          attachment_file_size: number | null;
          attachment_width: number | null;
          attachment_height: number | null;
          attachment_duration_ms: number | null;
          reply_sender_id: string | null;
          reply_sender_display_name: string | null;
          reply_message_type: 'text' | 'image' | 'video' | 'audio' | 'voice' | 'file' | 'system' | null;
          reply_body: string | null;
          reply_deleted_at: string | null;
          reaction_counts: Json;
          my_reaction: string | null;
        }>;
      };
      create_image_message: {
        Args: {
          target_conversation_id: string;
          target_client_message_id: string;
          target_storage_path: string;
          target_file_name?: string | null;
          target_file_size?: number | null;
          target_width?: number | null;
          target_height?: number | null;
          target_caption?: string | null;
          target_reply_to_message_id?: string | null;
        };
        Returns: Array<{
          id: string;
          conversation_id: string;
          sender_id: string | null;
          sender_display_name: string | null;
          sender_avatar_path: string | null;
          client_message_id: string;
          message_type: 'text' | 'image' | 'video' | 'audio' | 'voice' | 'file' | 'system';
          body: string | null;
          reply_to_message_id: string | null;
          created_at: string;
          edited_at: string | null;
          deleted_at: string | null;
          delivery_status: 'sent' | 'delivered' | 'read' | null;
          attachment_id: string | null;
          attachment_storage_bucket: string | null;
          attachment_storage_path: string | null;
          attachment_mime_type: string | null;
          attachment_file_name: string | null;
          attachment_file_size: number | null;
          attachment_width: number | null;
          attachment_height: number | null;
          attachment_duration_ms: number | null;
          reply_sender_id: string | null;
          reply_sender_display_name: string | null;
          reply_message_type: 'text' | 'image' | 'video' | 'audio' | 'voice' | 'file' | 'system' | null;
          reply_body: string | null;
          reply_deleted_at: string | null;
          reaction_counts: Json;
          my_reaction: string | null;
        }>;
      };
      edit_message: {
        Args: { target_message_id: string; target_body: string };
        Returns: undefined;
      };
      delete_message: {
        Args: { target_message_id: string };
        Returns: Array<{
          message_id: string;
          conversation_id: string;
          storage_bucket: string | null;
          storage_path: string | null;
        }>;
      };
      set_message_reaction: {
        Args: { target_message_id: string; target_emoji?: string | null };
        Returns: string | null;
      };

      start_outgoing_voice_call: {
        Args: { target_conversation_id: string };
        Returns: Array<{
          call_session_id: string;
          conversation_id: string;
          caller_user_id: string;
          callee_user_id: string;
          call_type: 'voice';
          status: 'ringing';
          ring_expires_at: string;
          created_at: string;
          version: number;
        }>;
      };
      start_outgoing_video_call: {
        Args: { target_conversation_id: string };
        Returns: Array<{
          call_session_id: string;
          conversation_id: string;
          caller_user_id: string;
          callee_user_id: string;
          call_type: 'video';
          status: 'ringing';
          ring_expires_at: string;
          created_at: string;
          version: number;
        }>;
      };
      cancel_my_outgoing_call: {
        Args: { target_call_session_id: string };
        Returns: Array<{
          call_session_id: string;
          status: 'declined' | 'cancelled' | 'missed' | 'ended' | 'failed';
          ended_at: string | null;
          version: number;
        }>;
      };
      get_my_incoming_voice_call: {
        Args: Record<PropertyKey, never>;
        Returns: Array<{
          call_session_id: string;
          conversation_id: string;
          caller_user_id: string;
          callee_user_id: string;
          call_type: 'voice';
          status: 'ringing';
          ring_expires_at: string;
          created_at: string;
          version: number;
        }>;
      };
      get_my_incoming_video_call: {
        Args: Record<PropertyKey, never>;
        Returns: Array<{
          call_session_id: string;
          conversation_id: string;
          caller_user_id: string;
          callee_user_id: string;
          call_type: 'video';
          status: 'ringing';
          ring_expires_at: string;
          created_at: string;
          version: number;
        }>;
      };
      accept_my_incoming_voice_call: {
        Args: { target_call_session_id: string };
        Returns: Array<{
          call_session_id: string;
          status: 'ringing' | 'accepted' | 'active' | 'declined' | 'cancelled' | 'missed' | 'ended' | 'failed';
          answered_at: string | null;
          connected_at: string | null;
          ended_at: string | null;
          version: number;
        }>;
      };
      decline_my_incoming_voice_call: {
        Args: { target_call_session_id: string };
        Returns: Array<{
          call_session_id: string;
          status: 'ringing' | 'accepted' | 'active' | 'declined' | 'cancelled' | 'missed' | 'ended' | 'failed';
          answered_at: string | null;
          connected_at: string | null;
          ended_at: string | null;
          version: number;
        }>;
      };
      mark_my_voice_call_connected: {
        Args: { target_call_session_id: string };
        Returns: Array<{
          call_session_id: string;
          status: 'ringing' | 'accepted' | 'active' | 'declined' | 'cancelled' | 'missed' | 'ended' | 'failed';
          answered_at: string | null;
          connected_at: string | null;
          ended_at: string | null;
          version: number;
        }>;
      };
      end_my_voice_call: {
        Args: { target_call_session_id: string };
        Returns: Array<{
          call_session_id: string;
          status: 'ringing' | 'accepted' | 'active' | 'declined' | 'cancelled' | 'missed' | 'ended' | 'failed';
          answered_at: string | null;
          connected_at: string | null;
          ended_at: string | null;
          version: number;
        }>;
      };
      accept_my_incoming_video_call: {
        Args: { target_call_session_id: string };
        Returns: Array<{
          call_session_id: string;
          status: 'ringing' | 'accepted' | 'active' | 'declined' | 'cancelled' | 'missed' | 'ended' | 'failed';
          answered_at: string | null;
          connected_at: string | null;
          ended_at: string | null;
          version: number;
        }>;
      };
      decline_my_incoming_video_call: {
        Args: { target_call_session_id: string };
        Returns: Array<{
          call_session_id: string;
          status: 'ringing' | 'accepted' | 'active' | 'declined' | 'cancelled' | 'missed' | 'ended' | 'failed';
          answered_at: string | null;
          connected_at: string | null;
          ended_at: string | null;
          version: number;
        }>;
      };
      mark_my_video_call_connected: {
        Args: { target_call_session_id: string };
        Returns: Array<{
          call_session_id: string;
          status: 'ringing' | 'accepted' | 'active' | 'declined' | 'cancelled' | 'missed' | 'ended' | 'failed';
          answered_at: string | null;
          connected_at: string | null;
          ended_at: string | null;
          version: number;
        }>;
      };
      end_my_video_call: {
        Args: { target_call_session_id: string };
        Returns: Array<{
          call_session_id: string;
          status: 'ringing' | 'accepted' | 'active' | 'declined' | 'cancelled' | 'missed' | 'ended' | 'failed';
          answered_at: string | null;
          connected_at: string | null;
          ended_at: string | null;
          version: number;
        }>;
      };

      create_group_conversation: {
        Args: { group_title: string; member_user_ids?: string[] };
        Returns: string;
      };
      create_my_community: {
        Args: {
          community_name: string;
          community_description?: string | null;
          community_location_label?: string | null;
        };
        Returns: string;
      };
      list_my_communities: {
        Args: { result_limit?: number };
        Returns: Array<{
          community_id: string;
          name: string;
          description: string | null;
          location_label: string | null;
          avatar_path: string | null;
          status: 'active' | 'archived';
          my_role: 'member' | 'admin' | 'owner';
          approved_member_count: number;
          created_at: string;
          updated_at: string;
        }>;
      };
      get_my_community_profile: {
        Args: { target_community_id: string };
        Returns: Array<{
          community_id: string;
          name: string;
          description: string | null;
          location_label: string | null;
          avatar_path: string | null;
          status: 'active' | 'archived';
          my_role: 'member' | 'admin' | 'owner';
          approved_member_count: number;
          created_at: string;
          updated_at: string;
        }>;
      };
      rotate_my_community_join_code: {
        Args: { target_community_id: string };
        Returns: string;
      };
      request_community_membership: {
        Args: {
          join_code: string;
          building_label: string;
          unit_label: string;
          resident_relationship?: 'owner' | 'tenant' | 'family_member' | 'other' | null;
        };
        Returns: Array<{
          community_id: string | null;
          community_name: string | null;
          request_status: 'pending' | 'approved' | 'rejected' | 'suspended' | 'left' | null;
          result_code: 'submitted' | 'already_pending' | 'already_member' | 'membership_unavailable' | 'too_many_pending' | 'invalid_code';
        }>;
      };
      list_my_community_requests: {
        Args: { result_limit?: number };
        Returns: Array<{
          community_id: string;
          community_name: string;
          location_label: string | null;
          request_status: 'pending' | 'rejected';
          building_label: string;
          unit_label: string;
          resident_relationship: 'owner' | 'tenant' | 'family_member' | 'other' | null;
          requested_at: string;
          updated_at: string;
        }>;
      };
      list_pending_community_membership_requests: {
        Args: { target_community_id: string; result_limit?: number };
        Returns: Array<{
          requester_user_id: string;
          display_name: string;
          username: string | null;
          avatar_path: string | null;
          building_label: string;
          unit_label: string;
          resident_relationship: 'owner' | 'tenant' | 'family_member' | 'other' | null;
          requested_at: string;
          request_updated_at: string;
          membership_version: number;
        }>;
      };
      decide_community_membership_request: {
        Args: {
          target_community_id: string;
          target_user_id: string;
          expected_membership_version: number;
          decision: 'approve' | 'reject';
        };
        Returns: Array<{
          requester_user_id: string;
          membership_status: 'pending' | 'approved' | 'rejected' | 'suspended' | 'left' | null;
          membership_version: number | null;
          result_code: 'decided' | 'stale' | 'unavailable';
        }>;
      };
      get_my_community_identity: {
        Args: { target_community_id: string };
        Returns: Array<{
          building_label: string;
          unit_label: string;
          resident_relationship: 'owner' | 'tenant' | 'family_member' | 'other' | null;
          is_verified: boolean;
          verified_at: string | null;
        }>;
      };
      list_community_member_verifications: {
        Args: { target_community_id: string; result_limit?: number };
        Returns: Array<{
          member_user_id: string;
          display_name: string;
          username: string | null;
          avatar_path: string | null;
          membership_role: 'member' | 'admin' | 'owner';
          building_label: string;
          unit_label: string;
          resident_relationship: 'owner' | 'tenant' | 'family_member' | 'other' | null;
          is_verified: boolean;
          verified_at: string | null;
          verification_version: number;
          is_self: boolean;
        }>;
      };
      set_community_member_verification: {
        Args: {
          target_community_id: string;
          target_user_id: string;
          expected_verification_version: number;
          verified: boolean;
        };
        Returns: Array<{
          member_user_id: string;
          is_verified: boolean | null;
          verification_version: number | null;
          result_code: 'updated' | 'unchanged' | 'stale' | 'unavailable';
        }>;
      };
      list_community_member_access: {
        Args: { target_community_id: string; result_limit?: number };
        Returns: Array<{
          member_user_id: string;
          display_name: string;
          username: string | null;
          avatar_path: string | null;
          membership_status: 'approved' | 'suspended';
          membership_version: number;
          building_label: string | null;
          unit_label: string | null;
          is_verified: boolean;
          status_changed_at: string;
        }>;
      };
      set_community_member_suspension: {
        Args: {
          target_community_id: string;
          target_user_id: string;
          expected_membership_version: number;
          suspended: boolean;
        };
        Returns: Array<{
          member_user_id: string;
          membership_status: 'approved' | 'suspended' | null;
          membership_version: number | null;
          result_code: 'updated' | 'unchanged' | 'stale' | 'unavailable';
        }>;
      };
      list_community_announcements: {
        Args: {
          target_community_id: string;
          before_published_at?: string | null;
          before_announcement_id?: string | null;
          result_limit?: number;
        };
        Returns: Array<{
          announcement_id: string;
          title: string;
          body: string;
          author_user_id: string | null;
          author_display_name: string;
          author_avatar_path: string | null;
          published_at: string;
        }>;
      };
      publish_community_announcement: {
        Args: {
          target_community_id: string;
          announcement_title: string;
          announcement_body: string;
        };
        Returns: string;
      };
      list_pinned_community_announcements: {
        Args: { target_community_id: string };
        Returns: Array<{
          announcement_id: string;
          title: string;
          body: string;
          author_user_id: string | null;
          author_display_name: string;
          author_avatar_path: string | null;
          published_at: string;
          pinned_at: string;
        }>;
      };
      set_community_announcement_pinned: {
        Args: {
          target_community_id: string;
          target_announcement_id: string;
          pinned: boolean;
        };
        Returns: Array<{
          announcement_id: string;
          is_pinned: boolean;
          pinned_at: string | null;
          result_code: 'updated' | 'unchanged';
        }>;
      };
      submit_community_service_request: {
        Args: {
          target_community_id: string;
          request_kind: 'complaint' | 'service_request';
          request_category: 'maintenance' | 'security' | 'cleanliness' | 'noise' | 'facilities' | 'other';
          request_title: string;
          request_details: string;
        };
        Returns: string;
      };
      list_community_service_requests: {
        Args: {
          target_community_id: string;
          before_created_at?: string | null;
          before_request_id?: string | null;
          result_limit?: number;
        };
        Returns: Array<{
          request_id: string;
          request_kind: 'complaint' | 'service_request';
          category: 'maintenance' | 'security' | 'cleanliness' | 'noise' | 'facilities' | 'other';
          title: string;
          details: string;
          submitted_by_user_id: string | null;
          submitter_display_name: string;
          submitter_avatar_path: string | null;
          is_mine: boolean;
          status: 'submitted' | 'acknowledged' | 'in_progress' | 'resolved';
          status_version: number;
          status_changed_at: string;
          created_at: string;
        }>;
      };
      set_community_service_request_status: {
        Args: {
          target_community_id: string;
          target_request_id: string;
          expected_status_version: number;
          requested_status: 'acknowledged' | 'in_progress' | 'resolved';
        };
        Returns: Array<{
          request_id: string;
          status: 'submitted' | 'acknowledged' | 'in_progress' | 'resolved' | null;
          status_version: number | null;
          status_changed_at: string | null;
          result_code: 'updated' | 'unchanged' | 'stale' | 'unavailable';
        }>;
      };
      create_community_poll: {
        Args: {
          target_community_id: string;
          poll_question: string;
          poll_options: string[];
        };
        Returns: string;
      };
      vote_in_community_poll: {
        Args: {
          target_community_id: string;
          target_poll_id: string;
          target_option_id: string;
        };
        Returns: Array<{
          poll_id: string;
          selected_option_id: string | null;
          result_code: 'recorded' | 'already_voted' | 'unavailable';
        }>;
      };
      list_community_polls: {
        Args: {
          target_community_id: string;
          before_created_at?: string | null;
          before_poll_id?: string | null;
          result_limit?: number;
        };
        Returns: Array<{
          poll_id: string;
          question: string;
          created_by_user_id: string | null;
          creator_display_name: string;
          created_at: string;
          option_id: string;
          option_label: string;
          option_position: number;
          vote_count: number;
          total_votes: number;
          my_option_id: string | null;
        }>;
      };
      create_community_event: {
        Args: {
          target_community_id: string;
          event_title: string;
          event_details: string;
          event_location_label: string | null;
          event_starts_at: string;
          event_ends_at: string;
        };
        Returns: string;
      };
      list_community_events: {
        Args: {
          target_community_id: string;
          after_starts_at?: string | null;
          after_event_id?: string | null;
          result_limit?: number;
        };
        Returns: Array<{
          event_id: string;
          title: string;
          details: string;
          location_label: string | null;
          starts_at: string;
          ends_at: string;
          created_by_user_id: string | null;
          creator_display_name: string;
          created_at: string;
        }>;
      };
      publish_community_emergency_alert: {
        Args: {
          target_community_id: string;
          alert_title: string;
          alert_instructions: string;
        };
        Returns: string;
      };
      list_community_emergency_alerts: {
        Args: {
          target_community_id: string;
          before_published_at?: string | null;
          before_alert_id?: string | null;
          result_limit?: number;
        };
        Returns: Array<{
          alert_id: string;
          title: string;
          instructions: string;
          created_by_user_id: string | null;
          creator_display_name: string;
          published_at: string;
          expires_at: string;
        }>;
      };
      create_community_document: {
        Args: {
          target_community_id: string;
          target_document_id: string;
          target_storage_path: string;
          document_title: string;
          document_file_name: string;
          document_file_size: number;
        };
        Returns: string;
      };
      list_community_documents: {
        Args: {
          target_community_id: string;
          before_created_at?: string | null;
          before_document_id?: string | null;
          result_limit?: number;
        };
        Returns: Array<{
          document_id: string;
          title: string;
          storage_path: string;
          file_name: string;
          mime_type: 'application/pdf';
          file_size: number;
          uploaded_by_user_id: string | null;
          uploader_display_name: string;
          created_at: string;
        }>;
      };
      list_group_members: {
        Args: { target_conversation_id: string };
        Returns: Array<{
          user_id: string;
          display_name: string;
          username: string | null;
          avatar_path: string | null;
          role: 'member' | 'admin' | 'owner';
          joined_at: string;
          is_self: boolean;
        }>;
      };
      add_group_members: {
        Args: { target_conversation_id: string; new_user_ids: string[] };
        Returns: number;
      };
      remove_group_member: {
        Args: { target_conversation_id: string; target_user_id: string };
        Returns: undefined;
      };
      set_group_member_role: {
        Args: { target_conversation_id: string; target_user_id: string; target_role: 'member' | 'admin' };
        Returns: undefined;
      };
      transfer_group_ownership: {
        Args: { target_conversation_id: string; target_user_id: string };
        Returns: undefined;
      };
      leave_group_conversation: {
        Args: { target_conversation_id: string };
        Returns: undefined;
      };
      update_group_profile: {
        Args: { target_conversation_id: string; target_title: string; target_avatar_path?: string | null };
        Returns: undefined;
      };
      search_my_conversations: {
        Args: { search_term: string; result_limit?: number };
        Returns: Array<{
          conversation_id: string;
          kind: 'direct' | 'group';
          display_name: string;
          username: string | null;
          avatar_path: string | null;
          peer_user_id: string | null;
          member_count: number;
          my_role: 'member' | 'admin' | 'owner';
          last_message_preview: string | null;
          last_message_sender_id: string | null;
          last_message_sender_name: string | null;
          last_message_created_at: string | null;
          last_activity_at: string;
          unread_count: number;
        }>;
      };
      search_my_messages: {
        Args: {
          search_term: string;
          before_created_at?: string | null;
          before_id?: string | null;
          result_limit?: number;
        };
        Returns: Array<{
          message_id: string;
          conversation_id: string;
          conversation_kind: 'direct' | 'group';
          conversation_display_name: string;
          conversation_avatar_path: string | null;
          sender_id: string | null;
          sender_display_name: string | null;
          sender_avatar_path: string | null;
          message_type: 'text' | 'image' | 'video' | 'audio' | 'voice' | 'file' | 'system';
          body: string;
          match_snippet: string;
          created_at: string;
          edited_at: string | null;
        }>;
      };
      get_message_window: {
        Args: { focus_message_id: string; before_count?: number; after_count?: number };
        Returns: Array<{
          id: string;
          conversation_id: string;
          sender_id: string | null;
          sender_display_name: string | null;
          sender_avatar_path: string | null;
          client_message_id: string;
          message_type: 'text' | 'image' | 'video' | 'audio' | 'voice' | 'file' | 'system';
          body: string | null;
          reply_to_message_id: string | null;
          created_at: string;
          edited_at: string | null;
          deleted_at: string | null;
          delivery_status: 'sent' | 'delivered' | 'read' | null;
          attachment_id: string | null;
          attachment_storage_bucket: string | null;
          attachment_storage_path: string | null;
          attachment_mime_type: string | null;
          attachment_file_name: string | null;
          attachment_file_size: number | null;
          attachment_width: number | null;
          attachment_height: number | null;
          attachment_duration_ms: number | null;
          reply_sender_id: string | null;
          reply_sender_display_name: string | null;
          reply_message_type: 'text' | 'image' | 'video' | 'audio' | 'voice' | 'file' | 'system' | null;
          reply_body: string | null;
          reply_deleted_at: string | null;
          reaction_counts: Json;
          my_reaction: string | null;
        }>;
      };
      get_my_total_unread_count: {
        Args: Record<string, never>;
        Returns: number;
      };
      mark_conversation_delivered: {
        Args: { target_conversation_id: string };
        Returns: number;
      };
      mark_conversation_read: {
        Args: { target_conversation_id: string };
        Returns: number;
      };
      mark_all_pending_delivered: {
        Args: Record<string, never>;
        Returns: number;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

export type UserPresence = Database['public']['Tables']['user_presence']['Row'];
export type Conversation = Database['public']['Tables']['conversations']['Row'];
export type ConversationMember = Database['public']['Tables']['conversation_members']['Row'];
export type Message = Database['public']['Tables']['messages']['Row'];
export type MessageReceipt = Database['public']['Tables']['message_receipts']['Row'];
export type MessageReaction = Database['public']['Tables']['message_reactions']['Row'];
export type Attachment = Database['public']['Tables']['attachments']['Row'];
