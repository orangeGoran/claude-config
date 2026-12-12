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

const SRC = readFileSync(new URL('./routes.mjs', import.meta.url), 'utf8');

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
  const calls = { json: [], text: [], saveRuns: [] };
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

test('routes/launch.mjs imports only Node built-ins and repo files (AGENTS.md: no npm dependencies)', () => {
  const from = [...SRC.matchAll(/^import .* from '([^']+)';$/gm)].map((m) => m[1]);
  assert.ok(from.length > 0);
  assert.deepEqual(from.filter((s) => !s.startsWith('node:') && !s.startsWith('../')), []);
});

test('LAUNCH_NEEDS: every ctx.<name> of the module, and no other; a missing key is named', () => {
  const used = new Set([...SRC.matchAll(/\bctx\.([A-Za-z_]\w*)/g)].map((m) => m[1]));
  assert.deepEqual([...used].filter((n) => !LAUNCH_NEEDS.includes(n)), []);
  assert.deepEqual(LAUNCH_NEEDS.filter((n) => !used.has(n)), []);
  const ctx = fakeCtx();
  try {
    assert.deepEqual(contextProblems(ctx, LAUNCH_NEEDS, 'launch'), []);
    const { listPlans, ...rest } = ctx;
    assert.deepEqual(contextProblems(rest, LAUNCH_NEEDS, 'launch'), ['launch needs listPlans']);
  } finally { ctx.done(); }
});

test('routes: exactly the twelve rows, with no duplicate', () => {
  const ctx = fakeCtx();
  try {
    const { routes } = launchRoutes(ctx);
    assert.deepEqual(routes.map((r) => r.method + ' ' + r.path).sort(), [
      '* /api/lanes', '* /api/lanes-all', '* /api/log', '* /api/report', 'GET /api/launch-gate',
      'POST /api/cleanup', 'POST /api/clear-run', 'POST /api/launch', 'POST /api/launch-gate', 'POST /api/launch-generic',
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
    assert.deepEqual(last(ctx), { code: 200, obj: { ok: true, maxRuns: 7 } });
    assert.deepEqual(JSON.parse(readFileSync(path.join(ctx.dir, 'launch-gate.json'), 'utf8')), { maxRuns: 7 });
    await rowOf(l, 'GET', '/api/launch-gate').handler({ res: {} });
    assert.deepEqual(last(ctx), { code: 200, obj: { on: false, maxRuns: 7, minFreePct: 20, gapMs: 30000, gate: null, gateAt: null, checking: false, items: [] } });
  } finally { ctx.done(); }
});

// ---------- GET /api/launch-gate: the bound, the shared check and the slow log ----------

const GATE_ENV = ['DASH_LOAD_FILE', 'DASH_GATE_ANSWER_MS', 'DASH_GATE_SLOW_MS'];
const GATE_KEYS = ['cores', 'load', 'memFree', 'open', 'reason', 'running'];
const tick = () => new Promise((r) => setImmediate(r));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Runs `fn({ ctx, l, get, held, logs })` with the queue on, one project `demo`, a calm load file and the env values of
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
    const load = path.join(ctx.dir, 'load.json');
    writeFileSync(load, JSON.stringify({ load: 0.1, cores: 8, memFree: 80 }));
    process.env.DASH_LOAD_FILE = load;
    for (const k of ['DASH_GATE_ANSWER_MS', 'DASH_GATE_SLOW_MS']) {
      if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k];
    }
    const l = launchRoutes(ctx);
    const row = rowOf(l, 'GET', '/api/launch-gate');
    /** Runs the GET handler and gives its answer `{ code, obj }`. */
    const get = async () => {
      const before = ctx.calls.json.length;
      await row.handler({ res: {} });
      return ctx.calls.json[before];
    };
    return await fn({ ctx, l, get, held, logs });
  } finally {
    // a held check ends here, with the calm load file and the log capture of this case still set
    held.release();
    await tick();
    console.log = log;
    for (const k of GATE_ENV) { if (old[k] === undefined) delete process.env[k]; else process.env[k] = old[k]; }
    ctx.done();
  }
}

