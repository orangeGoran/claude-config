// Unit tests of apps/dashboard/features/launch/routes.mjs, the route module of the launch line and the run actions.
// A fake server context over a temporary folder: the real CTX lives in server.mjs, which listens when it is imported.
// No case starts a run: `holdsLock` and `takeLock` give false unless a case says other, so a queue check starts nothing.
//
//   node --test apps/dashboard/features/launch/routes-launch.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, renameSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchRoutes, LAUNCH_NEEDS } from './routes.mjs';
import { contextProblems, routeProblems } from '../../core/router.mjs';
import { RM_RETRY } from '../../test/teardown.mjs';

const SRC = readFileSync(new URL('./routes.mjs', import.meta.url), 'utf8');
const QUOTA_SRC = readFileSync(new URL('./quota-guard.mjs', import.meta.url), 'utf8');
const HOLDS_SRC = readFileSync(new URL('./line-holds.mjs', import.meta.url), 'utf8');
const GATE_SRC = readFileSync(new URL('./gate.mjs', import.meta.url), 'utf8');
const SHARE_SRC = readFileSync(new URL('./share-store.mjs', import.meta.url), 'utf8');

/** writeJsonFile() of server.mjs. */
const writeJsonFile = (f, o) => {
  mkdirSync(path.dirname(f), { recursive: true });
  writeFileSync(f + '.tmp', JSON.stringify(o, null, 2) + '\n');
  renameSync(f + '.tmp', f);
};

/**
 * A fake context in a new temporary folder; `over` replaces keys. Each function key that a case must not call throws.
 * `done()` removes the folder.
 */
const fakeCtx = (over = {}) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'routes-launch-'));
  const calls = { json: [], text: [], saveRuns: [], addEvents: [], notifyMac: [] };
  const never = (name) => () => { throw new Error('the test must not call ' + name); };
  const ctx = {
    dir, calls, done: () => rmSync(dir, { recursive: true, force: true }),
    json: (res, code, obj) => { calls.json.push({ code, obj }); return obj; },
    text: (res, t) => { calls.text.push(t); return t; },
    planPost: (fn) => fn,
    safeName: (s) => typeof s === 'string' && /^[\w.-]+$/.test(s) && !s.startsWith('.'),
    allProjects: () => [],
    loadJson: (f, fallback = {}) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return fallback; } },
    tilde: (p) => p.replace(dir, '~'),
    CENTRAL: dir,
    ENV: process.env,
    loadMeta: () => ({}),
    holdsLock: () => false,
    takeLock: () => false,
    fence: () => {},
    STALE_RUN_MS: 30 * 60 * 1000,
    PENDING_MS: 10 * 60 * 1000,
    GAP_MS: 30000,
    TEST_TICK: false,
    LOST_LOCK: new Error('lost the watcher lock'),
    PR_UPDATE_BUSY: { ok: false, output: 'A PR update is running in this plan. Try again in a minute.' },
    chats: new Map(),
    parkedWorking: () => false,
    prUpdateHeld: () => false,
    localLocks: new Set(),
    queueOn: () => false,
    loadOrder: () => [],
    startReadyNow: () => new Set(),
    writeJsonFile,
    invalidateState: () => {},
    loadRuns: () => ({ 'demo-a': { pid: 1 }, 'demo-b': { pid: 2 } }),
    saveRuns: (proj, r) => { calls.saveRuns.push(r); },
    runExitFile: (proj, slug) => path.join(dir, slug + '.exit'),
    runReportFile: (proj, slug) => path.join(dir, slug + '.report.md'),
    worktreeOf: (proj, slug) => path.join(dir, 'worktrees', slug),
    pipelineLive: never('pipelineLive'),
    listPlans: never('listPlans'),
    chatEnd: never('chatEnd'),
    relatedEnv: never('relatedEnv'),
    enginesEnv: never('enginesEnv'),
    pipelineModes: never('pipelineModes'),
    pipelineRunInfo: never('pipelineRunInfo'),
    genericRunInfo: never('genericRunInfo'),
    loadSummaries: never('loadSummaries'),
    saveSummaries: never('saveSummaries'),
    logHistory: never('logHistory'),
    usageNow: () => ({ usageClaudeRefresh: async () => {}, usageClaude: () => ({ windows: [], apiAt: null }), usageCodex: () => ({ windows: [] }) }),
    enginesNow: () => ({ load: () => ({ implement: 'claude', test: 'claude', 'code-review': 'claude', 'test-review': 'claude' }) }),
    addEvents: (proj, list) => { calls.addEvents.push({ proj, list }); },
    notifyMac: (proj, parts, query, opts) => { calls.notifyMac.push({ proj, parts, query, opts }); },
    // no hold of the line: no question, no sprint reason, no merge wait, and no remote named origin
    GATE_FRESH_MS: 60000,
    poQuestions: () => [],
    pipelineBase: () => 'main',
    gitRaw: async (root, args) => (args[0] === 'remote' ? { ok: true, code: 0, out: '' } : { ok: false, code: 128, out: '' }),
    conductorNow: () => ({ sprintHold: () => null, sprintPaused: () => false }),
    sprintsNow: () => ({ mergeCheck: async () => null }),
    ...over,
  };
  return ctx;
};
const projIn = (ctx, over = {}) => ({
  name: 'demo', root: path.join(ctx.dir, 'demo'), hasPipeline: true, hasLanes: false,
  plansDir: path.join(ctx.dir, 'demo', '.plans'), autoRunsDir: path.join(ctx.dir, 'demo', '.plans', 'auto-runs'),
  logsDir: path.join(ctx.dir, 'logs'), ...over,
});
const rowOf = (l, method, p) => l.routes.find((r) => r.method === method && r.path === p);
const last = (ctx) => ctx.calls.json.at(-1);

test('routes.mjs, gate.mjs and share-store.mjs import only Node built-ins and repo files (AGENTS.md: no npm dependencies)', () => {
  for (const [name, src] of [['routes.mjs', SRC], ['gate.mjs', GATE_SRC], ['share-store.mjs', SHARE_SRC]]) {
    const from = [...src.matchAll(/^import .* from '([^']+)';$/gm)].map((m) => m[1]);
    assert.ok(from.length > 0, name);
    assert.deepEqual(from.filter((s) => !s.startsWith('node:') && !s.startsWith('../') && !s.startsWith('./')), [], name);
  }
});

test('LAUNCH_NEEDS: every ctx.<name> of the module, and no other; a missing key is named', () => {
  const used = new Set([...(SRC + QUOTA_SRC + HOLDS_SRC + GATE_SRC + SHARE_SRC).matchAll(/\bctx\.([A-Za-z_]\w*)/g)].map((m) => m[1]));
  assert.deepEqual([...used].filter((n) => !LAUNCH_NEEDS.includes(n)), []);
  assert.deepEqual(LAUNCH_NEEDS.filter((n) => !used.has(n)), []);
  const ctx = fakeCtx();
  try {
    assert.deepEqual(contextProblems(ctx, LAUNCH_NEEDS, 'launch'), []);
    const { listPlans, ...rest } = ctx;
    assert.deepEqual(contextProblems(rest, LAUNCH_NEEDS, 'launch'), ['launch needs listPlans']);
  } finally { ctx.done(); }
});

