#!/usr/bin/env node
// check-slot.mjs — run the full or the end-to-end test suite in a machine-wide check slot.
//
//   node .claude/scripts/check-slot.mjs full [<arg> ...]
//   node .claude/scripts/check-slot.mjs e2e [<arg> ...]
//
// The suite command comes from <repo root>/.claude/bootstrap.json when the script runs:
// full → stack.commands.test, e2e → stack.commands.testE2e. All worktrees of all projects on the
// machine share one pool of slots, so heavy suites take turns and do not fail only from load.
//
// - Slot: the script takes one slot file of the pool (default 2 slots). When all slots are held,
//   it waits (one line, a poll each second). It keeps the slot until its command and every
//   process of the command's process groups ended.
// - Workers: with a slot, the suite gets max(1, floor(cores ÷ (running + 1))) workers, where
//   running is the count of the other held slots. The mark <workers> in the command gets that
//   number, and the child gets it in CHECK_SLOT_WORKERS. A command without the mark runs as it is.
// - Shards: pipeline.shards.<suite> (a whole number 1–16, default 1) runs that many children at
//   the same time in the one slot, each with <shard> = 1…n, <shards> = n and
//   max(1, floor(workers ÷ n)) workers. Their output is printed after each shard ended, in order.
// - No slot: a call with extra arguments (a file filter) runs at once ("filtered run"); also in CI
//   (CI set to a value other than empty, false or 0) and inside a slot (CHECK_SLOT_HELD=1); and
//   when the pool folder cannot be written ("pool: <error code>").
// - The command runs through /bin/sh -c, in its own process group. The child shell writes its
//   group id to the groups file of the slot before the suite starts.
//
// Exit code: the exit code of the command (shards: 0 when every shard exits 0, else the exit code
// of the first failed shard in shard order); a child stopped by a signal → 128 + the signal
// number; 2 on usage, a missing or empty command, a bad .claude/bootstrap.json, a bad
// pipeline.shards value (also a value over 1 with no <shard> in the command), a bad mark, a command that calls check-slot.mjs, or a folder outside a
// git work tree, or an error of the wrapper itself (for example a temp folder it cannot make,
// with the line "[check-slot] cannot run: <error>"); 127 when /bin/sh cannot start.
//
// Environment: CHECK_SLOTS (slot count 1–16, default 2), CHECK_SLOT_DIR (pool folder, default
// ~/.cache/claude-check-slots), CHECK_SLOT_CORES (test hook: the core count),
// CHECK_SLOT_HEARTBEAT_MS (test hook, default 5000), CHECK_SLOT_STALE_MS (test hook, default
// 30000). The child gets CHECK_SLOT_HELD=1 and CHECK_SLOT_WORKERS=<workers>.
//
// Pool files: slot-<k>.lock (JSON {"pid": <owner pid>, "start": <owner start time, the text of
// ps -o lstart=>}, made complete through a temp file and a hard link, touched every 5 s by its
// owner), slot-<k>.groups (one process group id per line), reclaim.lock/ (a folder with one token
// file; only its holder deletes a stale slot; it also deletes the reclaim.lock.old-*/ folders
// whose token is older than 10 s).
// A slot is stale when its file is older than 2 hours; or when its owner is gone, its file is
// older than 30 s and no group of its groups file is alive; or when its text is not valid JSON and
// its file is older than 30 s. The owner is gone when its PID is not alive, or (file older than
// 30 s) when the process with that PID has another start time (a reused PID). A live owner keeps
// its slot.
//
// The same in every repo that has this script (template: claude-config skills/bootstrap-project).
import { spawn, execFileSync } from 'node:child_process';
import {
  readFileSync, writeFileSync, mkdirSync, linkSync, rmSync, readdirSync, statSync, utimesSync,
  renameSync, openSync, closeSync, mkdtempSync, realpathSync, createReadStream,
} from 'node:fs';
import { once } from 'node:events';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
// explicit imports: a repo whose ESLint config has no Node globals still lints this file
import process from 'node:process';
import console from 'node:console';