test('GET /api/launch-gate: a fast check answers checking false, the gate of this check and its time', async () => {
  await withGate({}, async ({ get }) => {
    const r = await get();
    assert.equal(r.code, 200);
    assert.equal(r.obj.checking, false);
    assert.equal(r.obj.gate.running, 0);
    assert.equal(r.obj.gate.open, true);
    assert.equal(typeof r.obj.gateAt, 'number');
    assert.deepEqual(Object.keys(r.obj.gate).sort(), GATE_KEYS);
  });
});

test('GET /api/launch-gate: a check that does not end in DASH_GATE_ANSWER_MS answers checking true with no gate yet', async () => {
  await withGate({ DASH_GATE_ANSWER_MS: '50' }, async ({ get, held }) => {
    held.on = true;
    const t0 = Date.now();
    const r = await get();
    assert.ok(Date.now() - t0 < 1000, 'answered in ' + (Date.now() - t0) + ' ms');
    assert.equal(r.code, 200);
    assert.equal(r.obj.checking, true);
    assert.equal(r.obj.gate, null);
    assert.equal(r.obj.gateAt, null);
  });
});

test('GET /api/launch-gate: after the bound the answer shows the last finished check, with only the six gate keys', async () => {
  await withGate({ DASH_GATE_ANSWER_MS: '50' }, async ({ get, held, l }) => {
    const first = await get();
    assert.equal(first.obj.checking, false);
    const at = l.lastGate().at;
    assert.equal(first.obj.gateAt, at);
    held.on = true;
    const r = await get();
    assert.equal(r.obj.checking, true);
    assert.equal(r.obj.gateAt, at);
    assert.deepEqual(Object.keys(r.obj.gate).sort(), GATE_KEYS);
    assert.equal(r.obj.gate.running, 0);
  });
});

test('GET /api/launch-gate: GET requests during one check share it; a finished check is never reused', async () => {
  await withGate({ DASH_GATE_ANSWER_MS: '5000' }, async ({ get, held }) => {
    held.on = true;
    const a = get(), b = get();
    await tick();
    assert.equal(held.calls, 1, 'two GET requests start one listing');
    held.release();
    const [ra, rb] = await Promise.all([a, b]);
    assert.equal(ra.obj.checking, false);
    assert.equal(rb.obj.checking, false);
    assert.equal(ra.obj.gateAt, rb.obj.gateAt);
    await tick();
    held.on = false;
    const rc = await get();
    assert.equal(held.calls, 2, 'a GET after the check ended starts a new listing');
    assert.equal(rc.obj.checking, false);
  });
});

