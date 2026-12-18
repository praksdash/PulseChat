import { useEffect, useState } from 'react';
import { getMyVoiceCallState } from '@/services/call-service';
import { activeCallTime } from '@/utils/active-call-time';

export function useActiveCallTime(callSessionId: string | undefined, active: boolean) {
  const [elapsed, setElapsed] = useState<string | null>(null);
  useEffect(() => {
    if (!active || !callSessionId) { setElapsed(null); return; }
    let current = true;
    let startedAt = Date.now();
    const tick = () => { if (current) setElapsed(activeCallTime(startedAt, Date.now())); };
    tick();
    const timer = setInterval(tick, 1000);
    // Prefer the authoritative connected timestamp, including after a resume.
    // If this optional read fails, the local active-screen timer still works.
    void getMyVoiceCallState(callSessionId).then(state => {
      const timestamp = state?.connected_at ? Date.parse(state.connected_at) : NaN;
      if (current && Number.isFinite(timestamp)) { startedAt = timestamp; tick(); }
    }).catch(() => undefined);
    return () => { current = false; clearInterval(timer); };
  }, [active, callSessionId]);
  return active ? elapsed : null;
}
