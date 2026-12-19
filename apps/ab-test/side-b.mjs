// side-b.mjs — side B of the A/B test: a plain `claude -p` with only the ticket text or only the plan text, in its own
// clone with the agent config stripped, a fresh home and a short env allowlist. Guide: docs/ab-test.md, "Side B".

import { spawn } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { poolDirOf } from '../../.claude/scripts/check-slot.mjs';
import { takeLock, freeLock, relabelLock, nextRun, addRun, stripAgentConfig, commitResult, gitCmdFiles, otherWorktrees, runSetup, defaultRun, KILL_WAIT_MS,
  V3_REFUSAL, v3TestsExist } from './sandbox.mjs';
import { targetOf } from './targets.mjs';
import { activeMinutes, buildMetrics, diffStat, leakNeedles, leakScan, logActivity, scanLog, writeMetrics } from './metrics.mjs';
import { quotaCheck } from './quota.mjs';
import { startSampler } from './sampler.mjs';

/** The wait (ms) between SIGTERM and SIGKILL of a run's process group (the KILL_WAIT_MS rule of check-slot.mjs); it lives in sandbox.mjs. */
export { KILL_WAIT_MS };

/** The env keys of the caller that side B gets. Every other key (tokens, CLAUDE_CONFIG_DIR, DASH_*, …) is left out. */
export const ENV_KEYS = ['PATH', 'LANG', 'LC_ALL', 'TERM', 'TMPDIR', 'USER', 'LOGNAME', 'SHELL'];

/** Makes the fresh home of a run: `<dir>/home/Library/Keychains`, a symlink to the real keychains (the Claude Code login). Gives the home path. */
export function makeHome(dir, realHome = os.homedir()) {
  const home = path.join(dir, 'home');
  mkdirSync(path.join(home, 'Library'), { recursive: true });
  symlinkSync(path.join(realHome, 'Library', 'Keychains'), path.join(home, 'Library', 'Keychains'));
  return home;
}

/** Makes the empty home of a target setup, `<dir>/setup-home` (no keychain link, no real home files). Gives its path. */
export function makeSetupHome(dir) {
  const home = path.join(dir, 'setup-home');
  mkdirSync(home, { recursive: true });
  return home;
}

/** Gives the fixed prompt of side B: the instruction, then `Ticket #<n>: <title>` and the body. */
export function promptOf(ticket) {
  return `Implement this ticket in the repository in the current folder. Do not commit.\n\nTicket #${ticket.number}: ${ticket.title}\n\n${ticket.body ?? ''}\n`;
}

/** Gives the fixed prompt of side B with a plan: the instruction, then the plan text (readPlan()). No ticket text. */
export function planPromptOf(plan) {
  return `Implement this plan in the repository in the current folder. Do not commit.\n\n${plan.text}\n`;
}

/**
 * Gives the deny rules of side B: network and stop-by-name commands, and reads of the main checkout, of its other
 * worktrees (`others`, see otherWorktrees()), of side A's runs, of the judge folder (it holds the hidden test files and the
 * review of an earlier judge) and of the sandbox's ticket.json (it names the hidden test files).
 */
export function DENY(repo, sandbox, others = [], extra = []) {
  const abs = (p) => `/${p}/**`;
  const paths = [abs(repo), ...others.map(abs), ...extra.map(abs), abs(path.join(sandbox, 'runs', 'a-*')), abs(path.join(sandbox, 'judge'))];
  return [
    'Bash(git push*)', 'Bash(gh *)', 'Bash(curl *)', 'Bash(wget *)', 'Bash(ssh *)', 'Bash(scp *)', 'Bash(sudo *)',
    'Bash(pkill*)', 'Bash(killall*)', 'Bash(rm -rf /*)', 'Bash(rm -rf ~*)', 'WebFetch', 'WebSearch',
    ...paths.flatMap((p) => [`Read(${p})`, `Glob(${p})`, `Grep(${p})`]),
    `Read(/${path.join(sandbox, 'ticket.json')})`,
  ];
}

