import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { contextProblems, routeProblems } from '../../core/router.mjs';
import { chatActionsRoutes, CHAT_ACTIONS_NEEDS } from './chat-actions.mjs';

const src = readFileSync(new URL('./chat-actions.mjs', import.meta.url), 'utf8');
const dirs = [];
after(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });
const temp = () => { const dir = mkdtempSync(path.join(os.tmpdir(), 'route-unit-')); dirs.push(dir); return dir; };
const never = (key) => () => { throw new Error('unexpected context call: ' + key); };
const base = (needs, over = {}) => ({ ...Object.fromEntries(needs.map((key) => [key, never(key)])), ...over });

test('CHAT_ACTIONS_NEEDS names every context key and detects a missing key', () => {
  const destructured = src.match(/const \{([^}]+)\} = ctx;/)?.[1].split(',').map((s) => s.trim()) || [];
  const read = new Set([...destructured, ...[...src.matchAll(/\bctx\.(\w+)/g)].map((m) => m[1])]);
  assert.deepEqual([...read].sort(), [...CHAT_ACTIONS_NEEDS].sort());
  const ctx = base(CHAT_ACTIONS_NEEDS);
  assert.deepEqual(contextProblems(ctx, CHAT_ACTIONS_NEEDS, 'route'), []);
  delete ctx[CHAT_ACTIONS_NEEDS[0]];
  assert.deepEqual(contextProblems(ctx, CHAT_ACTIONS_NEEDS, 'route'), ['route needs ' + CHAT_ACTIONS_NEEDS[0]]);
});

