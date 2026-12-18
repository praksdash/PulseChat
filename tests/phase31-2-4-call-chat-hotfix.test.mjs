import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTypeScript } from './helpers/load-typescript.mjs';

const errors = loadTypeScript('src/services/network-error-service.ts', {}, { Error });
function loader(overrides = {}, globals = {}) {
  const calls = { list: 0, access: 0, history: 0, filter: 0 };
  const options = { list: async () => [{ conversation_id: 'direct' }], access: async () => {}, history: async () => {}, filter: async (user, data) => data, ...overrides };
  const api = loadTypeScript('src/services/chat-list-loader.ts', {
    '@/services/conversation-service': { listMyConversations: async (limit, signal) => { calls.list++; return options.list(limit, signal); } },
    '@/services/community-discussion-service': { syncCommunityDiscussionAccess: async (user, current, signal) => { calls.access++; return options.access(user, current, signal); } },
    '@/services/personal-chat-history-service': { syncAllPersonalChatHistory: async (user, current, signal) => { calls.history++; return options.history(user, current, signal); } },
    '@/services/offline-cache-service': { filterCurrentConversationList: async (...args) => { calls.filter++; return options.filter(...args); } },
    '@/services/network-error-service': errors,
  }, {
    Error,
    setTimeout: (fn, ms) => setTimeout(fn, ms === 350 ? 0 : ms), clearTimeout,
    ...globals,
  });
  return { api, calls };
}

test('A transient settings outage still shows server-authorized chats without allowing a new cache snapshot', async () => {
  const { api, calls } = loader({ access: async () => { throw new Error('Network request failed'); } });
  const result = await api.loadAuthorizedChatList('alice', () => true);
  assert.equal(result.conversations[0].conversation_id, 'direct');
  assert.equal(result.cacheReady, false);
  assert.equal(result.warnings[0].stage, 'community-access');
  assert.equal(calls.list, 1);
  assert.equal(calls.access, 2);
});

test('List requests retry once on transient errors and complete only after guard reconciliation', async () => {
  let attempt = 0;
  const { api, calls } = loader({ list: async () => {
    if (++attempt === 1) throw Object.assign(new Error('Backend unavailable'), { status: 503 });
    return [{ conversation_id: 'general' }];
  } });
  const result = await api.loadAuthorizedChatList('alice', () => true);
  assert.equal(calls.list, 2);
  assert.equal(result.cacheReady, true);
});

test('Missing migrations, privileges and invalid tokens remain fail-closed without automatic retry', async () => {
  for (const cause of [
    Object.assign(new Error('Could not find function in schema cache'), { code: 'PGRST202', status: 404 }),
    Object.assign(new Error('permission denied for function'), { code: '42501', status: 403 }),
    Object.assign(new Error('JWT expired'), { status: 401 }),
  ]) {
    const { api, calls } = loader({ history: async () => { throw cause; } });
    await assert.rejects(api.loadAuthorizedChatList('alice', () => true));
    assert.equal(calls.history, 1);
    assert.equal(calls.filter, 0);
  }
});

test('A list failure never becomes a successful empty list; diagnostics omit error bodies and tokens', async () => {
  const { api, calls } = loader({ list: async () => { throw Object.assign(new Error('private body access-token'), { status: 503, code: 'PGRST002' }); } });
  let error;
  try { await api.loadAuthorizedChatList('alice', () => true); } catch (cause) { error = cause; }
  assert.ok(error);
  assert.equal(calls.list, 2);
  const details = api.chatListFailureDetails(error);
  assert.equal(details.stage, 'conversations');
  assert.equal(details.status, 503);
  assert.equal(details.code, 'PGRST002');
  assert.ok(!JSON.stringify(details).includes('private'));
  assert.ok(!JSON.stringify(details).includes('access-token'));
});

test('Changing account/request discards a delayed response before reading caches', async () => {
  let release; let current = true;
  const delayed = new Promise(resolve => { release = resolve; });
  const { api, calls } = loader({ list: () => delayed });
  const pending = api.loadAuthorizedChatList('alice', () => current);
  current = false; release([{ conversation_id: 'old-account' }]);
  assert.equal(await pending, null);
  assert.equal(calls.filter, 0);
});

test('The current durable access/cutoff filter wins over a delayed server snapshot', async () => {
  const { api } = loader({ list: async () => [{ conversation_id: 'revoked' }, { conversation_id: 'direct' }], filter: async (user, rows) => {
    assert.equal(user, 'alice');
    return rows.filter(row => row.conversation_id !== 'revoked');
  } });
  const result = await api.loadAuthorizedChatList('alice', () => true);
  assert.equal(result.conversations.length, 1);
  assert.equal(result.conversations[0].conversation_id, 'direct');
});

test('Stalled reads receive abort signals and stop after two bounded attempts', async () => {
  const signals = [];
  const { api, calls } = loader({ list: (limit, signal) => {
    signals.push(signal); return new Promise(() => {}); // Simulate an SDK that ignores cancellation.
  } }, { setTimeout: (fn, ms) => setTimeout(fn, ms === 8000 ? 5 : 0), clearTimeout });
  await assert.rejects(api.loadAuthorizedChatList('alice', () => true), /timed out/);
  assert.equal(calls.list, 2);
  assert.ok(signals.every(signal => signal.aborted));
});

test('Active call duration handles seconds, hours, resume time and clock rollback', () => {
  const { activeCallTime } = loadTypeScript('src/utils/active-call-time.ts');
  assert.equal(activeCallTime(1000, 1000), '0:00');
  assert.equal(activeCallTime(1000, 66000), '1:05');
  assert.equal(activeCallTime(1000, 3601000), '1:00:00');
  assert.equal(activeCallTime(5000, 1000), '0:00');
  assert.equal(activeCallTime(NaN, 1000), '0:00');
});

test('Call timer uses the server start time and ignores ticks and delayed reads after cleanup', async () => {
  let now = Date.parse('2026-12-18T10:00:00Z');
  let tick; let cleanup; let resolveState;
  const updates = []; const cleared = [];
  class Clock extends Date { static now() { return now; } }
  const hook = loadTypeScript('src/hooks/use-active-call-time.ts', {
    react: {
      useState: initial => [initial, value => updates.push(value)],
      useEffect: effect => { cleanup = effect(); },
    },
    '@/services/call-service': { getMyVoiceCallState: () => new Promise(resolve => { resolveState = resolve; }) },
    '@/utils/active-call-time': loadTypeScript('src/utils/active-call-time.ts'),
  }, { Date: Clock, setInterval: callback => { tick = callback; return 17; }, clearInterval: id => cleared.push(id) });
  hook.useActiveCallTime('call-a', true);
  assert.equal(updates.at(-1), '0:00');
  resolveState({ connected_at: '2026-12-18T09:59:00Z' });
  await Promise.resolve();
  assert.equal(updates.at(-1), '1:00');
  now += 5000; tick();
  assert.equal(updates.at(-1), '1:05');
  cleanup(); const total = updates.length; tick();
  assert.equal(updates.length, total);
  assert.deepEqual(cleared, [17]);
  hook.useActiveCallTime('call-b', true);
  cleanup(); const stopped = updates.length;
  resolveState({ connected_at: '2026-12-18T09:00:00Z' });
  await Promise.resolve();
  assert.equal(updates.length, stopped);
});
