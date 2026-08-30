#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function read(root, relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

export function auditIncomingVoiceCall(root = projectRoot) {
  const failures = [];
  const requiredFiles = [
    'supabase/migrations/202608300023_phase27_6_incoming_call_signaling.sql',
    'supabase/phase27_6_verify.sql',
    'assets/audio/incoming-call.wav',
    'src/services/call-events.ts',
    'src/services/call-service.ts',
    'src/services/inbox-realtime-service.ts',
    'src/components/auth/incoming-call-bridge.tsx',
    'src/app/(app)/incoming-call/[callSessionId].tsx',
  ];
  for (const relativePath of requiredFiles) {
    if (!fs.existsSync(path.join(root, relativePath))) failures.push(`Missing ${relativePath}.`);
  }
  if (failures.length > 0) return { failures };

  const migration = read(root, requiredFiles[0]).toLowerCase();
  const callService = read(root, 'src/services/call-service.ts');
  const realtime = read(root, 'src/services/inbox-realtime-service.ts');
  const bridge = read(root, 'src/components/auth/incoming-call-bridge.tsx');
  const screen = read(root, 'src/app/(app)/incoming-call/[callSessionId].tsx');
  const layout = read(root, 'src/app/(app)/_layout.tsx');
  const packageJson = JSON.parse(read(root, 'package.json'));
  const ringtone = fs.readFileSync(path.join(root, 'assets/audio/incoming-call.wav'));

  for (const contract of [
    'get_my_incoming_voice_call',
    'current_user_id uuid := (select auth.uid())',
    "cs.callee_user_id = current_user_id",
    "cs.call_type = 'voice'",
    "cs.status = 'ringing'",
    'cs.ring_expires_at > operation_time',
    "'incoming_call'",
    "'call_state_changed'",
    "'user:' || target_user_id::text",
    'realtime.send',
    'exception when others',
  ]) {
    if (!migration.includes(contract)) failures.push(`Incoming-call migration is missing ${contract}.`);
  }
  if (!migration.includes('grant execute on function public.get_my_incoming_voice_call() to authenticated')) {
    failures.push('Authenticated callees cannot execute the reconciliation RPC.');
  }
  if (/grant\s+(insert|update|delete)[^;]+call_sessions[^;]+authenticated/su.test(migration)) {
    failures.push('Incoming signaling must not grant direct call_sessions writes.');
  }

  if (!realtime.includes(".on('broadcast', { event: 'incoming_call' }")
      || !realtime.includes(".on('broadcast', { event: 'call_state_changed' }")) {
    failures.push('The existing private user channel does not consume both call signals.');
  }
  if (!realtime.includes('emitCallSignal(signal)')) {
    failures.push('Validated Realtime call signals are not emitted locally.');
  }

  if (!callService.includes("supabase.rpc('get_my_incoming_voice_call', {})")) {
    failures.push('The client does not use the auth-bound incoming-call RPC.');
  }
  if (!callService.includes('summary.peer_user_id !== call.caller_user_id')) {
    failures.push('The caller identity is not checked against the direct conversation summary.');
  }

  if (!bridge.includes("Platform.OS !== 'android'")
      || !bridge.includes("AppState.currentState !== 'active'")
      || !bridge.includes('getMyIncomingVoiceCall()')) {
    failures.push('Foreground Android incoming-call reconciliation is incomplete.');
  }
  if (!bridge.includes("pathname: '/incoming-call/[callSessionId]'")) {
    failures.push('The authenticated bridge cannot navigate to the incoming-call screen.');
  }

  if (!screen.includes("require('../../../../assets/audio/incoming-call.wav')")
      || !screen.includes('createAudioPlayer(')
      || !screen.includes('ringtone.loop = true')
      || !screen.includes('Vibration.vibrate(')
      || !screen.includes('Vibration.cancel()')
      || !screen.includes("AppState.addEventListener('change'")) {
    failures.push('The bounded foreground ringtone/vibration lifecycle is incomplete.');
  }
  if (!screen.includes('incomingCall?.call_session_id === callSessionId')) {
    failures.push('The incoming-call route does not authorize its call id before ringing.');
  }
  if (/answerMy|declineMy|setMicrophoneEnabled\(true\)/u.test(screen)) {
    failures.push('Answer, decline and callee media controls must remain outside Phase 27.6.');
  }
  if (!screen.includes('accessibilityLabel="Silence incoming call ringtone"')) {
    failures.push('The ringtone screen has no accessible silence control.');
  }

  if (!layout.includes('<IncomingCallBridge />')
      || !layout.includes('name="incoming-call/[callSessionId]"')) {
    failures.push('The authenticated layout does not mount the incoming call path.');
  }

  if (packageJson.dependencies?.['expo-audio'] !== '~57.0.4') {
    failures.push('expo-audio is not pinned to the Expo 57-compatible version.');
  }
  if (ringtone.length < 44 || ringtone.subarray(0, 4).toString('ascii') !== 'RIFF'
      || ringtone.subarray(8, 12).toString('ascii') !== 'WAVE') {
    failures.push('Incoming-call ringtone is not a valid bundled WAV asset.');
  }

  return { failures };
}

function run() {
  const { failures } = auditIncomingVoiceCall(projectRoot);
  failures.forEach((failure) => process.stdout.write(`[FAIL] ${failure}\n`));
  if (failures.length === 0) {
    process.stdout.write('[PASS] Private foreground incoming-call signaling and reconciliation are present.\n');
    process.stdout.write('[PASS] Bounded Android ringtone, vibration, expiry and cancellation handling are present.\n');
  }
  process.stdout.write(`Phase 27.6 incoming-call audit: ${failures.length} failure(s).\n`);
  if (failures.length > 0) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) run();
