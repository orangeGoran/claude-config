// The branch suites: the dashboard runs the full unit suite of each pipeline project on the tip of each branch that
// plans merge into (the base branch and sprint/<name> of each active or paused long sprint), in a detached suite
// worktree <worktrees>/suite-<branch>-<hash>, through the project's check-slot.mjs full. A failed file runs alone once
// (the flaky check). One result per branch in ~/.claude/pipeline-dashboard/suite/<project>.json; one Mac notification
// when a branch turns red and one when it turns green again. Guide: docs/plans-dashboard.md, "Test line" → "Branch suites".
// The server gives its functions in through the context (features/test-line/routes.mjs, TEST_LINE_NEEDS).
import { spawn } from 'node:child_process';
import { closeSync, createReadStream, existsSync, mkdirSync, openSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { constants as osConstants } from 'node:os';
import path from 'node:path';
import { suiteTreeName, dueBranch, failedFiles, suiteCounts, installKey, noteChange, isMarkLine, mergeBackVerdict, suiteHoldText, CHECK_SLOT, ONE_MS } from './branch-suite-core.mjs';
import { suiteEvent } from './culprit-core.mjs';
import { culpritSearch, suiteTicket } from './culprit.mjs';
import { TEST_FILE_RE } from '../../../../skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs';
import { lineNow, machineCores } from '../../core/test-line.mjs';
import { envMs } from '../../core/env.mjs';
import { redact } from '../../core/watch.mjs';

/** The time of the full run, the wait in the test line included. */
const FULL_MS = 4 * 3600000;
/** The time of an install or a submodule update. */
const SETUP_MS = 20 * 60000;
/** The age below which a saved `setup` phase with no live PID can still have a git child of gitIn(). */
const SETUP_GRACE_MS = 5 * 60000;
/** The time of one tip read (ls-remote); the watcher tick awaits it. */
const TIP_READ_MS = 20000;
/** The longest suite output line that readMarks() keeps; a failure or count line is much shorter. */
const LINE_MAX = 64 * 1024;

/**
 * Gives the environment of the suite children: `env` with GIT_TERMINAL_PROMPT=0 and without NODE_TEST_CONTEXT (a
 * dashboard that runs under node --test must not make the project's node --test report to the outer runner).
 */
export function suiteEnv(env) {
  const { NODE_TEST_CONTEXT: _, ...rest } = env || {};
  return { ...rest, GIT_TERMINAL_PROMPT: '0' };
}

/**
 * Makes the default child runner with the environment `env`. The runner `run(cmd, args, cwd, outFile, timeoutMs,
 * onSpawn)` starts `cmd args` in `cwd` in its own process group, with stdout and stderr appended to `outFile`, and
 * calls `onSpawn(pid)`. On the timeout it sends SIGTERM to the PID (check-slot.mjs drains its own test groups), then
 * after `graceMs` (default 30 s), or when the PID ends first, SIGKILL to the process group, by PID. It gives a promise of `{ code, timedOut }` on
 * the child's `close` (a signal gives 128 + its number; a child that cannot start gives 127) and never rejects.
 * Example: `suiteRunner(env)(process.execPath, ['.claude/scripts/check-slot.mjs', 'full'], '/w/suite-main-1a2b3c4d', '/x/out', 14400000)`.
 */
export function suiteRunner(env, { graceMs = 30000 } = {}) {
  return (cmd, args, cwd, outFile, timeoutMs, onSpawn) => new Promise((resolve) => {
    let done = false, timedOut = false, timer = null, killer = null;
    const end = (code) => {
      if (done) return;
      done = true;
      clearTimeout(timer); clearTimeout(killer);
      resolve({ code, timedOut });
    };
    let fd;
    try { mkdirSync(path.dirname(outFile), { recursive: true }); fd = openSync(outFile, 'a'); } catch { end(127); return; }
    let child;
    try {
      child = spawn(cmd, args, { cwd, env, detached: true, stdio: ['ignore', fd, fd] });
    } catch { try { closeSync(fd); } catch {} end(127); return; }
    try { closeSync(fd); } catch {}
    child.on('error', () => end(127));
    if (!Number.isInteger(child.pid)) return;
    if (onSpawn) { try { onSpawn(child.pid); } catch {} }
    timer = setTimeout(() => {
      timedOut = true;
      try { process.kill(child.pid, 'SIGTERM'); } catch {}
      killer = setTimeout(() => { try { process.kill(-child.pid, 'SIGKILL'); } catch {} }, graceMs);
    }, timeoutMs);
    child.on('close', (code, signal) => {
      // a timed-out leader that ended on SIGTERM can leave children in its group (an install, a submodule update)
      if (timedOut) { try { process.kill(-child.pid, 'SIGKILL'); } catch {} }
      end(Number.isInteger(code) ? code : 128 + (osConstants.signals[signal] || 0));
    });
  });
}

/**
 * Makes the branch suites of one server from the server context `ctx` (the keys of TEST_LINE_NEEDS). `run` is the
 * child runner (suiteRunner() by default; the tests pass a fake), `now` the clock.
 * Gives `{ suiteTick, runNow, view, idle, mergeBackRun, holdText }`:
 * - `suiteTick(projects, cache)`: the watcher step; starts one due branch when no suite is in the test line.
 * - `runNow(project, branch)`: ▶ Run now; gives `{ code, body }` (the codes of POST /api/suite/run).
 * - `view(projects)`: the `branches` list of GET /api/suite.
 * - `idle()`: a promise that resolves when no job runs and none waits.
 * - `mergeBackRun(project, branch, tip, { sprint, peek })`: the suite check of a merge-back (dash merge-back); it
 *   gives the verdict of the saved result of the tip, or starts or queues the run of the tip (synchronous).
 * - `holdText(branch, verdict)`: the hold text of a verdict of mergeBackRun() (suiteHoldText()).
 * Example: base `main` of acme-web moved to e4f5a6b 61 minutes after its last run: the tick runs
 * `node .claude/scripts/check-slot.mjs full` in <worktrees>/suite-main-<hash>, and `suite/acme-web.json` gets
 * `{ branches: { main: { tip: 'e4f5a6b…', result: 'green', … } } }`.
 */
export function branchSuite(ctx, { run = suiteRunner(suiteEnv(ctx.ENV)), now = Date.now } = {}) {
  /**
   * The running job `{ project, branch, sha, why, mergeBack? }`, or null (checked and set with no await between).
   * `mergeBack: { sprint }` marks a job that a merge-back waits for: its end sends one `sprint-suite` event.
   */
  let job = null;
  /** The one waiting request `{ project, branch, sha?, mergeBack? }` (▶ Run now, or a merge-back with its tip), or null. */
  let queued = null;
  /** The promise of the running job and of what it starts after it. */
  let current = null;
  /** The last tip read per project: `{ at, ok, tips, branches }`. */
  const tipCache = new Map();
  /** The write chain of the state file per project. */
  const stateChain = new Map();

  const waitMs = () => envMs('DASH_SUITE_MS', 3600000, 7 * 86400000);
  const lookMs = () => envMs('DASH_SUITE_LOOK_MS', 300000, 86400000);
  /** Tells if the watcher step is off: DASH_BRANCH_SUITE=0, or DASH_TEST_TICK=1 without DASH_BRANCH_SUITE=1. */
  const off = () => ctx.ENV.DASH_BRANCH_SUITE === '0' || (ctx.ENV.DASH_TEST_TICK === '1' && ctx.ENV.DASH_BRANCH_SUITE !== '1');
  const log = (text) => console.log('branch suite: ' + redact(String(text)));
  const errText = (e) => String((e && e.message) || e);

  const suiteDir = () => path.join(ctx.CENTRAL, 'suite');
  /** Gives the path of the suite state of `project`. */
  const stateFile = (project) => path.join(suiteDir(), project + '.json');
  /** Gives the saved state of `project`; a bad or missing file gives `{ v: 1, running: null, branches: {} }`. */
  const loadState = (project) => {
    const s = ctx.loadJson(stateFile(project), null);
    const ok = s && typeof s === 'object' && !Array.isArray(s);
    const branches = ok && s.branches && typeof s.branches === 'object' && !Array.isArray(s.branches) ? s.branches : {};
    const running = ok && s.running && typeof s.running === 'object' ? s.running : null;
    return { v: 1, running, branches };
  };
  /**
   * Chains `fn(state)` on the write chain of `project`: it reads the state file again, applies `fn`, and writes it with
   * a temporary file and a rename, only in the dashboard that holds the watcher lock (fence() right before the write).
   * Gives a promise of true when it wrote.
   */
  const updateState = (project, fn) => {
    const prev = stateChain.get(project) || Promise.resolve();
    const next = prev.then(() => {
      if (!ctx.holdsLock()) return false;
      const s = loadState(project);
      fn(s);
      const f = stateFile(project), tmp = f + '.tmp.' + process.pid;
      mkdirSync(path.dirname(f), { recursive: true });
      ctx.fence();
      writeFileSync(tmp, JSON.stringify(s, null, 2) + '\n');
      renameSync(tmp, f);
      return true;
    }).catch((e) => { log(project + ': state not written (' + errText(e) + ')'); return false; });
    stateChain.set(project, next);
    return next;
  };

  const outOf = (project, branch) => path.join(suiteDir(), project + '-' + suiteTreeName(branch) + '.out');
  const flakyOutOf = (project, branch, n) => path.join(suiteDir(), project + '-' + suiteTreeName(branch) + '-flaky-' + n + '.out');
  /** Empties the output file of the branch and deletes its flaky output files (the output of this run only). */
  const freshOutput = (project, branch) => {
    const out = outOf(project, branch);
    mkdirSync(path.dirname(out), { recursive: true });
    writeFileSync(out, '');
    const prefix = path.basename(out, '.out') + '-flaky-';
    for (const n of readdirSync(suiteDir())) if (n.startsWith(prefix) && n.endsWith('.out')) rmSync(path.join(suiteDir(), n), { force: true });
    return out;
  };
  /**
   * Reads the suite output `f` as a stream and gives only its failure and count lines (isMarkLine), joined; an error
   * gives the lines read before it. A line longer than LINE_MAX is dropped while it streams, so it costs no memory.
   */
  const readMarks = async (f) => {
    const keep = [];
    let carry = '', skip = false;
    const take = (line) => { if (!skip && isMarkLine(line)) keep.push(line); skip = false; };
    try {
      for await (const chunk of createReadStream(f, { encoding: 'utf8' })) {
        const parts = (carry + chunk).split('\n');
        carry = parts.pop();
        for (const line of parts) take(line);
        if (carry.length > LINE_MAX) { carry = ''; skip = true; }
      }
      take(carry);
    } catch {}
    return keep.join('\n');
  };

  const lockOf = (wt) => wt + '.suite-lock';
  /** Writes the PID of a suite child into `<wt>.suite-lock` (temporary file and rename), synchronously. */
  const noteChild = (wt, pid) => {
    const f = lockOf(wt), tmp = f + '.tmp.' + process.pid;
    try {
      mkdirSync(path.dirname(f), { recursive: true });
      writeFileSync(tmp, JSON.stringify({ pid: process.pid, child: pid, at: new Date(now()).toISOString() }));
      renameSync(tmp, f);
    } catch { try { unlinkSync(tmp); } catch {} }
  };
  const dropChild = (wt) => { try { unlinkSync(lockOf(wt)); } catch {} };
  /** Gives the child PID of `<wt>.suite-lock`, or null. */
  const lockChild = (wt) => { try { const j = JSON.parse(readFileSync(lockOf(wt), 'utf8')); return Number.isInteger(j.child) ? j.child : null; } catch { return null; } };

  const projOf = (name) => ctx.allProjects().find((p) => p.name === name && p.hasPipeline) || null;
  const wtOf = (proj, branch) => ctx.worktreeOf(proj, suiteTreeName(branch));
  /** Tells if the saved `running` of `proj` has a live child: its saved PID or the PID of its lock file. */
  const leftoverAlive = (proj, r) => [r.pid, lockChild(wtOf(proj, r.branch))].some((pid) => Number.isInteger(pid) && ctx.pidAlive(pid));
  /**
   * Tells if the saved `running` `r` is in phase `setup` or `culprit` for less than SETUP_GRACE_MS since its last phase
   * change (`phaseAt`, else the job start): a git child of gitIn() (a checkout) has no PID record and can still run.
   */
  const setupFresh = (r) => {
    const at = r.phaseAt ?? r.startedAt;
    const t = typeof at === 'number' ? at : Date.parse(at);
    return (r.phase === 'setup' || r.phase === 'culprit') && Number.isFinite(t) && now() - t < SETUP_GRACE_MS;
  };
  /** Gives the sha of the last green or flaky run of the saved entry `old` (a plan-1 entry has it in `tip`), or null. */
  const greenOf = (old) => old.green ?? ((old.result === 'green' || old.result === 'flaky') ? old.tip ?? null : null);

  /**
   * Gives the run branches of `proj`: its base branch, then sprint/<name> of each long sprint that is active, or paused
   * with no errors. sprintsLoad() runs only when a long sprint is not active.
   */
  const branchesOf = (proj, cache) => {
    const out = [ctx.pipelineBase(proj)];
    if (!proj.group) return out;
    let loaded = null;
    for (const l of ctx.longSprints(proj.group, cache) || []) {
      if (l.active) { out.push(l.branch); continue; }
      if (!loaded) loaded = ctx.sprintsLoad(proj.group) || [];
      const s = loaded.find((x) => x.name === l.name);
      if (s && s.sprint && s.sprint.status === 'paused' && !(s.sprint.errors || []).length) out.push(l.branch);
    }
    return [...new Set(out)];
  };

  /**
   * Reads the tips of the run branches of `proj` on origin with one ls-remote, at most once every DASH_SUITE_LOOK_MS
   * unless `force`. Gives `{ ok, at, tips: { <branch>: sha }, branches }`; a failed read gives `ok: false` with the
   * last good tips (for display only), and the next call reads again.
   */
  const tipsOf = async (proj, force, cache) => {
    const c = tipCache.get(proj.name);
    if (!force && c && c.ok && now() - c.at < lookMs()) return c;
    const branches = branchesOf(proj, cache);
    const r = await ctx.gitRaw(proj.root, ['ls-remote', 'origin', ...branches.map((b) => 'refs/heads/' + b)], TIP_READ_MS);
    if (!r || !r.ok) {
      const v = { ok: false, at: now(), tips: c ? c.tips : {}, branches: c ? c.branches : branches };
      tipCache.set(proj.name, v);
      return v;
    }
    const tips = {};
    for (const line of String(r.out || '').split('\n')) {
      const m = line.match(/^([0-9a-f]{40,64})\trefs\/heads\/(.+)$/);
      if (m && branches.includes(m[2])) tips[m[2]] = m[1];
    }
    const v = { ok: true, at: now(), tips, branches };
    tipCache.set(proj.name, v);
    return v;
  };

  const stopped = (reason) => ({ result: 'stopped', reason });
  const realOf = (p) => { try { return realpathSync(p); } catch { return p; } };
  const fetchArgs = (b) => ['fetch', '-q', 'origin', '+refs/heads/' + b + ':refs/remotes/origin/' + b];

  /** Runs `fn` under the root lock of dash push (checked and taken with no await between); a busy lock gives `{ busy: true }`. */
  const underRoot = async (root, fn) => {
    const push = ctx.dashPushNow();
    const held = push.busyOf(root);
    if (held.push || held.pulls > 0) return { busy: true };
    push.busySet(root, { ...held, push: true });
    try { return await fn(); } finally { push.busySet(root, { ...push.busyOf(root), push: false }); }
  };

  /**
   * Makes sure the suite worktree of `branch` of `proj` exists on a detached HEAD at `sha`. Gives `{ wt, made }`,
   * `{ busy: true }` (the root lock is busy: no result), or a `stopped` result with a fixed text. A missing folder is
   * claimed in the state first; an existing folder is used only when the state names it, it is a worktree of the
   * project, its HEAD is detached and it has no tracked changes.
   */
  const ensureSuiteTree = async (proj, branch, sha, last, out, child) => {
    const root = proj.root, wt = wtOf(proj, branch), tw = ctx.tilde ? ctx.tilde(wt) : wt;
    if (!existsSync(wt)) {
      // the claim: a crash after it leaves a folder that the next run may use
      await updateState(proj.name, (s) => { s.branches[branch] = { ...(s.branches[branch] || {}), worktree: wt }; });
      const r = await underRoot(root, async () => {
        await ctx.gitIn(root, ['worktree', 'prune']);
        if (!(await ctx.gitIn(root, fetchArgs(branch))).ok) return stopped('cannot fetch origin/' + branch + ' of ' + proj.name);
        mkdirSync(path.dirname(wt), { recursive: true });
        if (!(await ctx.gitIn(root, ['worktree', 'add', '--detach', wt, sha])).ok) return stopped('cannot make the suite worktree ' + tw);
        return null;
      });
      if (r) return r;
      return (await submodules(wt, out, child)) || { wt, made: true };
    }
    const notOurs = stopped(tw + ' is not the suite worktree of ' + branch);
    if (!last || last.worktree !== wt) return notOurs;
    if (!existsSync(path.join(wt, '.git'))) {
      // a claimed folder that is not a worktree: a crash during worktree add
      const r = await underRoot(root, async () => { await ctx.gitIn(root, ['worktree', 'prune']); return null; });
      if (r) return r;
      if (existsSync(wt)) return stopped(tw + ' is left from a stopped setup: remove it');
      return ensureSuiteTree(proj, branch, sha, last, out, child);
    }
    const mine = await ctx.gitRaw(wt, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
    const theirs = await ctx.gitRaw(root, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
    if (!mine.ok || !theirs.ok || realOf(mine.out.trim()) !== realOf(theirs.out.trim())) return notOurs;
    if ((await ctx.gitRaw(wt, ['symbolic-ref', '-q', 'HEAD'])).ok) return notOurs;
    const lock = await ctx.gitRaw(wt, ['rev-parse', '--git-path', 'index.lock']);
    if (lock.ok && lock.out.trim() && existsSync(path.resolve(wt, lock.out.trim()))) {
      return stopped(tw + ' has a left index.lock (a killed git run): remove it when no git runs there');
    }
    const st = await ctx.gitRaw(wt, ['status', '--porcelain', '--untracked-files=no']);
    if (!st.ok) return stopped('cannot read the state of ' + tw);
    if (st.out.trim()) return stopped(tw + ' has changes: commit or drop them');
    // the fetch runs in the suite worktree with no root lock (the plan's choice): the root lock would make an
    // after-merge pullRoot() and a conductor push skip while the fetch runs; a clash on the ref lock only stops this run
    if (!(await ctx.gitIn(wt, fetchArgs(branch))).ok) return stopped('cannot fetch origin/' + branch + ' of ' + proj.name);
    return (await checkoutAt(wt, sha, out, child)) || { wt, made: false };
  };

  /** Checks out `sha` detached in the suite worktree `wt`, then its submodules; gives a `stopped` result or null. */
  const checkoutAt = async (wt, sha, out, child) => {
    if (!(await ctx.gitIn(wt, ['checkout', '-q', '-f', '--detach', sha])).ok) return stopped('cannot check out ' + sha.slice(0, 7) + ' in ' + (ctx.tilde ? ctx.tilde(wt) : wt));
    return submodules(wt, out, child);
  };

  /** Runs `git submodule update --init --recursive` in `wt` when it has a .gitmodules file; gives a stopped result or null. */
  const submodules = async (wt, out, child) => {
    if (!existsSync(path.join(wt, '.gitmodules'))) return null;
    const r = await child('setup', 'git', ['submodule', 'update', '--init', '--recursive'], wt, out, SETUP_MS);
    return r.timedOut || r.code !== 0 ? stopped('the submodule update failed: see ' + out) : null;
  };

  /** Reads `.claude/bootstrap.json` of `wt`; a missing or bad file gives {}. */
  const bootOf = (wt) => { try { const j = JSON.parse(readFileSync(path.join(wt, '.claude/bootstrap.json'), 'utf8')); return j && typeof j === 'object' ? j : {}; } catch { return {}; } };

  /**
   * Runs the install step in `wt` when `stack.installCmd` is set and the manifest (`stack.manifest`, default
   * `package.json`, as auto-pipeline.sh) exists, and the worktree is new (`made`) or the blob ids of the manifest and the
   * lock files changed. Gives `{ key }` (the install key, or null with no install step) or `{ key: null, stopped }`.
   */
  const installIn = async (wt, made, last, out, child) => {
    const st = bootOf(wt).stack || {};
    const cmd = String(st.installCmd || '').trim(), manifest = String(st.manifest || '').trim() || 'package.json';
    if (!cmd || !existsSync(path.join(wt, manifest))) return { key: null };
    const files = [manifest, ...(Array.isArray(st.lockfiles) ? st.lockfiles.map(String) : [])];
    const blobs = [];
    for (const f of files) {
      const r = await ctx.gitRaw(wt, ['rev-parse', 'HEAD:' + f]);
      blobs.push(r.ok ? r.out.trim() : 'none:' + f);
    }
    const key = installKey(blobs);
    if (!made && last && key === last.installKey) return { key };
    const [c, ...args] = cmd.split(/\s+/);
    const r = await child('install', c, args, wt, out, SETUP_MS);
    if (r.timedOut || r.code !== 0) return { key: null, stopped: stopped('install failed: see ' + out) };
    return { key };
  };

  /**
   * Runs the full suite in `wt` through check-slot.mjs full, then each failed file alone through check-slot.mjs one
   * (the flaky check). Gives the result `{ result, counts?, failed?, flaky?, reason? }`.
   */
  const suiteIn = async (project, branch, wt, out, child) => {
    const cmds = (bootOf(wt).stack || {}).commands || {};
    if (!String(cmds.test || '').trim()) return { result: 'skipped', reason: 'no Test (full) command in .claude/bootstrap.json' };
    if (!existsSync(path.join(wt, CHECK_SLOT))) return { result: 'skipped', reason: 'no ' + CHECK_SLOT + ' in the project' };
    const r = await child('full', process.execPath, [CHECK_SLOT, 'full'], wt, out, FULL_MS);
    if (r.timedOut) return stopped('the suite timed out');
    const text = await readMarks(out);
    const counts = suiteCounts(text);
    if (r.code === 0) return { result: 'green', counts };
    if (r.code !== 1) return stopped('the suite ended with exit ' + r.code + ': see ' + out);
    const ls = await ctx.gitRaw(wt, ['ls-files']);
    const all = ls.ok ? ls.out.split('\n').map((s) => s.trim()).filter(Boolean) : [];
    const fails = failedFiles(text, wt, all.filter((f) => TEST_FILE_RE.test(f)), all);
    if (!fails.length) return { result: 'red', counts, failed: [], reason: 'no failed test file found in the output' };
    if (!String(cmds.testScoped || '').trim()) return { result: 'red', counts, failed: fails, reason: 'no Test (one file) command: no flaky check' };
    const failed = [], flaky = [];
    let reason = null;
    for (let i = 0; i < fails.length; i++) {
      const f = fails[i], fo = flakyOutOf(project, branch, i + 1);
      const one = await child('flaky', process.execPath, [CHECK_SLOT, 'one', f.file], wt, fo, ONE_MS);
      if (!one.timedOut && one.code === 0) { flaky.push(f.file); continue; }
      failed.push(f);
      if (!reason && one.timedOut) reason = 'the flaky check of ' + f.file + ' timed out';
      else if (!reason && one.code !== 1) reason = 'the flaky check of ' + f.file + ' ended with exit ' + one.code;
    }
    if (failed.length) return { result: 'red', counts, failed, flaky, reason };
    return { result: 'flaky', counts, failed: [], flaky };
  };

  /** Sends the Mac notification of a change to red or back to green (through notifyMac, so a muted project sends nothing). */
  const tell = (proj, change, branch, entry) => {
    if (!change) return;
    try {
      const failed = entry.failed || [];
      const likely = (entry.culprit || []).find((c) => c && Number.isInteger(c.pr));
      const message = change === 'green' ? 'suite green again'
        : (failed.length ? failed.length + ' fail: ' + failed.slice(0, 2).map((f) => f.file + (f.line ? ':' + f.line : '')).join(', ')
          : entry.reason || 'the suite failed') + (likely ? ' · likely PR #' + likely.pr : '');
      ctx.notifyMac(proj, { title: (proj.short || proj.name) + ' · suite ' + change, subtitle: branch, message });
    } catch (e) { log(proj.name + ': notification failed (' + errText(e) + ')'); }
  };

  /**
   * Sends the `sprint-suite` event of the job `j` that a merge-back waits for (`j.mergeBack` set) to its project `proj`
   * (ctx.addEvents queues it for the group's conductor). `end` is `{ result, failed, reason }`; `failed` is the count.
   * An error of addEvents is logged only.
   */
  const tellMergeBack = (proj, j, end) => {
    if (!j.mergeBack) return;
    try {
      ctx.addEvents(proj, [{ type: 'sprint-suite', project: proj.name, sprint: j.mergeBack.sprint, result: end.result,
        failed: end.failed || 0, ...(end.result === 'stopped' ? { reason: end.reason } : {}) }]);
    } catch (e) { log(proj.name + ' ' + j.branch + ': the sprint-suite event is not sent (' + errText(e) + ')'); }
  };

  /**
   * Runs one job `{ project, branch, sha, why, mergeBack? }`: the claim (`running` with phase `setup`), the worktree,
   * the install, the suite and the flaky check, then one write of the branch entry and `running: null`, then the
   * notification. It never rejects: an error saves `stopped`. A busy root lock ends it with no result (the old entry
   * stays). A job that a merge-back waits for sends one `sprint-suite` event at each end (tellMergeBack()); the mark is
   * read at the end, so a mark that mergeBackRun() set while the job ran counts.
   */
  const runJob = async (job) => {
    const { project, branch } = job;
    const proj = projOf(project);
    if (!proj) {
      // a project that left the registry has no events file
      if (job.mergeBack) log(project + ' ' + branch + ': the merge-back run has no project');
      return;
    }
    let end = stopped('the run stopped with an error: see the dashboard log');
    try { end = await jobBody(job, proj); } finally { tellMergeBack(proj, job, end); }
  };

  /** The body of runJob() for the registered project `proj`; gives the end `{ result, failed, reason }` of the event. */
  const jobBody = async (job, proj) => {
    const { project, branch, sha } = job;
    const startedAt = now();
    const wt = wtOf(proj, branch);
    const prev = loadState(project).branches[branch] || {};
    if (!(await updateState(project, (s) => { s.running = { branch, sha, phase: 'setup', pid: null, startedAt, phaseAt: startedAt }; }))) return stopped('cannot save the suite state');
    let out = outOf(project, branch), treeOk = false, key = prev.installKey ?? null, r, fresh = false, culp = null;
    /** Empties the output of the branch once, before the first child or the result (a busy root lock keeps the old output). */
    const freshOnce = () => { if (!fresh) { freshOutput(project, branch); fresh = true; } };
    /** Sets the phase of the saved `running` and the time of the change. */
    const phaseNow = (s, phase) => { if (s.running) { if (s.running.phase !== phase) s.running.phaseAt = now(); s.running.phase = phase; } };
    /** Runs one child of the job: sets the phase and its PID (lock file first, synchronously), then clears the PID. */
    const child = async (phase, cmd, args, cwd, file, ms) => {
      freshOnce();
      await updateState(project, (s) => phaseNow(s, phase));
      const res = await run(cmd, args, cwd, file, ms, (pid) => {
        noteChild(wt, pid);
        updateState(project, (s) => { phaseNow(s, phase); if (s.running) s.running.pid = pid; });
      });
      dropChild(wt);
      await updateState(project, (s) => { if (s.running) s.running.pid = null; });
      return res;
    };
    try {
      const tree = await ensureSuiteTree(proj, branch, sha, prev, out, child);
      if (tree.busy) { await updateState(project, (s) => { s.running = null; }); return stopped('a git step of ' + project + ' held the root lock'); }
      freshOnce();
      if (tree.result) r = tree;
      else {
        treeOk = true;
        const inst = await installIn(wt, tree.made, prev, out, child);
        key = inst.key;
        r = inst.stopped || await suiteIn(project, branch, wt, out, child);
        if (r.result === 'red' && r.failed.length && noteChange(prev.noted, 'red') === 'red') {
          if (!String(((bootOf(wt).stack || {}).commands || {}).testScoped || '').trim()) {
            culp = { culprit: [], culpritReason: 'no Test (one file) command: no culprit search' };
          } else {
            // a checkout through gitIn has no PID record: each one sets phaseAt, so setupFresh() covers it
            const checkout = async (s) => { await updateState(project, (st) => { phaseNow(st, 'culprit'); if (st.running) st.running.phaseAt = now(); }); return checkoutAt(wt, s, out, child); };
            // a failed install leaves the dependencies of no known commit: a null key makes the next run install again
            const install = async (w) => { const i = await installIn(w, false, { installKey: key }, out, child); if (i.stopped) key = null; else if (i.key) key = i.key; return i.stopped || null; };
            await updateState(project, (st) => phaseNow(st, 'culprit'));
            culp = await culpritSearch({ ctx, proj, repo: ctx.repoOf(proj.issuesUrl), branch, wt, child, checkout, install, green: greenOf(prev),
              tip: sha, failed: r.failed, flakyOut: (i) => flakyOutOf(project, branch, 'culprit-' + (i + 1)), now });
          }
        }
      }
    } catch (e) {
      log(project + ' ' + branch + ': ' + errText(e));
      try { freshOnce(); } catch {}
      r = stopped('the run stopped with an error: see the dashboard log');
    }
    let change = null, entry = null;
    const wrote = await updateState(project, (s) => {
      const old = s.branches[branch] || {};
      change = noteChange(old.noted, r.result);
      const noted = change || ((r.result === 'green' || r.result === 'flaky') && !old.noted ? 'green' : old.noted);
      const greenNow = r.result === 'green' || r.result === 'flaky';
      // the culprit, the ticket and the events of the red turn; `pending` is never cleared by a result write
      let culprit = old.culprit ?? [], culpritReason = old.culpritReason ?? null, ticket = old.ticket ?? null;
      const pending = Array.isArray(old.pending) ? [...old.pending] : [];
      if (change === 'red') {
        culprit = culp ? culp.culprit : [];
        culpritReason = culp ? culp.culpritReason : r.reason || null;
        ticket = { tip: sha, state: 'todo' };
      } else if (greenNow) {
        culprit = []; culpritReason = null;
        if (change === 'green' && ticket && ticket.state === 'todo') ticket = { tip: ticket.tip, state: 'failed', error: 'green again before the ticket was written' };
      }
      entry = { ...old, tip: r.result === 'stopped' ? old.tip ?? null : sha, startedAt, endedAt: now(), result: r.result,
        counts: r.counts || null, failed: r.failed || [], flaky: r.flaky || [], reason: r.reason || null, out,
        worktree: treeOk ? wt : old.worktree ?? null, installKey: key, noted, green: greenNow ? sha : greenOf(old),
        culprit, culpritReason, ticket, pending };
      if (!noted) delete entry.noted;
      const ev = suiteEvent(change, branch, entry);
      if (ev) entry.pending = [...pending, ev];
      s.branches[branch] = entry;
      s.running = null;
    });
    if (!wrote) return stopped('cannot save the suite result');
    tell(proj, change, branch, entry);
    if (change === 'red' || change === 'green') await reportJob(project, branch);
    return { result: entry.result, failed: entry.failed.length, reason: entry.reason };
  };

  /**
   * Does the follow-up work of the branch `branch` of `project` that waits in its saved entry: the next ticket step
   * (suiteTicket()), then the waiting events of `pending`, oldest first. A suite-red event waits while the ticket of its
   * tip is `todo` or `creating`. Each event is removed from `pending` before addEvents() sends it, so it goes at most
   * once. It never rejects; an error is logged.
   */
  const reportJob = async (project, branch) => {
    const proj = projOf(project);
    if (!proj) return;
    const busy = (t) => !!t && (t.state === 'todo' || t.state === 'creating');
    try {
      const e = loadState(project).branches[branch];
      if (e && busy(e.ticket)) {
        const save = (v) => updateState(project, (s) => { if (s.branches[branch]) s.branches[branch].ticket = v; });
        const next = await suiteTicket(ctx, proj, branch, e, save);
        if (next !== e.ticket) await save(next);
      }
    } catch (err) { log(project + ' ' + branch + ': ticket: ' + errText(err)); }
    try {
      for (;;) {
        const e = loadState(project).branches[branch] || {};
        const list = Array.isArray(e.pending) ? e.pending : [];
        if (!list.length) return;
        const item = list[0], t = e.ticket || null;
        if (item && item.type === 'suite-red' && busy(t) && t.tip === item.tip) return;
        const made = t && t.state === 'made' ? t.ref ?? null : null;
        // a later red turn that waits in `pending` owns the current ticket: a green event before it keeps its own ref
        const later = !!t && list.slice(1).some((x) => x && x.type === 'suite-red' && x.tip === t.tip);
        const ev = { ...item, ticket: item && item.type === 'suite-red' ? (t && t.tip === item.tip ? made : null) : (later ? item.ticket ?? null : made) };
        const first = JSON.stringify(item);
        let removed = false;
        const ok = await updateState(project, (s) => {
          const b = s.branches[branch];
          if (b && Array.isArray(b.pending) && b.pending.length && JSON.stringify(b.pending[0]) === first) { b.pending = b.pending.slice(1); removed = true; }
        });
        if (!ok || !removed) return;
        try { ctx.addEvents(proj, [ev]); } catch (err) { log(project + ' ' + branch + ': event not sent (' + errText(err) + ')'); }
      }
    } catch (err) { log(project + ' ' + branch + ': events: ' + errText(err)); }
  };

  /** Starts `j` (already set as `job`) and, when it ends, the waiting request. */
  const startJob = (j, body) => {
    job = j;
    const p = (async () => { try { await body(); } catch (e) { log(j.project + ' ' + j.branch + ': ' + errText(e)); } })()
      .finally(() => {
        if (job === j) job = null;
        if (current === p) current = null;
        const q = queued;
        queued = null;
        if (q && !job) startQueued(q);
      });
    current = p;
  };
  /**
   * Starts the waiting request `q`. A request with a `sha` (a merge-back) runs that sha with no tip read; else a fresh
   * tip read gives the sha, and a failed read or a branch that left origin drops it (a dropped job that a merge-back
   * marked meanwhile sends its `stopped` event).
   */
  const startQueued = (q) => {
    const j = { project: q.project, branch: q.branch, sha: q.sha ?? null, why: q.mergeBack ? 'merge-back' : 'owner',
      ...(q.mergeBack ? { mergeBack: q.mergeBack } : {}) };
    startJob(j, async () => {
      if (!j.sha) {
        const proj = projOf(q.project);
        const t = proj ? await tipsOf(proj, true) : { ok: false, tips: {} };
        if (!t.ok || !t.tips[q.branch]) {
          log('the waiting run of ' + q.project + ' ' + q.branch + ' is dropped: no tip on origin');
          if (proj) tellMergeBack(proj, j, stopped('cannot read the tip of ' + q.branch + ' on origin'));
          return;
        }
        j.sha = t.tips[q.branch];
      }
      await runJob(j);
    });
  };
  const start = (j) => startJob(j, () => runJob(j));

  /**
   * Restart recovery over `projects`: a saved `running` with no job in memory and a live child, or in phase `setup` for
   * less than 5 minutes, blocks new jobs (gives true); else the branch is saved as `stopped` and `running` is cleared.
   */
  const recover = async (projects) => {
    let block = false;
    for (const p of projects) {
      if (job) return true;
      const r = loadState(p.name).running;
      if (!r) continue;
      if (leftoverAlive(p, r) || setupFresh(r)) { block = true; continue; }
      await updateState(p.name, (s) => {
        if (!s.running || s.running.branch !== r.branch || s.running.startedAt !== r.startedAt) return;
        const old = s.branches[r.branch] || {};
        s.branches[r.branch] = { ...old, startedAt: r.startedAt, endedAt: now(), result: 'stopped',
          reason: 'the run ended without a result (dashboard restart)', green: greenOf(old) };
        s.running = null;
      });
    }
    return block;
  };

  /**
   * The restart catch-up over `pipes`: for the first branch whose entry has a ticket `todo` or `creating`, or a waiting
   * event in `pending`, it starts one `report` job (reportJob(); claimed with no await between). Gives true when it
   * started one (the tick then starts nothing more).
   */
  const catchUp = (pipes) => {
    for (const p of pipes) {
      for (const [b, e] of Object.entries(loadState(p.name).branches)) {
        const t = e && e.ticket;
        if (!(t && (t.state === 'todo' || t.state === 'creating')) && !(e && Array.isArray(e.pending) && e.pending.length)) continue;
        if (job || !ctx.holdsLock()) return true;
        startJob({ project: p.name, branch: b, sha: null, why: 'report' }, () => reportJob(p.name, b));
        return true;
      }
    }
    return false;
  };

  /** Tells if a full or end-to-end suite holds a ticket in the test line. */
  const lineBusy = () => lineNow(ctx.ENV, machineCores()).tickets.some((t) => t.suite === 'full' || t.suite === 'e2e');

  /**
   * The watcher step: with the watcher lock and no job, it runs the restart recovery (also when the automatic runs are
   * off: ▶ Run now still starts suites), then, when they are on and no full or end-to-end suite is in the test line, it
   * starts the first due branch of the pipeline projects (the job is not awaited). It never rejects.
   */
  const suiteTick = async (projects, cache) => {
    try {
      if (!ctx.holdsLock() || job) return;
      const pipes = (projects || []).filter((p) => p.hasPipeline);
      // the catch-up runs before the off() check, as the recovery does: a ticket or an event of a red turn is not a suite run
      if (await recover(pipes) || catchUp(pipes) || off() || lineBusy()) return;
      // all tip reads at once: a hanging origin costs the watcher tick one TIP_READ_MS, not one per project
      const reads = await Promise.all(pipes.map((p) => tipsOf(p, false, cache)));
      for (const [i, p] of pipes.entries()) {
        if (job) return;
        const t = reads[i];
        if (!t.ok) continue;
        const s = loadState(p.name);
        for (const b of t.branches) {
          if (dueBranch(s.branches[b], t.tips[b], now(), waitMs()) !== 'due') continue;
          // the claim: checked and set with no await between
          if (job || !ctx.holdsLock()) return;
          start({ project: p.name, branch: b, sha: t.tips[b], why: 'due' });
          return;
        }
      }
    } catch (e) { log('tick: ' + errText(e)); }
  };

  /** Gives `{ code, body }` of an error answer. */
  const no = (code, error) => ({ code, body: { ok: false, error } });

  /**
   * ▶ Run now of `branch` of `project`: checks the branch, reads its tip at once, then decides in one synchronous block:
   * no job → start (202 started); this branch runs → 200 running; this branch waits → 200 queued; no waiting request →
   * wait (202 queued); else 409. Gives `{ code, body }` with the codes of POST /api/suite/run.
   */
  const runNow = async (project, branch) => {
    const proj = projOf(project);
    if (!proj || !branchesOf(proj).includes(branch)) return no(404, 'not a suite branch of ' + project);
    let t;
    try { t = await tipsOf(proj, true); } catch { t = { ok: false }; }
    if (!t.ok) return no(502, 'cannot read origin of ' + project);
    if (!t.tips[branch]) return no(404, 'not a suite branch of ' + project);
    // from here on no await: two requests get consistent answers
    if (!ctx.holdsLock()) return no(409, 'another dashboard runs the watcher');
    if (!job) {
      for (const p of ctx.allProjects().filter((x) => x.hasPipeline)) {
        const r = loadState(p.name).running;
        if (r && (leftoverAlive(p, r) || setupFresh(r))) return no(409, 'a suite of an earlier dashboard still runs');
      }
      start({ project, branch, sha: t.tips[branch], why: 'owner' });
      return { code: 202, body: { ok: true, started: true } };
    }
    // a report job is no run of its branch: the run waits for it (202 queued)
    if (job.why !== 'report' && job.project === project && job.branch === branch) return { code: 200, body: { ok: true, running: true } };
    if (queued && queued.project === project && queued.branch === branch) return { code: 200, body: { ok: true, queued: true } };
    if (!queued) { queued = { project, branch }; return { code: 202, body: { ok: true, queued: true } }; }
    return no(409, 'another run waits: try again when it starts');
  };

  /**
   * The suite check of a merge-back of `branch` of `project` at the tip `tip` (the sprint `sprint`), synchronous (no
   * await: a result that runJob() saves meanwhile is seen here, or the job that ends after it carries the mark). Gives:
   * `{ off: true }` (DASH_BRANCH_SUITE=0, or not a pipeline project); `{ pass: true }` or `{ red: true, failed, reason }`
   * (mergeBackVerdict() of the saved result); with `peek` (a forced walk) `{ wait: 'none' }`, with no start; else
   * `{ wait: 'runs' }` (this branch runs this tip, or a job of no sha yet: it gets the mark; or a new start),
   * `{ wait: 'queued' }` (the waiting request of this branch gets the tip and the mark, or a new waiting request),
   * `{ wait: 'lock' }` (no watcher lock), `{ wait: 'leftover' }` (a suite of an earlier dashboard runs) or
   * `{ wait: 'busy' }` (another request waits). "This branch" means the project and the branch both match.
   * Example: no result of the tip `c…` of sprint/old-demo of acme-web, no job → the run starts, `{ wait: 'runs' }`.
   */
  const mergeBackRun = (project, branch, tip, { sprint, peek = false } = {}) => {
    if (ctx.ENV.DASH_BRANCH_SUITE === '0' || !projOf(project)) return { off: true };
    const v = mergeBackVerdict(loadState(project).branches[branch], tip);
    if (!v.run) return v;
    if (peek) return { wait: 'none' };
    const mark = { sprint };
    const same = (x) => !!x && x.project === project && x.branch === branch;
    // a report job is no run of its branch (no sha, no sprint-suite event): the run waits for it
    if (same(job) && job.why !== 'report' && (job.sha === tip || job.sha == null)) { job.mergeBack = mark; return { wait: 'runs' }; }
    if (same(queued)) { queued.sha = tip; queued.mergeBack = mark; return { wait: 'queued' }; }
    if (!ctx.holdsLock()) return { wait: 'lock' };
    if (!job) {
      for (const p of ctx.allProjects().filter((x) => x.hasPipeline)) {
        const r = loadState(p.name).running;
        if (r && (leftoverAlive(p, r) || setupFresh(r))) return { wait: 'leftover' };
      }
      start({ project, branch, sha: tip, why: 'merge-back', mergeBack: mark });
      return { wait: 'runs' };
    }
    if (!queued) { queued = { project, branch, sha: tip, mergeBack: mark }; return { wait: 'queued' }; }
    return { wait: 'busy' };
  };

  /**
   * Gives the rows of GET /api/suite for the pipeline projects of `projects`: one per branch of the last good tip read
   * (the branches that origin has), or per saved run branch before the first good read (the branches of the last failed
   * read, so a poll runs no branchesOf(); branchesOf() only before the first read); then one row of the
   * running and of the waiting branch when it is not listed (the branch of an ended sprint that a merge-back runs).
   * `mergeBack` is true on a row whose job or waiting request a merge-back marked.
   */
  const view = (projects) => {
    const rows = [];
    for (const p of (projects || []).filter((x) => x.hasPipeline)) {
      const s = loadState(p.name), c0 = tipCache.get(p.name), repo = ctx.repoOf(p.issuesUrl);
      // a failed read with no good read before it has no tips: show the saved run branches (a red one keeps its mark)
      const c = c0 && (c0.ok || Object.keys(c0.tips).length) ? c0 : null;
      const names = c ? c.branches.filter((b) => c.tips[b]) : (() => { const runs = c0 ? c0.branches : branchesOf(p); return Object.keys(s.branches).filter((b) => runs.includes(b)); })();
      const mine = (x, b) => !!x && x.project === p.name && x.branch === b;
      for (const x of [job, queued]) if (x && x.why !== 'report' && x.project === p.name && !names.includes(x.branch)) names.push(x.branch);
      for (const b of names) {
        const e = s.branches[b] || {};
        // the culprit and the ticket belong to the red turn: shown only while the branch is noted red
        const isRed = e.noted === 'red', t = isRed && e.ticket && typeof e.ticket === 'object' ? e.ticket : null;
        const culprit = isRed && Array.isArray(e.culprit) ? e.culprit.map((x) => ({ ...x,
          url: repo && Number.isInteger(x.pr) && x.pr > 0 ? 'https://github.com/' + repo + '/pull/' + x.pr : null })) : [];
        rows.push({
          project: p.name, branch: b, result: e.result ?? null, tip: e.tip ?? null, startedAt: e.startedAt ?? null,
          endedAt: e.endedAt ?? null, counts: e.counts ?? null, failed: e.failed || [], flaky: e.flaky || [], reason: e.reason ?? null,
          culprit, culpritReason: isRed ? e.culpritReason ?? null : null,
          ticket: t ? { state: t.state ?? null, url: t.url ?? null, ref: t.ref ?? null, error: t.error ?? null } : null,
          running: (mine(job, b) && job.why !== 'report') || !!(s.running && s.running.branch === b),
          queued: mine(queued, b),
          due: dueBranch(e, c ? c.tips[b] : null, now(), waitMs()) === 'due',
          mergeBack: (mine(job, b) && !!job.mergeBack) || (mine(queued, b) && !!queued.mergeBack),
        });
      }
    }
    return rows;
  };

  /** Gives a promise that resolves when no job runs and none waits. */
  const idle = async () => { while (current) await current; };

  return { suiteTick, runNow, view, idle, mergeBackRun, holdText: suiteHoldText };
}
