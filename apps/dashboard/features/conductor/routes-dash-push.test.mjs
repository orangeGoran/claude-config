import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { contextProblems, routeProblems } from '../../core/router.mjs';
import { fetchLine } from '../../core/origin-plan.mjs';

const dirs = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });
const temp = () => { const dir = mkdtempSync(path.join(os.tmpdir(), 'route-unit-')); dirs.push(dir); return dir; };
const loadJson = (f, fallback) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return fallback; } };
import { dashPushRoutes, DASH_PUSH_NEEDS } from './dash-push.mjs';
const dashpushRoutes = dashPushRoutes;
const fakeCtx = () => {
  const dir = temp();
  const ctx = Object.fromEntries(DASH_PUSH_NEEDS.map((k) => [k, () => { throw new Error('unexpected ' + k); }]));
  return Object.assign(ctx, { dir, chats: new Map(), prLists: {}, conductorNow: () => ({ ownsConductors: () => true, hasRoundLog: () => true, sprintBaseHold: () => null }), safeName: (s) => /^[a-z0-9-]+$/.test(s), pipelineBase: () => 'main', tilde: (p) => p });
};

const SRC = readFileSync(new URL('./dash-push.mjs', import.meta.url), 'utf8');
test('DASH_PUSH_NEEDS covers every context read and reports a missing key', () => {
  const ctx = fakeCtx();
  assert.deepEqual(contextProblems(ctx, DASH_PUSH_NEEDS, 'dash-push'), []);
  for (const key of DASH_PUSH_NEEDS) {
    const copy = { ...ctx }; delete copy[key];
    assert.deepEqual(contextProblems(copy, DASH_PUSH_NEEDS, 'dash-push'), ['dash-push needs ' + key]);
  }
  const destructured = SRC.match(/const \{([^}]+)\} = ctx;/)[1].split(',').map((s) => s.trim());
  const direct = [...SRC.matchAll(/\bctx\.(\w+)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set([...destructured, ...direct])].filter((k) => !DASH_PUSH_NEEDS.includes(k)), []);
});
test('route rows have the expected methods and paths', () => {
  const { routes } = dashpushRoutes(fakeCtx());
  assert.deepEqual(routes.map((r) => r.method + ' ' + r.path), ['POST /api/conductor/push', 'POST /api/conductor/merge-parent']);
  assert.deepEqual(routeProblems(routes), []);
});

