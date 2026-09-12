import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { auditOutgoingVoiceCall } from '../scripts/phase27-5-outgoing-call-audit.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function read(relativePath) {
  return fs.readFileSync(path.join(projectRoot, relativePath), 'utf8');
}

const timestampHotfixPath = 'supabase/migrations/202608300022_phase27_5_call_timestamp_fix.sql';

test('Phase 27.5 outgoing voice-call audit has no static findings', () => {
  assert.deepEqual(auditOutgoingVoiceCall(projectRoot).failures, []);
});

test('Phase 27.5 start RPC is caller-bound, direct-chat-only and blocked-user-aware', () => {
  const migration = read('supabase/migrations/202608300021_phase27_5_outgoing_voice_calls.sql').toLowerCase();
  assert.match(migration, /current_user_id uuid := \(select auth\.uid\(\)\)/);
  assert.match(migration, /conversation_kind is distinct from 'direct'/);
  assert.match(migration, /conversation_member_count <> 2/);
  assert.match(migration, /users_are_blocked\(current_user_id, peer_user_id\)/);
  assert.match(migration, /pg_advisory_xact_lock/);
  assert.match(migration, /call_type,[\s\S]+?'voice'/);
});

test('Phase 27.5 retains RPC-only writes and caller-only cancellation', () => {
  const migration = read('supabase/migrations/202608300021_phase27_5_outgoing_voice_calls.sql').toLowerCase();
  assert.match(migration, /cs\.caller_user_id = current_user_id/);
  assert.match(migration, /when cs\.ring_expires_at <= operation_time then 'missed'/);
  assert.match(migration, /else 'cancelled'/);
  assert.match(migration, /grant execute on function public\.start_outgoing_voice_call\(uuid\) to authenticated/);
  assert.doesNotMatch(migration, /grant\s+(insert|update|delete)[^;]+call_sessions[^;]+authenticated/s);
});

test('Phase 27.5 timestamp hotfix avoids PostgreSQL CURRENT_TIME ambiguity', () => {
  const migration = read('supabase/migrations/202608300021_phase27_5_outgoing_voice_calls.sql').toLowerCase();
  const hotfix = read(timestampHotfixPath).toLowerCase();
  for (const source of [migration, hotfix]) {
    assert.doesNotMatch(source, /\bcurrent_time\b/);
    assert.match(source, /operation_time timestamptz/);
    assert.match(source, /ring_expires_at <= operation_time/);
  }
});

test('Phase 27.5 does not expose raw start-call database errors', () => {
  const service = read('src/services/call-service.ts');
  const startSection = service.slice(0, service.indexOf('export async function cancelMyOutgoingCall'));
  assert.match(startSection, /safeCallStartError\(error\.message\)/);
  assert.doesNotMatch(startSection, /throw new Error\(error\.message\)/);
});

test('Phase 27.5 requests microphone before creating and connecting the call', () => {
  const chat = read('src/app/(app)/chat/[conversationId].tsx');
  const room = read('src/services/call-room-runtime.native.ts');
  assert.ok(chat.indexOf("requestCallPermissions('voice')") < chat.indexOf('startOutgoingVoiceCall(conversationId)'));
  assert.match(chat, /pathname: '\/call\/\[callSessionId\]'/);
  assert.doesNotMatch(chat, /as unknown as Href/);
  assert.match(read('package.json'), /"typecheck": "npm run routes:generate && tsc --noEmit"/);
  assert.match(room, /await startCallAudioSession\(\)/);
  assert.match(room, /await room\.connect\(credentials\.serverUrl, credentials\.token/);
  assert.match(room, /setMicrophoneEnabled\(true\)/);
});

test('Phase 27.5 keeps native LiveKit out of the Web room fallback', () => {
  const fallback = read('src/services/call-room-runtime.ts');
  assert.doesNotMatch(fallback, /from 'livekit-client'/);
  assert.match(fallback, /supported only in the PulseChat Android build/);
});

test('Phase 27.5 keeps message and password inputs above the Android keyboard', () => {
  const appJson = JSON.parse(read('app.json'));
  assert.equal(appJson.expo.android.softwareKeyboardLayoutMode, 'resize');
  for (const relativePath of [
    'src/app/(app)/chat/[conversationId].tsx',
    'src/app/(auth)/login.tsx',
    'src/app/(auth)/register.tsx',
  ]) {
    assert.match(read(relativePath), /behavior=\{Platform\.OS === 'ios' \? 'padding' : 'height'\}/);
  }
});
