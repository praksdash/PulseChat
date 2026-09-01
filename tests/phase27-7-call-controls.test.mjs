import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { auditVoiceCallControls } from '../scripts/phase27-7-call-controls-audit.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function read(relativePath) {
  return fs.readFileSync(path.join(projectRoot, relativePath), 'utf8');
}

test('Phase 27.7 voice-call control audit has no static findings', () => {
  assert.deepEqual(auditVoiceCallControls(projectRoot).failures, []);
});

test('Phase 27.7 actions remain auth-bound and RPC-only', () => {
  const migration = read('supabase/migrations/202609010024_phase27_7_voice_call_controls.sql').toLowerCase();
  assert.match(migration, /current_user_id uuid := \(select auth\.uid\(\)\)/);
  assert.match(migration, /cs\.callee_user_id = current_user_id/);
  assert.match(migration, /current_user_id in \(cs\.caller_user_id, cs\.callee_user_id\)/);
  assert.match(migration, /grant execute on function public\.accept_my_incoming_voice_call\(uuid\) to authenticated/);
  assert.doesNotMatch(migration, /grant\s+(insert|update|delete)[^;]+call_(sessions|participants)[^;]+authenticated/s);
});

test('Phase 27.7 activates only after both media participants join', () => {
  const migration = read('supabase/migrations/202609010024_phase27_7_voice_call_controls.sql').toLowerCase();
  assert.match(migration, /joined_party_count = 2/);
  assert.match(migration, /target_call\.status = 'accepted'/);
  assert.match(migration, /set status = 'active',[\s\S]+?connected_at = operation_time/);
  assert.match(migration, /cp\.user_id = current_user_id/);
});

test('Phase 27.7 checks microphone permission before accepting', () => {
  const incoming = read('src/app/(app)/incoming-call/[callSessionId].tsx');
  assert.ok(
    incoming.indexOf("requestCallPermissions('voice')")
      < incoming.indexOf('acceptMyIncomingVoiceCall(callSessionId)'),
  );
  assert.match(incoming, /declineMyIncomingVoiceCall\(callSessionId\)/);
  assert.match(incoming, /markMyVoiceCallConnected\(callSessionId\)/);
});

test('Phase 27.7 controls native mute and selected Android audio output', () => {
  const media = read('src/services/call-media-runtime.native.ts');
  const room = read('src/services/call-room-runtime.native.ts');
  assert.match(media, /preferredOutputList: \['bluetooth', 'headset', 'earpiece', 'speaker'\]/);
  assert.match(media, /AudioSession\.selectAudioOutput\(output\)/);
  assert.match(room, /setMicrophoneEnabled\(!muted\)/);
  assert.match(room, /setCallSpeakerEnabled\(enabled\)/);
});

test('Phase 27.7 reconciles state when Realtime delivery is interrupted', () => {
  const monitor = read('src/services/call-state-monitor.ts');
  assert.match(monitor, /subscribeToCallSignals/);
  assert.match(monitor, /getMyVoiceCallState\(callSessionId\)/);
  assert.match(monitor, /RECONCILE_INTERVAL_MS = 3000/);
  assert.match(monitor, /update\.version <= newestVersion/);
});

test('Phase 27.7 controls are accessible and do not enable video', () => {
  const controls = read('src/components/calls/voice-call-controls.tsx');
  const screens = read('src/app/(app)/incoming-call/[callSessionId].tsx')
    + read('src/app/(app)/call/[callSessionId].tsx');
  assert.match(controls, /accessibilityLabel=\{isMuted \? 'Unmute microphone' : 'Mute microphone'\}/);
  assert.match(controls, /accessibilityLabel=\{isSpeakerEnabled \? 'Turn speaker off' : 'Turn speaker on'\}/);
  assert.match(controls, /accessibilityLabel="End voice call"/);
  assert.doesNotMatch(screens, /setCameraEnabled|connect.*VideoRoom/);
});
