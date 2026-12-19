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