test('routes: exactly the fourteen rows, with no duplicate', () => {
  const ctx = fakeCtx();
  try {
    const { routes } = launchRoutes(ctx);
    assert.deepEqual(routes.map((r) => r.method + ' ' + r.path).sort(), [
      '* /api/lanes', '* /api/lanes-all', '* /api/log', '* /api/report', 'GET /api/launch-gate',
      'GET /api/group-shares', 'POST /api/group-shares', 'POST /api/cleanup', 'POST /api/clear-run', 'POST /api/launch', 'POST /api/launch-gate', 'POST /api/launch-generic',
      'POST /api/resume', 'POST /api/unqueue'].sort());
    assert.deepEqual(routeProblems(routes), []);
  } finally { ctx.done(); }
});

test('POST and GET /api/launch-gate: the cap 1 to 50 is saved, and the GET answer has the fields of today', async () => {
  const ctx = fakeCtx();
  try {
    const l = launchRoutes(ctx);
    const post = rowOf(l, 'POST', '/api/launch-gate');
    for (const n of [0, 51, 1.5]) {
      await post.handler({ res: {}, b: { maxRuns: n } });
      assert.deepEqual(last(ctx), { code: 400, obj: { error: 'maxRuns must be 1 to 50' } }, String(n));
    }
    await post.handler({ res: {}, b: { maxRuns: 7 } });
    assert.deepEqual(last(ctx), { code: 200, obj: { ok: true, maxRuns: 7, quotaPct: 90 } });
    assert.deepEqual(JSON.parse(readFileSync(path.join(ctx.dir, 'launch-gate.json'), 'utf8')), { maxRuns: 7, quotaPct: 90 });
    await rowOf(l, 'GET', '/api/launch-gate').handler({ res: {}, url: new URL('http://127.0.0.1/api/launch-gate') });
    assert.deepEqual(last(ctx), { code: 200, obj: { on: false, maxRuns: 7, quotaPct: 90, gapMs: 30000, items: [] } });
    await rowOf(l, 'GET', '/api/launch-gate').handler({ res: {}, url: new URL('http://127.0.0.1/api/launch-gate?check=1') });
    assert.deepEqual(last(ctx), { code: 200, obj: { on: false, maxRuns: 7, quotaPct: 90, gapMs: 30000, gate: null, items: [] } });
  } finally { ctx.done(); }
});

test('POST /api/launch-gate: quotaPct 50 to 100 is saved with maxRuns kept; a bad key saves nothing', async () => {
  const ctx = fakeCtx();
  try {
    const l = launchRoutes(ctx);
    const post = rowOf(l, 'POST', '/api/launch-gate');
    const gateFile = path.join(ctx.dir, 'launch-gate.json');
    await post.handler({ res: {}, b: { maxRuns: 7 } });
    await post.handler({ res: {}, b: { quotaPct: 85 } });
    assert.deepEqual(last(ctx), { code: 200, obj: { ok: true, maxRuns: 7, quotaPct: 85 } });
    assert.deepEqual(JSON.parse(readFileSync(gateFile, 'utf8')), { maxRuns: 7, quotaPct: 85 });
    for (const n of [49, 101, 90.5, null]) {
      await post.handler({ res: {}, b: { quotaPct: n } });
      assert.deepEqual(last(ctx), { code: 400, obj: { error: 'quotaPct must be 50 to 100' } }, String(n));
    }
    await post.handler({ res: {}, b: { maxRuns: 3, quotaPct: 49 } });
    assert.deepEqual(last(ctx), { code: 400, obj: { error: 'quotaPct must be 50 to 100' } });
    assert.deepEqual(JSON.parse(readFileSync(gateFile, 'utf8')), { maxRuns: 7, quotaPct: 85 }, 'one bad key saves nothing');
    await post.handler({ res: {}, b: {} });
    assert.deepEqual(last(ctx), { code: 400, obj: { error: 'maxRuns must be 1 to 50' } });
    assert.equal(l.loadQuotaPct(), 85);
  } finally { ctx.done(); }
});

test('gateNow: a weekly reading at the limit closes the gate with the quota reason, before the other checks', async () => {
  const now = Date.now();
  const resetsAt = now + 3 * 24 * 3600 * 1000;
  let refreshed = 0;
  const ctx = fakeCtx({
    GAP_MS: 0,
    usageNow: () => ({
      usageClaudeRefresh: async () => { refreshed++; },
      usageClaude: () => ({ windows: [{ name: 'seven_day', pct: 94, resetsAt, at: now }], apiAt: now }),
      usageCodex: () => ({ windows: [] }),
    }),
  });
  try {
    const l = launchRoutes(ctx);
    const g = await l.gateNow([]);
    assert.equal(refreshed, 1, 'the gate reads the usage again first');
    assert.equal(g.open, false);
    assert.match(g.reason, /^weekly quota 94% - no new runs; switch subscription or wait until /);
    assert.equal(g.quota.window, 'seven_day');
    assert.equal(l.lastGate().quota.window, 'seven_day');
    assert.equal(l.quotaHoldNow().pct, 94);
  } finally { ctx.done(); }
});

test('codexHoldNow(reading): a given Codex reading is used, with no second read of the session files', () => {
  const now = Date.now();
  let reads = 0;
  const ctx = fakeCtx({
    usageNow: () => ({ usageClaudeRefresh: async () => {}, usageClaude: () => ({ windows: [], apiAt: null }),
      usageCodex: () => { reads++; return { windows: [] }; } }),
    enginesNow: () => ({ load: () => ({ implement: 'codex', test: 'claude', 'code-review': 'claude', 'test-review': 'claude' }) }),
  });
  try {
    const l = launchRoutes(ctx);
    const reading = { windows: [{ name: 'seven_day', pct: 93, resetsAt: now + 3600000, at: now }] };
    assert.equal(l.codexHoldNow(reading).pct, 93);
    assert.equal(reads, 0, 'the given reading, not a new read');
    assert.equal(l.codexHoldNow(), null, 'with no reading it reads the files (here: no window)');
    assert.equal(reads, 1);
  } finally { ctx.done(); }
});

