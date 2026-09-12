#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function read(root, relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

export function auditBackgroundCalls(root = projectRoot) {
  const failures = [];
  const requiredFiles = [
    'plugins/with-call-foreground-service.cjs',
    'src/services/call-background-runtime.native.ts',
    'src/services/call-background-runtime.ts',
    'src/services/call-notification-actions.ts',
    'src/services/call-notification-task.ts',
    'supabase/functions/send-call-push/index.ts',
    'supabase/migrations/202609020026_phase27_9_background_calls.sql',
    'supabase/phase27_9_verify.sql',
    'docs/PHASE27_9_ACCEPTANCE.md',
  ];
  for (const relativePath of requiredFiles) {
    if (!fs.existsSync(path.join(root, relativePath))) failures.push(`Missing ${relativePath}.`);
  }
  if (failures.length > 0) return { failures };

  const packageJson = JSON.parse(read(root, 'package.json'));
  const appJson = JSON.parse(read(root, 'app.json'));
  const permissions = appJson.expo?.android?.permissions ?? [];
  const notificationPlugin = (appJson.expo?.plugins ?? []).find((plugin) => (
    Array.isArray(plugin) && plugin[0] === 'expo-notifications'
  ));
  const configPlugin = read(root, requiredFiles[0]);
  const backgroundRuntime = read(root, requiredFiles[1]);
  const webRuntime = read(root, requiredFiles[2]);
  const notificationTask = read(root, requiredFiles[4]);
  const roomRuntime = read(root, 'src/services/call-room-runtime.native.ts');
  const tabsLayout = read(root, 'src/app/(app)/(tabs)/_layout.tsx');
  const pushService = read(root, 'src/services/push-notification-service.ts');
  const pushBridge = read(root, 'src/components/auth/push-notification-bridge.tsx');
  const incomingBridge = read(root, 'src/components/auth/incoming-call-bridge.tsx');
  const incomingVoice = read(root, 'src/app/(app)/incoming-call/[callSessionId].tsx');
  const videoScreen = read(root, 'src/app/(app)/video-call/[callSessionId].tsx');
  const callService = read(root, 'src/services/call-service.ts');
  const rootLayout = read(root, 'src/app/_layout.tsx');
  const edgeFunction = read(root, requiredFiles[5]);
  const migration = read(root, requiredFiles[6]).toLowerCase();
  const supabaseConfig = read(root, 'supabase/config.toml');

  if (packageJson.dependencies?.['@supersami/rn-foreground-service'] !== '2.2.5') {
    failures.push('Foreground service dependency must be pinned to reviewed version 2.2.5.');
  }
  if (packageJson.dependencies?.['expo-task-manager'] !== '57.0.15') {
    failures.push('Expo Task Manager must be pinned to SDK 57 compatible version 57.0.15.');
  }
  for (const permission of [
    'android.permission.FOREGROUND_SERVICE',
    'android.permission.FOREGROUND_SERVICE_MICROPHONE',
    'android.permission.POST_NOTIFICATIONS',
  ]) {
    if (!permissions.includes(permission)) failures.push(`Android manifest config is missing ${permission}.`);
  }
  if (!notificationPlugin?.[1]?.sounds?.includes('./assets/audio/incoming_call.wav')) {
    failures.push('Incoming-call notification sound is not bundled by expo-notifications.');
  }
  if (!(appJson.expo?.plugins ?? []).includes('./plugins/with-call-foreground-service.cjs')) {
    failures.push('Android call foreground-service config plugin is not enabled.');
  }

  for (const contract of [
    'ForegroundService',
    "'android:foregroundServiceType': 'microphone'",
    "'android:exported': 'false'",
    'com.supersami.foregroundservice.MainActivity',
    "'tools:node': 'remove'",
  ]) {
    if (!configPlugin.includes(contract)) failures.push(`Foreground-service plugin is missing ${contract}.`);
  }
  for (const contract of [
    "ServiceType: 'microphone'",
    "visibility: 'private'",
    "importance: 'low'",
    'startService',
    'stopServiceAll',
  ]) {
    if (!backgroundRuntime.includes(contract)) failures.push(`Native call service is missing ${contract}.`);
  }
  if (webRuntime.includes('NativeModules') || webRuntime.includes('@supersami')) {
    failures.push('Web call background adapter imports Android native code.');
  }
  if (!roomRuntime.includes('startCallForegroundService()')
      || !roomRuntime.includes('stopCallForegroundService()')) {
    failures.push('LiveKit room lifecycle does not own the call foreground service.');
  }
  if ((roomRuntime.match(/new Room\(\{/g) ?? []).length !== 1
      || !roomRuntime.includes('sharedRoom ??= new Room({')
      || !roomRuntime.includes('roomLifecycleTail')
      || !roomRuntime.includes('releaseActiveRoom(leaseId)')) {
    failures.push('Repeated calls do not use one serialized LiveKit room lifecycle.');
  }
  if (!roomRuntime.includes('room.off(event, publishTracks)')
      || !roomRuntime.includes('lease.detachListeners()')) {
    failures.push('Video call listeners and orphaned native renderers are not detached before reuse.');
  }
  if (!tabsLayout.includes('useSafeAreaInsets()')
      || !tabsLayout.includes('Math.max(insets.bottom, 7)')
      || !tabsLayout.includes('height: 57 + tabBarBottomPadding')
      || /height:\s*64[,\n]/u.test(tabsLayout)) {
    failures.push('Bottom tabs do not reserve the measured Android system-navigation inset.');
  }

  for (const contract of [
    "CALL_NOTIFICATION_CHANNEL = 'calls_v2'",
    "INCOMING_CALL_NOTIFICATION_CATEGORY = 'incoming_call'",
    'AndroidImportance.MAX',
    'AndroidNotificationVisibility.PRIVATE',
    'ANSWER_CALL_NOTIFICATION_ACTION',
    'DECLINE_CALL_NOTIFICATION_ACTION',
    "sound: 'incoming_call.wav'",
    'sendLocalCallAlertTestNotification',
  ]) {
    if (!pushService.includes(contract)) failures.push(`Call notification setup is missing ${contract}.`);
  }
  for (const contract of [
    'TaskManager.defineTask',
    'Notifications.registerTaskAsync',
    'DECLINE_CALL_NOTIFICATION_ACTION',
    'supabase.auth.getSession()',
    'declineMyIncomingVoiceCall',
    'declineMyIncomingVideoCall',
  ]) {
    if (!notificationTask.includes(contract)) failures.push(`Background call action task is missing ${contract}.`);
  }
  if (!rootLayout.includes("from '@/services/call-notification-task'")) {
    failures.push('Background notification task is not loaded at application module scope.');
  }
  if (!pushBridge.includes('queueIncomingCallNotificationAction')
      || !incomingBridge.includes('subscribeToIncomingCallNotificationActions')) {
    failures.push('Notification Answer/Open is not bridged to authoritative incoming-call routing.');
  }
  if (!incomingVoice.includes("state !== 'active' && stageRef.current === 'ringing'")
      || /stageRef\.current === 'active'[\s\S]{0,100}endByUser\(\)/.test(incomingVoice)) {
    failures.push('Connected incoming voice calls still end when Android backgrounds.');
  }
  if (!videoScreen.includes('backgroundPausedCameraRef')
      || !videoScreen.includes('room.setCameraEnabled(false)')
      || !videoScreen.includes('room.setCameraEnabled(true)')) {
    failures.push('Video background camera pause/foreground restore is incomplete.');
  }

  for (const contract of [
    'call_push_delivery_log',
    'claim_call_push_deliveries',
    'unique (call_session_id, expo_push_token)',
    'alter table public.call_push_delivery_log enable row level security',
    'grant execute on function public.claim_call_push_deliveries(uuid) to service_role',
  ]) {
    if (!migration.includes(contract)) failures.push(`Call push migration is missing ${contract}.`);
  }
  if (/grant\s+(select|insert|update|delete)[^;]+call_push_delivery_log[^;]+authenticated/su.test(migration)) {
    failures.push('Authenticated clients must not read or write the call push delivery ledger.');
  }
  for (const contract of [
    'authClient.auth.getUser()',
    'call.caller_user_id !== userData.user.id',
    "call.status !== 'ringing'",
    "admin.rpc('claim_call_push_deliveries'",
    "channelId: 'calls_v2'",
    "categoryId: 'incoming_call'",
    "priority: 'high'",
    'EXPO_RETRY_DELAYS_MS',
    'collapseId:',
    'tag:',
    'ttl,',
  ]) {
    if (!edgeFunction.includes(contract)) failures.push(`Call push function is missing ${contract}.`);
  }
  if (!supabaseConfig.includes('[functions.send-call-push]')
      || !supabaseConfig.includes('[functions.send-call-push]\nverify_jwt = false')) {
    failures.push('send-call-push function is not explicitly configured for manual bearer validation.');
  }
  if (!callService.includes("supabase.functions.invoke('send-call-push'")) {
    failures.push('Created calls do not dispatch the remote incoming-call alert.');
  }
  if (permissions.includes('android.permission.USE_FULL_SCREEN_INTENT')) {
    failures.push('Phase 27.9 must not request the restricted full-screen intent permission.');
  }

  return { failures };
}

function run() {
  const { failures } = auditBackgroundCalls(projectRoot);
  failures.forEach((failure) => process.stdout.write(`[FAIL] ${failure}\n`));
  if (failures.length === 0) {
    process.stdout.write('[PASS] Authenticated, deduplicated Android incoming-call push and lock-screen actions are present.\n');
    process.stdout.write('[PASS] Connected call audio uses a microphone foreground service and video camera pauses safely in background.\n');
  }
  process.stdout.write(`Phase 27.9 background-call audit: ${failures.length} failure(s).\n`);
  if (failures.length > 0) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) run();
