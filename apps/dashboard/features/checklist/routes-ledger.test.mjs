import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { contextProblems, routeProblems } from '../../core/router.mjs';

const dirs = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });
const temp = () => { const dir = mkdtempSync(path.join(os.tmpdir(), 'route-unit-')); dirs.push(dir); return dir; };
const loadJson = (f, fallback) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return fallback; } };
import { ledgerRoutes, LEDGER_NEEDS } from './routes.mjs';
const fakeCtx = () => {
  const dir = temp();
  const ctx = Object.fromEntries(LEDGER_NEEDS.map((k) => [k, () => { throw new Error('unexpected ' + k); }]));
  ctx.handoverNow = () => ({ viewOf: () => ({ 'demo#2': { state: 'on', why: 'handed over', owner: false } }) });
  return Object.assign(ctx, { CENTRAL: dir, loadJson, allProjects: () => [{ name: 'demo', group: 'sample' }], tilde: (p) => p });
};

const SRC = readFileSync(new URL('./routes.mjs', import.meta.url), 'utf8');
test('LEDGER_NEEDS covers every context read and reports a missing key', () => {
  const ctx = fakeCtx();
  assert.deepEqual(contextProblems(ctx, LEDGER_NEEDS, 'ledger'), []);
  for (const key of LEDGER_NEEDS) {
    const copy = { ...ctx }; delete copy[key];
    assert.deepEqual(contextProblems(copy, LEDGER_NEEDS, 'ledger'), ['ledger needs ' + key]);
  }
  const destructured = SRC.match(/const \{([^}]+)\} = ctx;/)[1].split(',').map((s) => s.trim());
  const direct = [...SRC.matchAll(/\bctx\.(\w+)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set([...destructured, ...direct])].filter((k) => !LEDGER_NEEDS.includes(k)), []);
});
test('route rows have the expected methods and paths', () => {
  const { routes } = ledgerRoutes(fakeCtx());
  assert.deepEqual(routes.map((r) => r.method + ' ' + r.path), ['GET /api/ledger', 'POST /api/ledger/open', 'POST /api/ledger/note', 'GET /api/lead-history', 'POST /api/lead-history/open']);
  assert.deepEqual(routeProblems(routes), []);
});

test('ledger paths, settings and file state use the temporary group folder', () => {
  const ctx = fakeCtx(), l = ledgerRoutes(ctx), dir = path.join(ctx.CENTRAL, 'groups', 'sample');
  assert.equal(l.LEDGER_DIR, path.join(ctx.CENTRAL, 'groups'));
  assert.equal(l.conductorQueueFile('sample'), path.join(dir, 'conductor-queue.jsonl'));
  assert.equal(l.conductorSendingFile('sample'), path.join(dir, 'conductor-sending.jsonl'));
  assert.equal(l.fileState(dir), 'none');
  assert.equal(l.loadConductor('sample').on, false);
  l.saveConductor('sample', { on: true, gen: 2 });
  assert.equal(l.loadConductor('sample').on, true);
  assert.equal(l.loadConductor('sample').gen, 2);
  l.saveQuestionSettings('sample', { trustedLogins: ['ana-example'] });
  assert.deepEqual(l.loadQuestionSettings('sample').trustedLogins, ['ana-example']);
  assert.equal(l.fileState(path.join(dir, 'conductor.json')), 'file');
  assert.equal(l.fileState(dir), 'none');
  assert.deepEqual(l.groupProjects('sample', [{ group: 'sample' }, { group: 'other' }]), [{ group: 'sample' }]);
});
test('chatKind: the chat for all groups, and a conductor and a lead chat as before', () => {
  const ctx = fakeCtx(), all = { name: 'all:groups', isAll: true };
  let has = true;
  Object.assign(ctx, { globalChatNow: () => ({ slug: 'global', proj: () => (has ? all : null), state: () => ({ live: true, busy: false, asks: false }) }),
    safeName: () => true, projByName: (n) => (n === 'demo' ? { name: 'demo', group: 'sample', root: '/x', stateDir: '/s', logsDir: '/l' } : null) });
  const l = ledgerRoutes(ctx), bad = { bad: true };
  assert.deepEqual(l.chatKind({ all: '1', slug: 'global' }), { proj: all, slug: 'global' });
  assert.deepEqual(l.chatKind({ all: 1, slug: 'global', group: null }), { proj: all, slug: 'global' });
  for (const q of [{ all: '1', slug: 'x' }, { all: '0', slug: 'global' }, { all: true, slug: 'global' }, { all: '', slug: 'global' },
    { all: '1', group: 'sample', slug: 'global' }, { all: '1', lead: 'demo', slug: 'global' }, { group: 'sample', lead: 'demo', slug: 'conductor' }])
    assert.deepEqual(l.chatKind(q), bad, JSON.stringify(q));
  assert.equal(l.chatKind({ slug: 'some-plan' }), null);
  assert.equal(l.chatKind({ group: 'Sample', slug: 'conductor' }).proj.name, 'group:sample');
  assert.equal(l.chatKind({ lead: 'demo', slug: 'lead-2' }).proj.name, 'lead:demo');
  has = false;
  assert.deepEqual(l.chatKind({ all: '1', slug: 'global' }), bad, 'no group in the registry');
  ctx.globalChatNow = () => undefined;
  assert.deepEqual(l.chatKind({ all: '1', slug: 'global' }), bad, 'the feature is missing');
});
test('groupChats: the state of the chat for all groups, and none without the feature', () => {
  const ctx = fakeCtx(), st = { live: true, busy: false, asks: false };
  Object.assign(ctx, { chats: new Map(), chatFile: () => '', askFile: () => '', safeName: () => false, globalChatNow: () => ({ state: () => st }) });
  const l = ledgerRoutes(ctx);
  assert.deepEqual(l.groupChats('sample').all, st);
  ctx.globalChatNow = () => undefined;
  assert.equal('all' in JSON.parse(JSON.stringify(l.groupChats('sample'))), false);
});
test('GET ledger reads the file and rejects an unknown group', async () => {
  const ctx = fakeCtx();
  Object.assign(ctx, { safeName: () => false, groupState: async () => [{ name: 'demo', group: 'sample', plans: [] }], triageFor: () => ({ items: [] }), questionsState: () => [], jumpCards: () => [], sprintsState: () => [], chats: new Map(), loadChat: () => ({}), chatContext: () => null, askFile: () => '', chatFile: () => '', goList: () => [] });
  const l = ledgerRoutes(ctx), dir = path.join(l.LEDGER_DIR, 'sample');
  mkdirSync(dir, { recursive: true }); writeFileSync(path.join(dir, 'ledger.md'), '# Ana Example\n');
  let result; ctx.json = (_res, code, body) => { result = { code, body }; };
  const get = ledgerRoutes(ctx).routes[0];
  await get.handler({ url: new URL('http://test/api/ledger?group=sample') });
  assert.equal(result.code, 200); assert.equal(result.body.ledger.text, '# Ana Example\n');
  await get.handler({ url: new URL('http://test/api/ledger?group=bad%20group') });
  assert.equal(result.code, 400);
});