test('quotaWatch: one watcher step reads the Codex session files once, and saves the held Codex window', async () => {
  const now = Date.now();
  let reads = 0;
  const ctx = fakeCtx({
    usageNow: () => ({ usageClaudeRefresh: async () => {}, usageClaude: () => ({ windows: [], apiAt: null }),
      usageCodex: () => { reads++; return { windows: [{ name: 'seven_day', pct: 93, resetsAt: now + 3600000, at: now }] }; } }),
    enginesNow: () => ({ load: () => ({ implement: 'codex', test: 'claude', 'code-review': 'claude', 'test-review': 'claude' }) }),
  });
  try {
    const l = launchRoutes(ctx);
    await l.quotaWatch([]);
    assert.equal(reads, 1, 'the step gives its reading to codexHoldNow');
    assert.equal(JSON.parse(readFileSync(path.join(ctx.dir, 'quota-guard.json'), 'utf8')).codex, 'seven_day');
  } finally { ctx.done(); }
});

test('gateNow: a high CPU load and low memory do not hold; the test hold file closes the gate', async () => {
  const ctx = fakeCtx({ GAP_MS: 0 });
  const before = process.env.DASH_GATE_HOLD_FILE;
  try {
    const holdFile = path.join(ctx.dir, 'gate-hold.json');
    process.env.DASH_GATE_HOLD_FILE = holdFile;
    const l = launchRoutes(ctx);
    const open = await l.gateNow([]);
    assert.deepEqual({ open: open.open, reason: open.reason }, { open: true, reason: null }, 'no hold file: open');
    for (const k of ['load', 'cores', 'budget', 'memFree']) assert.equal(k in open, false, k);
    writeFileSync(holdFile, JSON.stringify({ hold: 'test hold' }));
    const held = await l.gateNow([]);
    assert.deepEqual({ open: held.open, reason: held.reason }, { open: false, reason: 'test hold' });
    assert.equal(l.lastGate().reason, 'test hold');
    writeFileSync(holdFile, JSON.stringify({}));
    assert.equal((await l.gateNow([])).open, true, 'no hold text: open');
  } finally {
    if (before === undefined) delete process.env.DASH_GATE_HOLD_FILE; else process.env.DASH_GATE_HOLD_FILE = before;
    ctx.done();
  }
});

// ---------- GET /api/launch-gate: no gate check by default, ?check=1, and the slow log ----------

const GATE_ENV = ['DASH_GATE_HOLD_FILE', 'DASH_GATE_SLOW_MS'];
const GATE_KEYS = ['open', 'quota', 'reason', 'running'];
const tick = () => new Promise((r) => setImmediate(r));
/**
 * Runs `fn({ ctx, l, get, held, logs })` with the queue on, one project `demo`, no test hold and the env values of
 * `env` (each restored after). `listPlans` gives [] at once, unless `held.on` is true: then it waits until `held.release()`
 * (or `held.fail(err)`). `held.calls` counts the listPlans() calls. `logs` holds the console.log lines of the case.
 */
async function withGate(env, fn) {
  const old = Object.fromEntries(GATE_ENV.map((k) => [k, process.env[k]]));
  const held = { on: false, calls: 0, waiters: [] };
  held.release = () => { for (const w of held.waiters.splice(0)) w.resolve([]); };
  held.fail = (e) => { for (const w of held.waiters.splice(0)) w.reject(e); };
  const ctx = fakeCtx({
    queueOn: () => true,
    listPlans: () => {
      held.calls++;
      if (held.throwNow) throw new Error('listPlans failed now');
      if (!held.on) return Promise.resolve([]);
      return new Promise((resolve, reject) => held.waiters.push({ resolve, reject }));
    },
  });
  ctx.allProjects = () => [projIn(ctx)];
  const logs = [];
  const log = console.log;
  console.log = (...a) => { logs.push(a.join(' ')); };
  try {
    delete process.env.DASH_GATE_HOLD_FILE;
    for (const k of ['DASH_GATE_SLOW_MS']) {
      if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k];
    }
    const l = launchRoutes(ctx);
    const row = rowOf(l, 'GET', '/api/launch-gate');
    /** Runs the GET handler (with `?check=1` when `check` is true) and gives its answer `{ code, obj }`. */
    const get = async (check = false) => {
      const before = ctx.calls.json.length;
      await row.handler({ res: {}, url: new URL('http://127.0.0.1/api/launch-gate' + (check ? '?check=1' : '')) });
      return ctx.calls.json[before];
    };
    return await fn({ ctx, l, get, held, logs });
  } finally {
    // a held check ends here, with no test hold and the log capture of this case still set
    held.release();
    await tick();
    console.log = log;
    for (const k of GATE_ENV) { if (old[k] === undefined) delete process.env[k]; else process.env[k] = old[k]; }
    ctx.done();
  }
}

test('GET /api/launch-gate: with the queue on, the answer has no gate and starts no gate check', async () => {
  await withGate({}, async ({ get, held }) => {
    const r = await get();
    assert.equal(r.code, 200);
    assert.deepEqual(Object.keys(r.obj).sort(), ['gapMs', 'items', 'maxRuns', 'on', 'quotaPct']);
    assert.equal(r.obj.on, true);
    assert.equal(held.calls, 0, 'no project listing');
  });
});

test('GET /api/launch-gate?check=1: a full gate check now, with only the eight gate keys', async () => {
  await withGate({}, async ({ get, held }) => {
    const r = await get(true);
    assert.equal(r.code, 200);
    assert.equal(held.calls, 1);
    assert.equal(r.obj.gate.running, 0);
    assert.equal(r.obj.gate.open, true);
    assert.deepEqual(Object.keys(r.obj.gate).sort(), GATE_KEYS);
  });
});

test('GET /api/launch-gate?check=1: a weekly reading at the limit gives the closed gate with its quota hold', async () => {
  await withGate({}, async ({ ctx, get }) => {
    const now = Date.now();
    ctx.usageNow = () => ({
      usageClaudeRefresh: async () => {},
      usageClaude: () => ({ windows: [{ name: 'seven_day', pct: 94, resetsAt: now + 3 * 24 * 3600 * 1000, at: now }], apiAt: now }),
      usageCodex: () => ({ windows: [] }),
    });
    const r = await get(true);
    assert.equal(r.code, 200);
    assert.equal(r.obj.gate.open, false);
    assert.match(r.obj.gate.reason, /^weekly quota 94% - no new runs/);
    assert.equal(r.obj.gate.quota.window, 'seven_day');
    assert.equal(r.obj.gate.quota.pct, 94);
  });
});

test('gateNow: an older check that ends after a newer one does not replace the newer result in lastGate', async () => {
  await withGate({}, async ({ ctx, l }) => {
    const waits = [];
    ctx.listPlans = () => new Promise((resolve) => waits.push(resolve));
    const projects = ctx.allProjects();
    const gateFile = path.join(ctx.dir, 'launch-gate.json');
    const older = l.gateNow(projects);
    const newer = l.gateNow(projects);
    await tick();
    assert.equal(waits.length, 2);
    writeJsonFile(gateFile, { maxRuns: 4 });
    waits[1]([]);
    assert.equal((await newer).maxRuns, 4);
    writeJsonFile(gateFile, { maxRuns: 9 });
    waits[0]([]);
    assert.equal((await older).maxRuns, 9, 'the older check gives its own result to its caller');
    assert.equal(l.lastGate().maxRuns, 4, 'lastGate keeps the result of the newer check');
    // a check that starts after both writes lastGate again
    ctx.listPlans = () => Promise.resolve([]);
    await l.gateNow(projects);
    assert.equal(l.lastGate().maxRuns, 9);
  });
});

