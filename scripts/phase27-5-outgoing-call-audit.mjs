#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function read(root, relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

// Follow the header -> chooser -> voice handler path. The chooser moved from
// Alert.alert into a reusable sheet; checking for a legacy text literal misses it.
export function hasAccessibleVoiceCallOption(chatScreen, callTypeModal = '') {
  const header = [...chatScreen.matchAll(/<Pressable\b[\s\S]*?<\/Pressable>/gu)]
    .map(([source]) => source)
    .some(source => source.includes('accessibilityRole="button"')
      && source.includes('accessibilityLabel="Choose voice or video call"')
      && source.includes('onPress={chooseCallType}'));
  if (!header) return false;
  const chooser = chatScreen.match(/const chooseCallType = \(\) => \{[\s\S]*?\n  \};/u)?.[0] ?? '';
  const legacy = chooser.includes('Alert.alert(')
    && /text:\s*'Voice call',\s*onPress:\s*\(\) => void startVoiceCall\(\)/u.test(chooser);
  const mountedSheet = chatScreen.match(/<CallTypeModal\b[\s\S]*?\/>/u)?.[0] ?? '';
  const voiceButton = [...callTypeModal.matchAll(/<AppButton\b[\s\S]*?\/>/gu)]
    .map(([source]) => source).find(source => source.includes('label="Voice call"')) ?? '';
  const sheet = /import \{ CallTypeModal \} from ['"]@\/components\/calls\/call-type-modal['"]/u.test(chatScreen)
    && chooser.includes('setCallTypeVisible(true)')
    && mountedSheet.includes('visible={callTypeVisible}')
    && /onVoice=\{\(\) => void startVoiceCall\(\)\}/u.test(mountedSheet)
    && callTypeModal.includes('accessibilityViewIsModal')
    && callTypeModal.includes('role="dialog"')
    && voiceButton.includes('onPress={() => choose(onVoice)}')
    && /onClose\(\);\s*action\(\);/u.test(callTypeModal);
  return legacy || sheet;
}

export function auditOutgoingVoiceCall(root = projectRoot) {
  const failures = [];
  const requiredFiles = [
    'supabase/migrations/202608300021_phase27_5_outgoing_voice_calls.sql',
    'supabase/migrations/202608300022_phase27_5_call_timestamp_fix.sql',
    'supabase/phase27_5_verify.sql',
    'src/services/call-service.ts',
    'src/services/call-room-runtime.ts',
    'src/services/call-room-runtime.native.ts',
    'src/app/(app)/call/[callSessionId].tsx',
    'src/app/(app)/chat/[conversationId].tsx',
  ];
  for (const relativePath of requiredFiles) {
    if (!fs.existsSync(path.join(root, relativePath))) failures.push(`Missing ${relativePath}.`);
  }
  if (failures.length > 0) return { failures };

  const migration = read(root, requiredFiles[0]).toLowerCase();
  const timestampHotfix = read(root, requiredFiles[1]).toLowerCase();
  const callService = read(root, 'src/services/call-service.ts');
  const nativeRoom = read(root, 'src/services/call-room-runtime.native.ts');
  const webRoom = read(root, 'src/services/call-room-runtime.ts');
  const callScreen = read(root, 'src/app/(app)/call/[callSessionId].tsx');
  const chatScreen = read(root, 'src/app/(app)/chat/[conversationId].tsx');
  const loginScreen = read(root, 'src/app/(auth)/login.tsx');
  const registerScreen = read(root, 'src/app/(auth)/register.tsx');
  const appJson = JSON.parse(read(root, 'app.json'));

  for (const contract of [
    'start_outgoing_voice_call',
    'cancel_my_outgoing_call',
    "auth.uid()",
    "users_are_blocked",
    'pg_advisory_xact_lock',
    "status in ('ringing', 'accepted', 'active')",
    "'voice'",
  ]) {
    if (!migration.includes(contract)) failures.push(`Outgoing-call migration is missing ${contract}.`);
  }
  if (!migration.includes('grant execute on function public.start_outgoing_voice_call(uuid) to authenticated')) {
    failures.push('Authenticated callers cannot execute the start RPC.');
  }
  if (/grant\s+(insert|update|delete)[^;]+call_sessions[^;]+authenticated/su.test(migration)) {
    failures.push('Outgoing calls must not grant direct call_sessions writes.');
  }
  if (/\bcurrent_time\b/u.test(migration) || /\bcurrent_time\b/u.test(timestampHotfix)) {
    failures.push('Call RPCs must not shadow PostgreSQL CURRENT_TIME.');
  }
  if (!timestampHotfix.includes('operation_time timestamptz')
      || !timestampHotfix.includes('ring_expires_at <= operation_time')) {
    failures.push('The deployed-call timestamp hotfix is incomplete.');
  }

  const permissionIndex = chatScreen.indexOf("requestCallPermissions('voice')");
  const startIndex = chatScreen.indexOf('startOutgoingVoiceCall(conversationId)');
  if (permissionIndex < 0 || startIndex < 0 || permissionIndex >= startIndex) {
    failures.push('The microphone permission must be granted before creating a call session.');
  }
  const callTypeModalPath = path.join(root, 'src/components/calls/call-type-modal.tsx');
  const callTypeModal = fs.existsSync(callTypeModalPath) ? fs.readFileSync(callTypeModalPath, 'utf8') : '';
  if (!hasAccessibleVoiceCallOption(chatScreen, callTypeModal)) {
    failures.push('The direct-chat header has no accessible voice-call option.');
  }
  if (!callService.includes("supabase.functions.invoke('issue-call-token'")) {
    failures.push('The client does not request its server-issued LiveKit token.');
  }
  if (callService.includes('throw new Error(error.message)')
      && callService.indexOf('throw new Error(error.message)') < callService.indexOf('cancelMyOutgoingCall')) {
    failures.push('Raw start-call database errors must not be shown to users.');
  }
  if (!nativeRoom.includes("from 'livekit-client'") || !nativeRoom.includes('new Room({')) {
    failures.push('The Android room adapter does not use LiveKit Room.');
  }
  if (!nativeRoom.includes('setMicrophoneEnabled(true)')) {
    failures.push('The outgoing voice room does not publish microphone audio.');
  }
  if (webRoom.includes('livekit-client')) {
    failures.push('The Web room fallback must not import LiveKit.');
  }
  if (!callScreen.includes('cancelMyOutgoingCall(callSessionId)')
      || !callScreen.includes('Math.max(0, deadline - Date.now())')) {
    failures.push('The caller screen does not cancel/expire its ringing invitation.');
  }

  if (appJson.expo?.android?.softwareKeyboardLayoutMode !== 'resize') {
    failures.push('Android softwareKeyboardLayoutMode must be resize.');
  }
  for (const [name, source] of [
    ['chat', chatScreen],
    ['login', loginScreen],
    ['register', registerScreen],
  ]) {
    if (!source.includes("behavior={Platform.OS === 'ios' ? 'padding' : 'height'}")) {
      failures.push(`The ${name} screen does not keep its focused input above the Android keyboard.`);
    }
  }

  return { failures };
}

function run() {
  const { failures } = auditOutgoingVoiceCall(projectRoot);
  failures.forEach((failure) => process.stdout.write(`[FAIL] ${failure}\n`));
  if (failures.length === 0) {
    process.stdout.write('[PASS] Caller-bound outgoing voice-call creation/cancellation is present.\n');
    process.stdout.write('[PASS] Android LiveKit microphone connection and keyboard-visible inputs are present.\n');
  }
  process.stdout.write(`Phase 27.5 outgoing-call audit: ${failures.length} failure(s).\n`);
  if (failures.length > 0) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) run();
