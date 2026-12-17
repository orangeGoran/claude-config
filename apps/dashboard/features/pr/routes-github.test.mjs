// Unit tests of apps/dashboard/features/pr/routes.mjs, the route module of the PR panel, the local changes, the board read
// and the trusted PO logins. A fake server context: the real CTX lives in server.mjs, which listens when it is imported.
// No case runs gh or git: `gh` is a recorder, and `gitRaw` throws.
//
//   node --test apps/dashboard/features/pr/routes-github.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { githubRoutes, GITHUB_NEEDS, taskLines } from './routes.mjs';
import { contextProblems, routeProblems } from '../../core/router.mjs';
import { parseRef } from '../sprints/sprints.mjs';

const SRC = readFileSync(new URL('./routes.mjs', import.meta.url), 'utf8');
/**
 * The pattern of planBase() of features/plans/project-plans.mjs. The fake context uses a copy, because an
 * import of the plans feature would be a new entry of KNOWN_USES (test/features.test.mjs); a test checks
 * that the copy equals the source.
 */
const PLAN_BASE_RE = /^\s*[-*]\s*\*\*Base\*\*:\s*`?([\w./][\w./-]*)`?\s*$/m;

/** The temporary folders of fakeCtx(): removed after the last test. */
const DIRS = [];
after(() => { for (const d of DIRS) rmSync(d, { recursive: true, force: true }); });

/** A fake context in a new temporary folder; `over` replaces keys. Every key that a case must not call throws. */
const fakeCtx = (over = {}) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'routes-github-'));
  DIRS.push(dir);
  const calls = { json: [], gh: [], refresh: [], saved: [] };
  const never = (name) => () => { throw new Error('the test must not call ' + name); };
  const ctx = {
    dir, calls,
    json: (res, code, obj) => { calls.json.push({ code, obj }); return obj; },
    planPost: (fn) => fn,
    safeName: (s) => typeof s === 'string' && /^[\w.-]+$/.test(s) && !s.startsWith('.'),
    allProjects: () => [{ name: 'acme-api', group: 'acme', issuesUrl: 'https://github.com/acme/acme-api/issues/' }],
    tilde: (p) => p,
    ENV: process.env,
    prLists: {},
    groupChatProj: (g) => (g === 'acme' ? { name: 'group:acme', group: 'acme' } : null),
    gh: async (proj, args) => { calls.gh.push(args); return { ok: false, output: 'not in this test' }; },
    ghProblem: (o) => o,
    PR_TTL: 60000,
    refreshPrList: async (proj) => { calls.refresh.push(proj); },
    prsFor: () => ({}),
    issuesUrlFor: () => 'https://github.com/acme/acme-api/issues/',
    buttonMerged: new Map(),
    loadConductor: () => ({ board: null }),
    saveQuestionSettings: (group, s) => { calls.saved.push([group, s]); },
    localLocks: new Set(),
    extWorktree: () => null,
    worktreeOf: (p, s) => path.join(dir, s),
    pipelineBase: () => 'main',
    // planBase() of features/plans/project-plans.mjs, with the checked copy of its pattern
    planBase: (content) => (content.match(PLAN_BASE_RE) || [])[1] ?? null,
    chats: new Map(),
    parkedWorking: () => false,
    prUpdateHeld: () => false,
    listOpenPrs: async () => ({ ok: true, prs: [] }),
    pullRoot: never('pullRoot'),
    sprintsLoad: never('sprintsLoad'),
    gitRaw: never('gitRaw'),
    pipelineLive: never('pipelineLive'),
    historyNow: never('historyNow'),
    chatNow: never('chatNow'),
    PROJECT_CHAT: /^chat-\d{8}-\d{6}$/,
    chatCommitOffer: never('chatCommitOffer'),
    ...over,
  };
  return ctx;
};
const PROJ = { name: 'demo', root: '/nowhere/demo', hasPipeline: true };
const rowOf = (g, method, p) => g.routes.find((r) => r.method === method && r.path === p);

