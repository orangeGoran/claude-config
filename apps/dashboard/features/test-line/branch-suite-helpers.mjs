// The shared fake context of the branch suite tests (branch-suite.test.mjs, branch-suite-culprit.test.mjs,
// branch-suite-merge-back.test.mjs): a fake server context over a temporary folder, fake git and gh answers, and a fake
// child runner. All data is made up. Not a test file: npm test does not run it alone.
import { test, after } from 'node:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { repoOf } from '../../core/groups.mjs';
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
export const ISSUES_URL = 'https://github.com/example/acme-web/issues/';
export const ok = (out = '') => ({ ok: true, code: 0, out, err: '' });
export const bad = () => ({ ok: false, code: 1, out: '', err: 'fail' });
/** Waits (at most 5 s) until `fn()` is true. */
export const until = async (fn) => { const end = Date.now() + 5000; while (!fn()) { if (Date.now() > end) throw new Error('until: timed out'); await new Promise((r) => setTimeout(r, 5)); } };
/** Gives `{ p, open }`: a promise and the function that resolves it. */
export const gate = () => { let open; const p = new Promise((r) => { open = r; }); return { p, open }; };
/** Gives the text of `f`, or '' when it cannot be read. */
export const readOrEmpty = (f) => { try { return readFileSync(f, 'utf8'); } catch { return ''; } };
/** The rule of ghProblem() in routes/gh-lists.mjs. */
export const ghProblem = (out) => /ENOENT/.test(out) ? 'gh is not installed'
  : /auth login|not logged/i.test(out) ? 'gh is not logged in' : out.split('\n')[0].slice(0, 160);
/** The default fake gh answer: an empty label create, issue #52 for an issue create, an empty list for the rest. */
const ghDefault = (args) => {
  if (args[0] === 'label') return { ok: true, out: '' };
  if (args[0] === 'issue') return { ok: true, out: 'https://github.com/example/acme-web/issues/52\n' };
  if (args[0] === 'api' && /\/issues$/.test(args[1])) return { ok: true, out: '[]' };
  return { ok: true, out: '' };
};

/**
 * A fake context: the pipeline project acme-web (group acme, base main, issues on example/acme-web) with the long
 * sprint lang-demo (active). `tips` is the branch map of origin (ls-remote); `git(kind, args, at)` overrides a git
 * answer; `answer(call)` is the fake runner's answer `{ code, timedOut, text }` (a promise is awaited; `call.head` is
 * the checked-out commit, `call.culprit` is true for a run of the culprit search). A made worktree gets `boot` as its
 * .claude/bootstrap.json, the files of FILES and a check-slot.mjs unless `slot` is false.
 * The fake addEvents records each event in `calls.events` as `{ proj: <name>, ...event }`; `addEvents(proj, list)`
 * replaces it.
 * Culprit and ticket options: `history` (the `{ sha, subject }` list after the green tip, for `rev-list --first-parent`,
 * `rev-parse <sha>^1` and `log -1 --format=%s`), `missing` (sha → a test file that the worktree misses at that commit),
 * `gh(args)` (a gh answer; null gives the default), `eventsThrow` (addEvents throws), `lockAfter` (the Nth state write
 * and each later one lose the watcher lock), `group` (the project's group; null for none) and `issuesUrl`.
 */