test('GET /api/launch-gate?check=1: a check that fails answers 500 with one log line', async () => {
  await withGate({}, async ({ get, held, logs }) => {
    held.throwNow = true;
    const r = await get(true);
    assert.deepEqual(r, { code: 500, obj: { error: 'launch queue error' } });
    assert.equal(logs.filter((x) => x.startsWith('launch queue:')).length, 1, logs.join('\n'));
  });
});

test('GET /api/launch-gate: a failure outside the check (a bad launch-queue folder) answers 500 with one log line', async () => {
  await withGate({}, async ({ ctx, get, logs }) => {
    writeFileSync(path.join(ctx.dir, 'launch-queue'), 'not a folder');
    const r = await get();
    assert.deepEqual(r, { code: 500, obj: { error: 'launch queue error' } });
    assert.equal(logs.filter((x) => x.startsWith('launch queue:')).length, 1, logs.join('\n'));
  });
});

test('gateNow: DASH_GATE_SLOW_MS=0 logs the slow-check line, usage time before the projects; the default logs none for a fast check', async () => {
  await withGate({ DASH_GATE_SLOW_MS: '0' }, async ({ get, logs }) => {
    await get(true);
    const lines = logs.filter((x) => x.startsWith('launch gate: slow check'));
    assert.equal(lines.length, 1, logs.join('\n'));
    assert.match(lines[0], /^launch gate: slow check \d+ ms \(usage \d+ ms; slowest: demo plans \d+ ms live \d+ ms\)$/);
    assert.ok(lines[0].indexOf('usage') < lines[0].indexOf('demo'));
  });
  await withGate({}, async ({ get, logs }) => {
    await get(true);
    assert.deepEqual(logs.filter((x) => x.startsWith('launch gate: slow check')), []);
  });
});

test('gateNow: the slow-check line names only the 3 slowest projects, slowest first', async (t) => {
  // a made-up clock: each listPlans() moves it by the time of its project, so a busy machine cannot change the order
  // (real sleeps of 120 and 200 ms measured 223 and 205 ms under load)
  let clock = 0;
  t.mock.method(performance, 'now', () => clock);
  await withGate({ DASH_GATE_SLOW_MS: '0' }, async ({ ctx, get, logs }) => {
    const wait = { fast: 0, mid: 40, slow: 120, slower: 200 };
    ctx.allProjects = () => Object.keys(wait).map((name) => projIn(ctx, { name }));
    ctx.listPlans = async (p) => { clock += wait[p.name]; return []; };
    const r = await get(true);
    assert.equal(r.code, 200);
    const lines = logs.filter((x) => x.startsWith('launch gate: slow check'));
    assert.equal(lines.length, 1, logs.join('\n'));
    const names = [...lines[0].matchAll(/(\w+) plans \d+ ms/g)].map((m) => m[1]);
    assert.deepEqual(names, ['slower', 'slow', 'mid'], lines[0]);
    assert.match(lines[0], /slowest: slower plans 200 ms live 0 ms, slow plans 120 ms live 0 ms, mid plans 40 ms live 0 ms\)$/);
  });
});

test('POST /api/launch: two plans go in line in batch order; bad bodies, a non-pipeline project and a PR update answer as today', async () => {
  const ctx = fakeCtx({ queueOn: () => true });
  try {
    const l = launchRoutes(ctx);
    const row = rowOf(l, 'POST', '/api/launch');
    const proj = projIn(ctx);
    await row.handler({ res: {}, proj, b: { items: [{ slug: 'demo-a', mode: 'pr' }, { slug: 'demo-b', mode: 'full' }] } });
    assert.deepEqual(last(ctx), { code: 200, obj: { ok: true } });
    const a = JSON.parse(readFileSync(path.join(ctx.dir, 'launch-queue', 'demo', 'demo-a.json'), 'utf8'));
    const b = JSON.parse(readFileSync(path.join(ctx.dir, 'launch-queue', 'demo', 'demo-b.json'), 'utf8'));
    assert.deepEqual([a.mode, b.mode], ['pr', 'full']);
    assert.ok(Date.parse(a.at) < Date.parse(b.at), 'the batch keeps its order');
    const q = l.readQueue();
    assert.deepEqual(q.map((x) => x.slug), ['demo-a', 'demo-b']);
    assert.equal(l.queuedLaunch(q, 'demo/demo-b').position, 2);
    await row.handler({ res: {}, proj, b: { items: [{ slug: '../x' }] } });
    assert.deepEqual(last(ctx), { code: 400, obj: { error: 'no valid plans' } });
    await row.handler({ res: {}, proj: projIn(ctx, { hasPipeline: false }), b: { items: [{ slug: 'demo-a' }] } });
    assert.deepEqual(last(ctx), { code: 400, obj: { error: 'not a pipeline project' } });
    const held = fakeCtx({ queueOn: () => true, prUpdateHeld: () => true });
    try {
      await rowOf(launchRoutes(held), 'POST', '/api/launch').handler({ res: {}, proj: projIn(held), b: { items: [{ slug: 'demo-a' }] } });
      assert.deepEqual(last(held), { code: 409, obj: held.PR_UPDATE_BUSY });
    } finally { held.done(); }
  } finally { ctx.done(); }
});

test('launchPlans(): the /api/launch answers stay after the move; a direct call gives the same { code, body }', async () => {
  const before = process.env.DASH_GATE_HOLD_FILE;
  // two contexts with the same inputs: one for the route, one for the direct call
  const make = () => {
    const meta = { 'demo-held': { hold: true } };
    const ctx = fakeCtx({ queueOn: () => true, loadMeta: () => meta });
    return { ctx, l: launchRoutes(ctx), proj: projIn(ctx) };
  };
  const a = make(), d = make();
  try {
    // a closed gate: the good plan stays in line
    const holdFile = path.join(a.ctx.dir, 'gate-hold.json');
    writeFileSync(holdFile, JSON.stringify({ hold: 'test hold' }));
    process.env.DASH_GATE_HOLD_FILE = holdFile;
    const row = rowOf(a.l, 'POST', '/api/launch');
    const cases = [
      { items: [{ slug: 'demo-held', mode: 'pr' }], code: 409, body: { ok: false, output: 'The plan demo-held is held: click ▶ Release first.' } },
      { items: [], code: 400, body: { error: 'no valid plans' } },
      { items: [{ slug: 'demo-a', mode: 'pr' }], code: 200, body: { ok: true } },
    ];
    for (const c of cases) {
      await row.handler({ res: {}, proj: a.proj, b: { items: c.items } });
      assert.deepEqual(last(a.ctx), { code: c.code, obj: c.body }, JSON.stringify(c.items));
      const r = await d.l.launchPlans(d.proj, c.items);
      assert.deepEqual(r, { code: c.code, body: c.body }, 'direct: ' + JSON.stringify(c.items));
    }
    assert.deepEqual(a.l.readQueue().map((x) => [x.slug, x.mode]), [['demo-a', 'pr']], 'one item in line (route)');
    assert.deepEqual(d.l.readQueue().map((x) => [x.slug, x.mode]), [['demo-a', 'pr']], 'one item in line (direct)');
  } finally {
    if (before === undefined) delete process.env.DASH_GATE_HOLD_FILE; else process.env.DASH_GATE_HOLD_FILE = before;
    a.ctx.done(); d.ctx.done();
  }
});