const setup = () => {
  const dir = temp(), replies = [];
  const chat = { chats: new Map(), parkedOf: () => [], runSessions: (ps) => ps.sessions, defaultSession: () => null, planPathOf: () => path.join(dir, 'plan.md') };
  const ctx = base(CHAT_ACTIONS_NEEDS, { chatNow: () => chat, ledgerNow: () => ({ chatKind: () => null }),
    safeName: (s) => /^[a-z-]+$/.test(s || ''), json: (res, code, body) => replies.push({ res, code, body }) });
  return { dir, replies, actions: chatActionsRoutes(ctx) };
};
test('chat route rows have the expected methods and paths', () => {
  const { actions } = setup();
  assert.deepEqual(actions.routes.map((r) => r.method + ' ' + r.path), [
    'GET /api/chat', 'GET /api/chat/history', 'GET /api/chat/meta', 'GET /api/chat/image', 'GET /api/chat/events',
    'POST /api/chat/send', 'POST /api/chat/answer', 'POST /api/chat/stop', 'POST /api/chat/background', 'POST /api/chat/mode',
    'POST /api/chat/fork', 'POST /api/chat/new', 'POST /api/chat/switch', 'POST /api/chat/close-tab']);
  assert.deepEqual(routeProblems(actions.routes), []);
});
test('image and selection helpers validate input', () => {
  const { dir, actions } = setup();
  assert.deepEqual(actions.chatImages([]), []);
  assert.deepEqual(actions.chatImages([{ media_type: 'image/png', data: 'YWJj' }]), [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'YWJj' } }]);
  assert.ok(actions.chatImages([{ media_type: 'text/plain', data: 'YWJj' }]).error);
  assert.equal(actions.selectionTag({}, 'demo', dir, { file: '../../secret', text: 'Ana Example' }), '');
  assert.match(actions.selectionTag({}, 'demo', dir, { file: 'demo.txt', text: 'Ana Example', start: 1, end: 2 }), /lines 1 to 2.*Ana Example/s);
  assert.deepEqual(actions.chatTabs({}, { sessions: [{ id: 'missing' }], transcriptDir: dir }), []);
});
test('route handlers reject a missing project and bad slug', async () => {
  const { actions, replies } = setup();
  await actions.routes.find((r) => r.path === '/api/chat/send').handler({ res: 'R', b: { slug: 'demo' }, proj: null });
  await actions.routes.find((r) => r.path === '/api/chat/history').handler({ res: 'R', slug: '../../bad', url: new URL('http://example.test/'), getProj: () => ({}) });
  assert.deepEqual(replies.map((r) => [r.code, r.body]), [[400, { error: 'bad request' }], [400, { error: 'bad request' }]]);
});
test('a send with commitAdd to the chat for all groups is refused before a grant is written', async () => {
  // base() throws on each context call that is not given, so a grant (planSessions) or a send would fail the test
  const replies = [], proj = { name: 'all:groups', isAll: true };
  const own = chatActionsRoutes(base(CHAT_ACTIONS_NEEDS, { ledgerNow: () => ({ chatKind: () => ({ proj, slug: 'global' }) }),
    conductorNow: () => ({ ownsConductors: () => true }), json: (res, code, body) => replies.push([code, body]) }));
  const send = own.routes.find((r) => r.path === '/api/chat/send').handler;
  for (const commitAdd of ['git add a.txt', '', ['a.txt']]) await send({ res: 'R', b: { all: 1, slug: 'global', text: 'Do it', commitAdd } });
  assert.deepEqual(replies, Array(3).fill([200, { ok: false, output: 'The chat for all groups commits nothing.' }]));
});
test('chatMessage: a Discard that takes the plan lock while the message waits for a check stops the start and the send', async () => {
  const dir = temp(), proj = { name: 'example-app', hasPipeline: true, plansDir: dir }, calls = [], localLocks = new Set();
  writeFileSync(path.join(dir, 'demo.md'), '# Plan: Demo\n');
  // the lock comes during the check that `at` names, and never before the first lock check
  let at = null, open = null;
  const check = (name) => async () => { await null; if (at === name) localLocks.add('example-app/demo'); return false; };
  const chats = new Map();
  const own = chatActionsRoutes(base(CHAT_ACTIONS_NEEDS, { localLocks, prUpdateHeld: () => false, pipelineLive: check('live'),
    chatNow: () => ({ chats, parked: new Map(), parkedOf: () => [], planSessions: () => ({ wtPath: dir, sessions: [] }), loadChat: () => ({}) }),
    chatSessionNow: () => ({ chatAccountCheck: check('account'), chatStart: () => { calls.push('start'); return {}; }, applyModeModel: () => calls.push('mode'),
      chatSend: () => calls.push('send'), chatIdle: () => {}, chatEmitState: () => {} }) }));
  const send = async (when) => {
    at = when; calls.length = 0; localLocks.clear(); chats.clear();
    if (open) chats.set('example-app/demo', open);
    const r = await own.chatMessage(proj, 'demo', { text: 'Go on' });
    return [r.ok, [...calls]];
  };
  assert.deepEqual(await send(null), [true, ['start', 'send']]);
  assert.deepEqual(await send('live'), [false, []]);
  open = { waits: new Set() };
  assert.deepEqual(await send(null), [true, ['mode', 'send']]);
  assert.deepEqual(await send('account'), [false, []]);
});
test('switch and close-tab answer the exact text for a session that is not a tab', () => {
  const { dir, actions } = setup();
  const chat = { chats: new Map(), parkedOf: () => [], runSessions: (ps) => ps.sessions, defaultSession: () => null, followVscodeCopy: (p, s, a) => a, loadChat: () => ({}), planSessions: () => ({ sessions: [], transcriptDir: dir }) };
  const ctx = base(CHAT_ACTIONS_NEEDS, { chatNow: () => chat, ledgerNow: () => ({ chatKind: () => null }) });
  const own = chatActionsRoutes(ctx), proj = { name: 'example-app' };
  const want = { ok: false, output: 'This session is not a tab of this chat.' };
  assert.deepEqual(own.chatSwitch(proj, 'demo', 'missing'), want);
  assert.deepEqual(own.chatCloseTab(proj, 'demo', 'missing'), want);
  assert.ok(actions);
});
test('a closed chat reports its own saved model and mode, and the default model when it saved none', () => {
  const saved = { 'chat-a': { mode: 'plan', model: 'haiku' }, 'chat-b': {} };
  const chat = { chats: new Map(), parkedOf: () => [], runSessions: (ps) => ps.sessions, defaultSession: () => null, followVscodeCopy: (p, s, a) => a,
    loadChat: (p, slug) => saved[slug], planSessions: () => ({ sessions: [] }), chatNotes: new Map() };
  const history = { chatTranscript: () => null, earlierSessions: () => [] };
  const ctx = base(CHAT_ACTIONS_NEEDS, { chatNow: () => chat, historyNow: () => history, chatSessionNow: () => ({ chatContext: () => null }) });
  const own = chatActionsRoutes(ctx), proj = { name: 'example-app' };
  const a = own.chatState(proj, 'chat-a'), b = own.chatState(proj, 'chat-b');
  assert.deepEqual([a.mode, a.model], ['plan', 'haiku']);
  assert.deepEqual([b.mode, b.model], [null, 'default'], 'a chat with no saved model shows the default, not the model of another chat');
});