test('the fake planBase pattern equals the pattern of planBase() in features/plans/project-plans.mjs', () => {
  const plans = readFileSync(new URL('../plans/project-plans.mjs', import.meta.url), 'utf8');
  const fn = plans.match(/^const planBase = \(content\) => \{[\s\S]*?^\};/m);
  assert.ok(fn, 'planBase() in project-plans.mjs');
  const src = fn[0].match(/content\.match\(\/(.+)\/(\w*)\)/);
  assert.ok(src, fn[0]);
  assert.equal(src[1], PLAN_BASE_RE.source);
  assert.equal(src[2], PLAN_BASE_RE.flags);
});

test('GITHUB_NEEDS: a full fake context has no problem; a missing key is named', () => {
  assert.deepEqual(contextProblems(fakeCtx(), GITHUB_NEEDS, 'github'), []);
  const { prUpdateHeld, ...rest } = fakeCtx();
  assert.deepEqual(contextProblems(rest, GITHUB_NEEDS, 'github'), ['github needs prUpdateHeld']);
});

test('GITHUB_NEEDS is complete: every ctx.<name> of the module is in the list', () => {
  const used = new Set([...SRC.matchAll(/\bctx\.(\w+)/g)].map((m) => m[1]));
  for (const n of used) assert.ok(GITHUB_NEEDS.includes(n), 'GITHUB_NEEDS misses ' + n);
});

test('routes: exactly the twelve rows, with no duplicate', () => {
  const { routes } = githubRoutes(fakeCtx());
  assert.deepEqual(routes.map((r) => r.method + ' ' + r.path), [
    'GET /api/board', '* /api/pr', '* /api/pr-diff', '* /api/pr-image', '* /api/local', '* /api/local-file', '* /api/pr-file',
    'POST /api/questions/trusted', 'POST /api/pr-refresh', 'POST /api/local-push', 'POST /api/local-discard', 'POST /api/pr-action']);
  assert.deepEqual(routeProblems(routes), []);
});

test('taskLines: a box in a code fence does not count', () => {
  assert.deepEqual(taskLines('- [ ] 1. a\n```\n- [ ] in code\n```\n- [x] 2. b').map((t) => t.line), [0, 4]);
});

test('readBoard: a bad group, a bad column and a group with no board answer before any gh call', async () => {
  const ctx = fakeCtx();
  const g = githubRoutes(ctx);
  assert.deepEqual(await g.readBoard('nope', null), { code: 400, body: { error: 'bad group' } });
  assert.deepEqual(await g.readBoard('acme', 'a\nb'), { code: 400, body: { error: 'bad column' } });
  const r = await g.readBoard('acme', null);
  assert.equal(r.code, 409);
  assert.ok(r.body.error.startsWith('no board for acme'));
  assert.equal(ctx.calls.gh.length, 0);
});

test('readBoard: a column read marks a ticket that a sprint holds, through ctx.sprintsLoad', async () => {
  const fields = { fields: [{ name: 'Status', options: [{ name: 'Ready' }, { name: 'Done' }] }] };
  const items = { items: [{ title: 'Fix', content: { type: 'Issue', repository: 'acme/acme-api', number: 42, title: 'Fix' } }] };
  const ctx = fakeCtx({
    loadConductor: () => ({ board: 'acme/1' }),
    gh: async (proj, args) => ({ ok: true, out: JSON.stringify(args[1] === 'field-list' ? fields : items) }),
    sprintsLoad: (group) => [{ name: 'lang-demo', sprint: { status: 'active', tickets: [parseRef('acme/acme-api#42')] } }],
  });
  const r = await githubRoutes(ctx).readBoard('acme', 'Ready');
  assert.equal(r.code, 200);
  assert.equal(r.body.column, 'Ready');
  const it = r.body.items.find((x) => x.ref === 'acme/acme-api#42');
  assert.deepEqual(it.alsoIn.map((s) => s.name), ['lang-demo']);
});

