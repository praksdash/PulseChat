#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function read(root, relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

export function auditVideoCalls(root = projectRoot) {
  const failures = [];
  const requiredFiles = [
    'supabase/migrations/202609010025_phase27_8_one_to_one_video.sql',
    'supabase/phase27_8_verify.sql',
    'src/app/(app)/video-call/[callSessionId].tsx',
    'src/app/(app)/incoming-video-call/[callSessionId].tsx',
    'src/components/calls/video-call-controls.tsx',
    'src/components/calls/video-call-stage.native.tsx',
    'src/components/calls/video-call-stage.tsx',
    'src/services/call-room-runtime.native.ts',
    'src/services/call-room-runtime.ts',
    'src/services/call-service.ts',
  ];
  for (const relativePath of requiredFiles) {
    if (!fs.existsSync(path.join(root, relativePath))) failures.push(`Missing ${relativePath}.`);
  }
  if (failures.length > 0) return { failures };

  const migration = read(root, requiredFiles[0]).toLowerCase();
  const outgoing = read(root, requiredFiles[2]);
  const incoming = read(root, requiredFiles[3]);
  const controls = read(root, requiredFiles[4]);
  const nativeStage = read(root, requiredFiles[5]);
  const webStage = read(root, requiredFiles[6]);
  const nativeRoom = read(root, requiredFiles[7]);
  const webRoom = read(root, requiredFiles[8]);
  const callService = read(root, requiredFiles[9]);
  const chat = read(root, 'src/app/(app)/chat/[conversationId].tsx');
  const bridge = read(root, 'src/components/auth/incoming-call-bridge.tsx');
  const layout = read(root, 'src/app/(app)/_layout.tsx');
  const tokenFunction = read(root, 'supabase/functions/issue-call-token/index.ts');
  const tokenSigner = read(root, 'supabase/functions/_shared/livekit-token.mjs');
  const appJson = JSON.parse(read(root, 'app.json'));

  for (const contract of [
    'start_outgoing_video_call',
    'get_my_incoming_video_call',
    'accept_my_incoming_video_call',
    'decline_my_incoming_video_call',
    'mark_my_video_call_connected',
    'end_my_video_call',
    "cs.call_type = 'video'",
    "'video',\n    'ringing'",
    'current_user_id uuid := (select auth.uid())',
    'joined_party_count = 2',
    'pulsechat_private.users_are_blocked',
  ]) {
    if (!migration.includes(contract)) failures.push(`Video-call migration is missing ${contract}.`);
  }
  for (const rpc of [
    'start_outgoing_video_call(uuid)',
    'get_my_incoming_video_call()',
    'accept_my_incoming_video_call(uuid)',
    'decline_my_incoming_video_call(uuid)',
    'mark_my_video_call_connected(uuid)',
    'end_my_video_call(uuid)',
  ]) {
    if (!migration.includes(`grant execute on function public.${rpc} to authenticated`)) {
      failures.push(`Authenticated video-call party cannot execute ${rpc}.`);
    }
  }
  if (/grant\s+(insert|update|delete)[^;]+call_(sessions|participants)[^;]+authenticated/su.test(migration)) {
    failures.push('Video calls must not grant direct call-table writes.');
  }

  for (const contract of [
    "supabase.rpc('start_outgoing_video_call'",
    "supabase.rpc('get_my_incoming_video_call'",
    "runVideoCallAction('accept_my_incoming_video_call'",
    "runVideoCallAction('decline_my_incoming_video_call'",
    "runVideoCallAction('mark_my_video_call_connected'",
    "runVideoCallAction('end_my_video_call'",
  ]) {
    if (!callService.includes(contract)) failures.push(`Client video service is missing ${contract}.`);
  }

  const outgoingPermission = chat.indexOf("requestCallPermissions('video')");
  const outgoingStart = chat.indexOf('startOutgoingVideoCall(conversationId)');
  if (outgoingPermission < 0 || outgoingStart < 0 || outgoingPermission >= outgoingStart) {
    failures.push('Caller Camera and Microphone permissions must be granted before starting video.');
  }
  const incomingPermission = incoming.indexOf("requestCallPermissions('video')");
  const incomingAccept = incoming.indexOf('acceptMyIncomingVideoCall(callSessionId)');
  if (incomingPermission < 0 || incomingAccept < 0 || incomingPermission >= incomingAccept) {
    failures.push('Callee Camera and Microphone permissions must be granted before accepting video.');
  }

  for (const contract of [
    'connectOutgoingVideoRoom(credentials, connection.signal)',
    'setCameraEnabled(nextEnabled)',
    'room.switchCamera()',
    '<VideoCallStage',
    '<VideoCallControls',
    'markMyVideoCallConnected(callSessionId)',
    'monitorMyVoiceCall(callSessionId',
    "AppState.addEventListener('change'",
  ]) {
    if (!outgoing.includes(contract)) failures.push(`Outgoing video screen is missing ${contract}.`);
  }
  for (const label of [
    'Turn camera off',
    'Turn camera on',
    'Switch front and rear camera',
    'End video call',
  ]) {
    if (!controls.includes(label)) failures.push(`Video controls are missing ${label}.`);
  }

  if (!nativeRoom.includes('setCameraEnabled(true')
      || !nativeRoom.includes('cameraTrack.restartTrack({ facingMode: expectedNativeFacing })')
      || !nativeRoom.includes('resolvedNativeFacing !== expectedNativeFacing')
      || !nativeRoom.includes('RoomEvent.TrackSubscribed')
      || !nativeRoom.includes('subscribeVideoTracks:')) {
    failures.push('Native LiveKit camera publication, switching, or track observation is incomplete.');
  }
  if (!nativeStage.includes("from '@livekit/react-native'")
      || !nativeStage.includes('<VideoTrack')
      || !nativeStage.includes('mirror={frontCamera}')) {
    failures.push('Native local/remote video rendering is incomplete.');
  }
  if (webRoom.includes("from 'livekit-client'")
      || webStage.includes("from '@livekit/react-native'")) {
    failures.push('Web fallbacks must remain free of native LiveKit imports.');
  }

  if (!bridge.includes('getMyIncomingVideoCall()')
      || !bridge.includes("'/incoming-video-call/[callSessionId]'")) {
    failures.push('Foreground incoming-video reconciliation and routing are incomplete.');
  }
  if (!layout.includes('name="video-call/[callSessionId]"')
      || !layout.includes('name="incoming-video-call/[callSessionId]"')) {
    failures.push('Authenticated video-call routes are not registered.');
  }

  const permissions = appJson.expo?.android?.permissions ?? [];
  if (!permissions.includes('android.permission.CAMERA')
      || !permissions.includes('android.permission.RECORD_AUDIO')) {
    failures.push('Android Camera and Microphone permissions are not declared.');
  }
  if (!tokenFunction.includes("call_type: 'voice' | 'video'")
      || !tokenSigner.includes("callType === 'video'\n        ? ['microphone', 'camera']")) {
    failures.push('Server tokens do not restrict video calls to Camera and Microphone publication.');
  }

  return { failures };
}

function run() {
  const { failures } = auditVideoCalls(projectRoot);
  failures.forEach((failure) => process.stdout.write(`[FAIL] ${failure}\n`));
  if (failures.length === 0) {
    process.stdout.write('[PASS] Auth-bound one-to-one video invitations and lifecycle RPCs are present.\n');
    process.stdout.write('[PASS] Android Camera/Microphone gating, local/remote video, camera toggle and camera switching are present.\n');
  }
  process.stdout.write(`Phase 27.8 video-call audit: ${failures.length} failure(s).\n`);
  if (failures.length > 0) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) run();
