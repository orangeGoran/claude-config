#!/usr/bin/env node
// check-slot.mjs — run a test command in the machine-wide test line, with a core budget.
//
//   node .claude/scripts/check-slot.mjs full [<arg> ...]
//   node .claude/scripts/check-slot.mjs e2e [<arg> ...]
//   node .claude/scripts/check-slot.mjs one <path> [<path or option> ...]
//   node .claude/scripts/check-slot.mjs wait <output file>
//
// Every run of full, e2e or one ends with the stdout line "[check-slot] done: exit <code>".
// wait: waits for a run that was started in the background. It reads the output file every 2 s
// until it has that line (or the line "[exited with code <n>]" of the Claude Bash tool), prints
// the last 40 lines and exits with the exit code of the run. After 540 s (CHECK_SLOT_WAIT_MS) it
// exits 124 with "still running: run the same wait again"; a missing file or bad arguments exit 2.
// A Bash call of wait stays below the 10-minute limit of a foreground call. Use it, never a
// sleep or until loop that greps the output file.
//
// The command comes from <repo root>/.claude/bootstrap.json when the script runs: full →
// stack.commands.test, e2e → stack.commands.testE2e, one → stack.commands.testScoped. All
// worktrees of all projects on the machine share one line, so the running tests of the machine
// together hold at most the core budget.
//
// - The line: each run puts one ticket per part in the line (one hold of the line lock, in part
//   order). The line order is the ticket number order. The first waiting ticket starts when its
//   cores fit: min(need, budget) ≤ budget − the cores in use, or nothing is in use. When it does
//   not fit, it is the blocker: the check writes the time "blocked" into its ticket once, and
//   while the blocker waits less than the backfill time (CHECK_SLOT_BACKFILL_MS, default 2
//   minutes; 0 = never), the later waiting tickets that fit start in the free cores, in number
//   order. After that time only a later ticket that holds at most the reserve (see the need)
//   starts before it, and only while all such small tickets together hold at most the reserve;
//   so the running suites end and the blocker gets its cores. A part runs only when its own ticket started; it gives the ticket
//   back after its command and every process of its process group ended.
// - The budget: CHECK_SLOT_BUDGET (test hook), else <pool>/budget.json ({"cores": <n>}, read at
//   each check), else max(1, floor(cores ÷ 2), cores − 4); never more than the core count.
//   Running tickets keep their cores when the budget drops; only new starts use the new budget.
// - The need: a full or e2e suite uses the suite budget: the budget − the reserve, where the
//   reserve is min(2, floor((budget − 1) ÷ 2)). The reserve lets a one call start next to a
//   running suite; the suite budget stays more than half of the budget, so two suites never run
//   at the same time. A part of a suite with n > 1 shards: min(suite budget, max(2, ceil(suite
//   budget ÷ n))); a suite with no shards: the suite budget; a filtered full or e2e call (extra
//   arguments): min(budget, 2); one: min(budget, 2, the count of its paths), at least 1.
// - Workers: the mark <workers> in the command gets the cores of the ticket, and the child gets
//   them in CHECK_SLOT_WORKERS. A command with no <workers> mark runs with its own worker count;
//   the line still holds its start.
// - Shards: pipeline.shards.<full|e2e> (a whole number 1–16, default 1) cuts the suite into that
//   many parts, each with <shard> = 1…n and <shards> = n. one: an argument that does not start
//   with - and names a file or folder of the repo (also as <path>::<name> or <path>:<line>) is a
//   path, every other argument an option; more
//   than 20 paths are cut into parts of at most 20, each part gets all options, then its paths.
//   With more than one part, the output of each part is printed after the part ended, in order,
//   with the stdout lines "shard <i>/<n> exit <code>" and "<suite>: <n> shards, failed: …".
//   Before that summary line, each failed part gets the line "failing in part <i>/<n> (exit
//   <code>):" and the failing lines of its output (failLines: the "test at <file>:<line>" and
//   "✖" lines of the node:test summary, else each "✖" or "not ok" line; at most 20 per part).
//   A reader of a long output (a cut tool output, or the last 40 lines of wait) finds the
//   failures there. A run of one part prints its output as it comes, with no such block.
// - <file> (one only) becomes the arguments of the part ("$@" in the child shell); with no
//   <file> mark the arguments go after the command.
// - No line: in CI (CI set to a value other than empty, false or 0), inside a line run
//   (CHECK_SLOT_HELD=1), and when the pool folder cannot be written before the tickets are in
//   the line ("pool: <error code>"). Then the command runs at once (the parts of a one run one
//   after the other, shards at the same time). A pool error after the tickets are in the line
//   is tried again at each poll; after CHECK_SLOT_POOL_ERROR_MS the run gives back its waiting
//   tickets, lets the running parts end and exits 2 ("cannot run: pool <error code>").
// - The command runs through /bin/sh -c, in its own process group. The child shell writes its
//   group id to the groups file of its ticket before the command starts.
// - Test workers: when the pool folder has a remote.json of a live local dashboard
//   ({"url": "http://127.0.0.1:<port>", "pid": <n>}) and CHECK_SLOT_NO_REMOTE is not 1, the run loads
//   check-slot-remote.mjs. When the origin has no login, a waiting part (the highest part number first, one offer at a time, at
//   most one offer every CHECK_SLOT_OFFER_GAP_MS after an answer with no worker) is offered to the
//   dashboard. When no worker is free but one is known, the dashboard queues the part (202): the run
//   sends no more offers while the part is queued, reads its entry at each poll, and its ticket stays
//   in the line. A ticket that starts here first, a signal or a lost entry cancels the entry (a lost
//   entry: the next offer after the gap, with the next try id). On a reservation (the offer answer,
//   or a read of the queued part) the run takes the ticket out of the line only while it still waits
//   (withdraw), then confirms (for up to CHECK_SLOT_CONFIRM_MS) and says "part <i>/<n> sent to
//   worker <name>". It reads the job each poll and prints the worker's output as the output of the
//   part (the worker's folder replaced by the root; "output cut: the first <n> bytes are not shown"
//   first when the worker cut it). A lost job says "part <i>/<n>: worker <name> lost (<reason>); in
//   line again" (the dashboard's reason, "dashboard restarted" on a 404, "no answer" after no answer
//   for CHECK_SLOT_LOST_MS; "lost; in line again" when the answer has no valid reason), a refused job "part <i>/<n>: worker <name> refused (<reason>);
//   in line again" (and no more offers in the run); both put the part in the line again. Each offer
//   has os: 'darwin' when the part runs a file with the Mac-only mark (`// test-worker: macos-only`
//   in its first 10 lines; a full or e2e part when the repo has such a file), else 'any'. A signal
//   cancels the jobs on workers. With no remote.json the run does no HTTP call and no git call.
//   The git checks run again before each offer. When they refuse the run, it says once per reason "not offered to
//   test workers (<reason>); waits in the line here" (for example "no commit on origin"). A repo whose submodules did not
//   change spills, and the worker updates them. A run whose tree has changes, or whose HEAD is not on
//   an origin branch, offers with patch: true and the base commit (HEAD when origin has it, else the
//   newest ancestor that origin has). A run with a changed submodule (another commit, or changed or new files in it)
//   offers with patch: "snapshot": only a snapshot of the run folder can carry these files, so it never builds a patch.
//   When it gets no snapshot, it says once per reason "not offered to test workers (changes in a submodule, <reason>);
//   waits in the line here": the reason of the dashboard (for example "no snapshot worker"), "no answer", "run folder
//   changed" (each offers again after the gap), or "no snapshot support" (an older dashboard: no more offers).
//   When a submodule changes after a patch offer, the run cancels that job and offers again. After the reservation (the
//   offer answer, or the read of a queued part) the part is "patching": the patch (local commits, changed tracked files, new files that git does not
//   ignore; at most CHECK_SLOT_PATCH_MAX bytes) is built and sent in the background, then the run
//   withdraws and confirms as above and says "part <i>/<n> sent to worker <name> (with changes)".
//   Each offer also has the root of the run. A reservation with snapshot: true needs no patch: the worker gets the
//   files of the root from the coordinator, and the run withdraws and confirms at once and says "part <i>/<n> sent to
//   worker <name> (snapshot)".
//   A patch that cannot go says "part <i>/<n>: changes too big for a worker; runs here" or "part
//   <i>/<n>: changes not sent (<no coordinator support | patch build failed | upload refused | too
//   slow>); runs here" and makes no more offers ("too slow": the build and the upload passed
//   CHECK_SLOT_PATCH_WINDOW_MS from the offer, or for a queued part from its last read that gave
//   "queued", so the reservation would end first); a full store, a dropped reservation or a network error offers
//   again after the gap. When the line starts the ticket of a patching part, the run cancels its job
//   and runs the part here at once.
//   When remote.json has "ahead": true (the owner's order has a worker above this computer), the run
//   offers its parts with ahead: true before it joins the line (aheadOffers()): a part that a worker takes gets no
//   ticket, and the first part that no worker takes joins the line with the parts after it. A signal before the line
//   join cancels the jobs of the sent parts; a pool error at the join cancels them too, runs no part here
//   and exits 2 ("cannot run: pool <error code>").
// - CHECK_SLOT_PART=<i>/<n> (a full or e2e suite with no arguments): run only shard i of the n
//   shards (n must be the shard count of the suite); a test worker runs one part this way.
//
// Exit code: the exit code of the command (parts: 0 when every part exits 0, else the exit code
// of the first failed part in part order); a child stopped by a signal → 128 + the signal number;
// 2 on usage, one with no path, a missing or empty command, a bad .claude/bootstrap.json, a bad
// pipeline.shards value (also a value over 1 with no <shard> in the command), a bad mark, a
// command that calls check-slot.mjs, a folder outside a git work tree, a lasting pool error, or an
// error of the wrapper itself (the line "[check-slot] cannot run: <error>"); 127 when /bin/sh
// cannot start.
//
// Environment: CHECK_SLOT_DIR (pool folder, default ~/.cache/claude-check-slots), and the test
// hooks CHECK_SLOT_CORES (the core count), CHECK_SLOT_BUDGET (the budget), CHECK_SLOT_HEARTBEAT_MS
// (default 5000), CHECK_SLOT_STALE_MS (default 30000), CHECK_SLOT_POOL_ERROR_MS (default 60000),
// CHECK_SLOT_BACKFILL_MS (default 120000; 0 = a strict line), CHECK_SLOT_OFFER_GAP_MS (default
// 5000), CHECK_SLOT_CONFIRM_MS (default 10000), CHECK_SLOT_LOST_MS (default 30000),
// CHECK_SLOT_PATCH_MAX (bytes of one patch, default 8388608), CHECK_SLOT_PATCH_WINDOW_MS (the time
// from the offer for the patch build and upload together, default 25000);
// CHECK_SLOT_PART (one shard) and CHECK_SLOT_NO_REMOTE=1 (no test workers).
// The child gets CHECK_SLOT_HELD=1 and CHECK_SLOT_WORKERS=<workers>.
//
// Pool files: ticket-<number, 12 digits>.lock (JSON {"pid", "start", "need", "part", "parts",
// "state": "wait" | "run", "cores", "suite", "root", "at", "blocked"}; "start" is the owner start time, the
// text of ps -o lstart=; "cores" only with "run"; "blocked" the time in ms when a waiting ticket
// first did not fit as the first waiting ticket (written once, through a temp file and a rename); "suite" is full, e2e or one, "root" the git root
// of the run, "at" the join time in ms (the line view reads them); made complete through a temp file and a hard link, rewritten to "run"
// through a temp file and a rename, touched every 5 s by its owner), ticket-<number>.groups (one
// process group id per line), line.seq (the last number given), budget.json, reclaim.lock/ (the
// line lock: a folder with one token file). Only the holder of the line lock gives numbers, starts
// a ticket, gives one back or deletes a stale one. A caller tries the lock every 50 ms for up to
// 10 s; a lock whose token is older than 10 s is broken. EPERM, EACCES or EROFS on the lock is a
// pool error. A slot-<k>.lock file of an old wrapper counts as ceil(budget ÷ 2) cores in use.
// A ticket (or an old slot file) is stale when its owner is gone or not proven and its file is
// older than 2 hours; or when its owner is gone, its file is older than 30 s and no group of its
// groups file is alive; or when its text is not valid JSON and its file is older than 30 s.
// The owner is gone when its PID is not alive, or (file older than 30 s) when the process with
// that PID has another start time (a reused PID).
// A live owner with the same start time keeps its ticket at any file age (for example after a
// sleep). After 2 hours the owner is not proven when the file names no start time.
// The grace of a file younger than 30 s never reaches past 2 hours.
// A waiting ticket whose owner is gone is deleted at the next check.
//
// The same in every repo that has this script (template: claude-config skills/bootstrap-project).
import { spawn, execFileSync } from 'node:child_process';
import {
  readFileSync, writeFileSync, mkdirSync, linkSync, rmSync, readdirSync, statSync, utimesSync,
  renameSync, openSync, closeSync, mkdtempSync, realpathSync, createReadStream, existsSync,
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

const SUITES = { full: 'test', e2e: 'testE2e', one: 'testScoped' };
const SUITE_MARKS = ['<workers>', '<shard>', '<shards>'];
const ONE_MARKS = ['<workers>', '<file>'];
const MAX_PATHS = 20;
const MAX_AGE_MS = 2 * 60 * 60 * 1000;
const RECLAIM_STALE_MS = 10 * 1000;
const LOCK_WAIT_MS = 10 * 1000;

/** The age (ms) after which a ticket of a gone owner is stale, when CHECK_SLOT_STALE_MS is not set. */
export const DEFAULT_STALE_MS = 30000;

/** The time (ms) that later tickets may start past a blocked first ticket, when CHECK_SLOT_BACKFILL_MS is not set. */
export const DEFAULT_BACKFILL_MS = 2 * 60 * 1000;

/** Returns the backfill time: CHECK_SLOT_BACKFILL_MS when it is a whole number of at least 0 (0 = no backfill), else the default. */
export function backfillMsOf(env) {
  const v = String(env?.CHECK_SLOT_BACKFILL_MS ?? '');
  return /^\d+$/.test(v) ? Number(v) : DEFAULT_BACKFILL_MS;
}

/** Returns the pool folder: CHECK_SLOT_DIR of env, else ~/.cache/claude-check-slots. */
export function poolDirOf(env) {
  return env?.CHECK_SLOT_DIR || path.join(os.homedir(), '.cache', 'claude-check-slots');
}
const LOCK_POLL_MS = 50;
const KILL_WAIT_MS = 10 * 1000;
const POLL_MS = 1000;
const GROUP_POLL_MS = 200;
const GIVE_BACK_TRIES = 5;
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'];
const PREFIX = '[check-slot] ';
const USAGE = 'usage: node .claude/scripts/check-slot.mjs <full|e2e|one> [<arg> ...] | wait <output file>';
const NO_WORKERS = ' (no <workers> mark: the runner picks its workers)';

const say = (msg) => console.error(PREFIX + msg);
const wholeIn = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const envWhole = (v, lo) => (/^\d+$/.test(String(v ?? '')) && Number(v) >= lo ? Number(v) : null);
const signalCode = (sig) => 128 + (os.constants.signals[sig] || 0);

/** Parses the command line. Returns { suite, extra } or { usage: true }. The suite must be full, e2e or one. */
export function parseArgs(argv) {
  const [suite, ...extra] = argv;
  if (!Object.hasOwn(SUITES, suite ?? '')) return { usage: true };
  return { suite, extra };
}

/** Returns the trimmed command of the suite (full → stack.commands.test, e2e → testE2e, one → testScoped), or null when it is missing or empty. */
export function suiteCommand(answers, suite) {
  const c = answers?.stack?.commands?.[SUITES[suite]];
  return typeof c === 'string' && c.trim() ? c.trim() : null;
}

/**
 * Returns a reason when the command has a mark that its suite does not allow, or calls
 * check-slot.mjs. one allows <workers> and <file>; full and e2e allow <workers>, <shard> and
 * <shards>. Returns null when the command is good.
 */
export function commandProblem(cmd, suite = 'full') {
  if (cmd.includes('check-slot.mjs')) return 'the command calls check-slot.mjs itself';
  const marks = suite === 'one' ? ONE_MARKS : SUITE_MARKS;
  const bad = (cmd.match(/<[^<>\s]*>/g) || []).filter((m) => !marks.includes(m));
  if (bad.length) return `the command has the mark ${bad[0]}; only ${marks.join(', ')} are allowed`;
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

/** Replaces every <workers>, <shard> and <shards> mark of the command with the given values, and every <file> mark with "$@". */
export function fillMarks(cmd, { workers, shard, shards }) {
  return cmd.replaceAll('<workers>', String(workers)).replaceAll('<shard>', String(shard)).replaceAll('<shards>', String(shards)).replaceAll('<file>', '"$@"');
}

/** Returns the command as the stderr lines show it: the marks filled, and the arguments in place of <file> (or after the command when it has no <file>). */
export function shownCommand(cmd, { workers, shard, shards, args = [] }) {
  const c = cmd.replaceAll('<workers>', String(workers)).replaceAll('<shard>', String(shard)).replaceAll('<shards>', String(shards));
  const a = args.join(' ');
  if (c.includes('<file>')) return c.replaceAll('<file>', a);
  return a ? `${c} ${a}` : c;
}

/**
 * Splits the arguments of a one run into paths and options. An argument that does not start
 * with - and names a file or folder of the repo (relative to root) is a path, also with a test
 * selector after it (`<path>::<name>` or `<path>:<line>`); every other argument is an option.
 * Returns { paths, parts }: with 20 paths or fewer one part with the arguments as given; with
 * more, one part per 20 paths, each with all options first, then its paths. Each part is
 * { args, paths } (paths: the count of its paths). No path gives no part.
 */
export function splitArgs(args, root) {
  const base = (a) => a.replace(/::.*$/, '').replace(/:\d+(?::\d+)?$/, '');
  const isPath = (a) => !a.startsWith('-') && (existsSync(path.resolve(root, a)) || existsSync(path.resolve(root, base(a))));
  const paths = args.filter(isPath);
  const options = args.filter((a) => !isPath(a));
  if (!paths.length) return { paths: 0, parts: [] };
  if (paths.length <= MAX_PATHS) return { paths: paths.length, parts: [{ args: [...args], paths: paths.length }] };
  const parts = [];
  for (let i = 0; i < paths.length; i += MAX_PATHS) {
    const chunk = paths.slice(i, i + MAX_PATHS);
    parts.push({ args: [...options, ...chunk], paths: chunk.length });
  }
  return { paths: paths.length, parts };
}

/**
 * Returns the core budget of the machine: CHECK_SLOT_BUDGET (test hook) when it is a whole
 * number of at least 1, else the cores of <dir>/budget.json, else max(1, floor(cores ÷ 2),
 * cores − 4). The result is never more than cores. A missing or bad budget file gives the default.
 */
export function budgetOf(env, cores, dir) {
  let b = envWhole(env?.CHECK_SLOT_BUDGET, 1);
  if (b === null && dir) {
    try {
      const j = JSON.parse(readFileSync(path.join(dir, 'budget.json'), 'utf8'));
      if (Number.isInteger(j?.cores) && j.cores >= 1) b = j.cores;
    } catch { /* missing or bad: the default */ }
  }
  if (b === null) b = Math.max(1, Math.floor(cores / 2), cores - 4);
  return Math.max(1, Math.min(b, cores));
}

/**
 * Returns the cores of the budget that a full or e2e suite can use: the budget − the reserve,
 * with the reserve min(2, floor((budget − 1) ÷ 2)). The reserve lets a one call start next to a
 * running suite. The result stays more than half of the budget, so a second suite does not fit.
 */
export function suiteBudgetOf(budget) {
  return budget - Math.min(2, Math.floor((budget - 1) / 2));
}

/**
 * Returns the cores that one ticket needs. A filtered full or e2e call: min(budget, 2). one:
 * min(budget, 2, paths), at least 1. A suite part with shards > 1: min(suite budget, max(2,
 * ceil(suite budget ÷ shards))). A suite with no shards: the suite budget (suiteBudgetOf).
 */
export function needOf({ suite, shards = 1, paths = 1, filtered = false, budget }) {
  if (suite === 'one') return Math.max(1, Math.min(budget, 2, paths));
  if (filtered) return Math.min(budget, 2);
  const sb = suiteBudgetOf(budget);
  if (shards > 1) return Math.min(sb, Math.max(2, Math.ceil(sb / shards)));
  return sb;
}

/**
 * Returns true when a ticket (or an old slot) is stale. info is the parsed file ({ pid, start })
 * or null for a bad text; ageMs is the age of the file time; groups are the group ids of the
 * groups file. alive(pid) and groupAlive(pgid) tell if a process or a process group still runs.
 * sameProcess(info) tells if the live process with info.pid is still the owner (its start time
 * is info.start); it is asked only for a file older than staleMs, because the heartbeat keeps
 * the file of a real owner fresh. A live PID of another process (a reused PID) is no owner.
 * A live owner with the same start time keeps its ticket at any file age, because a sleep can
 * stop the heartbeat for hours. A file older than 2 hours keeps its ticket only when it names a
 * start time. A ps that gives nothing counts as the same process (the fallback of sameProcess).
 * The grace of a file younger than staleMs never reaches past 2 hours.
 */
export function isStale({ info, ageMs, groups }, { alive, groupAlive, staleMs, sameProcess = () => true }) {
  if (!info) return ageMs > staleMs || ageMs > MAX_AGE_MS;
  const old = ageMs > MAX_AGE_MS;
  const fresh = !old && ageMs <= staleMs;
  if (alive(info.pid) && (fresh || ((!old || info.start) && sameProcess(info)))) return false;
  if (old) return true;
  if (fresh) return false;
  return !groups.some((g) => groupAlive(g));
}

/**
 * Returns the start time of the process as the text of `ps -o lstart=` (LC_ALL=C, TZ=UTC), or
 * null when ps cannot tell (no such process, no ps). The text is compared, never parsed. TZ is
 * fixed so that two wrappers with another TZ in their environment give the same text.
 */
export function startOf(pid) {
  try {
    const out = execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, LC_ALL: 'C', TZ: 'UTC' } }).trim();
    return out || null;
  } catch {
    return null;
  }
}