/**
 * Gives the env of side B: only the ENV_KEYS values of `env` that are set, plus HOME, AB_RUN, CHECK_SLOT_NO_REMOTE and
 * CHECK_SLOT_DIR. With `target` (targetOf()), it also copies the `target.envKeys` values of `env` that are set and adds the
 * `target.env` values; then the harness values come last, so a target value cannot replace them: `npm_config_store_dir`
 * = `target.store` (when set) and `PATH` = `target.node` first (when set).
 */
export function envOf({ env, home, mark, target = null }) {
  const out = {};
  for (const k of ENV_KEYS) if (env[k] !== undefined && env[k] !== '') out[k] = env[k];
  const harness = { HOME: home, AB_RUN: mark, CHECK_SLOT_NO_REMOTE: '1', CHECK_SLOT_DIR: poolDirOf(env) };
  if (!target) return { ...out, ...harness };
  for (const k of target.envKeys ?? []) if (env[k] !== undefined && env[k] !== '') out[k] = env[k];
  Object.assign(out, target.env ?? {});
  const PATH = target.node ? [target.node, env.PATH].filter(Boolean).join(':') : env.PATH;
  return {
    ...out, ...harness,
    ...(target.store ? { npm_config_store_dir: target.store } : {}),
    ...(PATH !== undefined && PATH !== '' ? { PATH } : {}),
  };
}

/** Gives the env of a target setup or of the judge runs: envOf() of the target with the given isolated `home` and the mark `setup`. */
export function setupEnv({ env, target, home }) {
  return envOf({ env, home, mark: 'setup', target });
}

/**
 * Gives the claude arguments of side B. The prompt goes on stdin. `model` null gives no --model flag (the CLI default).
 * `extra` are more paths that the session must not read (`target.deny`).
 */
export function claudeArgs({ model, repo, sandbox, others = [], extra = [] }) {
  return ['-p', '--output-format', 'stream-json', '--verbose', ...(model ? ['--model', model] : []),
    '--permission-mode', 'acceptEdits', '--strict-mcp-config',
    '--allowedTools', 'Bash', 'Read', 'Edit', 'Write', 'Glob', 'Grep',
    '--disallowedTools', ...DENY(repo, sandbox, others, extra)];
}

/** Gives the `model` key of `<home>/.claude/settings.json`, or null when the file or the key is missing. */
export function defaultModel(home = os.homedir()) {
  try {
    const m = JSON.parse(readFileSync(path.join(home, '.claude', 'settings.json'), 'utf8'))?.model;
    return typeof m === 'string' && m ? m : null;
  } catch { return null; }
}