test('POST /api/questions/trusted: a bad group is 400; a good one saves the logins', async () => {
  const ctx = fakeCtx();
  const row = rowOf(githubRoutes(ctx), 'POST', '/api/questions/trusted');
  await row.handler({ res: {}, b: { group: 'nope', trustedLogins: ['ana-po'] } });
  assert.deepEqual(ctx.calls.json.at(-1), { code: 400, obj: { error: 'bad group' } });
  await row.handler({ res: {}, b: { group: 'acme', trustedLogins: ['ana-po'] } });
  const last = ctx.calls.json.at(-1);
  assert.equal(last.code, 200);
  assert.equal(last.obj.ok, true);
  assert.deepEqual(ctx.calls.saved, [['acme', { trustedLogins: last.obj.trustedLogins }]]);
});

test('prAction: a bad number runs no gh and reads the PR list after; a bad merge method marks nothing', async () => {
  const ctx = fakeCtx();
  const g = githubRoutes(ctx);
  assert.deepEqual(await g.prAction(PROJ, { number: 'x' }), { ok: false, output: 'Bad PR number.' });
  assert.equal(ctx.calls.gh.length, 0);
  assert.deepEqual(ctx.calls.refresh, [PROJ]);
  assert.deepEqual(await g.runPrAction(PROJ, { number: 7, action: 'merge', method: 'force' }), { ok: false, output: 'Unknown merge method.' });
  assert.equal(ctx.buttonMerged.size, 0);
});

test('prAction: a PR list read that started before the action ends first, then the list is read again', async () => {
  let release;
  const loading = new Promise((r) => { release = r; });
  const ctx = fakeCtx({ prLists: { [PROJ.root]: { loading } } });
  const done = githubRoutes(ctx).prAction(PROJ, { number: 'x' });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(ctx.calls.refresh.length, 0, 'no read while the old one runs');
  release();
  await done;
  assert.equal(ctx.calls.refresh.length, 1);
});

test('prImage: an address outside the allow rule is 400 with no gh call', async () => {
  const ctx = fakeCtx();
  assert.deepEqual(await githubRoutes(ctx).prImage(PROJ, '7', 'https://evil.example/x.png'), { code: 400 });
  assert.equal(ctx.calls.gh.length, 0);
});

test('localFile: a file of the worktree, a symlink out of it, a missing file, and no worktree', () => {
  const base = fakeCtx();
  const wt = path.join(base.dir, 'wt'), outside = path.join(base.dir, 'outside.txt');
  mkdirSync(wt);
  writeFileSync(path.join(wt, 'a.txt'), 'hello');
  writeFileSync(outside, 'secret');
  symlinkSync(outside, path.join(wt, 'out.txt'));
  const g = githubRoutes(fakeCtx({ extWorktree: () => ({ pr: { state: 'OPEN', head: 'a'.repeat(40) }, path: wt, branch: 'wt-demo' }) }));
  assert.deepEqual(g.localFile(PROJ, 'wt.demo', 'a.txt'), { ok: true, text: 'hello' });
  assert.deepEqual(g.localFile(PROJ, 'wt.demo', 'out.txt'), { ok: false, output: 'outside the worktree' });
  assert.deepEqual(g.localFile(PROJ, 'wt.demo', 'none.txt'), { ok: false, output: 'not in the worktree' });
  assert.deepEqual(githubRoutes(fakeCtx()).localFile(PROJ, 'demo-plan', 'a.txt'), { ok: false, output: 'This plan has no worktree.' });
});

test('POST /api/local-push: a bad head or sig is 400 with no git call', async () => {
  const ctx = fakeCtx();
  const row = rowOf(githubRoutes(ctx), 'POST', '/api/local-push');
  await row.handler({ res: {}, b: { slug: 'demo-plan', head: 'x', sig: 'y' }, proj: PROJ });
  assert.deepEqual(ctx.calls.json.at(-1), { code: 400, obj: { error: 'bad request' } });
});
