// The shared fake context of the branch suite tests (branch-suite.test.mjs, branch-suite-merge-back.test.mjs,
// branch-suite-spill.test.mjs): a fake
// server context over a temporary folder, fake git answers and a fake child runner. Not a test file: npm test does not
// run it alone.
import { test, after } from 'node:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { branchSuite } from './branch-suite.mjs';
import { suiteTreeName } from './branch-suite-core.mjs';

/** One test with a 30 s timeout: a wait that never ends fails its test, not the whole run. */
export const it = (name, fn) => test(name, { timeout: 30000 }, fn);
/** The temporary folders of the tests; an `after()` hook removes them. */
export const DIRS = [];
after(() => { for (const d of DIRS) rmSync(d, { recursive: true, force: true }); });

export const T0 = Date.UTC(2026, 11, 13, 10, 0, 0);
export const MIN = 60000;
export const A = 'a'.repeat(40), B = 'b'.repeat(40), C = 'c'.repeat(40), D = 'd'.repeat(40);
export const GREEN_OUT = 'ℹ tests 3\nℹ pass 3\nℹ fail 0\nℹ skipped 0\n';
export const FILES = ['test/a.test.mjs', 'test/b.test.mjs', 'test/helper.mjs', 'src/x.mjs', 'package.json'];
export const BOOT = { stack: { commands: { test: 'node --test', testScoped: 'node --test <file>' } } };
export const ok = (out = '') => ({ ok: true, code: 0, out, err: '' });
export const bad = () => ({ ok: false, code: 1, out: '', err: 'fail' });
/** Waits (at most 5 s) until `fn()` is true. */
export const until = async (fn) => { const end = Date.now() + 5000; while (!fn()) { if (Date.now() > end) throw new Error('until: timed out'); await new Promise((r) => setTimeout(r, 5)); } };
/** Gives `{ p, open }`: a promise and the function that resolves it. */
export const gate = () => { let open; const p = new Promise((r) => { open = r; }); return { p, open }; };
/** Gives the text of `f`, or '' when it cannot be read. */
export const readOrEmpty = (f) => { try { return readFileSync(f, 'utf8'); } catch { return ''; } };

/**
 * A fake context: the pipeline project acme-web (group acme, base main) with the long sprint lang-demo (active).
 * `tips` is the branch map of origin (ls-remote); `git(kind, args, at)` overrides a git answer; `answer(call)` is the
 * fake runner's answer `{ code, timedOut, text }` (a promise is awaited). A made worktree gets `boot` as its
 * .claude/bootstrap.json and a check-slot.mjs unless `slot` is false. `addEvents(proj, list)` replaces the fake that
 * records each event list in `calls.events` as `{ proj: <name>, list }`. `workers` is the list of the fake worker book
 * of `workersNow()` (`book.workers()`), or a function that gives it (it can throw); a test changes it with `t.o.workers`.
 * `testWorkers` names the projects that get `testWorkers: true`. The fake git answers `submodule status` with
 * `t.o.subs` (default `''`), for example `' 3f2a… libs/ui (v1)\n'`.
 */
