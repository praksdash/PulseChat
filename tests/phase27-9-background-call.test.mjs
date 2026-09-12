import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { auditBackgroundCalls } from '../scripts/phase27-9-background-call-audit.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (relativePath) => fs.readFileSync(path.join(projectRoot, relativePath), 'utf8');

test('Phase 27.9 background-call audit has no static findings', () => {
  assert.deepEqual(auditBackgroundCalls(projectRoot).failures, []);
});

test('Phase 27.9 call push ledger is server-only and idempotent', () => {
  const migration = read('supabase/migrations/202609020026_phase27_9_background_calls.sql').toLowerCase();
  assert.match(migration, /unique \(call_session_id, expo_push_token\)/);
  assert.match(migration, /alter table public\.call_push_delivery_log enable row level security/);
  assert.match(migration, /grant execute on function public\.claim_call_push_deliveries\(uuid\) to service_role/);
  assert.doesNotMatch(migration, /grant\s+(select|insert|update|delete)[^;]+call_push_delivery_log[^;]+authenticated/s);
});

test('Phase 27.9 validates the authenticated caller before sending push', () => {
  const edge = read('supabase/functions/send-call-push/index.ts');
  assert.match(edge, /authClient\.auth\.getUser\(\)/);
  assert.match(edge, /call\.caller_user_id !== userData\.user\.id/);
  assert.match(edge, /call\.status !== 'ringing'/);
  assert.match(edge, /categoryId: 'incoming_call'/);
  assert.match(edge, /channelId: 'calls_v2'/);
  assert.match(edge, /EXPO_RETRY_DELAYS_MS/);
  assert.doesNotMatch(edge, /service[_-]?role[^\n]+data:/i);
});

test('Phase 27.9 provides a versioned local lock-screen alert test', () => {
  const notifications = read('src/services/push-notification-service.ts');
  const screen = read('src/app/(app)/profile/notifications.tsx');
  assert.match(notifications, /CALL_NOTIFICATION_CHANNEL = 'calls_v2'/);
  assert.match(notifications, /sendLocalCallAlertTestNotification/);
  assert.match(notifications, /seconds: 5/);
  assert.match(screen, /Test lock-screen call alert/);
});

test('Phase 27.9 starts and stops a microphone foreground service with the room', () => {
  const plugin = read('plugins/with-call-foreground-service.cjs');
  const runtime = read('src/services/call-background-runtime.native.ts');
  const room = read('src/services/call-room-runtime.native.ts');
  assert.match(plugin, /android:foregroundServiceType': 'microphone'/);
  assert.match(plugin, /com\.supersami\.foregroundservice\.MainActivity/);
  assert.match(plugin, /tools:node': 'remove'/);
  assert.match(runtime, /ServiceType: 'microphone'/);
  assert.match(room, /startCallForegroundService\(\)/);
  assert.match(room, /stopCallForegroundService\(\)/);
});

test('Phase 27.9 pauses video camera instead of ending on background', () => {
  const screen = read('src/app/(app)/video-call/[callSessionId].tsx');
  assert.match(screen, /room\.setCameraEnabled\(false\)/);
  assert.match(screen, /room\.setCameraEnabled\(true\)/);
  const appStateEffect = screen.match(/AppState\.addEventListener\('change',[\s\S]+?return \(\) => subscription\.remove\(\);/u)?.[0] ?? '';
  assert.doesNotMatch(appStateEffect, /finishByUser/);
});

test('Phase 27.9 does not request restricted full-screen intent', () => {
  const appJson = JSON.parse(read('app.json'));
  assert.ok(!appJson.expo.android.permissions.includes('android.permission.USE_FULL_SCREEN_INTENT'));
});

test('Phase 27.9 repeat-call teardown is serialized and removes native video listeners', () => {
  const runtime = read('src/services/call-room-runtime.native.ts');
  assert.equal((runtime.match(/new Room\(\{/g) ?? []).length, 1);
  assert.match(runtime, /sharedRoom \?\?= new Room\(\{/);
  assert.match(runtime, /roomLifecycleTail/);
  assert.match(runtime, /releaseActiveRoom\(leaseId\)/);
  assert.match(runtime, /room\.off\(event, publishTracks\)/);
  assert.match(runtime, /lease\.detachListeners\(\)/);
});

test('Phase 27.9 bottom tabs clear gesture and three-button navigation', () => {
  const layout = read('src/app/(app)/(tabs)/_layout.tsx');
  assert.match(layout, /useSafeAreaInsets\(\)/);
  assert.match(layout, /Math\.max\(insets\.bottom, 7\)/);
  assert.match(layout, /height: 57 \+ tabBarBottomPadding/);
  assert.doesNotMatch(layout, /height:\s*64[,\n]/u);
});

test('Phase 27.9 export wrapper accepts phase-scoped output directories', () => {
  const wrapper = read('scripts/phase24-expo-export.mjs');
  assert.match(wrapper, /27-\(\?:4\|5\|6\|7\|8\|9\)/);
  assert.match(wrapper, /dist-phase27-9-\*/);
});