/** Waits until `fn()` is true (a local poll: the launcher children are detached). */
const pollUntil = async (fn, what, ms = 10000) => {
  const end = Date.now() + ms;
  while (!fn()) {
    if (Date.now() > end) throw new Error('timed out waiting for ' + what);
    await new Promise((r) => setTimeout(r, 25));
  }
};

test('launchPipeline and POST /api/resume: each plan gets the engine env of its sprint; different envs never share a launcher call', async () => {
  // the fake enginesEnv: codex for a plan of sprint s1, claude otherwise
  const enginesEnv = (proj, planText) => ({ AUTO_PIPELINE_ENGINE_TEST: /^- \*\*Sprint\*\*: s1$/m.test(planText) ? 'codex' : 'claude' });
  // the resume checks for a live run first (resumeRun()): no run is live here
  const ctx = fakeCtx({ chatEnd: () => {}, relatedEnv: () => '', pipelineModes: () => [{ id: 'pr', flag: '--to-pr', default: true }], enginesEnv, pipelineLive: async () => false });
  const proj = projIn(ctx, { launcherScript: path.join(ctx.dir, 'launcher.sh') });
  const log = path.join(ctx.dir, 'launcher.log');
  const l = launchRoutes(ctx);
  const linesNow = () => { try { return readFileSync(log, 'utf8').trim().split('\n').filter(Boolean); } catch { return []; } };
  const settled = async (n) => {
    await pollUntil(() => linesNow().length >= n, n + ' log lines');
    await pollUntil(() => [...l.launches.keys()].every((k) => !k.startsWith('demo/')), 'the launcher children to exit');
    return linesNow();
  };
  try {
    mkdirSync(proj.plansDir, { recursive: true });
    writeFileSync(proj.launcherScript, '#!/bin/bash\necho "$*|$AUTO_PIPELINE_ENGINE_TEST" >> ' + JSON.stringify(log) + '\n', { mode: 0o755 });
    const plan = (slug, sprint) => writeFileSync(path.join(proj.plansDir, slug + '.md'), '# ' + slug + '\n\n' + (sprint ? '- **Sprint**: ' + sprint + '\n' : ''));
    plan('a', 's1'); plan('b', null); plan('c', 's1');
    // one plan of s1 and one with no sprint, same mode → two launcher calls
    l.launchPipeline(proj, [{ slug: 'a', mode: 'pr' }, { slug: 'b', mode: 'pr' }]);
    assert.deepEqual(new Set(await settled(2)), new Set(['--to-pr a.md|codex', '--to-pr b.md|claude']));
    // two plans of s1 → one call
    writeFileSync(log, '');
    l.launchPipeline(proj, [{ slug: 'a', mode: 'pr' }, { slug: 'c', mode: 'pr' }]);
    assert.deepEqual(await settled(1), ['--to-pr a.md c.md|codex']);
    // resume: the worktree copy (in done/) names s1, the main copy no sprint → the worktree wins
    const resume = rowOf(l, 'POST', '/api/resume');
    const wtDone = path.join(ctx.worktreeOf(proj, 'b'), '.plans', 'done');
    mkdirSync(wtDone, { recursive: true });
    writeFileSync(path.join(wtDone, 'b.md'), '# b\n\n- **Sprint**: s1\n');
    writeFileSync(log, '');
    await resume.handler({ res: {}, proj, b: { slug: 'b', mode: 'pr' } });
    assert.deepEqual(last(ctx), { code: 200, obj: { ok: true } });
    assert.deepEqual(await settled(1), ['--resume b --to-pr|codex']);
    // a plan found only in plansDir → the env of that text
    writeFileSync(log, '');
    await resume.handler({ res: {}, proj, b: { slug: 'a', mode: 'pr' } });
    assert.deepEqual(await settled(1), ['--resume a --to-pr|codex']);
    // a plan found only in plansDir/done → the env of that text
    mkdirSync(path.join(proj.plansDir, 'done'), { recursive: true });
    writeFileSync(path.join(proj.plansDir, 'done', 'd.md'), '# d\n\n- **Sprint**: s1\n');
    writeFileSync(log, '');
    await resume.handler({ res: {}, proj, b: { slug: 'd', mode: 'pr' } });
    assert.deepEqual(await settled(1), ['--resume d --to-pr|codex']);
    // a plan found nowhere → the global env
    writeFileSync(log, '');
    await resume.handler({ res: {}, proj, b: { slug: 'gone', mode: 'pr' } });
    assert.deepEqual(await settled(1), ['--resume gone --to-pr|claude']);
  } finally { rmSync(ctx.dir, RM_RETRY); }
});

