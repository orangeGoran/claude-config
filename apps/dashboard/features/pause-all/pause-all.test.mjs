// Tests of ⏸ Pause all and ▶ Resume all, with the real launch line and the real Stop action over a temporary folder.
// The "session" of a run is a sleep whose command line holds the run's mark; the launcher only logs its arguments.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchRoutes, LAUNCH_NEEDS } from '../launch/routes.mjs';
import { PAUSED_REASON } from '../launch/pause-store.mjs';
import { stopRunRoutes } from '../stop-run/routes.mjs';
import { liveRuns, pauseAllRoutes, PAUSE_ALL_NEEDS } from './routes.mjs';
import { paintPauseAll } from './page.js';
import { contextProblems } from '../../core/router.mjs';
import { RM_RETRY } from '../../test/teardown.mjs';

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const until = async (fn, what) => {
  const end = Date.now() + 15000;
  while (Date.now() < end) { if (await fn()) return; await new Promise((r) => setTimeout(r, 25)); }
  assert.fail('timeout: ' + what);
};

/** A world with one pipeline project `demo`. `run(slug)` starts a fake live run; `args()` gives the launcher calls. */
const world = (over = {}, opts = {}) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'pause-all-'));
  const root = path.join(dir, 'demo'), autoRunsDir = path.join(root, '.plans', 'auto-runs'), kids = [];
  mkdirSync(autoRunsDir, { recursive: true });
  const launcherScript = path.join(root, 'auto-pipeline.sh');
  writeFileSync(launcherScript, 'echo "$*" >> "' + path.join(dir, 'args.log') + '"\n');
  const proj = { name: 'demo', root, hasPipeline: true, plansDir: path.join(root, '.plans'), autoRunsDir, launcherScript };
  const live = new Set();
  let launch, stop;
  const ctx = {
    ...Object.fromEntries(LAUNCH_NEEDS.map((k) => [k, () => undefined])),
    json: (res, code, obj) => ({ code, obj }), planPost: (f) => f, allProjects: () => [proj], CENTRAL: dir, ENV: process.env,
    loadJson: (f, d = {}) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return d; } },
    writeJsonFile: (f, o) => { mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, JSON.stringify(o)); },
    loadMeta: () => ({}), holdsLock: () => true, takeLock: () => true, fence: () => {}, queueOn: () => true, loadOrder: () => [],
    startReadyNow: () => new Set(), chats: new Map(), worktreeOf: (p, slug) => path.join(dir, 'wt', slug), listPlans: async () => [],
    pipelineLive: async (p, slug) => live.has(slug), pipelineModes: () => [{ id: 'pr', flag: '--to-pr', default: true }],
    pipelineRunInfo: () => ({ mode: 'pr' }), relatedEnv: () => '', enginesEnv: () => ({}), loadRuns: () => ({}),
    localLocks: new Set(), STALE_RUN_MS: 1e6, PENDING_MS: 1e6, GAP_MS: 0, TEST_TICK: false, LOST_LOCK: new Error('lost'),
    usageNow: () => ({ usageClaudeRefresh: async () => {}, usageClaude: () => ({ windows: [] }), usageCodex: () => ({ windows: [] }) }),
    enginesNow: () => ({ load: () => ({}) }), launchNow: () => launch, stopRunNow: () => stop, ...over,
  };
  launch = launchRoutes(ctx);
  stop = (p, slug) => stopRunRoutes(ctx).stopRun(p, slug, { graceMs: 1000 });
  const area = pauseAllRoutes(ctx, { everyMs: 20, ...opts });
  const run = (slug) => {
    mkdirSync(path.join(dir, 'wt', slug), { recursive: true });
    writeFileSync(path.join(autoRunsDir, slug + '.md'), '# Run\n\n- **Mode**: pr (to PR)\n- **Outcome**: running\n\n## Status: IMPLEMENTING\n');
    const c = spawn('bash', ['-c', 'sleep 600; :', '/skill-auto-pipeline ' + slug + '.md'], { detached: true, stdio: 'ignore' });
    kids.push(c);
    return c;
  };
  return {
    dir, proj, ctx, launch, live, run, ...area,
    route: (method) => area.routes.find((r) => r.method === method).handler,
    args: () => { const f = path.join(dir, 'args.log'); return existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n') : []; },
    done: () => { for (const c of kids) { try { process.kill(-c.pid, 'SIGKILL'); } catch {} } rmSync(dir, RM_RETRY); },
  };
};
// slugs with the pid: the process list is the one of the whole computer
const S = (name) => name + '-' + process.pid;
const keys = (w) => w.launch.pause.load().runs.map((r) => r.slug).sort();