const groupGone = (pid) => {
  try { process.kill(-pid, 0); return false; } catch (e) { return e.code === 'ESRCH'; }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MISSING_READING = /^no (quota reading|fresh Claude reading)/;
const EXIT = { done: 0, 'stopped: quota': 3 };
/** The signals of the harness that stop the session (the SIGNALS of check-slot.mjs). */
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'];

/** Gives the exit code of the command for a run status. */
export function exitCodeOf(status, signal = null) {
  if (status === 'stopped: signal') return signal === 'SIGINT' ? 130 : signal === 'SIGHUP' ? 129 : 143;
  return EXIT[status] ?? 1;
}

/**
 * Runs side B of the sandbox `dir`: checks the quota (no go → `{ status: 'stopped: quota', exitCode: 3 }`, nothing started),
 * takes the lock, makes run `n` (default: the next free number), strips the agent config, makes the home, starts the sampler,
 * then spawns `claude` in its own process group with the env allowlist. It stops the group on a quota hold (`stopped: quota`),
 * at `maxMinutes` (`stopped: time`) or on SIGINT, SIGTERM or SIGHUP of the harness (`stopped: signal`). After the session it commits
 * the result and writes `metrics.json` (or `metrics-error.txt`), each part on its own, and frees the lock.
 * Gives `{ status, exitCode, n, runDir, reason? }`. `deps` can replace commitResult, writeMetrics and otherWorktrees (tests).
 * When the judge v3 tests exist (v3TestsExist()), it frees the lock and throws a refused error (`refused` true), nothing started.
 * `plan` (readPlan(), or null): the prompt is the plan text in place of the ticket text, and `<runDir>/plan.md` keeps it.
 */
export async function runB({ dir, n = null, model = null, env = process.env, repo, maxMinutes = 180, claude = 'claude',
  quota = quotaCheck, sampler = startSampler, quotaEveryMs = 300000, plan = null, root = null, deps = {} }) {
  const commit = deps.commitResult ?? commitResult;
  const write = deps.writeMetrics ?? writeMetrics;
  const first = await quota({ port: env.DASH_PORT });
  if (!first.go) return { status: 'stopped: quota', exitCode: 3, n, runDir: null, reason: first.reason };
  const ticket = JSON.parse(readFileSync(path.join(dir, 'ticket.json'), 'utf8'));
  // a target ticket: its setup, env and deny paths come from the targets file of the harness root
  const target = ticket.target ? targetOf(root, ticket.target) : null;
  const extra = target?.deny ?? [];
  // the other worktrees of the main checkout can hold the merged code: denied to the session and flagged by the leak scan
  const others = (deps.otherWorktrees ?? otherWorktrees)(repo);
  takeLock(dir, n ? `b-${n}` : 'b-?');
  let runDir = null;
  try {
    // the judge v3 tests are hidden from every implementer: no run after a judge3 call (freeLock() runs in finally)
    if (v3TestsExist(dir)) throw refuse(V3_REFUSAL);
    const notes = [];
    let status = null, stripId = null, tree = null, smp = null, signal = null, childEnv = null, setup = null, gitFiles = null;
    const fds = [];
    let startedAt = Date.now();
    try {
      if (!n) { n = nextRun(dir, 'b'); relabelLock(dir, `b-${n}`); }
      const made = addRun({ dir, ticket: ticket.number, side: 'b', n });
      runDir = made.runDir; tree = made.tree;
      if (plan) writeFileSync(path.join(runDir, 'plan.md'), plan.text);
      if (target?.setup.length) {
        // before the strip commit and before B's clock: A's worktree also had its dependencies installed
        const res = await runSetup({ tree, target, env: setupEnv({ env, target, home: makeSetupHome(runDir) }), log: path.join(runDir, 'setup.log') });
        setup = { sec: res.sec, ok: res.ok, cmd: res.cmd, endedAt: res.endedAt };
        if (res.signal) { signal = res.signal; status = 'stopped: signal'; }
        else if (!res.ok) status = `failed: target setup ${res.cmd} exit ${res.code ?? '?'}`;
        startedAt = Date.now();
      }
      if (!status) {
        // after a setup: files that it made and that no .gitignore covers go into the strip commit, not into B's diff
        stripId = stripAgentConfig(tree, undefined, { addAll: Boolean(setup) });
        // the git files that can run a command, as the harness left them: commitResult puts them back after the session
        gitFiles = gitCmdFiles(tree);
        const home = makeHome(runDir);
        // the pool folder of the session's env (CHECK_SLOT_DIR below), so the sampler sees the tickets of the session
        smp = sampler({ mark: `${ticket.number}-b-${n}`, sandbox: realpathSync(dir), poolDir: poolDirOf(env) });
        childEnv = envOf({ env, home, mark: `${ticket.number}-b-${n}`, target });
        fds.push(openSync(path.join(runDir, 'log.jsonl'), 'w'));
        fds.push(openSync(path.join(runDir, 'stderr.txt'), 'w'));
      }
    } catch (e) {
      status = `failed: setup ${e.message}`;
      for (const fd of fds) closeSync(fd);
    }
    let exit = null, logText = '';
    if (!status) {
      const [out, err] = fds;
      // ended: the session exited; a quota answer that comes later must not signal its (maybe reused) group id
      let stopReason = null, killTimer = null, ended = false;
      // Real paths: a path rule must match the path that the session sees (for example /tmp is /private/tmp on macOS).
      const real = (p) => { try { return realpathSync(p); } catch { return p; } };
      const child = spawn(claude, claudeArgs({ model, repo: real(repo), sandbox: real(dir), others: others.map(real), extra: extra.map(real) }),{ cwd: tree, env: childEnv, detached: true, stdio: ['pipe', out, err] });
      closeSync(out); closeSync(err);
      const stop = (why) => {
        if (ended || stopReason || !child.pid) return;
        stopReason = why;
        try { process.kill(-child.pid, 'SIGTERM'); } catch { /* the group ended */ }
        killTimer = setTimeout(() => { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* the group ended */ } }, KILL_WAIT_MS);
      };
      // SIGHUP too: a closed terminal must not leave the detached session running with no time cap and no quota stop
      const onSignal = (sig) => { signal = sig; stop('signal'); };
      for (const s of SIGNALS) process.on(s, onSignal);
      const capTimer = setTimeout(() => stop('time'), maxMinutes * 60000);
      let checking = false;
      const quotaTimer = setInterval(async () => {
        if (checking || stopReason) return;
        checking = true;
        try {
          const q = await quota({ port: env.DASH_PORT, tries: 1 });
          if (ended || stopReason) return;
          if (!q.go && MISSING_READING.test(q.reason)) { if (!notes.includes(`quota: ${q.reason}`)) notes.push(`quota: ${q.reason}`); }
          else if (!q.go) { notes.push(`quota stop: ${q.reason}`); stop('quota'); }
        } catch (e) { notes.push(`quota: ${e.message}`); } finally { checking = false; }
      }, quotaEveryMs);
      child.stdin.on('error', () => { /* the session did not read its prompt: its log tells */ });
      child.stdin.end(plan ? planPromptOf(plan) : promptOf(ticket));
      exit = await new Promise((resolve) => {
        child.once('error', (e) => resolve({ error: e.code || e.message }));
        child.once('exit', (code, sig) => resolve({ code, sig }));
      });
      ended = true;
      clearTimeout(capTimer); clearInterval(quotaTimer);
      for (const s of SIGNALS) process.off(s, onSignal);
      if (stopReason && child.pid) {
        for (let i = 0; i < 110 && !groupGone(child.pid); i++) await sleep(100);
      } else if (child.pid && !exit.error && !groupGone(child.pid)) {
        // The session ended, but processes that it started in the background (a dev server, a watcher) still run in
        // its group: stop them before the result commit, so they do not change the tree or hold a port after the run.
        notes.push('stopped the processes left in the run group');
        try { process.kill(-child.pid, 'SIGTERM'); } catch { /* the group ended */ }
        for (let i = 0; i < KILL_WAIT_MS / 100 && !groupGone(child.pid); i++) await sleep(100);
        if (!groupGone(child.pid)) { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* the group ended */ } }
      }
      clearTimeout(killTimer);
      try { logText = readFileSync(path.join(runDir, 'log.jsonl'), 'utf8'); } catch (e) { notes.push(`log: ${e.message}`); }
      const results = logText.split('\n').filter((l) => l.trim().startsWith('{')).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter((o) => o?.type === 'result');
      if (stopReason) status = `stopped: ${stopReason}`;
      else if (exit.error) status = `failed: spawn ${exit.error}`;
      else if (!results.length) status = `failed: no result (exit ${exit.code ?? exit.sig})`;
      else if (results.some((r) => r.is_error === true)) status = 'failed: result error';
      else status = 'done';
    }
    const endedAt = Date.now();
    let load = null;
    try { load = smp ? smp.stop() : null; } catch (e) { notes.push(`sampler: ${e.message}`); }
    if (!runDir) return { status, exitCode: exitCodeOf(status, signal), n, runDir };
    let resultCommit = null, diff = null;
    if (tree && existsSync(tree) && stripId) {
      try { resultCommit = commit(tree, undefined, { gitFiles }); } catch (e) { notes.push(`result commit: ${e.message}`); }
      // with no result commit the git files can still hold B's settings: no diff then
      if (resultCommit) { try { diff = diffStat(tree, stripId, resultCommit); } catch (e) { notes.push(`diff: ${e.message}`); } }
    }
    let exitCode = exitCodeOf(status, signal);
    try {
      const m = buildMetrics({
        ticket: ticket.number, pr: ticket.pr, side: 'b', n, base: ticket.base, startedAt, endedAt, status, logText,
        projectsDir: path.join(runDir, 'home', '.claude', 'projects'),
        needles: leakNeedles({ repo, pr: ticket.pr, sandbox: dir, own: `b-${n}`, others: [...others, ...extra], tree }), load, diff, resultCommit, notes, plan,
        target: ticket.target ?? null, setup,
      });
      write(path.join(runDir, 'metrics.json'), m);
    } catch (e) {
      try { writeFileSync(path.join(runDir, 'metrics-error.txt'), `${e.stack || e.message}\n`); } catch { /* nothing more to do */ }
      exitCode = 1;
    }
    return { status, exitCode, n, runDir };
  } finally {
    freeLock(dir);
  }
}