test('POST /api/launch with force: starts at once past a closed gate, takes the plan out of the line, refuses a held plan', async () => {
  // the weekly quota is at 97 %: the gate is closed, so a plain ▶ Launch only puts the plan in line
  const now = Date.now();
  const usageNow = () => ({ usageClaudeRefresh: async () => {}, usageClaude: () => ({ windows: [{ name: 'seven_day', pct: 97, resetsAt: now + 86400000, at: now }], apiAt: now }), usageCodex: () => ({ windows: [] }) });
  let meta = {};
  const ctx = fakeCtx({ queueOn: () => true, usageNow, loadMeta: () => meta, chatEnd: () => {}, relatedEnv: () => '',
    pipelineModes: () => [{ id: 'pr', flag: '--to-pr', default: true }], enginesEnv: () => ({}) });
  const proj = projIn(ctx, { launcherScript: path.join(ctx.dir, 'launcher.sh') });
  const log = path.join(ctx.dir, 'launcher.log');
  const l = launchRoutes(ctx);
  const row = rowOf(l, 'POST', '/api/launch');
  const lines = () => { try { return readFileSync(log, 'utf8').trim().split('\n').filter(Boolean); } catch { return []; } };
  try {
    mkdirSync(proj.plansDir, { recursive: true });
    writeFileSync(proj.launcherScript, '#!/bin/bash\necho "$*" >> ' + JSON.stringify(log) + '\n', { mode: 0o755 });
    writeFileSync(path.join(proj.plansDir, 'demo-a.md'), '# demo-a\n');
    assert.ok(l.quotaHoldNow(), 'the quota holds the gate');
    await row.handler({ res: {}, proj, b: { items: [{ slug: 'demo-a', mode: 'pr' }] } });
    assert.deepEqual(l.readQueue().map((x) => x.slug), ['demo-a']);
    assert.deepEqual(lines(), [], 'a plain launch does not start the plan');
    // ▶ Start now
    await row.handler({ res: {}, proj, b: { force: true, items: [{ slug: 'demo-a', mode: 'pr' }] } });
    assert.deepEqual(last(ctx), { code: 200, obj: { ok: true } });
    assert.deepEqual(l.readQueue(), [], 'the plan left the line');
    assert.ok(Math.abs(l.loadLast() - Date.now()) < 5000, 'the start counts for the gap');
    await pollUntil(() => lines().length >= 1, 'the launcher line');
    await pollUntil(() => ![...l.launches.keys()].some((k) => k.startsWith('demo/')), 'the launcher to exit');
    assert.deepEqual(lines(), ['--to-pr demo-a.md']);
    // a held plan is refused also with force
    meta = { 'demo-a': { hold: true } };
    await row.handler({ res: {}, proj, b: { force: true, items: [{ slug: 'demo-a', mode: 'pr' }] } });
    assert.equal(last(ctx).code, 409);
    // launchPlans() with force gives the same answer as the route
    const direct = await l.launchPlans(proj, [{ slug: 'demo-a', mode: 'pr' }], { force: true });
    assert.deepEqual(direct, { code: last(ctx).code, body: last(ctx).obj });
    assert.deepEqual(lines(), ['--to-pr demo-a.md'], 'nothing more started');
  } finally { rmSync(ctx.dir, RM_RETRY); }
});

/**
 * Runs `fn(w)` with the queue on, the watcher lock held, no gap, and the plans `slugs` of the project `demo` (group `shop`)
 * with a launcher that logs its arguments. `w.sprint` is the sprint reason and `w.merge(cache)` the merge wait now. With
 * `w.block` true, the next `git remote` waits until `w.release()`; `w.blocked()` tells that it waits.
 */
const withLine = async (slugs, fn) => {
  const w = { sprint: null, merge: () => null, usage: 0, block: false, lock: true };
  let go = null;
  w.blocked = () => !!go;
  w.release = () => { w.block = false; const f = go; go = null; f?.(); };
  const usageNow = () => ({ usageClaudeRefresh: async () => {}, usageCodex: () => ({ windows: [] }),
    usageClaude: () => ({ windows: [{ name: 'seven_day', pct: w.usage, resetsAt: Date.now() + 86400000, at: Date.now() }], apiAt: Date.now() }) });
  const ctx = fakeCtx({ queueOn: () => true, holdsLock: () => w.lock, takeLock: () => w.lock, GAP_MS: 0, usageNow,
    chatEnd: () => {}, relatedEnv: () => '', enginesEnv: () => ({}), pipelineLive: async () => false,
    pipelineModes: () => [{ id: 'pr', flag: '--to-pr', default: true }],
    listPlans: async () => slugs.map((slug) => ({ slug, archived: false, live: false, worktree: false, run: null })),
    gitRaw: async (root, args) => {
      if (args[0] !== 'remote') return { ok: false, code: 128, out: '' };
      if (w.block) await new Promise((r) => { go = r; });
      return { ok: true, code: 0, out: '' };
    },
    conductorNow: () => ({ sprintHold: () => w.sprint, sprintPaused: () => false }),
    sprintsNow: () => ({ mergeCheck: async (proj, slug, text, cache) => w.merge(cache, slug) }) });
  const log = path.join(ctx.dir, 'launcher.log');
  w.proj = projIn(ctx, { group: 'shop', launcherScript: path.join(ctx.dir, 'launcher.sh') });
  ctx.allProjects = () => [w.proj];
  w.ctx = ctx;
  w.l = launchRoutes(ctx);
  w.lines = () => { try { return readFileSync(log, 'utf8').trim().split('\n').filter(Boolean); } catch { return []; } };
  w.launch = (...names) => w.l.launchPlans(w.proj, names.map((slug) => ({ slug, mode: 'pr' })));
  w.item = (slug) => w.l.readQueue().find((q) => q.slug === slug) || null;
  w.idle = () => pollUntil(() => !w.l.busy(), 'the end of the queue check');
  /** Runs one queue check to its end. */
  w.tick = async () => { await w.idle(); await w.l.queueTick(); await w.idle(); };
  try {
    mkdirSync(w.proj.plansDir, { recursive: true });
    writeFileSync(w.proj.launcherScript, '#!/bin/bash\necho "$*" >> ' + JSON.stringify(log) + '\n', { mode: 0o755 });
    for (const s of slugs) writeFileSync(path.join(w.proj.plansDir, s + '.md'), '# ' + s + '\n');
    await fn(w);
  } finally {
    w.release();
    await w.idle();
    await pollUntil(() => ![...w.l.launches.values()].some((x) => x.state === 'starting'), 'the launcher children to exit');
    rmSync(ctx.dir, RM_RETRY);
  }
};
const SPRINT_WHY = "the plan's sprint demo is paused";

test('launchPlans: the queue file keeps the holds of ▶ Launch; a second launch keeps id and at, and takes the new holds (#441)', async () => {
  await withLine(['demo-a'], async (w) => {
    w.lock = false;
    await w.launch('demo-a');
    const first = w.item('demo-a');
    assert.deepEqual(first.holds, { sprint: [], po: [] });
    w.sprint = SPRINT_WHY;
    await w.launch('demo-a');
    const second = w.item('demo-a');
    assert.deepEqual([second.id, second.at], [first.id, first.at]);
    assert.deepEqual(second.holds, { sprint: [SPRINT_WHY], po: [] });
    assert.equal(w.l.queuedLaunch(w.l.readQueue(), 'demo/demo-a').held, null, 'no hold for a plan that was not checked');
  });
});

test('the line: a sprint hold that came after ▶ Launch keeps the plan in line and lets the next one start (#441)', async () => {
  await withLine(['demo-a', 'demo-b'], async (w) => {
    w.lock = false;
    await w.launch('demo-a');
    w.sprint = SPRINT_WHY;
    await w.launch('demo-b');   // launched by hand in the paused sprint: it stays free of the pause
    await w.idle();
    w.lock = true;
    await w.tick();
    await pollUntil(() => w.lines().length === 1, 'the start of demo-b');
    assert.deepEqual(w.lines(), ['--to-pr demo-b.md']);
    assert.equal(w.l.lineHeld(w.item('demo-a')), SPRINT_WHY);
    assert.equal(w.l.queuedLaunch(w.l.readQueue(), 'demo/demo-a').held, SPRINT_WHY);
    w.sprint = null;
    await w.tick();
    await pollUntil(() => w.lines().length === 2, 'the start of demo-a');
    assert.equal(w.item('demo-a'), null);
  });
});

