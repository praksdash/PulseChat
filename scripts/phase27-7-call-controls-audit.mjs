#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function read(root, relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

export function auditVoiceCallControls(root = projectRoot) {
  const failures = [];
  const requiredFiles = [
    'supabase/migrations/202609010024_phase27_7_voice_call_controls.sql',
    'supabase/phase27_7_verify.sql',
    'src/components/calls/voice-call-controls.tsx',
    'src/services/call-service.ts',
    'src/services/call-state-monitor.ts',
    'src/services/call-media-runtime.native.ts',
    'src/services/call-room-runtime.native.ts',
    'src/app/(app)/call/[callSessionId].tsx',
    'src/app/(app)/incoming-call/[callSessionId].tsx',
  ];
  for (const relativePath of requiredFiles) {
    if (!fs.existsSync(path.join(root, relativePath))) failures.push(`Missing ${relativePath}.`);
  }
  if (failures.length > 0) return { failures };

  const migration = read(root, requiredFiles[0]).toLowerCase();
  const controls = read(root, requiredFiles[2]);
  const callService = read(root, requiredFiles[3]);
  const stateMonitor = read(root, requiredFiles[4]);
  const mediaRuntime = read(root, requiredFiles[5]);
  const roomRuntime = read(root, requiredFiles[6]);
  const outgoingScreen = read(root, requiredFiles[7]);
  const incomingScreen = read(root, requiredFiles[8]);
  const webMediaRuntime = read(root, 'src/services/call-media-runtime.ts');
  const webRoomRuntime = read(root, 'src/services/call-room-runtime.ts');

  for (const contract of [
    'accept_my_incoming_voice_call',
    'decline_my_incoming_voice_call',
    'mark_my_voice_call_connected',
    'end_my_voice_call',
    'current_user_id uuid := (select auth.uid())',
    'cs.callee_user_id = current_user_id',
    'joined_party_count = 2',
    "set status = 'active'",
    'pulsechat_private.users_are_blocked',
  ]) {
    if (!migration.includes(contract)) failures.push(`Voice-control migration is missing ${contract}.`);
  }
  for (const rpc of [
    'accept_my_incoming_voice_call(uuid)',
    'decline_my_incoming_voice_call(uuid)',
    'mark_my_voice_call_connected(uuid)',
    'end_my_voice_call(uuid)',
  ]) {
    if (!migration.includes(`grant execute on function public.${rpc} to authenticated`)) {
      failures.push(`Authenticated call party cannot execute ${rpc}.`);
    }
  }
  if (/grant\s+(insert|update|delete)[^;]+call_(sessions|participants)[^;]+authenticated/su.test(migration)) {
    failures.push('Voice controls must not grant direct call-table writes.');
  }

  for (const rpc of [
    "runCallAction('accept_my_incoming_voice_call'",
    "runCallAction('decline_my_incoming_voice_call'",
    "runCallAction('mark_my_voice_call_connected'",
    "runCallAction('end_my_voice_call'",
  ]) {
    if (!callService.includes(rpc)) failures.push(`Client call service is missing ${rpc}.`);
  }
  if (!callService.includes(".from('call_sessions')") || !callService.includes('.maybeSingle()')) {
    failures.push('Foreground call-state reconciliation is not authoritative.');
  }
  if (!stateMonitor.includes('subscribeToCallSignals(')
      || !stateMonitor.includes('getMyVoiceCallState(callSessionId)')
      || !stateMonitor.includes('RECONCILE_INTERVAL_MS')) {
    failures.push('The call-state monitor does not combine Realtime with bounded reconciliation.');
  }

  if (!mediaRuntime.includes('AudioSession.configureAudio({')
      || !mediaRuntime.includes("'earpiece', 'speaker'")
      || !mediaRuntime.includes('AudioSession.getAudioOutputs()')
      || !mediaRuntime.includes('AudioSession.selectAudioOutput(output)')) {
    failures.push('Android earpiece/speaker routing is incomplete.');
  }
  if (!roomRuntime.includes('setMicrophoneMuted: async (muted)')
      || !roomRuntime.includes('setMicrophoneEnabled(!muted)')
      || !roomRuntime.includes('setSpeakerEnabled: async (enabled)')) {
    failures.push('The LiveKit room adapter does not expose mute and speaker controls.');
  }
  if (webMediaRuntime.includes("from '@livekit/react-native'")
      || webRoomRuntime.includes("from 'livekit-client'")) {
    failures.push('Web fallbacks must remain free of native LiveKit imports.');
  }

  const permissionIndex = incomingScreen.indexOf("requestCallPermissions('voice')");
  const acceptIndex = incomingScreen.indexOf('acceptMyIncomingVoiceCall(callSessionId)');
  if (permissionIndex < 0 || acceptIndex < 0 || permissionIndex >= acceptIndex) {
    failures.push('The callee microphone permission must be granted before accepting.');
  }
  for (const contract of [
    'declineMyIncomingVoiceCall(callSessionId)',
    'markMyVoiceCallConnected(callSessionId)',
    'monitorMyVoiceCall(callSessionId',
    'accessibilityLabel="Answer incoming voice call"',
    'accessibilityLabel="Decline incoming voice call"',
  ]) {
    if (!incomingScreen.includes(contract)) failures.push(`Incoming call screen is missing ${contract}.`);
  }
  for (const contract of [
    'markMyVoiceCallConnected(callSessionId)',
    'endMyVoiceCall(callSessionId)',
    'monitorMyVoiceCall(callSessionId',
    '<VoiceCallControls',
  ]) {
    if (!outgoingScreen.includes(contract)) failures.push(`Outgoing call screen is missing ${contract}.`);
  }
  for (const label of [
    'Mute microphone',
    'Turn speaker on',
    'End voice call',
  ]) {
    if (!controls.includes(label)) failures.push(`Voice controls are missing ${label}.`);
  }
  if (/setCameraEnabled|connect.*VideoRoom/u.test(incomingScreen + outgoingScreen)) {
    failures.push('Video media must remain outside Phase 27.7.');
  }

  return { failures };
}

function run() {
  const { failures } = auditVoiceCallControls(projectRoot);
  failures.forEach((failure) => process.stdout.write(`[FAIL] ${failure}\n`));
  if (failures.length === 0) {
    process.stdout.write('[PASS] Auth-bound answer, decline, join and end transitions are present.\n');
    process.stdout.write('[PASS] Android mute, earpiece/speaker routing and resilient foreground state controls are present.\n');
  }
  process.stdout.write(`Phase 27.7 voice-call controls audit: ${failures.length} failure(s).\n`);
  if (failures.length > 0) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) run();
