import { subscribeToCallSignals } from '@/services/call-events';
import { getMyVoiceCallState } from '@/services/call-service';
import type { CallSessionStatus } from '@/types/call';

export type VoiceCallStatusUpdate = {
  status: CallSessionStatus;
  version: number;
};

const RECONCILE_INTERVAL_MS = 3000;

// Realtime makes updates fast. The bounded authoritative check prevents a
// temporary WebSocket failure from leaving a foreground call screen stale.
export function monitorMyVoiceCall(
  callSessionId: string,
  listener: (update: VoiceCallStatusUpdate) => void,
) {
  let active = true;
  let requestRunning = false;
  let newestVersion = -1;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const publish = (update: VoiceCallStatusUpdate) => {
    if (!active || update.version <= newestVersion) return;
    newestVersion = update.version;
    listener(update);
  };

  const reconcile = async () => {
    if (!active || requestRunning) return;
    requestRunning = true;
    try {
      const state = await getMyVoiceCallState(callSessionId);
      if (state) publish({ status: state.status, version: state.version });
    } catch {
      // The next Realtime event or bounded retry can recover. Call screens own
      // the user-facing connection state and must not expose transport detail.
    } finally {
      requestRunning = false;
      if (active) timer = setTimeout(() => void reconcile(), RECONCILE_INTERVAL_MS);
    }
  };

  const unsubscribe = subscribeToCallSignals((event) => {
    if (event.callSessionId !== callSessionId) return;
    publish({ status: event.status, version: event.version });
  });

  void reconcile();
  return () => {
    active = false;
    unsubscribe();
    if (timer) clearTimeout(timer);
  };
}