/**
 * Returns the start times of many processes with one `ps` call: a Map from PID to the text that
 * startOf gives. A PID that ps does not list (the process is gone, or no ps) is not in the Map.
 */
export function startsOf(pids) {
  const map = new Map();
  if (!pids.length) return map;
  let out;
  try {
    out = execFileSync('ps', ['-o', 'pid=,lstart=', '-p', pids.join(',')], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, LC_ALL: 'C', TZ: 'UTC' } });
  } catch (e) {
    // a ps that exits 1 when a PID of the list is gone still prints the rows of the others
    out = typeof e.stdout === 'string' ? e.stdout : '';
  }
  for (const line of out.split('\n')) {
    const m = line.trim().match(/^(\d+)\s+(.+)$/);
    if (m) map.set(Number(m[1]), m[2].trim());
  }
  return map;
}

/** Returns false only when the file names a start time and the process with its PID has another one (a reused PID). */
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

/** Reads a ticket or slot file. Returns { info, data, ageMs } (info and data null for a bad text), or null when the file is gone. */
function readLock(file) {
  let text, st;
  try {
    st = statSync(file);
    text = readFileSync(file, 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
  let info = null;
  let data = null;
  try {
    const j = JSON.parse(text);
    if (j && Number.isInteger(j.pid) && j.pid > 0) {
      info = typeof j.start === 'string' && j.start ? { pid: j.pid, start: j.start } : { pid: j.pid };
      data = j;
    }
  } catch { /* bad text: info stays null */ }
  return { info, data, ageMs: Date.now() - st.mtimeMs };
}

/** Reads the group ids of a groups file. A missing file gives []. */
function readGroups(file) {
  let text;
  try { text = readFileSync(file, 'utf8'); } catch { return []; }
  return text.split('\n').map((l) => l.trim()).filter((l) => /^\d+$/.test(l)).map(Number).filter((n) => n > 1);
}

const groupsOf = (lockFile) => lockFile.replace(/\.lock$/, '.groups');
const slotFiles = (dir) => readdirSync(dir).filter((f) => /^slot-\d+\.lock$/.test(f));
const ticketName = (n) => `ticket-${String(n).padStart(12, '0')}.lock`;
const ticketNumber = (f) => Number(f.match(/^ticket-(\d{12})\.lock$/)?.[1] ?? NaN);
const ticketFiles = (dir) => readdirSync(dir).filter((f) => /^ticket-\d{12}\.lock$/.test(f)).sort();

/** Returns true when the file is stale now (a file that is gone is not). */
function lockIsStale(file, staleMs) {
  const s = readLock(file);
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
 * Makes one try to take the line lock (the folder <dir>/reclaim.lock with a token file).
 * Returns { holds, free }: holds() is true while the token is still in the lock (it also touches
 * the token), free() removes the lock when it is still ours. Returns { busy: true } when another
 * caller holds the lock (it breaks a lock older than 10 s first). Throws on any other error,
 * for example EPERM, EACCES or EROFS (a pool error).
 */
export function tryLineLock(dir) {
  const lockDir = path.join(dir, 'reclaim.lock');
  try {
    mkdirSync(lockDir);
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    breakReclaimLock(dir);
    return { busy: true };
  }
  const mine = path.join(lockDir, token());
  try {
    writeFileSync(mine, '');
  } catch (e) {
    rmSync(lockDir, { recursive: true, force: true });
    throw e;
  }
  // true while the token is still in the lock; a holder that stalled over 10 s can lose the lock
  const holds = () => { try { const t = new Date(); utimesSync(mine, t, t); return true; } catch { return false; } };
  const free = () => {
    let own = false;
    try { statSync(mine); own = true; } catch { /* the lock was broken: not ours any more */ }
    if (own) rmSync(lockDir, { recursive: true, force: true });
  };
  return { holds, free, lockDir };
}

/**
 * Takes the line lock, runs fn(holds) and frees the lock. It tries every 50 ms for up to
 * waitMs (default 10 s) and waits with await, so timers and signal handlers keep running.
 * fn is synchronous and calls holds() before each write. Returns { busy: false, value } with
 * the value of fn, or { busy: true } when it got no lock (or stop() became true while it waited,
 * for example after a signal). Throws the errors of tryLineLock and fn.
 */
export async function withLineLock(dir, fn, { waitMs = LOCK_WAIT_MS, stop } = {}) {
  const t0 = Date.now();
  for (;;) {
    const l = tryLineLock(dir);
    if (!l.busy) {
      try { return { busy: false, value: fn(l.holds) }; } finally { l.free(); }
    }
    if (Date.now() - t0 >= waitMs || stop?.()) return { busy: true };
    await sleep(LOCK_POLL_MS);
  }
}

/**
 * Frees the stale tickets and old slot files of the pool. The caller holds the line lock.
 * Also deletes the temp files of dead PIDs and the moved reclaim locks (reclaim.lock.old-*)
 * whose token is older than 10 s. Before each file it checks holds(); a lock that was broken
 * while it stalled ends the reclaim. beforeSlot (test hook) is called with the lock folder
 * before each file. Returns the count of files it freed.
 */
export function reclaimLocked(dir, staleMs, { beforeSlot, holds = () => true } = {}) {
  const lockDir = path.join(dir, 'reclaim.lock');
  let freed = 0;
  for (const f of [...slotFiles(dir), ...ticketFiles(dir)]) {
    const file = path.join(dir, f);
    // read again inside the lock, and stop when the lock was broken
    beforeSlot?.(lockDir);
    if (!holds()) return freed;
    if (!lockIsStale(file, staleMs)) continue;
    if (!holds()) return freed;
    rmSync(groupsOf(file), { force: true });
    rmSync(file, { force: true });
    freed++;
  }
  for (const f of readdirSync(dir)) {
    const m = f.match(/^\.tmp-(\d+)-/);
    if (m && !isAlive(Number(m[1]))) rmSync(path.join(dir, f), { force: true });
    // a moved lock that could not be put back (restoreIfFresh) has no other cleanup
    if (f.startsWith('reclaim.lock.old-')) {
      const t = lockTime(path.join(dir, f));
      if (t !== null && Date.now() - t > RECLAIM_STALE_MS) rmSync(path.join(dir, f), { recursive: true, force: true });
    }
  }
  return freed;
}

/**
 * Frees the stale tickets and old slot files of the pool, under the line lock (one try).
 * Returns the count of files it freed (0 when another caller holds the lock).
 * beforeSlot (test hook) is called with the lock folder before each file.
 */
export function reclaim(dir, staleMs, { beforeSlot } = {}) {
  const l = tryLineLock(dir);
  if (l.busy) return 0;
  try {
    return reclaimLocked(dir, staleMs, { beforeSlot, holds: l.holds });
  } finally {
    l.free();
  }
}

/**
 * Returns the cores of the running tickets that are not stale and hold at most max cores each
 * (the small tickets that fit in the reserve, see suiteBudgetOf).
 */
export function smallCoresInUse(dir, staleMs, max) {
  let used = 0;
  for (const f of ticketFiles(dir)) {
    const file = path.join(dir, f);
    const s = readLock(file);
    if (!s || s.data?.state !== 'run' || lockIsStale(file, staleMs)) continue;
    const c = Number.isInteger(s.data.cores) && s.data.cores > 0 ? s.data.cores : 1;
    if (c <= max) used += c;
  }
  return used;
}

/**
 * Returns the cores in use in the pool: the sum of the cores of the running tickets that are
 * not stale, plus ceil(budget ÷ 2) for each old slot-<k>.lock file that is not stale.
 */
export function coresInUse(dir, staleMs, budget) {
  let used = 0;
  for (const f of ticketFiles(dir)) {
    const file = path.join(dir, f);
    const s = readLock(file);
    if (!s || s.data?.state !== 'run' || lockIsStale(file, staleMs)) continue;
    used += Number.isInteger(s.data.cores) && s.data.cores > 0 ? s.data.cores : 1;
  }
  used += liveOldSlots(dir, staleMs) * Math.ceil(budget / 2);
  return used;
}

/**
 * Returns the count of old slot-<k>.lock files in the pool that can be read and are not stale.
 * A file that is gone when it is read does not count. A missing folder gives 0.
 */
export function liveOldSlots(dir, staleMs) {
  let files;
  try { files = slotFiles(dir); } catch (e) { if (e.code === 'ENOENT') return 0; throw e; }
  let n = 0;
  for (const f of files) {
    const file = path.join(dir, f);
    if (readLock(file) && !lockIsStale(file, staleMs)) n++;
  }
  return n;
}

/**
 * Returns the tickets of the line that are not stale, in number order. Each item is
 * { number, pid, state, need, cores, part, parts, suite, root, at }; a value that the file does
 * not have is null. A file that is gone, has a bad text or is stale is skipped. A missing folder
 * gives [].
 */
export function lineTickets(dir, staleMs) {
  let files;
  try { files = ticketFiles(dir); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  const out = [];
  for (const f of files) {
    const file = path.join(dir, f);
    const s = readLock(file);
    if (!s?.data || lockIsStale(file, staleMs)) continue;
    const d = s.data;
    const v = (k) => (d[k] === undefined ? null : d[k]);
    out.push({
      number: ticketNumber(f), pid: d.pid, state: v('state'), need: v('need'), cores: v('cores'),
      part: v('part'), parts: v('parts'), suite: v('suite'), root: v('root'), at: v('at'),
    });
  }
  return out;
}

let ownStartText;
/** Returns the start time of this process (startOf), read once. */
function ownStart() {
  if (ownStartText === undefined) ownStartText = startOf(process.pid);
  return ownStartText;
}

/** Returns the last number of the line: the highest of line.seq and the ticket numbers of the pool. */
function lastNumber(dir) {
  let top = 0;
  try {
    const v = Number(readFileSync(path.join(dir, 'line.seq'), 'utf8').trim());
    if (Number.isInteger(v) && v > 0) top = v;
  } catch { /* no counter yet */ }
  for (const f of ticketFiles(dir)) top = Math.max(top, ticketNumber(f));
  return top;
}

/**
 * Puts one ticket per part in the line, in part order. The caller holds the line lock.
 * parts is a list of { need, part, parts, suite, root }. It takes the next numbers (1 + the
 * highest of line.seq and the ticket numbers), writes line.seq first, then each ticket with state
 * "wait", the suite, the root and the join time "at" (a temp file and a hard link). A ticket name
 * that exists already makes it take new numbers.
 * Returns the tickets ({ number, file, groupsFile, need, part, parts }), or null when holds()
 * says that the lock was lost. On an error it deletes the tickets it wrote and throws.
 * afterSeq (test hook) is called after line.seq was written.
 */
export function enqueue(dir, parts, { afterSeq, holds = () => true } = {}) {
  const start = ownStart();
  for (;;) {
    const first = lastNumber(dir) + 1;
    if (!holds()) return null;
    writeFileSync(path.join(dir, 'line.seq'), `${first + parts.length - 1}\n`);
    const made = [];
    const drop = () => { for (const t of made) rmSync(t.file, { force: true }); };
    let taken = false;
    try {
      afterSeq?.();
      for (let i = 0; i < parts.length; i++) {
        if (!holds()) { drop(); return null; }
        const number = first + i;
        const file = path.join(dir, ticketName(number));
        const tmp = path.join(dir, `.tmp-${process.pid}-t${number}`);
        const p = parts[i];
        const data = {
          pid: process.pid, ...(start ? { start } : {}), need: p.need, part: p.part, parts: p.parts, state: 'wait',
          ...(p.suite ? { suite: p.suite } : {}), ...(p.root ? { root: p.root } : {}), at: Date.now(),
        };
        try {
          writeFileSync(tmp, JSON.stringify(data) + '\n');
          linkSync(tmp, file);
        } catch (e) {
          if (e.code !== 'EEXIST') throw e;
          taken = true;
        } finally {
          rmSync(tmp, { force: true });
        }
        if (taken) break;
        made.push({ number, file, groupsFile: groupsOf(file), need: p.need, part: p.part, parts: p.parts });
      }
    } catch (e) {
      drop();
      throw e;
    }
    if (!taken) return made;
    drop();
  }
}

/**
 * Starts the waiting tickets that fit, in number order. The caller holds the line lock.
 * It frees the stale files (reclaimLocked), deletes the waiting tickets whose owner is gone
 * (PID not alive, or another start time), then rewrites each first waiting ticket to state
 * "run" with cores = min(need, budget) while those cores fit in budget − the cores in use, or
 * nothing is in use. The first ticket that does not fit is the blocker: it gets the field
 * "blocked" (now) once; while now − blocked < backfillMs, the later tickets that fit start too;
 * else the check stops at the blocker. backfillMs 0 always stops there. Returns { used }.
 * now and backfillMs are test hooks (default Date.now() and CHECK_SLOT_BACKFILL_MS).
 * The start times of the waiting owners come from one `ps` call for the whole check (starts,
 * a test hook in place of startsOf), so the line lock is not held for one ps call per owner.
 * This process needs no ps call: its own start time is known.
 */
export function startHead(dir, staleMs, budget, { holds = () => true, starts = startsOf, now = Date.now(), backfillMs = backfillMsOf(process.env) } = {}) {
  reclaimLocked(dir, staleMs, { holds });
  const waiting = [];
  for (const f of ticketFiles(dir)) {
    const file = path.join(dir, f);
    const s = readLock(file);
    if (s?.data?.state === 'wait') waiting.push({ f, file, s });
  }
  const alive = new Map();
  const ask = new Set();
  for (const { s } of waiting) {
    const pid = s.info.pid;
    if (!alive.has(pid)) alive.set(pid, isAlive(pid));
    if (s.info.start && alive.get(pid) && pid !== process.pid) ask.add(pid);
  }
  const startNow = ask.size ? starts([...ask]) : new Map();
  const ownerGone = (info) => {
    if (!alive.get(info.pid)) return true;
    if (!info.start) return false;
    const now = info.pid === process.pid ? ownStart() : startNow.get(info.pid);
    // a ps that gives nothing counts as the same process (sameProcess)
    return now != null && now !== info.start;
  };
  let used = coresInUse(dir, staleMs, budget);
  // the blocker: the first waiting ticket that does not fit; later tickets start in the free cores
  // only while it waits less than backfillMs, so the blocker gets its cores after that time.
  // After that time a later small ticket still starts when all small tickets stay in the reserve:
  // they never take the cores of a blocker that needs at most the suite budget.
  const reserve = budget - suiteBudgetOf(budget);
  let small = reserve > 0 ? smallCoresInUse(dir, staleMs, reserve) : 0;
  let blocker = false;
  let blockerCores = 0;
  let strict = false;
  for (const { f, file, s } of waiting) {
    if (ownerGone(s.info)) {
      if (!holds()) return { used };
      rmSync(groupsOf(file), { force: true });
      rmSync(file, { force: true });
      continue;
    }
    const need = Number.isInteger(s.data.need) && s.data.need > 0 ? s.data.need : 1;
    const cores = Math.min(need, budget);
    if (used > 0 && cores > budget - used) {
      if (blocker) continue;
      blocker = true;
      blockerCores = cores;
      if (!(backfillMs > 0)) break;
      let since = s.data.blocked;
      if (!Number.isFinite(since)) {
        if (!holds()) return { used };
        since = now;
        const tmpB = path.join(dir, `.tmp-${process.pid}-b${ticketNumber(f)}`);
        writeFileSync(tmpB, JSON.stringify({ ...s.data, blocked: since }) + '\n');
        renameSync(tmpB, file);
      }
      if (now - since >= backfillMs) strict = true;
      continue;
    }
    if (strict && !(cores <= reserve && small + cores <= reserve && blockerCores <= budget - reserve)) continue;
    if (!holds()) return { used };
    const tmp = path.join(dir, `.tmp-${process.pid}-r${ticketNumber(f)}`);
    writeFileSync(tmp, JSON.stringify({ ...s.data, state: 'run', cores }) + '\n');
    renameSync(tmp, file);
    used += cores;
    if (cores <= reserve) small += cores;
  }
  return { used };
}

/** Returns the count of tickets of other processes (waiting or running) with a number below first. */
function ticketsAhead(dir, first) {
  let n = 0;
  for (const f of ticketFiles(dir)) {
    if (ticketNumber(f) >= first) break;
    const s = readLock(path.join(dir, f));
    if (s?.info && s.info.pid !== process.pid) n++;
  }
  return n;
}

/** Returns true when the ticket file names this process. */
function ownsTicket(file) {
  try { return JSON.parse(readFileSync(file, 'utf8'))?.pid === process.pid; } catch { return false; }
}

/**
 * Gives a ticket back under the line lock: deletes its groups file and its ticket file, only
 * when the ticket file still names this process (a groups file with no ticket file goes too).
 * Returns true when it is done, false when the lock stayed busy. beforeGiveBack (test hook) is
 * called under the lock before the check.
 */
export async function giveBack(dir, ticket, { beforeGiveBack } = {}) {
  const r = await withLineLock(dir, (holds) => {
    beforeGiveBack?.();
    if (!holds()) return false;
    const own = ownsTicket(ticket.file);
    if (own || !existsSync(ticket.file)) rmSync(ticket.groupsFile, { force: true });
    if (own) rmSync(ticket.file, { force: true });
    return true;
  });
  return !r.busy && r.value;
}

/** The time (ms) that withdraw() tries the line lock, so a reservation of the coordinator does not end while it waits. */
const WITHDRAW_LOCK_MS = 1000;

/**
 * Takes a waiting ticket out of the line under the line lock (as giveBack): it deletes the groups
 * file and the ticket only when the ticket file still names this process and its state is still
 * "wait". Returns true when it deleted the ticket; false for a "run" ticket, a ticket that is not
 * its own or gone, a lock that stayed busy for waitMs (default 1 s), a lock that was lost, or a
 * pool error. The caller then keeps the ticket in the line.
 */
export async function withdraw(dir, ticket, { waitMs = WITHDRAW_LOCK_MS } = {}) {
  try {
    const r = await withLineLock(dir, (holds) => {
      if (!holds()) return false;
      let d;
      try { d = JSON.parse(readFileSync(ticket.file, 'utf8')); } catch { return false; }
      if (d?.pid !== process.pid || d.state !== 'wait') return false;
      if (!holds()) return false;
      rmSync(ticket.groupsFile, { force: true });
      rmSync(ticket.file, { force: true });
      return true;
    }, { waitMs });
    return !r.busy && r.value === true;
  } catch {
    return false;
  }
}

/**
 * Reads the ticket file with no lock: true when it still names this process and its state is
 * "wait". After a withdraw() that gave false, true means the line lock was busy (or lost) and the
 * ticket still waits; false means it runs, is gone, or the read failed.
 */
export function stillWaits(ticket) {
  try {
    const d = JSON.parse(readFileSync(ticket.file, 'utf8'));
    return d?.pid === process.pid && d.state === 'wait';
  } catch {
    return false;
  }
}

/**
 * Reads <dir>/remote.json, the file that the local dashboard writes while its test workers are on.
 * Returns { url, ahead } only when url is http://127.0.0.1:<port> or http://localhost:<port> and the
 * process of its pid is alive; else null (no file, a bad file, another URL, or a file left by a
 * stopped dashboard). ahead is true only when the file has "ahead": true: the owner's order has a worker
 * above this computer, so a run offers its parts before they start here (aheadOffers()).
 * Example: {"url": "http://127.0.0.1:4899", "pid": 4242, "ahead": true} → { url: 'http://127.0.0.1:4899', ahead: true }.
 */
export function remoteOf(dir) {
  let j;
  try { j = JSON.parse(readFileSync(path.join(dir, 'remote.json'), 'utf8')); } catch { return null; }
  const url = typeof j?.url === 'string' ? j.url : '';
  const m = url.match(/^http:\/\/(?:127\.0\.0\.1|localhost):(\d{1,5})$/);
  if (!m || !wholeIn(Number(m[1]), 1, 65535)) return null;
  if (!Number.isInteger(j.pid) || j.pid <= 0 || !isAlive(j.pid)) return null;
  return { url, ahead: j.ahead === true };
}

/**
 * Offers the parts of a run to the test workers above this computer in the owner's order, before the run
 * joins the line (main() calls it only when remote.json has "ahead": true). The highest part number goes
 * first, one offer at a time, with `ahead: true` and the id <pid>-0-<part> (ticket numbers start at 1, so
 * no line offer has this id). A reserved part is confirmed here; a run with changes first builds its patch
 * (once per walk) and uploads it, unless the reservation has `snapshot: true` (the worker gets the files of the run
 * folder from the coordinator). A run with a changed submodule (`snapshotOnly` of spillable()) offers with
 * `patch: 'snapshot'` and never builds a patch; when it gets no snapshot, whySnap() prints the reason, also here,
 * because a part that finds a free line starts at once and never comes to the offer of the line. After an upload
 * the spill rule runs once more: a submodule edit since the reservation is not in the patch, so the job is cancelled.
 * The first part that no worker takes ends the walk: it and the parts
 * after it join the line. Each failure exit cancels the open job, so a part never runs at two places.
 * It never throws: an error gives the parts that were sent before it.
 * - client: the module check-slot-remote.mjs; remote: the answer of remoteOf(); parts: the parts of main()
 *   (it sets their os); n: the count of the parts; need(p): the cores of a part; say: prints one line;
 *   whySnap(reason): prints why a run with a changed submodule gets no worker;
 *   signal(): the signal that stops the run, or null; confirmMs, patchMax, patchWindowMs: as in main();
 *   onSent(job): called with the id of each confirmed job, so main() can keep it alive.
 * Gives { sent: [{ i, job, worker, withPatch }], spill, stop }: spill is the answer of spillable() (null: the
 * run cannot go to a worker), and stop true means that the run makes no more offers.
 * Example: 3 shards, the answers reserved (mini), reserved (mini), 204 → parts 3 and 2 are in sent, and
 * part 1 joins the line.
 */
async function aheadOffers({ client, remote, root, suite, extra, parts, n, need, say, whySnap, signal, confirmMs, patchMax, patchWindowMs, onSent }) {
  const sent = [];
  let spill = null;
  let stop = false;
  // the id that the dashboard can hold a reservation or an entry of
  let open = null;
  const end = async () => {
    const id = open;
    open = null;
    if (id) await client.cancelJob(remote, id);
    return { sent, spill, stop };
  };
  const rule = () => client.spillable(root, suite, extra, { patch: true, snapshot: true });
  try {
    spill = await rule();
    if (!spill || signal()) return await end();
    // a submodule changed: only a snapshot can carry the run
    const snapOnly = spill.snapshotOnly === true;
    const one = suite === 'one';
    const marks = await client.markedFiles(root);
    if (one) for (const p of parts) p.os = await client.macOnlyOf(root, suite, p.args, marks);
    else { const runOs = await client.macOnlyOf(root, suite, extra, marks); for (const p of parts) p.os = runOs; }
    const withPatch = spill.dirty === true;
    // a file can get the Mac-only mark after the offer: the offer of the line then asks for macOS
    const macNow = async (p) => withPatch && p.os === 'any'
      && (await client.macOnlyOf(root, suite, one ? p.args : extra, await client.markedFiles(root))) !== 'any';
    let patch = null;
    for (const p of [...parts].sort((x, y) => y.i - x.i)) {
      if (signal()) return await end();
      const id = `${process.pid}-0-${p.i}`;
      // the same tree would only repeat this end: no more offers of the run
      const refuse = (text) => {
        stop = true;
        if (text) say(`part ${p.i}/${n}: ${text}; runs here`);
        return end();
      };
      const offeredAt = Date.now();
      open = id;
      const r = await client.offerPart(remote, {
        id, origin: spill.origin, sha: spill.sha, suite, part: one ? p.i : p.shard, parts: one ? n : p.shards,
        args: p.args, need: need(p), os: p.os, root, ahead: true, ...(withPatch ? { patch: snapOnly ? 'snapshot' : true } : {}),
      });
      if (r.kind === 'none' || r.kind === 'expired' || r.kind === 'bad') {
        open = null;
        if (r.kind === 'bad') stop = true;
        if (snapOnly && r.kind === 'none') whySnap(r.reason);
        // an older dashboard refuses patch: 'snapshot'
        if (snapOnly && r.kind === 'bad') whySnap('no snapshot support');
        return await end();
      }
      if (snapOnly && (r.kind === 'error' || r.kind === 'other')) whySnap('no answer');
      // queued (an older dashboard that ignores ahead), other, error: the dashboard can hold this id
      if (r.kind !== 'reserved' || signal()) return await end();
      // the tree or HEAD can change while the offer is open: the worker would test an old commit
      const now = await rule();
      if (!now || now.sha !== spill.sha || now.origin !== spill.origin || now.dirty !== spill.dirty || (now.snapshotOnly === true) !== snapOnly) {
        // submodule edits: the offer of the line has the right kind, so the run does not stop its offers
        if (snapOnly || now?.snapshotOnly === true) { whySnap('run folder changed'); return await end(); }
        return await refuse(null);
      }
      const snapshot = withPatch && r.snapshot === true;
      if (snapOnly && !snapshot) { whySnap('no snapshot support'); return await refuse(null); }
      if (await macNow(p)) return await end();
      if (withPatch && !snapshot) {
        const left = () => offeredAt + (patchWindowMs ?? client.PATCH_WINDOW_MS) - Date.now();
        patch ??= await client.buildPatch(root, spill.sha, { max: patchMax ?? client.PATCH_MAX, ms: Math.min(client.PATCH_BUILD_MS, left()) });
        if (signal()) return await end();
        if (patch.error === 'too big') return await refuse('changes too big for a worker');
        if (patch.error === 'slow') return await refuse('changes not sent (too slow)');
        if (patch.error) return await refuse('changes not sent (patch build failed)');
        const up = await client.uploadPatch(remote, id, patch, Math.min(client.PATCH_UPLOAD_MS, left()));
        if (up === 'big') return await refuse('changes too big for a worker');
        if (up === 'slow') return await refuse('changes not sent (too slow)');
        if (up === 'none') return await refuse('changes not sent (no coordinator support)');
        if (up === 'bad') return await refuse('changes not sent (upload refused)');
        // full, gone, error: the same tree can go in a later offer of the line
        if (up !== 'ok') return await end();
        // a submodule edit during the build or the upload is not in the patch
        const after = await rule();
        if (!after || after.snapshotOnly === true || await macNow(p)) return await end();
      }
      const since = Date.now();
      for (;;) {
        if (signal()) return await end();
        const c = await client.confirmPart(remote, id);
        if (c === 'given' || c === 'waiting') break;
        if (c === 'dropped' || Date.now() - since >= confirmMs) return await end();
        await sleep(Math.min(POLL_MS, confirmMs));
      }
      open = null;
      sent.push({ i: p.i, job: id, worker: r.worker, withPatch: withPatch && !snapshot });
      onSent(id);
      say(`part ${p.i}/${n} sent to worker ${r.worker}${snapshot ? ' (snapshot)' : withPatch ? ' (with changes)' : ''}`);
    }
    return await end();
  } catch {
    return await end();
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

/**
 * Starts one child shell in its own process group. Returns { child, done } where done gives the
 * exit code. The arguments go after the command, or into "$@" when the command had a <file> mark.
 * When the shell cannot write its group id to the groups file, it stops with exit 2 before the
 * command: a test with no recorded group could outlive a killed wrapper and its stale ticket.
 */
function startChild(cmd, groupsArg, extra, { cwd, env, stdio, fileMark = false }) {
  const script = `printf "%s\\n" "$$" >> "$1" || { echo "[check-slot] cannot write the groups file $1" >&2; exit 2; }; shift; ${cmd}${fileMark ? '' : ' "$@"'}`;
  const child = spawn('/bin/sh', ['-c', script, 'sh', groupsArg, ...extra], { cwd, env, stdio, detached: true });
  const done = new Promise((resolve) => {
    let settled = false;
    child.once('error', (e) => { if (!settled) { settled = true; say(`cannot start /bin/sh: ${e.message}`); resolve(127); } });
    child.once('exit', (code, sig) => { if (!settled) { settled = true; resolve(code ?? signalCode(sig)); } });
  });
  return { child, done };
}

/**
 * Copies a part output file to stdout in chunks, so a large log does not go into memory.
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
  const problem = commandProblem(cmd, suite);
  if (problem) return { error: `${suite}: ${problem} (stack.commands.${SUITES[suite]})` };
  if (suite === 'one') return { cmd, shards: 1 };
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

/** Returns the reason for a run outside the line (CI, nested), or null when the run takes tickets. */
function noLineReason(env) {
  const ci = String(env.CI ?? '');
  if (ci !== '' && ci !== 'false' && ci !== '0') return 'CI';
  if (env.CHECK_SLOT_HELD === '1') return 'nested';
  return null;
}

/** The most failing lines that the end block of a run shows per failed part. */
export const MAX_FAIL_LINES = 20;

/**
 * Returns the failing lines of a test output, trimmed, with no duplicates, in their order.
 * With a node:test summary ("✖ failing tests:"), only its "test at <file>:<line>:<col>" and "✖ <name>"
 * lines; else each line that starts with "✖" or "not ok" (other runners, the tap reporter).
 */
export function failLines(text) {
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n').map((l) => l.trim());
  const at = lines.lastIndexOf('✖ failing tests:');
  const hits = at >= 0
    ? lines.slice(at + 1).filter((l) => /^(test at \S|✖ \S)/.test(l))
    : lines.filter((l) => /^(✖ \S|not ok\b)/.test(l));
  return [...new Set(hits)];
}

/** Reads a part output file, or returns '' when it cannot be read. */
const readOut = (file) => { try { return readFileSync(file, 'utf8'); } catch { return ''; } };

/**
 * Prints the part lines and the output of each part in part order, then the failing lines of each
 * failed part (failLines), then the summary line. Returns the exit code.
 */
async function printParts(suite, parts, codes) {
  const n = parts.length;
  const failed = [];
  for (let i = 0; i < n; i++) {
    if (codes[i] !== 0) failed.push(i + 1);
    process.stdout.write(`${PREFIX}shard ${i + 1}/${n} exit ${codes[i]}\n`);
    await copyOut(parts[i].out);
  }
  for (const i of failed) {
    const lines = failLines(readOut(parts[i - 1].out));
    const shown = lines.slice(0, MAX_FAIL_LINES);
    const none = lines.length ? '' : ' no "✖" or "not ok" line; read the output of the part above';
    process.stdout.write(`${PREFIX}failing in part ${i}/${n} (exit ${codes[i - 1]}):${none}\n`);
    if (shown.length) process.stdout.write(`${shown.join('\n')}\n`);
    if (lines.length > shown.length) process.stdout.write(`${PREFIX}${lines.length - shown.length} more failing lines in part ${i}/${n}\n`);
  }
  process.stdout.write(`${PREFIX}${suite}: ${n} shards, failed: ${failed.length ? failed.join(', ') : 'none'}\n`);
  return failed.length ? codes[failed[0] - 1] : 0;
}

/** The last stdout line of every run: "[check-slot] done: exit <code>". */
export const doneLine = (code) => `${PREFIX}done: exit ${code}`;
const DONE_RE = /^\[check-slot\] done: exit (\d+)$/gm;
/** The done line as one line matches it (a non-global copy of the done pattern); main() passes it to check-slot-remote.mjs. */
export const DONE_LINE_RE = new RegExp(DONE_RE.source);
const TOOL_DONE_RE = /^\[exited with code (\d+)\]$/gm;
/** The time (ms) that one wait call waits, when CHECK_SLOT_WAIT_MS is not set: below the 10-minute limit of a foreground Bash call. */
export const DEFAULT_WAIT_MS = 540 * 1000;
const WAIT_POLL_MS = 2000;
const WAIT_TAIL = 40;

/**
 * Returns the exit code that the output text of a run ends with: the last "[check-slot] done: exit
 * <n>" line, else the last "[exited with code <n>]" line of the Claude Bash tool, else null (the
 * run is not done).
 */
export function doneCode(text) {
  for (const re of [DONE_RE, TOOL_DONE_RE]) {
    const all = [...String(text).matchAll(re)];
    if (all.length) return Number(all.at(-1)[1]);
  }
  return null;
}

/**
 * Waits for the run whose output file is argv[0]. Returns its exit code after it printed the last
 * 40 lines; 124 when the wait time ends first; 2 on bad arguments or a missing file.
 */
export async function waitFor(argv, env = process.env) {
  if (argv.length !== 1 || !argv[0]) { console.error(USAGE); return 2; }
  const file = argv[0];
  const limit = envWhole(env.CHECK_SLOT_WAIT_MS, 0) ?? DEFAULT_WAIT_MS;
  const poll = envWhole(env.CHECK_SLOT_WAIT_POLL_MS, 1) ?? WAIT_POLL_MS;
  const end = Date.now() + limit;
  for (;;) {
    let text;
    try { text = readFileSync(file, 'utf8'); } catch (e) { say(`wait: cannot read ${file} (${e.code || e.message})`); return 2; }
    const code = doneCode(text);
    if (code !== null) {
      process.stdout.write(`${text.replace(/\n+$/, '').split('\n').slice(-WAIT_TAIL).join('\n')}\n`);
      return code;
    }
    if (Date.now() >= end) { say(`wait: still running after ${Math.round(limit / 1000)} s: run the same wait again`); return 124; }
    await sleep(Math.min(poll, Math.max(1, end - Date.now())));
  }
}

/** Runs the suite of argv in the test line (or wait). Returns the exit code. */
export async function main(argv, env = process.env, cwd = process.cwd()) {
  if (argv[0] === 'wait') return waitFor(argv.slice(1), env);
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
  // CHECK_SLOT_PART=<i>/<n>: run only shard i of a full or e2e suite with n shards (a test worker runs one part)
  let onlyPart = null;
  if (env.CHECK_SLOT_PART !== undefined && env.CHECK_SLOT_PART !== '') {
    const m = String(env.CHECK_SLOT_PART).match(/^(\d+)\/(\d+)$/);
    const i = m ? Number(m[1]) : 0;
    if (a.suite === 'one' || a.extra.length > 0 || !m || Number(m[2]) !== s.shards || i < 1 || i > s.shards) {
      say(`${a.suite}: CHECK_SLOT_PART must be <i>/<shards> with shards = ${s.shards}`);
      return 2;
    }
    onlyPart = i;
  }

  // the parts: shards of a suite, the path parts of one, or one filtered part
  const filtered = a.suite !== 'one' && a.extra.length > 0;
  let parts;
  if (onlyPart !== null) {
    parts = [{ args: [], paths: 1, shard: onlyPart, shards: s.shards }];
  } else if (a.suite === 'one') {
    const split = splitArgs(a.extra, root);
    if (!split.paths) { say('one: give at least one test file'); return 2; }
    parts = split.parts.map((p) => ({ args: p.args, paths: p.paths, shard: 1, shards: 1 }));
  } else if (filtered) {
    parts = [{ args: a.extra, paths: 1, shard: 1, shards: 1 }];
  } else {
    parts = Array.from({ length: s.shards }, (_, i) => ({ args: [], paths: 1, shard: i + 1, shards: s.shards }));
  }
  const n = parts.length;
  parts.forEach((p, i) => { p.i = i + 1; });
  const fileMark = s.cmd.includes('<file>');
  const noMark = s.cmd.includes('<workers>') ? '' : NO_WORKERS;

  const ctl = { signal: null, groups: [], wake: null };
  const onSignal = (sig) => {
    if (!ctl.signal) ctl.signal = sig;
    ctl.wake?.();
    for (const g of ctl.groups) { try { process.kill(-g, sig); } catch { /* gone */ } }
  };
  const handlers = SIGNALS.map((sig) => [sig, () => onSignal(sig)]);
  for (const [sig, h] of handlers) process.on(sig, h);
  // sleeps up to ms; a signal or a part that ended wakes it early
  const nap = (ms) => new Promise((resolve) => {
    const t = setTimeout(() => { ctl.wake = null; resolve(); }, ms);
    ctl.wake = () => { clearTimeout(t); ctl.wake = null; resolve(); };
  });

  let heartbeat = null;
  // reads the jobs that went to a worker before the line join, until the poll loop reads them
  let keepRead = null;
  let outDir = null;
  const tickets = [];
  const dir = poolDirOf(env);
  try {
    const cores = envWhole(env.CHECK_SLOT_CORES, 1) ?? (os.availableParallelism?.() ?? os.cpus().length);
    const staleMs = envWhole(env.CHECK_SLOT_STALE_MS, 1) ?? DEFAULT_STALE_MS;
    const heartbeatMs = envWhole(env.CHECK_SLOT_HEARTBEAT_MS, 1) ?? 5000;
    const poolErrorMs = envWhole(env.CHECK_SLOT_POOL_ERROR_MS, 1) ?? 60000;
    if (n > 1) outDir = mkdtempSync(path.join(os.tmpdir(), 'check-slot-'));

    /** Starts the child of one part with the given workers. Sets p.drained (the exit code after its group ended). */
    const runPart = (p, workers, groupsFile) => {
      let stdio = ['ignore', 'inherit', 'inherit'];
      let fd = null;
      if (n > 1) {
        p.out = path.join(outDir, `shard-${p.i}.log`);
        fd = openSync(p.out, 'w');
        stdio = ['ignore', fd, fd];
      }
      let r;
      try {
        const filled = fillMarks(s.cmd, { workers, shard: p.shard, shards: p.shards });
        const childEnv = { ...env, CHECK_SLOT_HELD: '1', CHECK_SLOT_WORKERS: String(workers) };
        // the part choice is for this wrapper only: a check-slot.mjs that a test starts must not get it
        delete childEnv.CHECK_SLOT_PART;
        r = startChild(filled, groupsFile, p.args, { cwd: root, env: childEnv, stdio, fileMark });
      } finally {
        if (fd !== null) closeSync(fd);
      }
      if (r.child.pid) ctl.groups.push(r.child.pid);
      p.drained = r.done.then(async (code) => { if (r.child.pid) await drainGroup(r.child.pid); return code; });
      return p.drained;
    };

    // test workers: with a valid remote.json a part can go to a worker of the local dashboard
    // (check-slot-remote.mjs, loaded only here, so a copy of only this file keeps working)
    const gapMs = envWhole(env.CHECK_SLOT_OFFER_GAP_MS, 1) ?? 5000;
    const confirmMs = envWhole(env.CHECK_SLOT_CONFIRM_MS, 1) ?? 10000;
    const lostMs = envWhole(env.CHECK_SLOT_LOST_MS, 1) ?? 30000;
    // null: the PATCH_MAX of check-slot-remote.mjs (8388608)
    const patchMax = envWhole(env.CHECK_SLOT_PATCH_MAX, 1);
    // null: the PATCH_WINDOW_MS of check-slot-remote.mjs (25000)
    const patchWindowMs = envWhole(env.CHECK_SLOT_PATCH_WINDOW_MS, 1);
    let client = null;
    let remote = null;
    // the spill rule of the last offer: { sha, origin, dirty } (the git checks run again before each offer)
    let spill = null;
    // the OS of each part is read once, before the first offer
    let osRead = false;
    let noSpill = false;
    let nextOffer = 0;
    // the reasons of a run that no worker gets, each printed once (a run that waits with no offer says why)
    const whySaid = new Set();
    const reasonOk = (r) => typeof r === 'string' && /^[a-z ]{1,40}$/.test(r);
    /**
     * Prints why a run with a changed submodule gets no snapshot, once per reason and run. Example:
     * 'no snapshot worker' → "not offered to test workers (changes in a submodule, no snapshot worker); waits in the line here".
     */
    const whySnap = (r) => {
      const text = `changes in a submodule, ${reasonOk(r) ? r : 'unknown'}`;
      if (whySaid.has(text)) return;
      whySaid.add(text);
      say(`not offered to test workers (${text}); waits in the line here`);
    };

    let reason = noLineReason(env);
    if (!reason && env.CHECK_SLOT_NO_REMOTE !== '1') {
      remote = remoteOf(dir);
      if (remote) {
        try { client = await import('./check-slot-remote.mjs'); } catch { client = null; }
      }
    }
    let budget;
    let joined = null;
    // the parts that went to a worker before the line join, and the parts that join the line
    let sentParts = [];
    let lineParts = parts;
    const cancelSent = async () => { for (const p of sentParts) await client.cancelJob(remote, p.job); };
    if (!reason) {
      try {
        mkdirSync(dir, { recursive: true });
        budget = budgetOf(env, cores, dir);
        const need = (p) => needOf({ suite: a.suite, shards: s.shards, paths: p.paths, filtered, budget });
        if (client && remote?.ahead) {
          // the dashboard ends a job that nobody reads for 60 s: read the sent jobs until the poll loop does it
          // (the answer is not used here; a later offer or a busy line lock can take longer than that)
          const jobs = [];
          keepRead = setInterval(() => { for (const id of jobs) client.jobState(remote, id); }, heartbeatMs);
          keepRead.unref();
          const r = await aheadOffers({
            client, remote, root, suite: a.suite, extra: a.extra, parts, n, need, say, whySnap, signal: () => ctl.signal, confirmMs, patchMax, patchWindowMs,
            onSent: (id) => jobs.push(id),
          });
          for (const x of r.sent) {
            const p = parts[x.i - 1];
            // a stub ticket: a lost or refused job puts the part in the line with a real one
            Object.assign(p, { state: 'remote', job: x.job, worker: x.worker, withPatch: x.withPatch, nullSince: null,
              ticket: { number: 0, need: need(p), part: p.i, parts: n, released: true, file: null } });
          }
          sentParts = parts.filter((p) => p.state === 'remote');
          lineParts = parts.filter((p) => p.state !== 'remote');
          spill = r.spill;
          noSpill = r.stop;
          osRead = r.spill !== null;
        }
        const plan = lineParts.map((p) => ({ need: need(p), part: p.i, parts: n, suite: a.suite, root }));
        if (!plan.length) joined = { made: [], used: null, ahead: 0 };
        // join the line: one hold of the lock for all parts; a busy lock is tried again at the next poll
        while (!joined) {
          if (ctl.signal) { await cancelSent(); return signalCode(ctl.signal); }
          const r = await withLineLock(dir, (holds) => {
            const made = enqueue(dir, plan, { holds });
            if (!made) return null;
            // the tickets are in the line: an error of the first check waits for the next poll
            // (never throw from here: the tickets would stay in the line while the run goes outside it)
            let used = null;
            let ahead = 0;
            try { used = startHead(dir, staleMs, budget, { holds }).used; } catch { /* next poll */ }
            try { ahead = ticketsAhead(dir, made[0].number); } catch { /* only for the wait line */ }
            return { made, used, ahead };
          }, { stop: () => ctl.signal !== null });
          if (!r.busy && r.value) { joined = r.value; break; }
          await nap(POLL_MS);
        }
      } catch (e) {
        reason = `pool: ${e.code || 'error'}`;
        // a cancel can fail, so a part that a worker has must not start here too: the run ends
        if (sentParts.length) {
          await cancelSent();
          if (ctl.signal) return signalCode(ctl.signal);
          say(`cannot run: pool ${e.code || 'error'}`);
          return 2;
        }
      }
    }
    clearInterval(keepRead);

    if (reason) {
      // no line: the command runs at once
      const w = envWhole(env.CHECK_SLOT_WORKERS, 1) ?? cores;
      const sequential = a.suite === 'one';
      const each = n > 1 && !sequential ? Math.max(1, Math.floor(w / n)) : w;
      const shownArgs = n > 1 && a.suite === 'one' ? ['<file>'] : parts[0].args;
      say(`no line (${reason}), ${each} workers: ${shownCommand(s.cmd, { workers: each, shard: n > 1 ? '<shard>' : 1, shards: n > 1 ? n : 1, args: shownArgs })}`);
      if (ctl.signal) return signalCode(ctl.signal);
      if (n === 1) {
        const code = await runPart(parts[0], w, '/dev/null');
        return ctl.signal ? signalCode(ctl.signal) : code;
      }
      const codes = [];
      if (sequential) {
        for (const p of parts) {
          if (ctl.signal) { codes.push(signalCode(ctl.signal)); continue; }
          codes.push(await runPart(p, each, '/dev/null'));
        }
      } else {
        try {
          for (const p of parts) runPart(p, each, '/dev/null');
        } catch (e) {
          // a setup error: stop the parts that run, and wait until their groups are empty
          for (const g of ctl.groups) { try { process.kill(-g, 'SIGTERM'); } catch { /* gone */ } }
          await Promise.all(parts.filter((p) => p.drained).map((p) => p.drained));
          throw e;
        }
        codes.push(...await Promise.all(parts.map((p) => p.drained)));
      }
      const code = await printParts(a.suite, parts, codes);
      return ctl.signal ? signalCode(ctl.signal) : code;
    }

    // the line
    joined.made.forEach((t, i) => { lineParts[i].ticket = t; lineParts[i].state = 'wait'; tickets.push(t); });
    heartbeat = setInterval(() => {
      for (const t of tickets) {
        if (t.released) continue;
        try { if (ownsTicket(t.file)) { const now = new Date(); utimesSync(t.file, now, now); } } catch { /* ignored */ }
      }
    }, heartbeatMs);
    heartbeat.unref();

    // a busy lock is tried again here; after a pool error the ticket stays held (the heartbeat
    // keeps it fresh) and the poll loop and the end of the run try again (t.retry). The stale
    // rule frees a ticket that is left only after this process ended.
    const release = async (t) => {
      if (t.released) return;
      t.retry = false;
      for (let k = 0; k < GIVE_BACK_TRIES; k++) {
        try { if (await giveBack(dir, t)) { t.released = true; return; } } catch { t.retry = true; return; }
        await sleep(POLL_MS);
      }
    };
    const k = needOf({ suite: a.suite, shards: s.shards, paths: parts[0].paths, filtered, budget });
    if (n > 1) {
      const shownArgs = a.suite === 'one' ? ['<file>'] : [];
      say(`${a.suite}: ${n} parts, need ${k} each, budget ${budget}: ${shownCommand(s.cmd, { workers: k, shard: '<shard>', shards: n, args: shownArgs })}${noMark}`);
    }
    const t0 = Date.now();
    let waitSaid = false;
    let started = false;
    let info = { used: joined.used, ahead: joined.ahead };
    let errSince = null;
    let poolFail = null;

    /** Prints the reason of a spill rule that gave null, once per reason and run. */
    const why = (reason) => {
      if (!reasonOk(reason) || whySaid.has(reason)) return;
      whySaid.add(reason);
      say(`not offered to test workers (${reason}); waits in the line here`);
    };
    /** The spill rule now: { sha, origin, dirty, snapshotOnly? } or null (a git error is null). */
    const spillNow = async () => { try { return await client.spillable(root, a.suite, a.extra, { patch: true, snapshot: true, why }); } catch { return null; } };
    /** The OS that a part with these arguments needs ('darwin' or 'any'; an error is 'darwin'). */
    const osNow = async (args, marks) => { try { return await client.macOnlyOf(root, a.suite, args, marks); } catch { return 'darwin'; } };
    /** True when a part of a tree with changes was offered for any OS, and a file of it has the Mac-only mark now. */
    const macNow = async (p) => {
      if (spill.dirty !== true || p.os !== 'any') return false;
      let marks;
      try { marks = await client.markedFiles(root); } catch { marks = null; }
      return (await osNow(a.suite === 'one' ? p.args : a.extra, marks)) !== 'any';
    };
    for (const p of parts) p.try = 1;
    // queued: the part waits in the dashboard's queue (p.job), and its ticket still waits in the line;
    // patching: a reserved patch offer whose patch is built and sent in the background (p.patchJob)
    const LIVE = new Set(['wait', 'offering', 'queued', 'patching', 'confirming', 'remote']);
    const idOf = (p) => `${process.pid}-${p.ticket.number}-${p.try}`;
    // a part whose job ended without a result goes back to the line: the next line check enqueues it
    const toLine = (p) => { p.state = 'wait'; p.toLine = true; p.job = null; p.withPatch = false; p.try++; };
    /**
     * A patch offer that does not go to the worker: cancel the reservation, the part waits in its line again
     * (its ticket never left), and the next offer is the next try. `say` (optional) is the reason line;
     * `stop` ends the offers of this run; else the next offer comes after the offer gap.
     */
    const patchBack = async (p, { text, stop }) => {
      await client.cancelJob(remote, p.job);
      p.state = 'wait';
      p.job = null;
      p.withPatch = false;
      p.patchJob = null;
      p.patchResult = null;
      p.try++;
      if (text) say(`part ${p.i}/${n}: ${text}; runs here`);
      if (stop) noSpill = true;
      else nextOffer = Date.now() + gapMs;
    };
    /** The end of the background build and upload of a patching part: go on to withdraw and confirm, or back to wait. */
    const patchStep = async (p) => {
      const r = p.patchResult;
      if (r.build === 'too big' || r.upload === 'big') return patchBack(p, { text: 'changes too big for a worker', stop: true });
      // a build or upload that passes the patch window would come after the reservation ended: the same tree would only repeat it
      if (r.build === 'slow' || r.upload === 'slow') return patchBack(p, { text: 'changes not sent (too slow)', stop: true });
      if (r.build) return patchBack(p, { text: 'changes not sent (patch build failed)', stop: true });
      if (r.upload === 'none') return patchBack(p, { text: 'changes not sent (no coordinator support)', stop: true });
      if (r.upload === 'bad') return patchBack(p, { text: 'changes not sent (upload refused)', stop: true });
      // full, gone, error: the same tree can go in a later offer
      if (r.upload !== 'ok') return patchBack(p, {});
      // a submodule edit during the build or the upload is not in the patch: offer again with the right kind
      const after = await spillNow();
      if (!after || after.snapshotOnly === true) return patchBack(p, {});
      // a file that got the Mac-only mark can be in the patch
      if (await macNow(p)) return patchBack(p, {});
      p.patchJob = null;
      p.patchResult = null;
      // take the ticket out of the line only while it still waits; else the part runs here
      if (ctl.signal || !(await withdraw(dir, p.ticket))) {
        await client.cancelJob(remote, p.job);
        p.state = 'wait';
        p.job = null;
        p.withPatch = false;
        p.try++;
        return;
      }
      p.ticket.released = true;
      p.state = 'confirming';
      p.confirmSince = Date.now();
      await confirmStep(p);
    };
    const reasonText = (r) => (reasonOk(r) ? r : 'unknown');
    const endRemote = async (p, j) => {
      const code = Number.isInteger(j.code) && j.code >= 0 && j.code <= 255 ? j.code : 1;
      const text = client.remoteOutput(j.output, j.root, root, DONE_LINE_RE);
      const cut = Number.isInteger(j.cut) && j.cut > 0 ? j.cut : 0;
      if (n > 1) {
        p.out = path.join(outDir, `shard-${p.i}.log`);
        writeFileSync(p.out, (cut ? `${PREFIX}output cut: the first ${cut} bytes are not shown\n` : '') + text);
      } else {
        if (cut) say(`output cut: the first ${cut} bytes are not shown`);
        if (text) {
          const out = text.endsWith('\n') ? text : `${text}\n`;
          if (!process.stdout.write(out)) await once(process.stdout, 'drain');
        }
      }
      p.state = 'ended';
      p.drained = Promise.resolve(code);
    };
    const confirmStep = async (p) => {
      const c = await client.confirmPart(remote, p.job);
      if (c === 'given' || c === 'waiting') {
        p.state = 'remote';
        p.nullSince = null;
        say(`part ${p.i}/${n} sent to worker ${p.worker}${p.snapshot ? ' (snapshot)' : p.withPatch ? ' (with changes)' : ''}`);
        return;
      }
      if (c === 'dropped' || Date.now() - p.confirmSince >= confirmMs) {
        await client.cancelJob(remote, p.job);
        toLine(p);
      }
    };
    /**
     * Ends the queue entry of a queued part: cancels its job and sets the part back to wait. Its
     * ticket never left the line, so it does not go through toLine(). `again` (a lost entry) gives the
     * next offer the next try id, after the gap.
     */
    const unqueue = async (p, again = false) => {
      await client.cancelJob(remote, p.job);
      p.state = 'wait';
      p.job = null;
      if (again) { p.try++; nextOffer = Date.now() + gapMs; }
    };
    /**
     * Cancels the job of an offer whose answer did not arrive (`p.unsure`): the dashboard can have
     * queued or reserved it. The next offer sends the same id and finds that entry; this cancel is for
     * a part that leaves the wait state first (it runs here, its ticket is gone, or the run stops).
     */
    const dropUnsure = async (p) => {
      if (!p.unsure || !client) return;
      const id = p.unsure;
      p.unsure = null;
      await client.cancelJob(remote, id);
    };
    /**
     * Takes a reservation of the part (from the offer answer, or from the job read of a queued part):
     * checks the tree again, takes the ticket out of the line only while it still waits, and confirms
     * (with `confirmNow` false the part stays `confirming`, and the confirm loop of the same step sends
     * the one confirm). On each failure exit it cancels the job and sets the part back to wait: a changed
     * tree stops the offers of the run; a ticket that left the wait state (or a signal) gives the next
     * offer the next try id. A queued part (`confirmNow` false) whose ticket still waits after a busy
     * line lock stays queued with its reservation: the next read gives `reserved` again and tries again
     * (the dashboard drops the reservation after its confirm window, and the read then gives lost).
     * A patch offer (a tree with changes) does not withdraw here: the part goes to `patching`, builds and
     * sends its patch in the background, and patchStep() withdraws and confirms after the upload. The
     * patch window counts from `from`: the offer time, or for a queued part the start of the last read
     * that still gave `queued` (the dashboard reserved it after that, and its patch wait counts from
     * the reservation). With `snapshot` true (the worker gets the files of the run folder from the
     * coordinator) a tree with changes sends no patch and goes on as a clean part.
     * When the run has a changed submodule now, or had one at the offer (`snapshotOnly`), a changed tree does not
     * stop the offers: the next try after the gap has the right kind. Such a run never goes to `patching`: a
     * reservation with no snapshot (an older dashboard) is cancelled and stops the offers.
     * When a file of a tree with changes got the Mac-only mark after the offer, the reservation is cancelled
     * too, and the next try after the gap asks for macOS.
     */
    const takeReserved = async (p, id, worker, confirmNow = true, from = Date.now(), snapshot = false) => {
      // the tree or HEAD can change while the part waits: the worker would test an old commit, so check again
      const nowSpill = await spillNow();
      const snapOnly = spill.snapshotOnly === true;
      const nowOnly = nowSpill?.snapshotOnly === true;
      if (!nowSpill || nowSpill.sha !== spill.sha || nowSpill.origin !== spill.origin || nowSpill.dirty !== spill.dirty || nowOnly !== snapOnly) {
        await client.cancelJob(remote, id);
        p.state = 'wait';
        p.job = null;
        if (snapOnly || nowOnly) {
          whySnap('run folder changed');
          p.try++;
          nextOffer = Date.now() + gapMs;
        } else noSpill = true;
        return;
      }
      if (snapOnly && !snapshot) {
        noSpill = true;
        await client.cancelJob(remote, id);
        p.state = 'wait';
        p.job = null;
        whySnap('no snapshot support');
        return;
      }
      // a file got the Mac-only mark after the offer: the reserved worker can have another OS
      if (await macNow(p)) {
        await client.cancelJob(remote, id);
        p.state = 'wait';
        p.job = null;
        p.try++;
        nextOffer = Date.now() + gapMs;
        return;
      }
      p.snapshot = snapshot;
      if (spill.dirty === true && !snapshot) {
        // build and send the patch in the background: the poll goes on, so the other parts still start here;
        // a build that cannot start (an old check-slot-remote.mjs) is a build failure
        p.state = 'patching';
        p.job = id;
        p.worker = worker;
        p.withPatch = true;
        p.patchResult = null;
        const left = () => from + (patchWindowMs ?? client.PATCH_WINDOW_MS) - Date.now();
        const job = (async () => {
          const b = await client.buildPatch(root, spill.sha, { max: patchMax ?? client.PATCH_MAX, ms: Math.min(client.PATCH_BUILD_MS, left()) });
          if (b.error) return { build: b.error };
          if (ctl.signal) return { upload: 'error' };
          return { upload: await client.uploadPatch(remote, id, b, Math.min(client.PATCH_UPLOAD_MS, left())) };
        })().catch(() => ({ build: 'failed' }));
        p.patchJob = job;
        job.then((res) => { if (p.patchJob === job) p.patchResult = res; ctl.wake?.(); });
        return;
      }
      p.withPatch = false;
      // take the ticket out of the line only while it still waits; else the part runs here
      if (ctl.signal || !(await withdraw(dir, p.ticket))) {
        // a busy line lock: a queued part keeps its place and its reservation for the next read
        if (!confirmNow && !ctl.signal && p.state === 'queued' && stillWaits(p.ticket)) return;
        await client.cancelJob(remote, id);
        p.state = 'wait';
        p.job = null;
        p.try++;
        return;
      }
      p.ticket.released = true;
      p.state = 'confirming';
      p.job = id;
      p.worker = worker;
      p.confirmSince = Date.now();
      if (confirmNow) await confirmStep(p);
    };
    // one step of the remote parts: read the jobs, read the queued parts, confirm, then offer at most one waiting part
    const spillStep = async (waitingNow) => {
      for (const p of parts) {
        if (p.state !== 'remote' || ctl.signal) continue;
        const j = await client.jobState(remote, p.job);
        if (j === null) {
          p.nullSince ??= Date.now();
          if (Date.now() - p.nullSince < lostMs) continue;
        } else {
          p.nullSince = null;
        }
        if (j?.state === 'done') { await endRemote(p, j); continue; }
        if (j !== null && j.state !== 'lost' && j.state !== 'refused') continue;
        await client.cancelJob(remote, p.job);
        if (j?.state === 'refused') {
          // the worker refuses for a reason of the commit or its setup: an offer again would only repeat it
          noSpill = true;
          say(`part ${p.i}/${n}: worker ${p.worker} refused (${reasonText(j.reason)}); in line again`);
        } else {
          // the reason of the dashboard (no beat, not received, …), or no answer for lostMs
          const why = j === null ? 'no answer' : j.reason;
          say(reasonOk(why)
            ? `part ${p.i}/${n}: worker ${p.worker} lost (${why}); in line again`
            : `part ${p.i}/${n}: worker ${p.worker} lost; in line again`);
        }
        toLine(p);
      }
      // a queued part: read its entry (the read keeps it alive) until a worker is reserved for it
      for (const p of parts) {
        if (p.state !== 'queued' || ctl.signal) continue;
        // a worker refused a part of this run: a reservation would only repeat it
        if (noSpill) { await unqueue(p); continue; }
        const askedAt = Date.now();
        const j = await client.jobState(remote, p.job);
        if (j === null) {
          p.nullSince ??= Date.now();
          if (Date.now() - p.nullSince < lostMs) continue;
        } else {
          p.nullSince = null;
        }
        // the reservation comes after this read: a patch window of a later reservation counts from here
        if (j?.state === 'queued') { p.queuedAt = askedAt; continue; }
        // the confirm loop below sends its one confirm in this step
        if (j?.state === 'reserved' && typeof j.worker === 'string') { await takeReserved(p, p.job, j.worker, false, p.queuedAt, j.snapshot === true); continue; }
        // lost (also a 404: the dashboard restarted), another state, or no answer for lostMs
        await unqueue(p, true);
      }
      for (const p of parts) if (p.state === 'confirming' && !ctl.signal) await confirmStep(p);
      for (const p of parts) if (p.state === 'patching' && p.patchResult && !ctl.signal) await patchStep(p);
      if (noSpill || ctl.signal || Date.now() < nextOffer) return;
      // one offer, queued part, patch build or confirm at a time per run
      if (parts.some((p) => p.state === 'offering' || p.state === 'queued' || p.state === 'patching' || p.state === 'confirming')) return;
      const p = waitingNow.filter((x) => x.state === 'wait' && !x.toLine).sort((x, y) => y.i - x.i)[0];
      if (!p) return;
      // the spill rule before each offer: a run that got changes while it waited sends a patch offer
      spill = await spillNow();
      if (!spill) { nextOffer = Date.now() + gapMs; return; }
      if (!osRead || spill.dirty) {
        osRead = true;
        // the OS of each part: 'darwin' when it runs a file with the Mac-only mark; once per run for a clean
        // tree, before each offer for a tree with changes (a file can get the mark while the part waits)
        // one git grep for all parts (null: not known, so each part is 'darwin')
        let marks;
        try { marks = await client.markedFiles(root); } catch { marks = null; }
        if (a.suite === 'one') for (const q of parts) q.os = await osNow(q.args, marks);
        else { const runOs = await osNow(a.extra, marks); for (const q of parts) q.os = runOs; }
      }
      const snapOnly = spill.snapshotOnly === true;
      // an offer of the other kind got no answer: the dashboard can hold its job, and the same id would give that job
      if (p.unsure && p.unsureOnly !== snapOnly) { await dropUnsure(p); p.try++; }
      if (ctl.signal || p.state !== 'wait') return;
      const id = idOf(p);
      const one = a.suite === 'one';
      const withPatch = spill.dirty === true;
      p.state = 'offering';
      // the patch window counts from the offer, as the dashboard's patch reservation does
      const offeredAt = Date.now();
      const r = await client.offerPart(remote, {
        id, origin: spill.origin, sha: spill.sha, suite: a.suite, part: one ? p.i : p.shard, parts: one ? n : p.shards,
        args: p.args, need: p.ticket.need, os: p.os ?? 'darwin', root, ...(withPatch ? { patch: snapOnly ? 'snapshot' : true } : {}),
      });
      p.state = 'wait';
      // no answer: the dashboard can hold an entry of this id (the same id goes again after the gap)
      p.unsure = r.kind === 'error' ? id : null;
      p.unsureOnly = snapOnly;
      if (snapOnly) {
        // an older dashboard refuses patch: 'snapshot'
        if (r.kind === 'bad') whySnap('no snapshot support');
        else if (r.kind === 'none') whySnap(r.reason);
        else if (r.kind === 'error' || r.kind === 'other') whySnap('no answer');
      }
      if (r.kind === 'bad') { noSpill = true; return; }
      if (r.kind === 'expired') { p.try++; return; }
      // one offer per part: the part waits in the dashboard's queue, and the next polls read its entry
      if (r.kind === 'queued') { p.state = 'queued'; p.job = id; p.nullSince = null; p.queuedAt = offeredAt; return; }
      if (r.kind !== 'reserved') { nextOffer = Date.now() + gapMs; return; }
      await takeReserved(p, id, r.worker, true, offeredAt, r.snapshot === true);
    };
    /**
     * Cancels the jobs of the parts that are with a worker or in the dashboard's queue (a signal, a
     * lasting pool error or a setup error). A queued part goes back to wait, so its ticket is given back.
     */
    const cancelRemote = async () => {
      for (const p of parts) {
        await dropUnsure(p);
        if (p.state === 'queued' && client) { await unqueue(p); continue; }
        if ((p.state === 'confirming' || p.state === 'patching' || p.state === 'remote') && client) {
          await client.cancelJob(remote, p.job);
          p.state = 'off';
        }
      }
    };

    try {
      for (;;) {
        // start the parts whose tickets run; put a waiting ticket that is gone in the line again
        const gone = [];
        const waitingNow = [];
        for (const p of parts) {
          // the ticket of a patching part is still in the line: when the line starts it, cancel the job and run
          // the part here at once (the cores of the ticket do not wait for the build and the upload)
          if (p.state === 'patching' && !ctl.signal) {
            let pl = null;
            try { pl = readLock(p.ticket.file); } catch { pl = null; }
            if (pl?.data?.state === 'run' && pl.info?.pid === process.pid) await patchBack(p, {});
          }
          // a queued part's ticket still waits in the line: it is read as the ticket of a waiting part
          if (p.state !== 'wait' && p.state !== 'queued') continue;
          if (p.toLine) { gone.push(p); continue; }
          // a pool error here is tried again at the next poll (the line check below counts its time)
          let l;
          try { l = readLock(p.ticket.file); } catch { continue; }
          if (!l) {
            if (p.state === 'queued') await unqueue(p);
            await dropUnsure(p);
            gone.push(p);
            continue;
          }
          if (l.data?.state === 'wait' && l.info?.pid === process.pid && p.state === 'wait') waitingNow.push(p);
          if (l.data?.state !== 'run' || l.info?.pid !== process.pid) continue;
          if (ctl.signal) break;
          // the line started the ticket first: the part runs here, and its queue entry ends
          if (p.state === 'queued') await unqueue(p);
          await dropUnsure(p);
          const w = Number.isInteger(l.data.cores) && l.data.cores > 0 ? l.data.cores : 1;
          if (!started) {
            started = true;
            if (waitSaid) say(`started after ${Math.round((Date.now() - t0) / 1000)}s`);
          }
          if (n === 1) say(`${a.suite}: 1 ticket, ${w} workers, budget ${budget}: ${shownCommand(s.cmd, { workers: w, shard: p.shard, shards: p.shards, args: p.args })}${noMark}`);
          else say(`part ${p.i}/${n} started, ${w} workers`);
          p.state = 'run';
          runPart(p, w, p.ticket.groupsFile).then(async () => { await release(p.ticket); ctl.wake?.(); });
        }
        if (!parts.some((p) => LIVE.has(p.state)) || ctl.signal) break;
        if (!started && !waitSaid && info.used !== null && parts.some((p) => p.state === 'wait')) {
          say(`in line: ${info.ahead} tickets ahead, ${info.used}/${budget} cores in use; waiting…`);
          waitSaid = true;
        }
        if (client) await spillStep(waitingNow);
        if (ctl.signal) break;
        if (!parts.some((p) => LIVE.has(p.state))) continue;
        await nap(POLL_MS);
        if (ctl.signal) break;
        // a ticket of an ended part whose give-back hit a pool error is tried again
        for (const t of tickets) if (t.retry && !t.released) await release(t);
        // every part is with a worker or ended there: the run needs no line now, so a pool error must not end it
        if (parts.every((p) => p.state === 'remote' || p.state === 'ended')) { errSince = null; continue; }
        // one check of the line: put gone tickets in the line again, then start what fits
        try {
          budget = budgetOf(env, cores, dir);
          const r = await withLineLock(dir, (holds) => {
            for (const p of gone) {
              if (!p.toLine && existsSync(p.ticket.file)) continue;
              const made = enqueue(dir, [{ need: p.ticket.need, part: p.i, parts: n, suite: a.suite, root }], { holds });
              if (!made) return null;
              // a part back from a worker said its own line already
              if (!p.toLine) say(`ticket ${p.ticket.number} was gone; in line again`);
              p.toLine = false;
              p.ticket.released = true;
              p.ticket = made[0];
              tickets.push(made[0]);
            }
            const { used } = startHead(dir, staleMs, budget, { holds });
            const first = parts.find((p) => p.state === 'wait');
            return { used, ahead: first ? ticketsAhead(dir, first.ticket.number) : 0 };
          }, { stop: () => ctl.signal !== null });
          errSince = null;
          if (!r.busy && r.value) info = r.value;
        } catch (e) {
          errSince ??= Date.now();
          if (Date.now() - errSince >= poolErrorMs) { poolFail = e.code || 'error'; break; }
        }
      }
    } catch (e) {
      // a setup error: stop the parts that run, and keep their tickets until their groups are empty
      for (const g of ctl.groups) { try { process.kill(-g, 'SIGTERM'); } catch { /* gone */ } }
      await cancelRemote();
      await Promise.all(parts.filter((p) => p.drained).map((p) => p.drained));
      throw e;
    }

    // a signal or a lasting pool error: cancel the jobs on workers, give back the waiting tickets at
    // once, let the running parts end
    if (ctl.signal || poolFail) {
      await cancelRemote();
      for (const p of parts) if (p.state === 'wait') { p.state = 'off'; await release(p.ticket); }
    }
    const codes = await Promise.all(parts.map((p) => p.drained ?? Promise.resolve(null)));
    for (const t of tickets) await release(t);
    if (poolFail) { say(`cannot run: pool ${poolFail}`); return 2; }
    if (ctl.signal) {
      if (n > 1 && parts.every((p) => p.drained)) await printParts(a.suite, parts, codes);
      return signalCode(ctl.signal);
    }
    if (n === 1) return codes[0];
    return await printParts(a.suite, parts, codes);
  } finally {
    if (heartbeat) clearInterval(heartbeat);
    clearInterval(keepRead);
    for (const t of tickets) {
      if (t.released) continue;
      try { if (await giveBack(dir, t)) t.released = true; } catch { /* the stale rule frees it */ }
    }
    if (outDir) rmSync(outDir, { recursive: true, force: true });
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
  // the fixed last line: wait (and a person) can see that the run ended, and with which code
  if (process.argv[2] !== 'wait') process.stdout.write(`${doneLine(process.exitCode ?? 1)}\n`);
}