test('GET ledger lets groupState take the last state build only with stale=1', async () => {
  const ctx = fakeCtx(), asked = [];
  Object.assign(ctx, { groupState: async (...args) => { asked.push(args); throw new Error('stop here'); }, json: () => {} });
  const get = ledgerRoutes(ctx).routes[0], log = console.error;
  console.error = () => {};
  try {
    for (const q of ['&stale=1', '', '&stale=0']) await get.handler({ url: new URL('http://test/api/ledger?group=sample' + q) });
  } finally { console.error = log; }
  assert.deepEqual(asked, [['sample', { stale: true }], ['sample', { stale: false }], ['sample', { stale: false }]]);
});

test('GET ledger gives the merge queues: checking at first, then the GitHub facts, the test line and the run state', async () => {
  const ctx = fakeCtx(), slots = temp(), root = path.join(temp(), 'demo');
  const plan = (slug, number, over = {}) => ({ slug, title: slug, tickets: [], archived: false, live: false, pr: { number, state: 'OPEN', url: 'u', head: 'h' + number, base: 'main' }, ...over });
  const plans = [plan('a', 1), plan('b', 2), plan('c', 3, { chatting: true }), plan('d', 4, { pr: { number: 4, state: 'MERGED', url: 'u' } })];
  const node = (n) => ({ number: n, state: 'OPEN', headRefOid: 'h' + n, baseRefName: 'main', mergeable: 'MERGEABLE', files: { nodes: [] }, commits: { nodes: [] } });
  const calls = [];
  Object.assign(ctx, { ENV: { CHECK_SLOT_DIR: slots }, ghProblem: (t) => t, gh: async (p, args) => { calls.push(args); return { ok: true, out: JSON.stringify({ data: { repository: { p1: node(1), p2: node(2), p3: node(3) } } }) }; },
    allProjects: () => [{ name: 'demo', group: 'sample', root, issuesUrl: 'https://github.com/example/demo/issues/' }],
    safeName: () => false, STALE_RUN_MS: 1e6, groupState: async () => [{ name: 'demo', group: 'sample', issuesUrl: 'https://github.com/example/demo/issues/', plans }],
    triageFor: () => ({ items: [] }), questionsState: () => [], jumpCards: () => [], sprintsState: () => { throw new Error('broken sprint'); }, chats: new Map(), loadChat: () => ({}), chatContext: () => null, askFile: () => path.join(slots, 'none'), goList: async () => [] });
  // a waiting test ticket of the worktree of plan a, owned by this process
  writeFileSync(path.join(slots, 'ticket-000000000001.lock'), JSON.stringify({ pid: process.pid, need: 1, part: 1, parts: 1, state: 'wait', suite: 'one', root: '/w/demo/a', at: Date.now() }));
  const l = ledgerRoutes(ctx), labels = (r) => r.merge.map((q) => [q.base, q.next, q.prs.map((x) => x.number + ' ' + x.label)]);
  const dir = path.join(l.LEDGER_DIR, 'sample');
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'merge-order.json'), JSON.stringify({ prs: [{ project: 'demo', pr: 3 }] }));
  const first = await l.ledgerState('sample');
  assert.deepEqual(labels(first), [['main', null, ['3 Working', '1 Testing', '2 Checking']]]);
  assert.deepEqual(first.merge[0].prs.map((x) => [x.number, x.head, x.handover && x.handover.state]), [[3, 'h3', null], [1, 'h1', null], [2, 'h2', 'on']]);
  assert.deepEqual(first.sprints, []);
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(labels(await l.ledgerState('sample')), [['main', 2, ['3 Working', '1 Testing', '2 Ready']]]);
  assert.equal(calls.length, 1);
});
