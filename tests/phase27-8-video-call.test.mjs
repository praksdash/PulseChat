import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { auditVideoCalls } from '../scripts/phase27-8-video-call-audit.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function read(relativePath) {
  return fs.readFileSync(path.join(projectRoot, relativePath), 'utf8');
}

test('Phase 27.8 video-call audit has no static findings', () => {
  assert.deepEqual(auditVideoCalls(projectRoot).failures, []);
});

test('Phase 27.8 keeps video mutations auth-bound and RPC-only', () => {
  const migration = read('supabase/migrations/202609010025_phase27_8_one_to_one_video.sql').toLowerCase();
  assert.match(migration, /current_user_id uuid := \(select auth\.uid\(\)\)/);
  assert.match(migration, /cs\.callee_user_id = current_user_id/);
  assert.match(migration, /current_user_id in \(cs\.caller_user_id, cs\.callee_user_id\)/);
  assert.match(migration, /grant execute on function public\.start_outgoing_video_call\(uuid\) to authenticated/);
  assert.match(migration, /grant execute on function public\.accept_my_incoming_video_call\(uuid\) to authenticated/);
  assert.doesNotMatch(migration, /grant\s+(insert|update|delete)[^;]+call_(sessions|participants)[^;]+authenticated/s);
});

test('Phase 27.8 requires Camera and Microphone before start and answer', () => {
  const chat = read('src/app/(app)/chat/[conversationId].tsx');
  const incoming = read('src/app/(app)/incoming-video-call/[callSessionId].tsx');
  assert.ok(chat.indexOf("requestCallPermissions('video')") < chat.indexOf('startOutgoingVideoCall(conversationId)'));
  assert.ok(incoming.indexOf("requestCallPermissions('video')") < incoming.indexOf('acceptMyIncomingVideoCall(callSessionId)'));
});

test('Phase 27.8 publishes bounded camera media and supports switching', () => {
  const runtime = read('src/services/call-room-runtime.native.ts');
  const signer = read('supabase/functions/_shared/livekit-token.mjs');
  assert.match(runtime, /setCameraEnabled\(true/);
  assert.match(runtime, /await cameraTrack\.restartTrack\(\{ facingMode: expectedNativeFacing \}\)/);
  assert.match(runtime, /resolvedNativeFacing !== expectedNativeFacing/);
  assert.doesNotMatch(runtime, /nativeCameraTrack\._switchCamera\(\)/);
  assert.match(signer, /callType === 'video'[\s\S]+?\['microphone', 'camera'\]/);
});

test('Phase 27.8 renders local and remote tracks with accessible controls', () => {
  const stage = read('src/components/calls/video-call-stage.native.tsx');
  const controls = read('src/components/calls/video-call-controls.tsx');
  assert.match(stage, /<VideoTrack/);
  assert.match(stage, /mirror=\{frontCamera\}/);
  assert.match(controls, /Switch front and rear camera/);
  assert.match(controls, /Turn camera off/);
  assert.match(controls, /End video call/);
});

test('Phase 27.8 leaves background, history and group calls out of scope', () => {
  const migration = read('supabase/migrations/202609010025_phase27_8_one_to_one_video.sql').toLowerCase();
  const screens = read('src/app/(app)/video-call/[callSessionId].tsx')
    + read('src/app/(app)/incoming-video-call/[callSessionId].tsx');
  assert.doesNotMatch(migration, /group_call|call_history|recording/);
  assert.doesNotMatch(screens, /foregroundservice|pictureinpicture|callkeep/iu);
  assert.match(screens, /AppState\.addEventListener\('change'/);
});