test('the line: a sprint hold of ▶ Launch that ended leaves the queue file, also while the gate is closed (#441)', async () => {
  await withLine(['demo-a'], async (w) => {
    w.usage = 97;
    w.sprint = SPRINT_WHY;
    await w.launch('demo-a');
    await w.tick();
    assert.deepEqual(w.item('demo-a').holds.sprint, [SPRINT_WHY]);
    w.sprint = null;
    await w.tick();
    assert.deepEqual(w.item('demo-a').holds, { sprint: [], po: [] });
    w.sprint = SPRINT_WHY;
    w.usage = 0;
    await w.tick();
    assert.deepEqual(w.lines(), []);
    assert.equal(w.l.lineHeld(w.item('demo-a')), SPRINT_WHY, 'the second pause holds');
  });
});

test('the line: a second ▶ Launch during the check is judged by its new holds (#441)', async () => {
  await withLine(['demo-a'], async (w) => {
    w.lock = false;
    await w.launch('demo-a');
    await w.idle();
    w.sprint = SPRINT_WHY;
    w.lock = true; w.block = true;
    const check = w.l.queueTick();
    await pollUntil(w.blocked, 'the check to wait in git');
    await w.launch('demo-a');
    w.release();
    await check;
    await pollUntil(() => w.lines().length === 1, 'the start');
    await w.idle();
    assert.equal(w.item('demo-a'), null);
  });
});

for (const [name, stop, start] of [
  ['⏸ Pause all', (w) => w.l.pause.set(true), (w) => w.l.pause.set(false)],
  ['a usage hold', (w) => { w.usage = 97; }, (w) => { w.usage = 0; }],
]) test('the line: ' + name + ' that comes while the check waits stops the start (#441)', async () => {
  await withLine(['demo-a'], async (w) => {
    w.block = true;
    await w.launch('demo-a');
    await pollUntil(w.blocked, 'the check to wait in git');
    await stop(w);
    w.release();
    await w.idle();
    assert.equal(w.l.launches.size, 0, 'no start');
    assert.ok(w.item('demo-a'), 'the plan keeps its place');
    assert.equal(w.item('demo-a').startedAt, undefined);
    await start(w);
    await w.tick();
    await pollUntil(() => w.lines().length === 1, 'the start after it ended');
  });
});

test('the line: a sprint that becomes active during the check of the first plan gives the second plan its merge wait (#441)', async () => {
  await withLine(['demo-a', 'demo-b'], async (w) => {
    const MERGE = 'waits for the merge of origin/main into sprint/demo';
    let status = 'proposed';
    // as sprintsOnce(): the sprint status stays in the Map that the caller gives
    w.merge = (cache, slug) => {
      if (!cache.has('sprints')) cache.set('sprints', status);
      const now = cache.get('sprints');
      if (slug === 'demo-a') { status = 'active'; w.sprint = null; }
      return now === 'active' ? MERGE : null;
    };
    w.lock = false;
    w.sprint = "the plan's sprint demo is proposed";
    await w.launch('demo-a', 'demo-b');
    await w.idle();
    w.lock = true;
    await w.tick();
    assert.deepEqual([...w.l.launches.keys()], [], 'none starts');
    assert.equal(w.l.lineHeld(w.item('demo-a')), 'the sprint changed: checked again at the next check');
    assert.equal(w.l.lineHeld(w.item('demo-b')), MERGE);
    await w.tick();
    assert.equal(w.l.lineHeld(w.item('demo-a')), MERGE);
    assert.deepEqual(w.lines(), []);
  });
});

test('POST /api/unqueue: refused while the queue is off; removes a plan in line once', async () => {
  const off = fakeCtx();
  try {
    await rowOf(launchRoutes(off), 'POST', '/api/unqueue').handler({ res: {}, proj: projIn(off), b: { slug: 'demo-a' } });
    assert.deepEqual(last(off), { code: 409, obj: { error: 'the launch queue is off' } });
  } finally { off.done(); }
  const ctx = fakeCtx({ queueOn: () => true });
  try {
    const l = launchRoutes(ctx), proj = projIn(ctx);
    await rowOf(l, 'POST', '/api/launch').handler({ res: {}, proj, b: { items: [{ slug: 'demo-a' }] } });
    const un = rowOf(l, 'POST', '/api/unqueue');
    await un.handler({ res: {}, proj, b: { slug: 'demo-a' } });
    assert.deepEqual(last(ctx), { code: 200, obj: { ok: true, removed: true } });
    assert.equal(existsSync(path.join(ctx.dir, 'launch-queue', 'demo', 'demo-a.json')), false);
    await un.handler({ res: {}, proj, b: { slug: 'demo-a' } });
    assert.deepEqual(last(ctx), { code: 200, obj: { ok: true, removed: false } });
  } finally { ctx.done(); }
});

test('readQueue: a bad queue file is skipped and stays on disk', () => {
  const ctx = fakeCtx();
  try {
    const bad = path.join(ctx.dir, 'launch-queue', 'demo', 'bad.json');
    mkdirSync(path.dirname(bad), { recursive: true });
    writeFileSync(bad, '{');
    assert.deepEqual(launchRoutes(ctx).readQueue(), []);
    assert.equal(existsSync(bad), true);
  } finally { ctx.done(); }
});

test('POST /api/clear-run: a live run is not cleared; a finished one leaves the run records', async () => {
  const live = fakeCtx({ genericRunInfo: () => ({ live: true }) });
  try {
    await rowOf(launchRoutes(live), 'POST', '/api/clear-run').handler({ res: {}, proj: projIn(live), b: { slug: 'demo-a' } });
    assert.deepEqual(last(live), { code: 200, obj: { ok: false, output: 'Run is still live — not clearing.' } });
  } finally { live.done(); }
  const ctx = fakeCtx({ genericRunInfo: () => ({ live: false }) });
  try {
    await rowOf(launchRoutes(ctx), 'POST', '/api/clear-run').handler({ res: {}, proj: projIn(ctx), b: { slug: 'demo-a' } });
    assert.equal(last(ctx).obj.ok, true);
    assert.deepEqual(Object.keys(ctx.calls.saveRuns.at(-1)), ['demo-b']);
  } finally { ctx.done(); }
});

test('GET /api/lanes and /api/lanes-all: a project with no lane checker', async () => {
  const ctx = fakeCtx();
  try {
    const one = projIn(ctx), two = projIn(ctx, { name: 'demo-two', root: path.join(ctx.dir, 'two'), hasLanes: true });
    await rowOf(launchRoutes(ctx), '*', '/api/lanes').handler({ res: {}, getProj: () => one });
    assert.deepEqual(last(ctx), { code: 400, obj: { error: 'no lane analyzer for this project' } });
    const all = fakeCtx({ allProjects: () => [one, two] });
    try {
      await rowOf(launchRoutes(all), '*', '/api/lanes-all').handler({ res: {} });
      const r = last(all);
      assert.equal(r.code, 409);
      assert.deepEqual(r.obj.missing, [{ name: 'demo', root: all.tilde(one.root) }]);
      assert.ok(r.obj.prompt.startsWith('Add a plan lane checker to this repo'));
    } finally { all.done(); }
  } finally { ctx.done(); }
});