test('GET /api/launch-gate: a shared check that runs 60 s or more is not shared any more; a GET starts a new check', async () => {
  // a frozen clock: the age of the check is exactly `shift`, so the test proves the limit of 60000 ms itself
  const realNow = Date.now, base = realNow();
  let shift = 0;
  Date.now = () => base + shift;
  try {
    await withGate({ DASH_GATE_ANSWER_MS: '30' }, async ({ get, held }) => {
      held.on = true;
      assert.equal((await get()).obj.checking, true);
      shift = 59000;
      assert.equal((await get()).obj.checking, true);
      assert.equal(held.calls, 1, 'a check younger than 60 s is shared');
      shift = 60000;
      assert.equal((await get()).obj.checking, true);
      assert.equal(held.calls, 2, 'a check of 60 s is not shared: a new check starts');
      assert.equal((await get()).obj.checking, true);
      assert.equal(held.calls, 2, 'the new check is shared');
    });
  } finally { Date.now = realNow; }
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

test('GET /api/launch-gate: a check that fails after the bound logs one line, has no unhandled rejection, and the next GET checks again', async () => {
  const unhandled = [];
  const onRej = (e) => unhandled.push(e);
  process.on('unhandledRejection', onRej);
  try {
    await withGate({ DASH_GATE_ANSWER_MS: '30' }, async ({ get, held, logs }) => {
      held.on = true;
      const [ra, rb] = await Promise.all([get(), get()]);
      assert.equal(ra.obj.checking, true);
      assert.equal(rb.obj.checking, true);
      assert.equal(held.calls, 1);
      held.fail(new Error('listing failed'));
      await sleep(50);
      assert.deepEqual(unhandled, []);
      assert.equal(logs.filter((x) => x.startsWith('launch queue:')).length, 1, logs.join('\n'));
      held.on = false;
      const rc = await get();
      assert.equal(rc.code, 200);
      assert.equal(rc.obj.checking, false);
      assert.equal(held.calls, 2);
    });
  } finally { process.off('unhandledRejection', onRej); }
});

test('GET /api/launch-gate: a check that fails inside the bound answers 500 with one log line', async () => {
  await withGate({}, async ({ get, held, logs }) => {
    held.throwNow = true;
    const r = await get();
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

test('GET /api/launch-gate: DASH_GATE_ANSWER_MS empty or not a number uses 3000 ms; "0" answers at once', async () => {
  for (const v of ['', 'abc']) {
    await withGate({ DASH_GATE_ANSWER_MS: v }, async ({ get, held }) => {
      held.on = true;
      setTimeout(() => held.release(), 100);
      const r = await get();
      assert.equal(r.obj.checking, false, JSON.stringify(v));
    });
  }
  // a held check with the variable empty answers after the default 3000 ms, not much sooner or later
  await withGate({ DASH_GATE_ANSWER_MS: '' }, async ({ get, held }) => {
    held.on = true;
    const t0 = Date.now();
    const r = await get();
    const ms = Date.now() - t0;
    assert.equal(r.obj.checking, true);
    assert.ok(ms >= 2900 && ms < 6000, 'answered in ' + ms + ' ms');
  });
  await withGate({ DASH_GATE_ANSWER_MS: '0' }, async ({ get, held }) => {
    held.on = true;
    const r = await get();
    assert.equal(r.obj.checking, true);
  });
});

test('gateNow: DASH_GATE_SLOW_MS=0 logs the slow-check line, machine time before the projects; the default logs none for a fast check', async () => {
  await withGate({ DASH_GATE_SLOW_MS: '0' }, async ({ get, logs }) => {
    await get();
    const lines = logs.filter((x) => x.startsWith('launch gate: slow check'));
    assert.equal(lines.length, 1, logs.join('\n'));
    assert.match(lines[0], /^launch gate: slow check \d+ ms \(machine \d+ ms; slowest: demo plans \d+ ms live \d+ ms\)$/);
    assert.ok(lines[0].indexOf('machine') < lines[0].indexOf('demo'));
  });
  await withGate({}, async ({ get, logs }) => {
    await get();
    assert.deepEqual(logs.filter((x) => x.startsWith('launch gate: slow check')), []);
  });
});

test('gateNow: the slow-check line names only the 3 slowest projects, slowest first', async () => {
  await withGate({ DASH_GATE_SLOW_MS: '0' }, async ({ ctx, get, logs }) => {
    const wait = { fast: 0, mid: 40, slow: 120, slower: 200 };
    ctx.allProjects = () => Object.keys(wait).map((name) => projIn(ctx, { name }));
    ctx.listPlans = (p) => sleep(wait[p.name]).then(() => []);
    const r = await get();
    assert.equal(r.code, 200);
    const lines = logs.filter((x) => x.startsWith('launch gate: slow check'));
    assert.equal(lines.length, 1, logs.join('\n'));
    const names = [...lines[0].matchAll(/(\w+) plans \d+ ms/g)].map((m) => m[1]);
    assert.deepEqual(names, ['slower', 'slow', 'mid'], lines[0]);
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
