import { NativeModules, Platform } from 'react-native';

type ForegroundServiceNativeModule = {
  startService: (configuration: Record<string, unknown>) => Promise<void>;
  stopServiceAll: () => Promise<void>;
};

const CALL_FOREGROUND_NOTIFICATION_ID = 2709;
let foregroundServiceStarted = false;

function getForegroundService() {
  return NativeModules.ForegroundService as ForegroundServiceNativeModule | undefined;
}

export async function startCallForegroundService() {
  if (Platform.OS !== 'android' || foregroundServiceStarted) return;
  const service = getForegroundService();
  if (!service?.startService) {
    throw new Error('Android call background service is unavailable in this build.');
  }

  await service.startService({
    id: CALL_FOREGROUND_NOTIFICATION_ID,
    title: 'PulseChat call in progress',
    message: 'Tap to return to your call',
    ServiceType: 'microphone',
    vibration: false,
    visibility: 'private',
    icon: 'notification_icon',
    largeIcon: 'ic_launcher',
    importance: 'low',
    ongoing: true,
    number: '0',
    mainOnPress: 'open_active_call',
    color: '#0969DA',
    setOnlyAlertOnce: true,
  });
  foregroundServiceStarted = true;
}

export async function stopCallForegroundService() {
  if (Platform.OS !== 'android' || !foregroundServiceStarted) return;
  const service = getForegroundService();
  foregroundServiceStarted = false;
  await service?.stopServiceAll?.();
}

export function isCallForegroundServiceStarted() {
  return foregroundServiceStarted;
}
