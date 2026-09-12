import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import { supabase } from '@/lib/supabase';
import {
  declineMyIncomingVideoCall,
  declineMyIncomingVoiceCall,
} from '@/services/call-service';
import {
  DECLINE_CALL_NOTIFICATION_ACTION,
  dismissNotification,
  getIncomingCallNotificationData,
} from '@/services/push-notification-service';

export const CALL_NOTIFICATION_TASK = 'pulsechat_incoming_call_actions';

async function handleBackgroundNotificationAction(
  payload: Notifications.NotificationTaskPayload,
) {
  if (!payload || typeof payload !== 'object' || !('actionIdentifier' in payload)) return;
  const response = payload as Notifications.NotificationResponse;
  if (response.actionIdentifier !== DECLINE_CALL_NOTIFICATION_ACTION) return;

  const call = getIncomingCallNotificationData(response.notification);
  if (!call) return;

  // Force secure-storage restoration before the auth-bound decline RPC. If the
  // account has signed out, leave the server invitation to expire naturally.
  const { data } = await supabase.auth.getSession();
  if (!data.session) return;

  if (call.callType === 'video') {
    await declineMyIncomingVideoCall(call.callSessionId).catch(() => undefined);
  } else {
    await declineMyIncomingVoiceCall(call.callSessionId).catch(() => undefined);
  }
  await dismissNotification(response.notification.request.identifier).catch(() => undefined);
}

if (Platform.OS === 'android') {
  if (!TaskManager.isTaskDefined(CALL_NOTIFICATION_TASK)) {
    TaskManager.defineTask<Notifications.NotificationTaskPayload>(
      CALL_NOTIFICATION_TASK,
      async ({ data, error }) => {
        if (error) return Notifications.BackgroundNotificationTaskResult.Failed;
        await handleBackgroundNotificationAction(data);
        return Notifications.BackgroundNotificationTaskResult.NoData;
      },
    );
  }

}
export async function registerCallNotificationTask() {
  if (Platform.OS !== 'android') return;
  await Notifications.registerTaskAsync(CALL_NOTIFICATION_TASK).catch(() => {
    console.warn('Unable to register the Android incoming-call action task.');
  });
}
