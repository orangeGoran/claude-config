import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { contextProblems, routeProblems } from '../../core/router.mjs';
import { chatSessionRoutes, CHAT_SESSION_NEEDS } from './chat-session.mjs';

const src = readFileSync(new URL('./chat-session.mjs', import.meta.url), 'utf8');
const dirs = [];
after(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });
const temp = () => { const dir = mkdtempSync(path.join(os.tmpdir(), 'route-unit-')); dirs.push(dir); return dir; };
const never = (key) => () => { throw new Error('unexpected context call: ' + key); };
const base = (needs, over = {}) => ({ ...Object.fromEntries(needs.map((key) => [key, never(key)])), ...over });

test('CHAT_SESSION_NEEDS names every context key and detects a missing key', () => {
  const destructured = src.match(/const \{([^}]+)\} = ctx;/)?.[1].split(',').map((s) => s.trim()) || [];
  const read = new Set([...destructured, ...[...src.matchAll(/\bctx\.(\w+)/g)].map((m) => m[1])]);
  assert.deepEqual([...read].sort(), [...CHAT_SESSION_NEEDS].sort());
  const ctx = base(CHAT_SESSION_NEEDS);
  assert.deepEqual(contextProblems(ctx, CHAT_SESSION_NEEDS, 'route'), []);
  delete ctx[CHAT_SESSION_NEEDS[0]];
  assert.deepEqual(contextProblems(ctx, CHAT_SESSION_NEEDS, 'route'), ['route needs ' + CHAT_SESSION_NEEDS[0]]);
});

const setup = () => {
  const dir = temp(), writes = [], clients = new Map();
  const chat = { chatClients: clients, CHAT_MODES: ['default', 'plan'], planSessions: () => ({ wtPath: path.join(dir, 'missing') }) };
  const ctx = base(CHAT_SESSION_NEEDS, { chatNow: () => chat, chatState: () => ({ name: 'Ana Example' }), historyNow: () => ({ chatTranscript: () => null }) });
  return { session: chatSessionRoutes(ctx), clients, writes };
};
test('session has no route rows and sends state to listeners', () => {
  const { session, clients, writes } = setup();
  assert.deepEqual(session.routes, []); assert.deepEqual(routeProblems(session.routes), []);
  clients.set('example/demo', new Set([{ write: (s) => writes.push(s) }]));
  session.chatEmitState({ name: 'example' }, 'demo');
  assert.deepEqual(writes, ['event: state\ndata: {"name":"Ana Example"}\n\n']);
});
test('chatUsageOwner: the chat for all groups has no project and no group, a conductor and a lead as before', () => {
  const { session } = setup();
  assert.deepEqual(session.chatUsageOwner({ name: 'all:groups', isAll: true }, 'global'), { project: null, group: null, kind: 'global' });
  assert.deepEqual(session.chatUsageOwner({ name: 'group:acme', group: 'acme', isGroup: true }, 'conductor'), { project: null, group: 'acme', kind: 'conductor' });
  assert.deepEqual(session.chatUsageOwner({ name: 'lead:acme-web', project: 'acme-web', group: 'acme', isLead: true }, 'lead'), { project: 'acme-web', group: 'acme', kind: 'lead' });
});
test('mode, model, landing and missing transcript helpers', async () => {
  const { session } = setup();
  assert.deepEqual(session.savedModeModel(null, { mode: 'bad', model: '../../bad' }), { mode: 'default', model: 'default' });
  assert.deepEqual(session.savedModeModel(null, { mode: 'plan', model: 'model-1' }), { mode: 'plan', model: 'model-1' });
  const ch = { landing: [{ id: 2, mid: 'm', text: 'Ana Example' }] };
  session.chatLanded(ch, [{ k: 'agent', mid: 'm', text: 'Ana Example' }]);
  assert.deepEqual(ch.landing, []); assert.equal(ch.landed, 2);
  assert.equal(session.chatContext({}, 'demo', null, {}), null);
  assert.deepEqual(await session.chatMeta({}, 'demo'), { ok: false, commands: [], models: [] });
});