export const setup = ({ tips = { main: A, 'sprint/lang-demo': B }, git = () => null, answer = null, env = {}, lock = true,
  longs = [{ name: 'lang-demo', branch: 'sprint/lang-demo', active: true }], sprints = [], boot = BOOT, slot = true,
  projects = ['acme-web'], history = null, missing = {}, gh = null, eventsThrow = false, lockAfter = 0, group = 'acme',
  issuesUrl = ISSUES_URL, addEvents = null } = {}) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'branch-suite-'));
  DIRS.push(dir);
  const calls = { git: [], run: [], notes: [], loads: 0, busy: [], lockSeen: [], firstGit: undefined, gh: [], events: [], order: [], writes: 0 };
  const busy = new Map();
  const alive = new Set();
  let clock = T0, lockNow = lock;
  const o = { tips: { ...tips }, boot, slot, answer, failRead: false, blobs: { 'package.json': 'p1', 'pnpm-lock.yaml': 'l1' },
    history, missing, gh, eventsThrow, head: null, green: null };
  const fill = (wt) => {
    mkdirSync(path.join(wt, '.git'), { recursive: true });
    mkdirSync(path.join(wt, '.claude', 'scripts'), { recursive: true });
    if (o.boot) writeFileSync(path.join(wt, '.claude', 'bootstrap.json'), JSON.stringify(o.boot));
    if (o.slot) writeFileSync(path.join(wt, '.claude', 'scripts', 'check-slot.mjs'), '// fake\n');
    writeFileSync(path.join(wt, 'package.json'), '{}');
    for (const f of FILES.filter((x) => x !== 'package.json')) {
      mkdirSync(path.dirname(path.join(wt, f)), { recursive: true });
      writeFileSync(path.join(wt, f), '// fake\n');
    }
  };
  /** The checkout of `sha` in `wt`: the files of that commit (a `missing` file is deleted). */
  const checkedOut = (wt, sha) => {
    o.head = sha;
    for (const f of FILES.filter((x) => x.startsWith('test/'))) {
      const p = path.join(wt, f);
      if (o.missing[sha] === f) rmSync(p, { force: true });
      else if (existsSync(path.dirname(p))) writeFileSync(p, '// fake\n');
    }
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
    if (args[0] === 'worktree' && args[1] === 'add') { fill(args[3]); checkedOut(args[3], args.at(-1)); return ok(); }
    if (args[0] === 'checkout') { checkedOut(at, args.at(-1)); return ok(); }
    if (o.history && args[0] === 'rev-list' && args.includes('--first-parent')) {
      o.green = String(args.at(-1)).split('..')[0];
      return ok(o.history.map((h) => h.sha).join('\n') + '\n');
    }
    if (o.history && args[0] === 'rev-parse' && /\^1$/.test(String(args[1]))) return ok((o.green || '') + '\n');
    if (args[0] === 'log' && args.includes('--format=%s')) {
      const h = (o.history || []).find((x) => x.sha === args.at(-1));
      return ok((h ? h.subject : 'fix: no number') + '\n');
    }
    if (args[0] === 'rev-parse' && args.includes('--git-common-dir')) return ok(path.join(dir, 'common') + '\n');
    if (args[0] === 'symbolic-ref') return bad();
    if (args[0] === 'rev-parse' && args[1] === '--git-path') return ok('idx.lock\n');
    if (args[0] === 'rev-parse' && String(args[1]).startsWith('HEAD:')) return ok((o.blobs[args[1].slice(5)] || 'x') + '\n');
    if (args[0] === 'ls-files') return ok(FILES.join('\n') + '\n');
    return ok();
  };
  const ctx = {
    ENV: { CHECK_SLOT_DIR: path.join(dir, 'pool'), ...env }, CENTRAL: path.join(dir, 'central'),
    loadJson: (f, fb) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return fb; } },
    holdsLock: () => lockNow,
    // each state write calls fence(); with lockAfter, the Nth write and each later one find the lock lost
    fence: () => {
      calls.writes++;
      if (lockAfter && calls.writes >= lockAfter) { lockNow = false; throw new Error('the watcher lock is lost'); }
    },
    tilde: (p) => p,
    worktreeOf: (p, slug) => path.join(dir, 'wt', p.name, slug),
    pidAlive: (pid) => alive.has(pid),
    pipelineBase: () => 'main',
    allProjects: () => projects.map((name) => ({ name, group, hasPipeline: true, root: path.join(dir, 'repos', name), issuesUrl })),
    longSprints: () => longs,
    sprintsLoad: () => { calls.loads++; return sprints; },
    notifyMac: (proj, parts) => { calls.order.push('note'); calls.notes.push({ proj: proj.name, ...parts }); },
    dashPushNow: () => ({ busyOf: (r) => busy.get(r) || { push: false, pulls: 0 }, busySet: (r, v) => { calls.busy.push(v.push); busy.set(r, v); } }),
    gitIn: gitCall('gitIn'),
    gitRaw: gitCall('gitRaw'),
    gh: async (proj, args) => {
      calls.order.push('gh ' + args[0] + (args[0] === 'api' ? '' : ' ' + args[1]));
      calls.gh.push({ proj: proj.name, args });
      return (o.gh && await o.gh(args)) || ghDefault(args);
    },
    ghProblem,
    addEvents: addEvents || ((proj, list) => {
      calls.order.push('event');
      calls.events.push(...list.map((e) => ({ proj: proj.name, ...e })));
      if (o.eventsThrow) throw new Error('events.jsonl is not writable');
    }),
    repoOf,
  };
  const wtOf = (b, p = 'acme-web') => path.join(dir, 'wt', p, suiteTreeName(b));
  let pid = 5000;
  const run = async (cmd, args, cwd, out, ms, onSpawn) => {
    const c = { cmd, args, cwd, out, ms, kind: args[1] || args[0], head: o.head, culprit: /-flaky-culprit-\d+\.out$/.test(out) };
    calls.run.push(c);
    if (c.culprit) calls.order.push('culprit');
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
/** A runner answer: the full run gives `full`, each one-file run gives `one(file, call)`. */
export const by = (full, one = () => ({ code: 0 })) => (c) => (c.kind === 'full' ? full : c.kind === 'one' ? one(c.args[2], c) : null);
/** Gives the saved `main` entry of acme-web. */
export const main = (t) => t.state().branches.main;