test('PAUSE_ALL_NEEDS: every ctx.<name> of the module, and no other', () => {
  const src = readFileSync(new URL('./routes.mjs', import.meta.url), 'utf8');
  const used = new Set([...src.matchAll(/\bctx\.([A-Za-z_]\w*)/g)].map((m) => m[1]));
  assert.deepEqual([...used].sort(), [...PAUSE_ALL_NEEDS].sort());
  const w = world();
  try { assert.deepEqual(contextProblems(w.ctx, PAUSE_ALL_NEEDS, 'pause-all'), []); } finally { w.done(); }
});

test('liveRuns: the mark or a live chain; an old pid file that names another process is no run', () => {
  const w = world();
  try {
    for (const s of ['marked', 'chain', 'stale', 'ended']) writeFileSync(path.join(w.proj.autoRunsDir, s + '.md'), '# Run\n');
    writeFileSync(path.join(w.proj.autoRunsDir, 'chain-chain.pid'), '20\n');
    writeFileSync(path.join(w.proj.autoRunsDir, 'stale-chain.pid'), '30\n');
    const rows = [{ pid: 10, cmd: 'claude -p /skill-auto-pipeline marked.md --report=x' },
      { pid: 20, cmd: 'bash .claude/scripts/auto-pipeline.sh --to-pr chain.md' }, { pid: 30, cmd: 'a text editor' }];
    assert.deepEqual(liveRuns([w.proj], rows).map((r) => r.slug).sort(), ['chain', 'marked']);
    assert.deepEqual(liveRuns([{ ...w.proj, hasPipeline: false }], rows), []);
  } finally { w.done(); }
});