export const setup = ({ tips = { main: A, 'sprint/lang-demo': B }, git = () => null, answer = null, env = {}, lock = true,
  longs = [{ name: 'lang-demo', branch: 'sprint/lang-demo', active: true }], sprints = [], boot = BOOT, slot = true,
  projects = ['acme-web'], addEvents = null, workers = [], testWorkers = new Set() } = {}) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'branch-suite-'));
  DIRS.push(dir);
  const calls = { git: [], run: [], notes: [], loads: 0, busy: [], lockSeen: [], firstGit: undefined, events: [] };
  const busy = new Map();
  const alive = new Set();
  let clock = T0, lockNow = lock;
  const o = { tips: { ...tips }, boot, slot, answer, failRead: false, blobs: { 'package.json': 'p1', 'pnpm-lock.yaml': 'l1' }, subs: '', workers };
  const fill = (wt) => {
    mkdirSync(path.join(wt, '.git'), { recursive: true });
    mkdirSync(path.join(wt, '.claude', 'scripts'), { recursive: true });
    if (o.boot) writeFileSync(path.join(wt, '.claude', 'bootstrap.json'), JSON.stringify(o.boot));
    if (o.slot) writeFileSync(path.join(wt, '.claude', 'scripts', 'check-slot.mjs'), '// fake\n');
    writeFileSync(path.join(wt, 'package.json'), '{}');
  };
  const stateFile = (p = 'acme-web') => path.join(dir, 'central', 'suite', p + '.json');
  const state = (p) => { try { return JSON.parse(readFileSync(stateFile(p), 'utf8')); } catch { return null; } };
  const gitCall = (kind) => async (at, args, ms) => {
    if (calls.firstGit === undefined && args[0] !== 'ls-remote') calls.firstGit = state();
    calls.git.push({ kind, at, args, ms });
    const r = await git(kind, args, at);
    if (r) return r;
    if (args[0] === 'ls-remote') {
      if (o.failRead) return bad();
      const want = args.slice(2).map((x) => x.replace('refs/heads/', ''));
      return ok(want.filter((b) => o.tips[b]).map((b) => o.tips[b] + '\trefs/heads/' + b).join('\n') + '\n');
    }
    if (args[0] === 'worktree' && args[1] === 'add') { fill(args[3]); return ok(); }
    if (args[0] === 'rev-parse' && args.includes('--git-common-dir')) return ok(path.join(dir, 'common') + '\n');
    if (args[0] === 'symbolic-ref') return bad();
    if (args[0] === 'rev-parse' && args[1] === '--git-path') return ok('idx.lock\n');
    if (args[0] === 'rev-parse' && String(args[1]).startsWith('HEAD:')) return ok((o.blobs[args[1].slice(5)] || 'x') + '\n');
    if (args[0] === 'ls-files') return ok(FILES.join('\n') + '\n');
    if (args[0] === 'submodule' && args[1] === 'status') return ok(o.subs);
    return ok();
  };
  const ctx = {
    ENV: { CHECK_SLOT_DIR: path.join(dir, 'pool'), ...env }, CENTRAL: path.join(dir, 'central'),
    loadJson: (f, fb) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return fb; } },
    holdsLock: () => lockNow,
    fence: () => {},
    tilde: (p) => p,
    worktreeOf: (p, slug) => path.join(dir, 'wt', p.name, slug),
    pidAlive: (pid) => alive.has(pid),
    pipelineBase: () => 'main',
    allProjects: () => projects.map((name) => ({ name, group: 'acme', hasPipeline: true, root: path.join(dir, 'repos', name),
      ...(testWorkers.has(name) ? { testWorkers: true } : {}) })),
    workersNow: () => ({ workers: () => (typeof o.workers === 'function' ? o.workers() : o.workers) }),
    longSprints: () => longs,
    sprintsLoad: () => { calls.loads++; return sprints; },
    notifyMac: (proj, parts) => calls.notes.push({ proj: proj.name, ...parts }),
    addEvents: addEvents || ((proj, list) => calls.events.push({ proj: proj.name, list })),
    dashPushNow: () => ({ busyOf: (r) => busy.get(r) || { push: false, pulls: 0 }, busySet: (r, v) => { calls.busy.push(v.push); busy.set(r, v); } }),
    gitIn: gitCall('gitIn'),
    gitRaw: gitCall('gitRaw'),
  };
  const wtOf = (b, p = 'acme-web') => path.join(dir, 'wt', p, suiteTreeName(b));
  let pid = 5000;
  const run = async (cmd, args, cwd, out, ms, onSpawn) => {
    const c = { cmd, args, cwd, out, ms, kind: args[1] || args[0] };
    calls.run.push(c);
    onSpawn(++pid);
    calls.lockSeen.push(existsSync(cwd + '.suite-lock'));
    const def = c.kind === 'full' ? { code: 0, text: GREEN_OUT } : { code: 0, text: '' };
    const a = (o.answer && await o.answer(c)) || def;
    if (a.text) { mkdirSync(path.dirname(out), { recursive: true }); writeFileSync(out, readOrEmpty(out) + a.text); }
    return { code: a.code ?? 0, timedOut: !!a.timedOut };
  };
  const s = branchSuite(ctx, { run, now: () => clock });
  const proj = () => ctx.allProjects()[0];
  const writeState = (st, p = 'acme-web') => { mkdirSync(path.dirname(stateFile(p)), { recursive: true }); writeFileSync(stateFile(p), JSON.stringify(st)); };
  const tick = async () => { await s.suiteTick(ctx.allProjects(), new Map()); await s.idle(); };
  const fulls = () => calls.run.filter((c) => c.kind === 'full');
  return { dir, ctx, calls, s, o, state, writeState, wtOf, fill, alive, busy, proj, tick, fulls, stateFile,
    setNow: (t) => { clock = t; }, setLock: (v) => { lockNow = v; } };
};
/** A runner answer of a red full run: one failure line per file of `files`. */
export const red = (files) => ({ code: 1, text: files.map((f) => '  test at ' + f + '\n').join('') + 'ℹ tests 3\nℹ pass 2\nℹ fail 1\nℹ skipped 0\n' });
/** A runner answer: the full run gives `full`, each one-file run gives `one(file)`. */
export const by = (full, one = () => ({ code: 0 })) => (c) => (c.kind === 'full' ? full : c.kind === 'one' ? one(c.args[2]) : null);
/** Gives the saved `main` entry of acme-web. */
export const main = (t) => t.state().branches.main;
