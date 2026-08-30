import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { auditIncomingVoiceCall } from '../scripts/phase27-6-incoming-call-audit.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function read(relativePath) {
  return fs.readFileSync(path.join(projectRoot, relativePath), 'utf8');
}

test('Phase 27.6 incoming voice-call audit has no static findings', () => {
  assert.deepEqual(auditIncomingVoiceCall(projectRoot).failures, []);
});

test('Phase 27.6 reconciliation is auth-bound, callee-only and expiry-aware', () => {
  const migration = read('supabase/migrations/202608300023_phase27_6_incoming_call_signaling.sql').toLowerCase();
  assert.match(migration, /current_user_id uuid := \(select auth\.uid\(\)\)/);
  assert.match(migration, /cs\.callee_user_id = current_user_id/);
  assert.match(migration, /cs\.call_type = 'voice'/);
  assert.match(migration, /cs\.status = 'ringing'/);
  assert.match(migration, /cs\.ring_expires_at > operation_time/);
  assert.match(migration, /set status = 'missed'/);
});

test('Phase 27.6 signaling is private, server-originated and failure tolerant', () => {
  const migration = read('supabase/migrations/202608300023_phase27_6_incoming_call_signaling.sql').toLowerCase();
  assert.match(migration, /realtime\.send\([\s\S]+?'incoming_call'/);
  assert.match(migration, /'user:' \|\| target_user_id::text/);
  assert.match(migration, /exception when others then\s+null/);
  assert.doesNotMatch(migration, /grant\s+(insert|update|delete)[^;]+call_sessions[^;]+authenticated/s);
});

test('Phase 27.6 reuses the authenticated user channel for call signals', () => {
  const realtime = read('src/services/inbox-realtime-service.ts');
  assert.match(realtime, /event: 'incoming_call'/);
  assert.match(realtime, /event: 'call_state_changed'/);
  assert.match(realtime, /emitCallSignal\(signal\)/);
});

test('Phase 27.6 route authorizes the call before starting a bounded ringtone', () => {
  const screen = read('src/app/(app)/incoming-call/[callSessionId].tsx');
  assert.match(screen, /getMyIncomingVoiceCall\(\)/);
  assert.match(screen, /incomingCall\?\.call_session_id === callSessionId/);
  assert.match(screen, /ringtone\.loop = true/);
  assert.match(screen, /Vibration\.vibrate/);
  assert.match(screen, /AppState\.addEventListener\('change'/);
  assert.match(screen, /Math\.max\(0, deadline - Date\.now\(\)\)/);
  assert.doesNotMatch(screen, /answerMy|declineMy|setMicrophoneEnabled\(true\)/);
});

test('Phase 27.6 bridge is Android foreground-only and reconciles missed events', () => {
  const bridge = read('src/components/auth/incoming-call-bridge.tsx');
  assert.match(bridge, /Platform\.OS !== 'android'/);
  assert.match(bridge, /AppState\.currentState !== 'active'/);
  assert.match(bridge, /getMyIncomingVoiceCall\(\)/);
  assert.match(bridge, /pathname: '\/incoming-call\/\[callSessionId\]'/);
});
