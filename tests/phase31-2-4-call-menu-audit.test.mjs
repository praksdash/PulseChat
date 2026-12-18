import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditOutgoingVoiceCall, hasAccessibleVoiceCallOption } from '../scripts/phase27-5-outgoing-call-audit.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const chat = fs.readFileSync(path.join(root, 'src/app/(app)/chat/[conversationId].tsx'), 'utf8');
const modal = fs.readFileSync(path.join(root, 'src/components/calls/call-type-modal.tsx'), 'utf8');

test('Call audit recognizes the accessible header and its wired bottom-sheet voice action', () => {
  assert.equal(hasAccessibleVoiceCallOption(chat, modal), true);
});

test('Call audit rejects missing labels, disconnected handlers, hidden/unmounted sheets and absent components', () => {
  const invalid = [
    [chat.replace('accessibilityLabel="Choose voice or video call"', ''), modal],
    [chat.replace('accessibilityRole="button"\n            accessibilityLabel="Choose voice or video call"', 'accessibilityLabel="Choose voice or video call"'), modal],
    [chat.replace('onPress={chooseCallType}', 'onPress={() => {}}'), modal],
    [chat.replace('setCallTypeVisible(true)', 'setCallTypeVisible(false)'), modal],
    [chat.replace('visible={callTypeVisible}', 'visible={false}'), modal],
    [chat.replace('onVoice={() => void startVoiceCall()}', 'onVoice={() => {}}'), modal],
    [chat, ''],
    [chat, modal.replace('label="Voice call"', 'label="Other action"')],
    [chat, modal.replace('onPress={() => choose(onVoice)}', 'onPress={() => {}}')],
    [chat, modal.replace('accessibilityViewIsModal', '')],
  ];
  for (const [screen, sheet] of invalid) assert.equal(hasAccessibleVoiceCallOption(screen, sheet), false);
});

test('The complete outgoing-call audit passes with current source and rejects a missing sheet', () => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'pulsechat-call-audit-'));
  const files = [
    'supabase/migrations/202608300021_phase27_5_outgoing_voice_calls.sql',
    'supabase/migrations/202608300022_phase27_5_call_timestamp_fix.sql',
    'supabase/phase27_5_verify.sql', 'src/services/call-service.ts',
    'src/services/call-room-runtime.ts', 'src/services/call-room-runtime.native.ts',
    'src/app/(app)/call/[callSessionId].tsx', 'src/app/(app)/chat/[conversationId].tsx',
    'src/app/(auth)/login.tsx', 'src/app/(auth)/register.tsx',
    'src/components/calls/call-type-modal.tsx',
  ];
  try {
    for (const name of files) {
      const target = path.join(fixture, name);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(path.join(root, name), target);
    }
    // Controlled fixture for the one root-config setting inspected by this audit.
    fs.writeFileSync(path.join(fixture, 'app.json'), JSON.stringify({ expo: { android: { softwareKeyboardLayoutMode: 'resize' } } }));
    assert.deepEqual(auditOutgoingVoiceCall(fixture).failures, []);
    fs.unlinkSync(path.join(fixture, 'src/components/calls/call-type-modal.tsx'));
    assert.ok(auditOutgoingVoiceCall(fixture).failures.includes('The direct-chat header has no accessible voice-call option.'));
  } finally { fs.rmSync(fixture, { recursive: true, force: true }); }
});
