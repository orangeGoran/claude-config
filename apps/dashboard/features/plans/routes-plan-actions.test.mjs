import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { contractsJumpRoutes } from '../contracts-jump/routes.mjs';
import { plansRoutes } from './routes.mjs';
const planActionsRoutes = (ctx) => {
  const context = { json: () => {}, planPost: (fn) => fn, ...ctx };
  const jump = contractsJumpRoutes(context), plans = plansRoutes(context);
  return { ...jump, ...plans, routes: [...jump.routes, ...plans.routes] };
};

const dir = mkdtempSync(path.join(os.tmpdir(), 'actions-unit-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const proj = { name: 'example', root: dir, plansDir: path.join(dir, '.plans'), doneDir: path.join(dir, '.plans/done'),
  stateDir: path.join(dir, 'state'), watchSubmodules: ['contracts'], hasPipeline: false };
const api = planActionsRoutes({ prLists: {}, planBranch: () => null, loadWatch: () => ({}), projByName: () => proj,
  gitIn: async () => ({ ok: false }), loadJson: (f, fallback) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return fallback; } },
  tilde: (s) => s, redact: (s) => s, genericRunInfo: () => ({ live: false }) });

test('jump trust records require unchanged text and a watched path', () => {
  assert.deepEqual(api.routes.map(({ method, path }) => [method, path]), [
    ['POST', '/api/contracts/jump'], ['POST', '/api/archive'], ['POST', '/api/unarchive'],
  ]);
  const text = '# Ana Example\n- **Contracts jump**: `contracts`\n';
  assert.equal(api.jumpPlanTrusted(proj, 'one', text), false);
  mkdirSync(proj.stateDir, { recursive: true });
  writeFileSync(path.join(proj.stateDir, 'jump-plans.json'), JSON.stringify({ one: createHash('sha256').update(text).digest('hex') }));
  assert.equal(api.jumpPlanTrusted(proj, 'one', text), true);
  assert.equal(api.jumpPlanTrusted(proj, 'one', text + 'changed'), false);
  assert.equal(api.jumpPlanTrusted({ ...proj, watchSubmodules: [] }, 'one', text), false);
  assert.equal(api.jumpConfirm(proj, { path: 'other', prs: [] }), null);
  assert.equal(api.jumpConfirm(proj, { path: 'contracts', prs: [0] }), 'bad prs');
  assert.match(api.jumpConfirm(proj, { path: 'contracts', prs: [] }).output, /Not checked/);
});
test('confirm writes a jump plan and its trust record', () => {
  const ready = planActionsRoutes({ prLists: {}, planBranch: () => null,
    loadWatch: () => ({ subs: { contracts: { checkedAt: 'now', base: 'main', branch: 'main', relation: 'behind', behind: true } } }),
    loadJson: (f, fallback) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return fallback; } },
    tilde: (s) => s, redact: (s) => s });
  const result = ready.jumpConfirm(proj, { path: 'contracts', prs: [] });
  assert.equal(result.ok, true);
  const text = readFileSync(result.file, 'utf8');
  assert.equal(ready.jumpPlanTrusted(proj, result.slug, text), true);
  assert.equal(ready.jumpPlanTrusted(proj, result.slug, text + 'changed'), false);
});
test('archive and restore move a plan and report missing files', async () => {
  mkdirSync(proj.plansDir, { recursive: true });
  writeFileSync(path.join(proj.plansDir, 'one.md'), '# Ana Example\n');
  assert.equal((await api.archivePlan(proj, 'one')).ok, true);
  assert.equal(existsSync(path.join(proj.doneDir, 'one.md')), true);
  assert.equal(api.unarchivePlan(proj, 'one').ok, true);
  assert.equal(readFileSync(path.join(proj.plansDir, 'one.md'), 'utf8'), '# Ana Example\n');
  assert.match((await api.archivePlan(proj, 'missing')).output, /not found/i);
  assert.match(api.unarchivePlan(proj, 'missing').output, /not found/i);
});