test('GET /api/report: a slug with no report gives the text "(no report yet)"', async () => {
  const ctx = fakeCtx();
  try {
    await rowOf(launchRoutes(ctx), '*', '/api/report').handler({ res: {}, slug: 'demo-a', getProj: () => projIn(ctx) });
    assert.deepEqual(ctx.calls.text, ['(no report yet)']);
  } finally { ctx.done(); }
});

test('busy(): a queue check during a check schedules one more, and busy() is false after it ran', async () => {
  const ctx = fakeCtx({ queueOn: () => true, holdsLock: () => true });
  try {
    const l = launchRoutes(ctx);
    const p = l.queueTick();
    l.queueTick();
    await p;
    assert.equal(l.busy(), true);
    const end = Date.now() + 2000;
    while (l.busy() && Date.now() < end) await new Promise((r) => setTimeout(r, 10));
    assert.equal(l.busy(), false);
  } finally { ctx.done(); }
});

test('resumeRun: one lock for ▶ Resume and dash resume; live, starting, PR update and before() stop the launch', async () => {
  let live = false;
  let liveGate = null;   // a promise the live check waits for, so a second call comes while the first awaits
  let held = false;
  const ctx = fakeCtx({
    chatEnd: () => {}, relatedEnv: () => '', enginesEnv: () => ({}),
    pipelineModes: () => [{ id: 'pr', flag: '--to-pr', default: true }],
    pipelineRunInfo: () => ({ mode: 'pr' }),
    pipelineLive: async () => { if (liveGate) await liveGate; return live; },
    prUpdateHeld: () => held,
  });
  const proj = projIn(ctx, { launcherScript: path.join(ctx.dir, 'launcher.sh') });
  const log = path.join(ctx.dir, 'launcher.log');
  const l = launchRoutes(ctx);
  const linesNow = () => { try { return readFileSync(log, 'utf8').trim().split('\n').filter(Boolean); } catch { return []; } };
  const idle = () => pollUntil(() => !l.launches.has('demo/s1'), 'the launcher child to exit');
  try {
    mkdirSync(proj.plansDir, { recursive: true });
    writeFileSync(proj.launcherScript, '#!/bin/bash\necho "$*" >> ' + JSON.stringify(log) + '\n', { mode: 0o755 });
    // a second call while the first awaits pipelineLive → busy resume, and one launch
    let open;
    liveGate = new Promise((r) => { open = r; });
    const first = l.resumeRun(proj, 's1', 'pr');
    assert.deepEqual(await l.resumeRun(proj, 's1', 'pr'), { busy: 'resume' });
    open(); liveGate = null;
    assert.deepEqual(await first, { ok: true });
    await pollUntil(() => linesNow().length >= 1, 'one launcher line');
    await idle();
    assert.deepEqual(linesNow(), ['--resume s1 --to-pr']);
    // the entry of the lock is gone after a call: the next call is not refused as busy
    writeFileSync(log, '');
    // launches says starting → busy resume
    l.launches.set('demo/s1', { state: 'starting', at: Date.now() });
    assert.deepEqual(await l.resumeRun(proj, 's1', 'pr'), { busy: 'resume' });
    l.launches.delete('demo/s1');
    // a live run → busy live, and before() is not called
    live = true;
    let calls = 0;
    assert.deepEqual(await l.resumeRun(proj, 's1', 'pr', () => { calls++; }), { busy: 'live' });
    assert.equal(calls, 0);
    live = false;
    // a PR update holds the plan → busy pr-update
    held = true;
    assert.deepEqual(await l.resumeRun(proj, 's1', 'pr'), { busy: 'pr-update' });
    held = false;
    // a Discard that starts while the live check runs → busy stop, before() is not called, no launch
    const localBusy = 'a Push or Discard is running in this plan: try again when it has finished';
    let go;
    liveGate = new Promise((r) => { go = r; });
    const during = l.resumeRun(proj, 's1', 'pr', () => { calls++; });
    ctx.localLocks.add('demo/s1');
    go(); liveGate = null;
    assert.deepEqual(await during, { busy: 'stop', output: localBusy });
    assert.equal(calls, 0);
    assert.equal(l.launches.has('demo/s1'), false);
    await rowOf(l, 'POST', '/api/resume').handler({ res: {}, proj, b: { slug: 's1', mode: 'pr' } });
    assert.deepEqual(last(ctx), { code: 409, obj: { ok: false, output: localBusy } });
    ctx.localLocks.delete('demo/s1');
    // before() throws → busy write, no launch
    assert.deepEqual(await l.resumeRun(proj, 's1', 'pr', () => { throw new Error('EACCES'); }),
      { busy: 'write', output: 'the plan in the worktree could not be written' });
    // before() returns a stop text → busy stop, no launch
    assert.deepEqual(await l.resumeRun(proj, 's1', 'pr', () => 'the plan\'s chat is working: try again later'),
      { busy: 'stop', output: 'the plan\'s chat is working: try again later' });
    assert.equal(l.launches.has('demo/s1'), false);
    assert.deepEqual(linesNow(), []);
    // a good call: before() runs before the launcher (launches is not starting yet), then one launch
    let startingInBefore = null;
    assert.deepEqual(await l.resumeRun(proj, 's1', 'pr', () => { startingInBefore = l.launches.has('demo/s1'); }), { ok: true });
    assert.equal(startingInBefore, false);
    await pollUntil(() => linesNow().length >= 1, 'one launcher line');
    await idle();
    assert.deepEqual(linesNow(), ['--resume s1 --to-pr']);
    // POST /api/resume answers the busy texts with 409
    live = true;
    await rowOf(l, 'POST', '/api/resume').handler({ res: {}, proj, b: { slug: 's1', mode: 'pr' } });
    assert.deepEqual(last(ctx), { code: 409, obj: { ok: false, output: 'the run is live' } });
    live = false;
    l.launches.set('demo/s1', { state: 'starting', at: Date.now() });
    await rowOf(l, 'POST', '/api/resume').handler({ res: {}, proj, b: { slug: 's1', mode: 'pr' } });
    assert.deepEqual(last(ctx), { code: 409, obj: { ok: false, output: 'a resume of this plan runs now' } });
    l.launches.delete('demo/s1');
    held = true;
    await rowOf(l, 'POST', '/api/resume').handler({ res: {}, proj, b: { slug: 's1', mode: 'pr' } });
    assert.deepEqual(last(ctx), { code: 409, obj: ctx.PR_UPDATE_BUSY });
  } finally { await idle().catch(() => {}); ctx.done(); }
});