test('Pause all stops each live run, closes the gate, and Resume all resumes them', async () => {
  const w = world(), [a, b] = [S('a'), S('b')];
  try {
    const kids = [w.run(a), w.run(b)];
    const r = await w.route('POST')({ b: { paused: true } });
    assert.equal(r.code, 200);
    assert.deepEqual([r.obj.stopped, r.obj.paused, r.obj.failed], [2, true, []]);
    await until(() => kids.every((k) => !alive(k.pid)), 'the runs end');
    assert.match(readFileSync(path.join(w.proj.autoRunsDir, a + '.md'), 'utf8'), /^## Status: ENDED/m);
    assert.deepEqual(keys(w), [a, b].sort());
    const gate = await w.launch.gateNow([w.proj]);
    assert.deepEqual([gate.open, gate.reason], [false, PAUSED_REASON]);
    await w.launch.queueTick();
    assert.deepEqual(w.args(), [], 'nothing resumes while paused');

    assert.equal((await w.route('POST')({ b: { paused: false } })).obj.resuming, 2);
    await until(async () => { await w.launch.queueTick(); return w.args().length === 2; }, 'both runs resume');
    assert.deepEqual(w.args().sort(), ['--resume ' + a + ' --to-pr', '--resume ' + b + ' --to-pr'].sort());
    assert.deepEqual(keys(w), []);
  } finally { w.done(); }
});

test('one plan resumed by hand during the pause runs, and Resume all does not resume it again', async () => {
  const w = world(), [a, b] = [S('one'), S('two')];
  try {
    w.run(a); w.run(b);
    await w.pauseAll();
    assert.deepEqual(await w.launch.resumeRun(w.proj, a), { ok: true });
    await until(() => w.args().length === 1, 'the picked run starts');
    assert.deepEqual(keys(w), [b]);
    assert.equal(w.launch.pause.reason(), PAUSED_REASON, 'the pause stays on');
    await w.resumeAll();
    await until(async () => { await w.launch.queueTick(); return w.args().length === 2; }, 'the other run resumes');
    assert.deepEqual(w.args(), ['--resume ' + a + ' --to-pr', '--resume ' + b + ' --to-pr']);
  } finally { w.done(); }
});

test('Resume all: a held plan waits, and a run that is live or has no worktree leaves the list', async () => {
  const meta = {}, w = world({ loadMeta: () => meta }), [h, l, g] = [S('held'), S('live'), S('gone')];
  try {
    for (const s of [h, l]) mkdirSync(path.join(w.dir, 'wt', s), { recursive: true });
    for (const s of [h, l, g]) w.launch.pause.add('demo', s);
    meta[h] = { hold: true };
    w.live.add(l);
    await w.launch.queueTick();
    assert.deepEqual([keys(w), w.args()], [[h], []]);
    delete meta[h];
    await w.launch.queueTick();
    await until(() => w.args().length === 1, 'the released plan resumes');
    assert.deepEqual(w.args(), ['--resume ' + h + ' --to-pr']);
  } finally { w.done(); }
});

/**
 * A world with `demo` in the group acme and `other` in the group beta, and the run limit 4 (3 slots and 1 slot).
 * `w.rows[<project>]` are the plan rows, `w.reads` counts the listPlans() calls.
 */
const groupWorld = (over = {}) => {
  let w;
  const rows = { demo: [], other: [] };
  const allProjects = () => [{ ...w.proj, group: 'acme' }, { ...w.proj, name: 'other', group: 'beta' }];
  w = world({ allProjects, listPlans: async (p) => { w.reads += 1; return rows[p.name]; }, ...over });
  Object.assign(w, { rows, reads: 0 });
  writeFileSync(path.join(w.dir, 'launch-gate.json'), JSON.stringify({ maxRuns: 4 }));
  return w;
};
const rowOf = (project, slug, over = {}) => ({ key: project + '/' + slug, slug, archived: false, live: false, worktree: false, run: null, ...over });

test('Resume all: a stopped run of a group at its share waits for a group below its share; one check reads the plans one time', async () => {
  const w = groupWorld(), [a, b, c] = [S('stopped'), S('ready'), S('line')];
  try {
    mkdirSync(path.join(w.dir, 'wt', a), { recursive: true });
    w.launch.pause.add('demo', a);
    w.rows.demo = [1, 2, 3].map((n) => rowOf('demo', 'live' + n, { live: true }));
    w.rows.demo.push(rowOf('demo', a, { worktree: true }), rowOf('demo', c, { launch: { state: 'queued' } }));
    w.rows.other = [rowOf('other', b, { go: { held: null } })];
    writeFileSync(path.join(w.proj.plansDir, c + '.md'), '# Plan\n');
    w.ctx.writeJsonFile(w.launch.itemFile('demo', c), { id: 'c', project: 'demo', slug: c, mode: 'pr', at: new Date().toISOString() });
    await w.launch.queueTick();
    assert.deepEqual([keys(w), w.args()], [[a], []]);
    assert.equal(w.reads, 2, 'one read per project');
    w.rows.other = [];
    await w.launch.queueTick();
    await until(() => w.args().length === 1, 'the stopped run resumes');
    assert.deepEqual([keys(w), w.args()], [[], ['--resume ' + a + ' --to-pr']]);
  } finally { w.done(); }
});

test('Resume all: a stopped run whose plan is in done/ makes its group ready, a held one does not', async () => {
  const meta = {}, w = groupWorld({ loadMeta: () => meta }), a = S('done');
  try {
    w.launch.pause.add('other', a);
    w.rows.other = [rowOf('other', a, { archived: true, worktree: true })];
    assert.deepEqual((await w.launch.gateNow(w.ctx.allProjects())).share.ready.beta, ['other/' + a]);
    meta[a] = { hold: true };
    assert.deepEqual((await w.launch.gateNow(w.ctx.allProjects())).share.ready.beta, []);
  } finally { w.done(); }
});

test('Resume all with the launch line off: the runs of both groups resume at once', async () => {
  const w = groupWorld({ queueOn: () => false }), [a, b] = [S('acme'), S('beta')];
  try {
    w.launch.pause.add('demo', a);
    w.launch.pause.add('other', b);
    w.rows.demo = [1, 2, 3].map((n) => rowOf('demo', 'live' + n, { live: true }));
    await w.resumeAll();
    await until(() => w.args().length === 2, 'both runs resume');
    assert.deepEqual(w.args().sort(), ['--resume ' + a + ' --to-pr', '--resume ' + b + ' --to-pr'].sort());
  } finally { w.done(); }
});

test('Resume all with the launch line off: a plan that a Push, Discard or PR update holds resumes when it is free', async () => {
  const meta = {}, prHeld = new Set();
  const w = world({ queueOn: () => false, loadMeta: () => meta, prUpdateHeld: (p, slug) => prHeld.has(slug) });
  const [a, b] = [S('discard'), S('update')];
  try {
    for (const s of [a, b]) w.launch.pause.add('demo', s);
    w.ctx.localLocks.add('demo/' + a);
    prHeld.add(b);
    await w.resumeAll();
    assert.deepEqual([keys(w), w.args()], [[a, b].sort(), []]);
    prHeld.delete(b);
    await until(() => w.args().length === 1, 'the plan of the PR update resumes');
    assert.deepEqual([keys(w), w.args()], [[a], ['--resume ' + b + ' --to-pr']]);
    // the owner holds the plan before the Discard ends: it waits for Release
    meta[a] = { hold: true };
    w.ctx.localLocks.delete('demo/' + a);
    await new Promise((r) => setTimeout(r, 200));
    assert.deepEqual([keys(w), w.args().length], [[a], 1]);
    delete meta[a];
    await until(() => w.args().length === 2, 'the released plan resumes');
    assert.deepEqual([keys(w), w.args()[1]], [[], '--resume ' + a + ' --to-pr']);
  } finally { w.done(); }
});

test('Resume all with the launch line off: a new Pause all ends the wait for a held plan', async () => {
  const w = world({ queueOn: () => false }), a = S('again');
  try {
    w.launch.pause.add('demo', a);
    w.ctx.localLocks.add('demo/' + a);
    await w.resumeAll();
    w.launch.pause.set(true);
    w.ctx.localLocks.delete('demo/' + a);
    await new Promise((r) => setTimeout(r, 200));
    assert.deepEqual([keys(w), w.args()], [[a], []]);
    // the wait is over: the end of the new pause does not start it again
    w.launch.pause.set(false);
    await new Promise((r) => setTimeout(r, 200));
    assert.deepEqual([keys(w), w.args()], [[a], []]);
  } finally { w.done(); }
});

test('Resume all with the launch line off: a held plan that left the list is not resumed when it is free', async () => {
  const w = world({ queueOn: () => false }), a = S('left');
  try {
    w.launch.pause.add('demo', a);
    w.ctx.localLocks.add('demo/' + a);
    await w.resumeAll();
    w.launch.pause.forget('demo', a);
    w.ctx.localLocks.delete('demo/' + a);
    await new Promise((r) => setTimeout(r, 200));
    assert.deepEqual([keys(w), w.args()], [[], []]);
  } finally { w.done(); }
});

test('Resume all with the launch line off: the wait for a held plan ends after its time limit', async () => {
  const w = world({ queueOn: () => false }, { maxMs: 100 }), a = S('limit');
  try {
    w.launch.pause.add('demo', a);
    w.ctx.localLocks.add('demo/' + a);
    await w.resumeAll();
    await new Promise((r) => setTimeout(r, 400));
    w.ctx.localLocks.delete('demo/' + a);
    await new Promise((r) => setTimeout(r, 200));
    assert.deepEqual([keys(w), w.args()], [[a], []]);
  } finally { w.done(); }
});

test('a run whose launcher sets up during Pause all is stopped when its session started', async () => {
  const w = world(), a = S('starting'), key = 'demo/' + a;
  try {
    w.launch.launches.set(key, { state: 'starting', at: Date.now() });
    const r = await w.pauseAll();
    assert.deepEqual([r.stopped, r.starting], [0, 1]);
    const kid = w.run(a);
    w.launch.launches.delete(key);
    await until(() => !alive(kid.pid), 'the late run ends');
    await until(() => keys(w).length === 1, 'the late run is in the list');
  } finally { w.done(); }
});

test('POST /api/pause-all needs a boolean; an unreadable process list says so and keeps the pause', async () => {
  const w = world({}, { ps: async () => null });
  try {
    assert.equal((await w.route('POST')({ b: {} })).code, 400);
    assert.equal(w.launch.pause.load().paused, false);
    const r = await w.route('POST')({ b: { paused: true } });
    assert.deepEqual([r.code, r.obj.ok, r.obj.paused], [500, false, true]);
  } finally { w.done(); }
});

test('the header button: Pause all, then Resume all with the count', () => {
  const cls = new Set();
  const btn = { hidden: true, title: '', innerHTML: '', classList: { toggle: (c, on) => { on ? cls.add(c) : cls.delete(c); } } };
  paintPauseAll(btn, { paused: false, runs: [] });
  assert.ok(!btn.hidden && !cls.has('warn'));
  assert.match(btn.innerHTML, /Pause all$/);
  paintPauseAll(btn, { paused: true, runs: [{ project: 'demo', slug: 'a' }, { project: 'demo', slug: 'b' }] });
  assert.ok(cls.has('warn'));
  assert.match(btn.innerHTML, /Resume all \(2\)$/);
  assert.match(btn.title, /demo\/a\ndemo\/b/);
});
