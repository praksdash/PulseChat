// Android resolves the native adapter. Web keeps static rendering free of the
// foreground-service native module.
export async function startCallForegroundService() {}

export async function stopCallForegroundService() {}

export function isCallForegroundServiceStarted() {
  return false;
}