test('root git lock tracks pushes and pulls independently', () => {
  const d = dashPushRoutes(fakeCtx());
  assert.deepEqual(d.busyOf('root'), { push: false, pulls: 0 });
  d.busySet('root', { push: false, pulls: 2 });
  assert.deepEqual(d.busyOf('root'), { push: false, pulls: 2 });
  d.busySet('root', { push: false, pulls: 0 });
  assert.deepEqual(d.busyOf('root'), { push: false, pulls: 0 });
});
test('push selects only the plan and its own non-ignored validation files', async () => {
  const ctx = fakeCtx(), root = ctx.dir, plansDir = path.join(root, '.plans'), doneDir = path.join(plansDir, 'done'), validDir = path.join(plansDir, '.validations');
  for (const dir of [plansDir, doneDir, validDir]) mkdirSync(dir, { recursive: true });
  for (const [dir, name] of [[plansDir, 'demo.md'], [doneDir, 'demo-long.md'], [validDir, 'demo-round.md'], [validDir, 'demo-long-round.md'], [validDir, 'demo-ignored.md']]) writeFileSync(path.join(dir, name), 'text');
  const seen = [];
  ctx.projByName = () => ({ name: 'demo', group: 'sample', hasPipeline: true, root, plansDir, doneDir, validDir });
  ctx.gitIn = async (_root, args) => { seen.push(args); if (args[0] === 'check-ignore') return { ok: args.at(-1).endsWith('ignored.md') }; if (args[0] === 'rev-parse') return { ok: true, out: args[1] === '--abbrev-ref' ? 'main' : 'sha' }; if (args[0] === 'hash-object') return { ok: true, out: 'blob' }; if (args[0] === 'diff') return { ok: true, out: '' }; if (args[0] === 'ls-files') return { ok: true, out: '' }; return { ok: true, out: '' }; };
  ctx.gitRaw = async () => ({ ok: true, out: '> **Master plan.**\n' });
  const result = await dashPushRoutes(ctx).conductorPush({ project: 'demo', slugs: ['demo'] });
  assert.equal(result.body.ok, true);
  const hashed = seen.filter((a) => a[0] === 'hash-object').map((a) => a.at(-1));
  assert.deepEqual(hashed, ['.plans/demo.md', '.plans/.validations/demo-round.md']);
});
test('push refuses a plan whose Sprint and Base lines do not agree (sprintBaseHold), with no commit and no push', async () => {
  const ctx = fakeCtx(), root = ctx.dir, plansDir = path.join(root, '.plans'), doneDir = path.join(plansDir, 'done'), validDir = path.join(plansDir, '.validations');
  for (const dir of [plansDir, doneDir, validDir]) mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(plansDir, 'demo.md'), 'text');
  const seen = [], asked = [];
  ctx.projByName = () => ({ name: 'demo', group: 'acme', hasPipeline: true, root, plansDir, doneDir, validDir });
  ctx.gitIn = async (_root, args) => {
    seen.push(args[0]);
    if (args[0] === 'check-ignore') return { ok: false };
    if (args[0] === 'rev-parse') return { ok: true, out: args[1] === '--abbrev-ref' ? 'main' : 'sha' };
    if (args[0] === 'hash-object') return { ok: true, out: 'blob' };
    return { ok: true, out: '' };
  };
  ctx.gitRaw = async () => ({ ok: true, out: '# Plan\n\n- **Sprint**: demo\n- **Base**: main\n' });
  const why = 'the plan is in the long sprint demo: its Base line must be sprint/demo';
  ctx.conductorNow = () => ({ ownsConductors: () => true, hasRoundLog: () => true, sprintBaseHold: (g, text) => { asked.push([g, text]); return why; } });
  const result = await dashPushRoutes(ctx).conductorPush({ project: 'demo', slugs: ['demo'] });
  assert.deepEqual(result, { code: 409, body: { error: why + ': demo' } });
  assert.deepEqual(asked, [['acme', '# Plan\n\n- **Sprint**: demo\n- **Base**: main\n']]);
  assert.ok(!seen.includes('commit') && !seen.includes('push'), JSON.stringify(seen));
});
test('push waits for a running fetch of the same root: its fetch, its git push and its second fetch never overlap it', async () => {
  const ctx = fakeCtx(), root = ctx.dir, plansDir = path.join(root, '.plans'), doneDir = path.join(plansDir, 'done'), validDir = path.join(plansDir, '.validations');
  for (const dir of [plansDir, doneDir, validDir]) mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(plansDir, 'demo.md'), 'text');
  ctx.projByName = () => ({ name: 'demo', group: 'sample', hasPipeline: true, root, plansDir, doneDir, validDir });
  ctx.gitRaw = async () => ({ ok: true, out: '# Plan\n' });
  // a start of a plan holds the line of this root; `free()` ends its fetch
  let busy = false, free = () => {};
  const block = () => { fetchLine(root, () => new Promise((r) => { busy = true; free = () => { busy = false; r(); }; })); };
  const turn = () => new Promise((r) => setImmediate(r));
  const wrote = [];
  let committed = false;
  ctx.gitIn = async (_root, args) => {
    const [cmd, a1] = args;
    if (cmd === 'fetch' || cmd === 'push') {
      assert.equal(busy, false, 'git ' + cmd + ' runs during the other fetch');
      wrote.push(cmd);
      if (cmd === 'push') { block(); return { ok: false, err: 'Could not resolve host' }; }   // the second fetch must wait too
      return { ok: true, out: '' };
    }
    if (cmd === 'check-ignore' || cmd === 'cat-file') return { ok: false };
    if (cmd === 'commit') { committed = true; block(); return { ok: true, out: '' }; }
    if (cmd === 'hash-object') return { ok: true, out: 'blob' };
    if (cmd === 'diff') return a1 === '--quiet' ? { ok: false } : { ok: true, out: a1 === '--name-only' ? '.plans/demo.md' : '' };
    if (cmd === 'rev-parse') {
      if (a1 === '--abbrev-ref') return { ok: true, out: 'main' };
      if (a1.startsWith('HEAD:')) return { ok: true, out: 'blob' };
      return { ok: true, out: committed && a1 === 'HEAD' ? 'new' : 'old' };
    }
    return { ok: true, out: '' };
  };
  block();
  let result = null;
  const done = dashPushRoutes(ctx).conductorPush({ project: 'demo', slugs: ['demo'] }).then((r) => { result = r; });
  for (const want of [[], ['fetch'], ['fetch', 'push']]) {
    for (let i = 0; i < 50 && !(busy && wrote.length === want.length); i++) await turn();
    for (let i = 0; i < 5; i++) await turn();
    assert.equal(busy, true);
    assert.deepEqual(wrote, want, 'dash push waits');
    assert.equal(result, null, 'dash push does not refuse');
    free();
  }
  await done;
  assert.deepEqual(wrote, ['fetch', 'push', 'fetch']);
  assert.match(result.body.output, /^not pushed: no connection\. The commit new stays on local main\./);
});
test('dashPushRoutes gives pushCause for the sprint branch step: fixed texts, never the git output', () => {
  const { pushCause } = dashPushRoutes(fakeCtx());
  const cases = [
    ['! [remote rejected] sprint/demo (secret-token-0000)', 'the remote refused it'],
    ['remote: pre-receive hook declined secret-token-0000', 'the remote refused it'],
    ['! [rejected] (non-fast-forward) secret-token-0000', 'origin/sprint/demo moved'],
    ['fatal: Authentication failed for secret-token-0000', 'authentication failed'],
    ['fatal: Could not resolve host: secret-token-0000', 'no connection'],
    ['something else secret-token-0000', 'git push failed'],
  ];
  for (const [out, want] of cases) {
    const got = pushCause(out, 'sprint/demo');
    assert.equal(got, want, out);
    assert.ok(!got.includes('secret'), got);
  }
});