/** An error for a refused rescan or run-b (the command gives exit 2 for it); `missing` marks a run with no log or no metrics. */
const refuse = (msg, missing = false) => Object.assign(new Error(msg), { refused: true, missing });

/**
 * Measures B run `n` of the sandbox `dir` again from its log, with today's rules: `activeMin` (activeMinutes() of
 * logActivity()) and the leak scan (with the run tree). The old `leak` goes to `leakBefore` (only when it is not there
 * yet, so a second rescan keeps the first old value); every other key stays. Takes the sandbox lock before it reads
 * ticket.json, the log and the metrics, and holds it through the write. The needles come from today's worktrees of
 * `repo` and the `deny` paths of the target (ticket.json `target`, read from the targets file of `root`).
 * Gives `{ n, activeMin, leak, leakBefore }`. Throws a refused error (`refused` true) on a busy lock, and also with
 * `missing` true for a run with no `log.jsonl` or no `metrics.json`.
 */
export function rescanRun({ dir, n, repo, root = null, run = defaultRun }) {
  try { takeLock(dir, 'rescan'); } catch (e) { throw refuse(e.message); }
  try {
    let ticket;
    try { ticket = JSON.parse(readFileSync(path.join(dir, 'ticket.json'), 'utf8')); } catch { throw refuse(`no sandbox in ${dir}: run prepare first`); }
    const runDir = path.join(dir, 'runs', `b-${n}`);
    let logText;
    try { logText = readFileSync(path.join(runDir, 'log.jsonl'), 'utf8'); } catch { throw refuse(`b-${n} has no log.jsonl`, true); }
    const file = path.join(runDir, 'metrics.json');
    let m;
    try { m = JSON.parse(readFileSync(file, 'utf8')); } catch { throw refuse(`b-${n} has no metrics.json`, true); }
    const target = ticket.target ? targetOf(root, ticket.target) : null;
    const others = [...otherWorktrees(repo, run), ...(target?.deny ?? [])];
    const needles = leakNeedles({ repo, pr: ticket.pr, sandbox: dir, own: `b-${n}`, others, tree: path.join(runDir, 'tree') });
    const active = activeMinutes(logActivity(logText));
    const leakBefore = m.leakBefore !== undefined ? m.leakBefore : (m.leak ?? null);
    const out = { ...m, activeMin: active === null ? null : Math.round(active * 10) / 10, leak: leakScan(scanLog(logText).toolUses, needles), leakBefore };
    // a metrics file of an older shape: activeMin goes after wallMin, as buildMetrics() writes it
    const ordered = {};
    for (const [k, v] of Object.entries(out)) {
      if (k === 'activeMin' && 'wallMin' in out) continue;
      ordered[k] = v;
      if (k === 'wallMin') ordered.activeMin = out.activeMin;
    }
    writeMetrics(file, ordered);
    return { n, activeMin: ordered.activeMin, leak: ordered.leak, leakBefore: ordered.leakBefore };
  } finally {
    freeLock(dir);
  }
}
