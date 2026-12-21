// Tests for the screen tree of the browser-usability-test skill (scripts/tree.mjs): validateTree()
// (the shape, the parent links, the secret check) and recordRun() (a pass sets the path, a fail
// only sets the result, a new screen needs a pass). Made-up data only.
//   node --test test/browser-usability-tree.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { recordRun, validateTree } from '../skills/browser-usability-test/scripts/tree.mjs';

const TREE_SCRIPT = fileURLToPath(new URL('../skills/browser-usability-test/scripts/tree.mjs', import.meta.url));

const node = (over = {}) => ({
  route: '/cases/:id/d4', title: 'D4 factor table', reach: ['sign in as Ana Example (Admin)', 'open the seed 8D case at D3', 'click D4'],
  needs: 'seed 8D at D3', selectors: { factorAdd: "getByTestId('factor-add')" }, script: null, parent: 'case-page',
  lastTested: { date: '2026-12-21', ref: 'f9313bae', result: 'pass' }, ...over,
});
const base = () => ({ version: 1, project: 'demo-app', nodes: { 'case-page': node({ route: '/cases/:id', parent: null, title: 'Case page' }), d4: node() } });

test('a valid tree has no errors', () => {
  assert.deepEqual(validateTree(base()), []);
});

test('a wrong version, a missing project and a bad route are named', () => {
  const t = base(); t.version = 2; t.project = ''; t.nodes.d4.route = 'cases/1';
  const errs = validateTree(t);
  assert.ok(errs.includes('version: must be 1'));
  assert.ok(errs.includes('project: must be a non-empty string'));
  assert.ok(errs.includes('nodes.d4.route: must start with /'));
});

test('reach must be a non-empty list of steps', () => {
  const t = base(); t.nodes.d4.reach = [];
  assert.deepEqual(validateTree(t), ['nodes.d4.reach: must be a non-empty list of steps']);
});

test('a parent must name another node in the tree, or be null', () => {
  const t = base(); t.nodes.d4.parent = 'missing';
  assert.deepEqual(validateTree(t), ['nodes.d4.parent: must be null or the id of another node']);
});

test('a node id must be lower-case with dashes', () => {
  const t = base(); t.nodes['D4 Table'] = node({ parent: null });
  assert.ok(validateTree(t).some((e) => e.startsWith('nodes.D4 Table: the id must be')));
});

test('a secret name in selectors is refused, a lastTested result must be pass or fail', () => {
  const t = base(); t.nodes.d4.selectors.apiToken = "getByTestId('x')"; t.nodes.d4.lastTested.result = 'maybe';
  const errs = validateTree(t);
  assert.ok(errs.includes('nodes.d4.selectors.apiToken: a secret name is not allowed'));
  assert.ok(errs.includes('nodes.d4.lastTested.result: must be pass or fail'));
});

test('a passing run sets the path, the selectors and the date', () => {
  const t = base();
  const next = recordRun(t, 'd4', { passed: true, date: '2026-12-22', ref: 'abc1234', selectors: { factorDelete: "getByTestId('factor-delete')" } });
  assert.equal(next.nodes.d4.lastTested.result, 'pass');
  assert.equal(next.nodes.d4.lastTested.ref, 'abc1234');
  assert.equal(next.nodes.d4.selectors.factorDelete, "getByTestId('factor-delete')");
  assert.equal(next.nodes.d4.selectors.factorAdd, "getByTestId('factor-add')", 'old selectors stay');
  assert.deepEqual(validateTree(next), []);
});

test('a failed run keeps the good path and only marks the result', () => {
  const t = base();
  const next = recordRun(t, 'd4', { passed: false, date: '2026-12-22', ref: 'abc1234', reach: ['broken step'], selectors: { factorAdd: 'broken' } });
  assert.equal(next.nodes.d4.lastTested.result, 'fail');
  assert.deepEqual(next.nodes.d4.reach, t.nodes.d4.reach);
  assert.equal(next.nodes.d4.selectors.factorAdd, "getByTestId('factor-add')");
  assert.deepEqual(t.nodes.d4.lastTested, node().lastTested, 'the input tree is not changed');
});

test('a new screen is added only after a pass', () => {
  const t = base();
  const run = { route: '/cases/:id/fs2', title: 'FS2', reach: ['open the 4-Step case'], needs: 'seed 4-Step at FS4', selectors: {}, parent: 'case-page', date: '2026-12-22', ref: 'abc1234' };
  assert.throws(() => recordRun(t, 'fs2', { ...run, passed: false }), /a new screen is recorded only after a pass/);
  const next = recordRun(t, 'fs2', { ...run, passed: true });
  assert.equal(next.nodes.fs2.parent, 'case-page');
  assert.deepEqual(validateTree(next), []);
});

test('the check command prints ok for a valid file and names errors for a broken one', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'tree-test-'));
  try {
    const good = path.join(dir, 'good.json'); writeFileSync(good, JSON.stringify(base()));
    const r1 = spawnSync(process.execPath, [TREE_SCRIPT, 'check', good], { encoding: 'utf8' });
    assert.equal(r1.status, 0); assert.match(r1.stdout, /^ok: 2 screens/);
    const bad = base(); bad.nodes.d4.route = 'x';
    const badFile = path.join(dir, 'bad.json'); writeFileSync(badFile, JSON.stringify(bad));
    const r2 = spawnSync(process.execPath, [TREE_SCRIPT, 'check', badFile], { encoding: 'utf8' });
    assert.equal(r2.status, 1); assert.match(r2.stderr, /nodes\.d4\.route: must start with \//);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