const SUITES = { full: 'test', e2e: 'testE2e' };
const MARKS = ['<workers>', '<shard>', '<shards>'];
const MAX_AGE_MS = 2 * 60 * 60 * 1000;
const RECLAIM_STALE_MS = 10 * 1000;
const KILL_WAIT_MS = 10 * 1000;
const POLL_MS = 1000;
const GROUP_POLL_MS = 200;
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'];
const PREFIX = '[check-slot] ';
const USAGE = 'usage: node .claude/scripts/check-slot.mjs <full|e2e> [<arg> ...]';

const say = (msg) => console.error(PREFIX + msg);
const wholeIn = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const envWhole = (v, lo) => (/^\d+$/.test(String(v ?? '')) && Number(v) >= lo ? Number(v) : null);
const signalCode = (sig) => 128 + (os.constants.signals[sig] || 0);

/** Parses the command line. Returns { suite, extra } or { usage: true }. The suite must be full or e2e. */
export function parseArgs(argv) {
  const [suite, ...extra] = argv;
  if (!Object.hasOwn(SUITES, suite ?? '')) return { usage: true };
  return { suite, extra };
}

/** Returns the trimmed suite command of the answers (full → stack.commands.test, e2e → stack.commands.testE2e), or null when it is missing or empty. */
export function suiteCommand(answers, suite) {
  const c = answers?.stack?.commands?.[SUITES[suite]];
  return typeof c === 'string' && c.trim() ? c.trim() : null;
}

/** Returns a reason when the command has a mark other than <workers>, <shard>, <shards>, or calls check-slot.mjs. Returns null when the command is good. */
export function commandProblem(cmd) {
  if (cmd.includes('check-slot.mjs')) return 'the command calls check-slot.mjs itself';
  const bad = (cmd.match(/<[^<>\s]*>/g) || []).filter((m) => !MARKS.includes(m));
  if (bad.length) return `the command has the mark ${bad[0]}; only ${MARKS.join(', ')} are allowed`;
  return null;
}

/** Returns the shard count of the suite: pipeline.shards.<suite>, or 1 when it is missing. Throws when the value is not a whole number from 1 to 16. */
export function shardCount(answers, suite) {
  const shards = answers?.pipeline?.shards;
  if (shards === undefined || shards === null) return 1;
  if (typeof shards !== 'object' || Array.isArray(shards)) throw new Error('pipeline.shards must be an object');
  const v = shards[suite];
  if (v === undefined) return 1;
  if (!wholeIn(v, 1, 16)) throw new Error(`pipeline.shards.${suite} must be a whole number from 1 to 16`);
  return v;
}

/** Returns the fair worker share: max(1, floor(cores ÷ (running + 1))). */
export function fairShare(cores, running) {
  return Math.max(1, Math.floor(cores / (running + 1)));
}

/** Replaces every <workers>, <shard> and <shards> mark of the command with the given values. */
export function fillMarks(cmd, { workers, shard, shards }) {
  return cmd.replaceAll('<workers>', String(workers)).replaceAll('<shard>', String(shard)).replaceAll('<shards>', String(shards));
}

/** Returns the slot count: CHECK_SLOTS when it is a whole number from 1 to 16, else 2. */
export function slotCount(env) {
  const n = envWhole(env?.CHECK_SLOTS, 1);
  return n !== null && n <= 16 ? n : 2;
}

/**
 * Returns true when a slot is stale. info is the parsed slot file ({ pid, start }) or null for a
 * bad text; ageMs is the age of the file time; groups are the group ids of the groups file.
 * alive(pid) and groupAlive(pgid) tell if a process or a process group still runs.
 * sameProcess(info) tells if the live process with info.pid is still the owner (its start time
 * is info.start); it is asked only for a file older than staleMs, because the heartbeat keeps
 * the file of a real owner fresh. A live PID of another process (a reused PID) is no owner.
 */
