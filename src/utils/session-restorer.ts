type Options<T> = {
  read: () => Promise<T | null>; ready: (session: T | null) => void;
  failed: (message: string) => void; schedule?: typeof setTimeout; cancel?: typeof clearTimeout;
};
export function createSessionRestorer<T>({ read, ready, failed, schedule = setTimeout, cancel = clearTimeout }: Options<T>) {
  let stopped = false;
  let revision = 0;
  const timer = schedule(() => {
    if (!stopped) failed('Session restoration is taking too long. Retry without clearing app data.');
  }, 12000);
  const publish = (session: T | null) => { if (!stopped) { cancel(timer); ready(session); } };
  void Promise.resolve().then(read).then(session => { if (revision === 0) publish(session); }).catch(() => {
    if (!stopped && revision === 0) { cancel(timer); failed('Unable to restore your session. Retry without clearing app data.'); }
  });
  return {
    sessionChanged(session: T | null) { revision += 1; publish(session); },
    stop() { stopped = true; cancel(timer); },
  };
}
