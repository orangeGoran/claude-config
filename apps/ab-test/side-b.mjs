// side-b.mjs — side B of the A/B test: a plain `claude -p` with only the ticket text or only the plan text, in its own
// clone with the agent config stripped, a fresh home and a short env allowlist. Guide: docs/ab-test.md, "Side B".

import { spawn } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { poolDirOf } from '../../.claude/scripts/check-slot.mjs';
import { takeLock, freeLock, relabelLock, nextRun, addRun, stripAgentConfig, commitResult, otherWorktrees } from './sandbox.mjs';
import { buildMetrics, diffStat, leakNeedles, writeMetrics } from './metrics.mjs';
import { quotaCheck } from './quota.mjs';
import { startSampler } from './sampler.mjs';

/** The wait (ms) between SIGTERM and SIGKILL of a run's process group (the KILL_WAIT_MS rule of check-slot.mjs). */
export const KILL_WAIT_MS = 10 * 1000;

/** The env keys of the caller that side B gets. Every other key (tokens, CLAUDE_CONFIG_DIR, DASH_*, …) is left out. */
export const ENV_KEYS = ['PATH', 'LANG', 'LC_ALL', 'TERM', 'TMPDIR', 'USER', 'LOGNAME', 'SHELL'];

/** Makes the fresh home of a run: `<dir>/home/Library/Keychains`, a symlink to the real keychains (the Claude Code login). Gives the home path. */
export function makeHome(dir, realHome = os.homedir()) {
  const home = path.join(dir, 'home');
  mkdirSync(path.join(home, 'Library'), { recursive: true });
  symlinkSync(path.join(realHome, 'Library', 'Keychains'), path.join(home, 'Library', 'Keychains'));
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
export function DENY(repo, sandbox, others = []) {
  const abs = (p) => `/${p}/**`;
  const paths = [abs(repo), ...others.map(abs), abs(path.join(sandbox, 'runs', 'a-*')), abs(path.join(sandbox, 'judge'))];
  return [
    'Bash(git push*)', 'Bash(gh *)', 'Bash(curl *)', 'Bash(wget *)', 'Bash(ssh *)', 'Bash(scp *)', 'Bash(sudo *)',
    'Bash(pkill*)', 'Bash(killall*)', 'Bash(rm -rf /*)', 'Bash(rm -rf ~*)', 'WebFetch', 'WebSearch',
    ...paths.flatMap((p) => [`Read(${p})`, `Glob(${p})`, `Grep(${p})`]),
    `Read(/${path.join(sandbox, 'ticket.json')})`,
  ];
}

/** Gives the env of side B: only the ENV_KEYS values of `env` that are set, plus HOME, AB_RUN, CHECK_SLOT_NO_REMOTE and CHECK_SLOT_DIR. */
export function envOf({ env, home, mark }) {
  const out = {};
  for (const k of ENV_KEYS) if (env[k] !== undefined && env[k] !== '') out[k] = env[k];
  return { ...out, HOME: home, AB_RUN: mark, CHECK_SLOT_NO_REMOTE: '1', CHECK_SLOT_DIR: poolDirOf(env) };
}

/** Gives the claude arguments of side B. The prompt goes on stdin. `model` null gives no --model flag (the CLI default). */
export function claudeArgs({ model, repo, sandbox, others = [] }) {
  return ['-p', '--output-format', 'stream-json', '--verbose', ...(model ? ['--model', model] : []),
    '--permission-mode', 'acceptEdits', '--strict-mcp-config',
    '--allowedTools', 'Bash', 'Read', 'Edit', 'Write', 'Glob', 'Grep',
    '--disallowedTools', ...DENY(repo, sandbox, others)];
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
 * `plan` (readPlan(), or null): the prompt is the plan text in place of the ticket text, and `<runDir>/plan.md` keeps it.
 */
export async function runB({ dir, n = null, model = null, env = process.env, repo, maxMinutes = 180, claude = 'claude',
  quota = quotaCheck, sampler = startSampler, quotaEveryMs = 300000, plan = null, deps = {} }) {
  const commit = deps.commitResult ?? commitResult;
  const write = deps.writeMetrics ?? writeMetrics;
  const first = await quota({ port: env.DASH_PORT });
  if (!first.go) return { status: 'stopped: quota', exitCode: 3, n, runDir: null, reason: first.reason };
  const ticket = JSON.parse(readFileSync(path.join(dir, 'ticket.json'), 'utf8'));
  // the other worktrees of the main checkout can hold the merged code: denied to the session and flagged by the leak scan
  const others = (deps.otherWorktrees ?? otherWorktrees)(repo);
  takeLock(dir, n ? `b-${n}` : 'b-?');
  let runDir = null;
  try {
    const notes = [];
    let status = null, stripId = null, tree = null, smp = null, signal = null, childEnv = null;
    const fds = [];
    const startedAt = Date.now();
    try {
      if (!n) { n = nextRun(dir, 'b'); relabelLock(dir, `b-${n}`); }
      const made = addRun({ dir, ticket: ticket.number, side: 'b', n });
      runDir = made.runDir; tree = made.tree;
      if (plan) writeFileSync(path.join(runDir, 'plan.md'), plan.text);
      stripId = stripAgentConfig(tree);
      const home = makeHome(runDir);
      // the pool folder of the session's env (CHECK_SLOT_DIR below), so the sampler sees the tickets of the session
      smp = sampler({ mark: `${ticket.number}-b-${n}`, sandbox: realpathSync(dir), poolDir: poolDirOf(env) });
      childEnv = envOf({ env, home, mark: `${ticket.number}-b-${n}` });
      fds.push(openSync(path.join(runDir, 'log.jsonl'), 'w'));
      fds.push(openSync(path.join(runDir, 'stderr.txt'), 'w'));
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
      const child = spawn(claude, claudeArgs({ model, repo: real(repo), sandbox: real(dir), others: others.map(real) }),{ cwd: tree, env: childEnv, detached: true, stdio: ['pipe', out, err] });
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
          const q = await quota({ port: env.DASH_PORT });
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
      try { resultCommit = commit(tree); } catch (e) { notes.push(`result commit: ${e.message}`); }
      try { diff = diffStat(tree, stripId, resultCommit ?? 'HEAD'); } catch (e) { notes.push(`diff: ${e.message}`); }
    }
    let exitCode = exitCodeOf(status, signal);
    try {
      const m = buildMetrics({
        ticket: ticket.number, pr: ticket.pr, side: 'b', n, base: ticket.base, startedAt, endedAt, status, logText,
        projectsDir: path.join(runDir, 'home', '.claude', 'projects'),
        needles: leakNeedles({ repo, pr: ticket.pr, sandbox: dir, own: `b-${n}`, others }), load, diff, resultCommit, notes, plan,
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