export function isStale({ info, ageMs, groups }, { alive, groupAlive, staleMs, sameProcess = () => true }) {
  if (ageMs > MAX_AGE_MS) return true;
  if (!info) return ageMs > staleMs;
  if (alive(info.pid) && (ageMs <= staleMs || sameProcess(info))) return false;
  if (ageMs <= staleMs) return false;
  return !groups.some((g) => groupAlive(g));
}

/**
 * Returns the start time of the process as the text of `ps -o lstart=`, or null when ps cannot
 * tell (no such process, no ps). The text is compared, never parsed.
 */
export function startOf(pid) {
  try {
    const out = execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, LC_ALL: 'C' } }).trim();
    return out || null;
  } catch {
    return null;
  }
}

/** Returns false only when the slot file names a start time and the process with its PID has another one (a reused PID). */
export function sameProcess(info) {
  if (!info?.start) return true;
  const now = startOf(info.pid);
  return now === null || now === info.start;
}

/** Returns true when the process with this PID runs (EPERM counts as alive). */
export function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
}

/** Returns true when the process group has a process (EPERM counts as alive). */
export function groupAlive(pgid) {
  try {
    process.kill(-pgid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
}

/** Reads a slot file. Returns { info, ageMs } (info null for a bad text), or null when the file is gone. */
function readSlot(file) {
  let text, st;
  try {
    st = statSync(file);
    text = readFileSync(file, 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
  let info = null;
  try {
    const j = JSON.parse(text);
    if (j && Number.isInteger(j.pid) && j.pid > 0) info = typeof j.start === 'string' && j.start ? { pid: j.pid, start: j.start } : { pid: j.pid };
  } catch { /* bad text: info stays null */ }
  return { info, ageMs: Date.now() - st.mtimeMs };
}

/** Reads the group ids of a groups file. A missing file gives []. */
function readGroups(file) {
  let text;
  try { text = readFileSync(file, 'utf8'); } catch { return []; }
  return text.split('\n').map((l) => l.trim()).filter((l) => /^\d+$/.test(l)).map(Number).filter((n) => n > 1);
}

const groupsOf = (lockFile) => lockFile.replace(/\.lock$/, '.groups');
const slotFiles = (dir) => readdirSync(dir).filter((f) => /^slot-\d+\.lock$/.test(f));

/** Returns true when the slot file is stale now (a file that is gone is not). */
function slotIsStale(file, staleMs) {
  const s = readSlot(file);
  if (!s) return false;
  return isStale({ info: s.info, ageMs: s.ageMs, groups: readGroups(groupsOf(file)) }, { alive: isAlive, groupAlive, staleMs, sameProcess });
}

const token = () => `${process.pid}-${randomBytes(6).toString('hex')}`;

/** Returns the newest time (ms) of the token files of a reclaim lock folder, or the folder time when it has none. Null when the folder is gone. */
function lockTime(lockDir) {
  try {
    const tokens = readdirSync(lockDir);
    const times = tokens.map((t) => { try { return statSync(path.join(lockDir, t)).mtimeMs; } catch { return null; } }).filter((x) => x !== null);
    return times.length ? Math.max(...times) : statSync(lockDir).mtimeMs;
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
}

/**
 * Puts a moved reclaim lock back when its token is younger than 10 s (a fresh lock was moved by
 * mistake); else removes the moved folder. Returns true when it put the lock back.
 * The put-back makes a new reclaim.lock with mkdir (it fails when another caller made one in the
 * meantime, so a fresh lock of a third caller is never replaced), then moves the token files in.
 */
export function restoreIfFresh(moved, dir) {
  const t = lockTime(moved);
  if (t === null) return false;
  if (Date.now() - t <= RECLAIM_STALE_MS) {
    const lockDir = path.join(dir, 'reclaim.lock');
    try {
      mkdirSync(lockDir);
    } catch {
      // another caller holds a new lock: leave the moved folder (reclaim() deletes it later);
      // its holder then finds no token and removes nothing
      return false;
    }
    try {
      for (const f of readdirSync(moved)) renameSync(path.join(moved, f), path.join(lockDir, f));
      rmSync(moved, { recursive: true, force: true });
    } catch { /* a token that did not move: its holder removes nothing */ }
    return true;
  }
  rmSync(moved, { recursive: true, force: true });
  return false;
}

/**
 * Breaks the reclaim lock of the pool when its token (or, with no token, the folder) is older
 * than 10 s at the time now. Returns true when it broke the lock.
 */
export function breakReclaimLock(dir, now = Date.now()) {
  const lockDir = path.join(dir, 'reclaim.lock');
  const t = lockTime(lockDir);
  if (t === null || now - t <= RECLAIM_STALE_MS) return false;
  const moved = path.join(dir, `reclaim.lock.old-${token()}`);
  try {
    renameSync(lockDir, moved);
  } catch (e) {
    if (e.code === 'ENOENT') return false; // another caller won
    throw e;
  }
  return !restoreIfFresh(moved, dir);
}

/**
 * Frees the stale slots of the pool, under the reclaim lock. Also deletes the temp files of dead
 * PIDs and the moved reclaim locks (reclaim.lock.old-*) whose token is older than 10 s.
 * Returns the count of slots it freed (0 when another caller holds the lock). Before each slot it
 * checks that its token is still in the lock (and touches it); a lock that was broken while it
 * stalled ends the reclaim. beforeSlot (test hook) is called with the lock folder before each slot.
 */
export function reclaim(dir, staleMs, { beforeSlot } = {}) {
  const lockDir = path.join(dir, 'reclaim.lock');
  try {
    mkdirSync(lockDir);
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    breakReclaimLock(dir);
    return 0;
  }
  const mine = path.join(lockDir, token());
  // true while the token is still in the lock; a holder that stalled over 10 s can lose the lock
  const holds = () => { try { const t = new Date(); utimesSync(mine, t, t); return true; } catch { return false; } };
  let freed = 0;
  try {
    writeFileSync(mine, '');
    for (const f of slotFiles(dir)) {
      const file = path.join(dir, f);
      // read again inside the lock, and stop when the lock was broken
      beforeSlot?.(lockDir);
      if (!holds()) break;
      if (!slotIsStale(file, staleMs)) continue;
      if (!holds()) break;
      rmSync(groupsOf(file), { force: true });
      rmSync(file, { force: true });
      freed++;
    }
    for (const f of readdirSync(dir)) {
      const m = f.match(/^\.tmp-(\d+)-\d+$/);
      if (m && !isAlive(Number(m[1]))) rmSync(path.join(dir, f), { force: true });
      // a moved lock that could not be put back (restoreIfFresh) has no other cleanup
      if (f.startsWith('reclaim.lock.old-')) {
        const t = lockTime(path.join(dir, f));
        if (t !== null && Date.now() - t > RECLAIM_STALE_MS) rmSync(path.join(dir, f), { recursive: true, force: true });
      }
    }
  } finally {
    let own = false;
    try { statSync(mine); own = true; } catch { /* the lock was broken: not ours any more */ }
    if (own) rmSync(lockDir, { recursive: true, force: true });
  }
  return freed;
}

/** Returns the count of the held slots of the pool that are not stale, without the file own. */
function countRunning(dir, staleMs, own) {
  let n = 0;
  for (const f of slotFiles(dir)) {
    const file = path.join(dir, f);
    if (file === own) continue;
    const s = readSlot(file);
    if (s && !isStale({ info: s.info, ageMs: s.ageMs, groups: readGroups(groupsOf(file)) }, { alive: isAlive, groupAlive, staleMs, sameProcess })) n++;
  }
  return n;
}

let ownStartText;
/** Returns the start time of this process (startOf), read once. */
function ownStart() {
  if (ownStartText === undefined) ownStartText = startOf(process.pid);
  return ownStartText;
}

/**
 * Tries to take a free slot k = 1…slots. The slot file is made complete before it appears.
 * Returns { file, groupsFile, k, running }, or null when no slot is free.
 */
export function tryAcquire(dir, slots, staleMs) {
  const start = ownStart();
  const text = JSON.stringify(start ? { pid: process.pid, start } : { pid: process.pid }) + '\n';
  for (let k = 1; k <= slots; k++) {
    const tmp = path.join(dir, `.tmp-${process.pid}-${k}`);
    const file = path.join(dir, `slot-${k}.lock`);
    let got = false;
    try {
      writeFileSync(tmp, text);
      linkSync(tmp, file);
      got = true;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    } finally {
      rmSync(tmp, { force: true });
    }
    if (!got) continue;
    const groupsFile = groupsOf(file);
    try {
      writeFileSync(groupsFile, '');
      return { file, groupsFile, k, running: countRunning(dir, staleMs, file) };
    } catch (e) {
      // give the slot back: the caller runs with no slot (pool error)
      // each on its own: a failed delete is freed by the reclaim 30 s after this process ended
      try { rmSync(groupsFile, { force: true }); } catch { /* see above */ }
      try { rmSync(file, { force: true }); } catch { /* see above */ }
      throw e;
    }
  }
  return null;
}

/** Returns true when the slot file names this process. */
function ownsSlot(file) {
  try { return JSON.parse(readFileSync(file, 'utf8'))?.pid === process.pid; } catch { return false; }
}

/** Gives the slot back: deletes its groups file, then its slot file, only when the slot file still names this process. */
function release(slot) {
  if (!slot || !ownsSlot(slot.file)) return;
  rmSync(slot.groupsFile, { force: true });
  rmSync(slot.file, { force: true });
}

/** Waits for a slot. Returns the slot, { stopped: true } when a signal came, or { poolError: code }. */
async function acquire(dir, slots, staleMs, ctl) {
  const t0 = Date.now();
  let waited = false;
  for (;;) {
    if (ctl.signal) return { stopped: true };
    try {
      mkdirSync(dir, { recursive: true });
      reclaim(dir, staleMs);
      const slot = tryAcquire(dir, slots, staleMs);
      if (slot) {
        if (ctl.signal) { release(slot); return { stopped: true }; }
        if (waited) say(`got a slot after ${Math.round((Date.now() - t0) / 1000)}s`);
        return slot;
      }
    } catch (e) {
      return { poolError: e.code || 'error' };
    }
    if (!waited) { say(`all ${slots} check slots are in use (other worktrees); waiting…`); waited = true; }
    try { await sleep(POLL_MS, undefined, { signal: ctl.abort.signal }); } catch { /* a signal ended the wait */ }
  }
}

/** Waits until the process group is empty: SIGTERM after the direct child ended, SIGKILL after 10 s. */
async function drainGroup(pgid, first = 'SIGTERM') {
  if (!groupAlive(pgid)) return;
  try { process.kill(-pgid, first); } catch { /* gone */ }
  const until = Date.now() + KILL_WAIT_MS;
  while (groupAlive(pgid) && Date.now() < until) await sleep(GROUP_POLL_MS);
  if (!groupAlive(pgid)) return;
  try { process.kill(-pgid, 'SIGKILL'); } catch { /* gone */ }
  while (groupAlive(pgid)) await sleep(GROUP_POLL_MS);
}

/** Starts one child shell in its own process group. Returns { child, done } where done gives the exit code. */
function startChild(cmd, groupsArg, extra, { cwd, env, stdio }) {
  const script = `printf "%s\\n" "$$" >> "$1"; shift; ${cmd} "$@"`;
  const child = spawn('/bin/sh', ['-c', script, 'sh', groupsArg, ...extra], { cwd, env, stdio, detached: true });
  const done = new Promise((resolve) => {
    let settled = false;
    child.once('error', (e) => { if (!settled) { settled = true; say(`cannot start /bin/sh: ${e.message}`); resolve(127); } });
    child.once('exit', (code, sig) => { if (!settled) { settled = true; resolve(code ?? signalCode(sig)); } });
  });
  return { child, done };
}

/**
 * Copies a shard output file to stdout in chunks, so a large log does not go into memory.
 * Adds a newline when the file does not end with one. A missing file writes nothing.
 */
async function copyOut(file) {
  let last = 10;
  try {
    for await (const chunk of createReadStream(file)) {
      if (chunk.length) last = chunk[chunk.length - 1];
      if (!process.stdout.write(chunk)) await once(process.stdout, 'drain');
    }
  } catch { /* no output */ }
  if (last !== 10) process.stdout.write('\n');
}

/** Reads and checks the answers of the repo. Returns { cmd, shards } or { error }. */
function loadSuite(root, suite) {
  const file = path.join(root, '.claude', 'bootstrap.json');
  let answers;
  try {
    answers = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    return { error: `${suite}: cannot read .claude/bootstrap.json (${e.code || e.message})` };
  }
  const cmd = suiteCommand(answers, suite);
  if (cmd === null) return { error: `${suite}: the command is not available yet (stack.commands.${SUITES[suite]} in .claude/bootstrap.json)` };
  const problem = commandProblem(cmd);
  if (problem) return { error: `${suite}: ${problem} (stack.commands.${SUITES[suite]})` };
  let shards;
  try {
    shards = shardCount(answers, suite);
  } catch (e) {
    return { error: `${suite}: ${e.message}` };
  }
  // without <shard>, every shard would run the whole suite
  if (shards > 1 && !cmd.includes('<shard>')) return { error: `${suite}: pipeline.shards.${suite} is ${shards}, but stack.commands.${SUITES[suite]} has no <shard> mark` };
  return { cmd, shards };
}

/** Returns the reason for a run with no slot (filtered run, CI, nested), or null when the run takes a slot. */
function noSlotReason(extra, env) {
  if (extra.length) return 'filtered run';
  const ci = String(env.CI ?? '');
  if (ci !== '' && ci !== 'false' && ci !== '0') return 'CI';
  if (env.CHECK_SLOT_HELD === '1') return 'nested';
  return null;
}

/** Runs the suite of argv in a check slot. Returns the exit code. */
export async function main(argv, env = process.env, cwd = process.cwd()) {
  const a = parseArgs(argv);
  if (a.usage) { console.error(USAGE); return 2; }
  let root;
  try {
    root = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch {
    say(`${a.suite}: ${cwd} is not inside a git work tree`);
    return 2;
  }
  const s = loadSuite(root, a.suite);
  if (s.error) { say(s.error); return 2; }

  const ctl = { signal: null, abort: new AbortController(), groups: [] };
  const onSignal = (sig) => {
    if (!ctl.signal) ctl.signal = sig;
    ctl.abort.abort();
    for (const g of ctl.groups) { try { process.kill(-g, sig); } catch { /* gone */ } }
  };
  const handlers = SIGNALS.map((sig) => [sig, () => onSignal(sig)]);
  for (const [sig, h] of handlers) process.on(sig, h);

  let slot = null;
  let heartbeat = null;
  try {
    const cores = envWhole(env.CHECK_SLOT_CORES, 1) ?? (os.availableParallelism?.() ?? os.cpus().length);
    const staleMs = envWhole(env.CHECK_SLOT_STALE_MS, 1) ?? 30000;
    const heartbeatMs = envWhole(env.CHECK_SLOT_HEARTBEAT_MS, 1) ?? 5000;
    const slots = slotCount(env);
    let reason = noSlotReason(a.extra, env);
    const n = a.extra.length ? 1 : s.shards;
    let workers;
    if (!reason) {
      const dir = env.CHECK_SLOT_DIR || path.join(os.homedir(), '.cache', 'claude-check-slots');
      const got = await acquire(dir, slots, staleMs, ctl);
      if (got.stopped) return signalCode(ctl.signal);
      if (got.poolError) reason = `pool: ${got.poolError}`;
      else {
        slot = got;
        workers = fairShare(cores, slot.running);
        heartbeat = setInterval(() => {
          try { if (ownsSlot(slot.file)) { const t = new Date(); utimesSync(slot.file, t, t); } } catch { /* ignored */ }
        }, heartbeatMs);
        heartbeat.unref();
      }
    }
    if (reason) workers = envWhole(env.CHECK_SLOT_WORKERS, 1) ?? cores;

    const childWorkers = n > 1 ? Math.max(1, Math.floor(workers / n)) : workers;
    const shown = n > 1 ? fillMarks(s.cmd, { workers: childWorkers, shard: '<shard>', shards: n }) : fillMarks(s.cmd, { workers, shard: 1, shards: 1 });
    say(slot ? `slot ${slot.k} of ${slots}, ${workers} workers: ${shown}` : `no slot (${reason}), ${workers} workers: ${shown}`);
    if (ctl.signal) return signalCode(ctl.signal);

    const groupsArg = slot ? slot.groupsFile : '/dev/null';
    const childEnv = { ...env, CHECK_SLOT_HELD: '1', CHECK_SLOT_WORKERS: String(childWorkers) };
    if (n === 1) {
      const filled = fillMarks(s.cmd, { workers, shard: 1, shards: 1 });
      const { child, done } = startChild(filled, groupsArg, a.extra, { cwd: root, env: childEnv, stdio: ['ignore', 'inherit', 'inherit'] });
      if (child.pid) ctl.groups.push(child.pid);
      const code = await done;
      if (child.pid) await drainGroup(child.pid);
      return ctl.signal ? signalCode(ctl.signal) : code;
    }

    const outDir = mkdtempSync(path.join(os.tmpdir(), 'check-slot-'));
    try {
      const runs = [];
      try {
        for (let i = 1; i <= n; i++) {
          const out = path.join(outDir, `shard-${i}.log`);
          const fd = openSync(out, 'w');
          let r;
          try {
            const filled = fillMarks(s.cmd, { workers: childWorkers, shard: i, shards: n });
            r = startChild(filled, groupsArg, [], { cwd: root, env: childEnv, stdio: ['ignore', fd, fd] });
          } finally {
            closeSync(fd);
          }
          if (r.child.pid) ctl.groups.push(r.child.pid);
          runs.push({ ...r, out, drained: r.done.then(async (code) => { if (r.child.pid) await drainGroup(r.child.pid); return code; }) });
        }
      } catch (e) {
        // a setup error: stop the shards that run, and keep the slot until their groups are empty
        for (const r of runs) { if (r.child.pid) { try { process.kill(-r.child.pid, 'SIGTERM'); } catch { /* gone */ } } }
        await Promise.all(runs.map((r) => r.drained));
        throw e;
      }
      const codes = await Promise.all(runs.map((r) => r.drained));
      const failed = [];
      for (let i = 0; i < n; i++) {
        if (codes[i] !== 0) failed.push(i + 1);
        process.stdout.write(`${PREFIX}shard ${i + 1}/${n} exit ${codes[i]}\n`);
        await copyOut(runs[i].out);
      }
      process.stdout.write(`${PREFIX}${a.suite}: ${n} shards, failed: ${failed.length ? failed.join(', ') : 'none'}\n`);
      if (ctl.signal) return signalCode(ctl.signal);
      return failed.length ? codes[failed[0] - 1] : 0;
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  } finally {
    if (heartbeat) clearInterval(heartbeat);
    release(slot);
    for (const [sig, h] of handlers) process.off(sig, h);
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (e) {
    // not a test failure: a setup error of the wrapper (for example a temp folder it cannot make)
    say(`cannot run: ${e.message}`);
    process.exitCode = 2;
  }
}
