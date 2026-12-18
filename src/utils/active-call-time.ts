// Display time only; never used to end calls, bill usage or write server state.
export function activeCallTime(startedAt: number, now: number): string {
  const seconds = Number.isFinite(startedAt) && Number.isFinite(now)
    ? Math.max(0, Math.floor((now - startedAt) / 1000)) : 0;
  const minutes = Math.floor(seconds / 60);
  const tail = String(seconds % 60).padStart(2, '0');
  return minutes < 60 ? `${minutes}:${tail}`
    : `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${tail}`;
}
