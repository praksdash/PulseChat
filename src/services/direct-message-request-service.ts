import { supabase } from '@/lib/supabase';
import type {
  DirectMessageRequestDecision,
  DirectMessageRequestDecisionResult,
  DirectMessageRequestState,
} from '@/types/direct-message-request';

export const DIRECT_INTRO_MESSAGE_LIMIT = 5;
export const DIRECT_INTRO_MESSAGE_MAX_LENGTH = 200;

export async function getMyDirectMessageRequestState(
  conversationId: string,
): Promise<DirectMessageRequestState | null> {
  const { data, error } = await supabase.rpc('get_my_direct_message_request_state', {
    target_conversation_id: conversationId,
  });
  if (error) throw new Error(error.message);
  return (data?.[0] as DirectMessageRequestState | undefined) ?? null;
}

export async function decideDirectMessageRequest(input: {
  conversationId: string;
  expectedVersion: number;
  decision: DirectMessageRequestDecision;
}): Promise<DirectMessageRequestDecisionResult> {
  const { data, error } = await supabase.rpc('decide_direct_message_request', {
    target_conversation_id: input.conversationId,
    expected_request_version: input.expectedVersion,
    target_decision: input.decision,
  });
  if (error) throw new Error(error.message);
  const result = data?.[0] as DirectMessageRequestDecisionResult | undefined;
  if (!result) throw new Error('Unable to update this message request.');
  return result;
}
