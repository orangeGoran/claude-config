#!/usr/bin/env node
// check-slot.selftest.mjs — tests of check-slot.mjs, against temp git repos with a fake suite and a temp pool folder.
//
//   node --test .claude/scripts/check-slot.selftest.mjs
//
// Every fixture is made up (project acme-web, author Ana Example). Each test makes a new temp git
// repo with .claude/bootstrap.json and fake-suite.mjs, and a new temp pool folder (CHECK_SLOT_DIR),
// so it never uses the real pool. Each case starts from an env without CHECK_SLOT_* and CI; the
// repo env sets CHECK_SLOT_CORES=8, so the default budget is 4.
// The same in every repo that has this script (template: claude-config skills/bootstrap-project).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, readdirSync, statSync, utimesSync, renameSync, chmodSync, symlinkSync, realpathSync } from 'node:fs';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
// explicit imports: a repo whose ESLint config has no Node globals still lints this file
import process from 'node:process';
import {
  parseArgs, fillMarks, shownCommand, commandProblem, shardCount, isStale, reclaim, breakReclaimLock,
  restoreIfFresh, suiteCommand, sameProcess, startOf, startsOf, splitArgs, budgetOf, needOf, suiteBudgetOf, enqueue, giveBack,
  startHead, coresInUse, tryLineLock, withLineLock, lineTickets, liveOldSlots, backfillMsOf, DEFAULT_BACKFILL_MS,
  doneCode, doneLine, DEFAULT_WAIT_MS, failLines, MAX_FAIL_LINES,
} from './check-slot.mjs';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'check-slot.mjs');
const NODE = `"${process.execPath}"`;
const ROOT_USER = typeof process.getuid === 'function' && process.getuid() === 0;

// The fake suite: prints its arguments and the env, logs start and end (with FAKE_ID and its
// shard), can wait for a file, can start a grandchild in its own process group, and exits with
// a given code.
const FAKE = `
import { writeFileSync, appendFileSync, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import process from 'node:process';
const env = process.env;
const args = process.argv.slice(2);
const shard = (args.find((a) => a.startsWith('--shard=')) || '').slice(8).split('/')[0] || '1';
console.log('args: ' + args.join(' '));
console.log('CHECK_SLOT_WORKERS=' + env.CHECK_SLOT_WORKERS);
console.log('CHECK_SLOT_HELD=' + env.CHECK_SLOT_HELD);
if (env.FAKE_LOG) appendFileSync(env.FAKE_LOG, 'start ' + Date.now() + ' ' + (env.FAKE_ID || '') + ' ' + shard + '\\n');
writeFileSync(env.FAKE_PIDS_DIR ? env.FAKE_PIDS_DIR + '/fake-' + shard + '.pid' : '/dev/null', String(process.pid));
if (env.FAKE_GRANDCHILD && (!env.FAKE_GRANDCHILD_SHARD || env.FAKE_GRANDCHILD_SHARD === shard)) {
  // FAKE_GRANDCHILD_TRAP=1: the grandchild ignores SIGTERM, so its group ends only at the SIGKILL;
  // it writes <FAKE_GRANDCHILD>-<shard>.ready after the trap is set
  const trap = 'process.on("SIGTERM", () => {}); require("fs").writeFileSync(process.argv[1], ""); ';
  const body = (env.FAKE_GRANDCHILD_TRAP ? trap : '') + 'setInterval(() => {}, 1000)';
  const gc = spawn(process.execPath, ['-e', body, env.FAKE_GRANDCHILD + '-' + shard + '.ready'], { stdio: 'ignore' });
  writeFileSync(env.FAKE_GRANDCHILD + '-' + shard, String(gc.pid));
  gc.unref();
}
const waitFile = env.FAKE_WAIT_FILE && (!env.FAKE_WAIT_SHARD || env.FAKE_WAIT_SHARD === shard) ? env.FAKE_WAIT_FILE : null;
const sleepMs = Number(env.FAKE_SLEEP_MS || 0);
const t0 = Date.now();
while ((waitFile && !existsSync(waitFile)) || Date.now() - t0 < sleepMs) await new Promise((r) => setTimeout(r, 25));
if (env.FAKE_LOG) appendFileSync(env.FAKE_LOG, 'end ' + Date.now() + ' ' + (env.FAKE_ID || '') + ' ' + shard + '\\n');
// FAKE_EXIT_SHARD: the shards that fail (a comma list); FAKE_EXIT_PLUS_SHARD=1: a failed shard exits 10 + its number
const failing = env.FAKE_EXIT_SHARD ? env.FAKE_EXIT_SHARD.split(',').includes(shard) : false;
const fail = env.FAKE_EXIT_SHARD ? (failing ? (env.FAKE_EXIT_PLUS_SHARD ? 10 + Number(shard) : 1) : 0) : Number(env.FAKE_EXIT || 0);
// FAKE_FAIL_TEXT: the text that a failed shard prints before it exits ("<shard>" becomes its number)
if (fail && env.FAKE_FAIL_TEXT) console.log(env.FAKE_FAIL_TEXT.split('<shard>').join(shard));
process.exit(fail);
`;

const baseEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('CHECK_SLOT') && k !== 'CI'));

/** Makes a temp repo with the answers, the fake suite, the test files a/b/c.test.mjs, a pool folder and a temp folder. */
function repo({ test: testCmd = `${NODE} fake-suite.mjs --workers=<workers>`, testE2e = `${NODE} fake-suite.mjs e2e`, testScoped = `${NODE} fake-suite.mjs one --workers=<workers>`, shards } = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'check-slot-test-'));
  const repoDir = path.join(dir, 'acme-web');
  mkdirSync(path.join(dir, 'acme-web', '.claude'), { recursive: true });
  execFileSync('git', ['init', '-q'], { cwd: repoDir });
  const answers = { version: 1, project: { name: 'acme-web' }, stack: { commands: { test: testCmd, testE2e, testScoped } }, ...(shards ? { pipeline: { shards } } : {}) };
  writeFileSync(path.join(repoDir, '.claude', 'bootstrap.json'), JSON.stringify(answers, null, 2));
  writeFileSync(path.join(repoDir, 'fake-suite.mjs'), FAKE);
  for (const f of ['a.test.mjs', 'b.test.mjs', 'c.test.mjs']) writeFileSync(path.join(repoDir, f), '');
  const pool = path.join(dir, 'pool');
  const tmp = path.join(dir, 'tmp');
  const pids = path.join(dir, 'pids');
  mkdirSync(pool);
  mkdirSync(tmp);
  mkdirSync(pids);
  const env = { ...baseEnv(), CHECK_SLOT_DIR: pool, CHECK_SLOT_CORES: '8', TMPDIR: tmp, FAKE_PIDS_DIR: pids };
  return { dir, repo: repoDir, pool, tmp, pids, env, file: (f) => path.join(dir, f) };
}

const cleanup = (r) => {
  try { chmodSync(r.pool, 0o755); } catch { /* gone */ }
  // retries: a killed process that still writes makes a plain rmSync fail with ENOTEMPTY
  rmSync(r.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
};
const run = (r, args, env = {}) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd: r.repo, env: { ...r.env, ...env }, encoding: 'utf8', timeout: 60000 });

/** Starts the wrapper as its own process. Collects its output. */
function launch(r, args, env = {}) {
  const child = spawn(process.execPath, [SCRIPT, ...args], { cwd: r.repo, env: { ...r.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  const res = { child, out: '', code: null };
  child.stdout.on('data', (d) => { res.out += d; });
  child.stderr.on('data', (d) => { res.out += d; });
  res.exit = new Promise((resolve) => child.on('exit', (code, sig) => { res.code = code ?? sig; resolve(res.code); }));
  return res;
}

async function until(fn, ms = 15000, what = 'condition') {
  const t0 = Date.now();
  while (!fn()) {
    if (Date.now() - t0 > ms) throw new Error(`timeout waiting for ${what}`);
    await sleep(25);
  }
}

const deadPid = () => spawnSync(process.execPath, ['-e', '']).pid;
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
/**
 * Tells if a process still runs. A zombie (ended, not yet reaped by its new parent) does not run:
 * kill(pid, 0) succeeds for a zombie on macOS, but the wrapper's group check skips it.
 */
const running = (pid) => {
  if (!alive(pid)) return false;
  try {
    return !execFileSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().startsWith('Z');
  } catch {
    return false;
  }
};
const old = (file, ms) => { const t = new Date(Date.now() - ms); utimesSync(file, t, t); };
const slotLocks = (pool) => readdirSync(pool).filter((f) => /^slot-\d+\.lock$/.test(f));
const tickets = (pool) => readdirSync(pool).filter((f) => /^ticket-\d{12}\.lock$/.test(f)).sort();
const groupFiles = (pool) => readdirSync(pool).filter((f) => /^ticket-\d{12}\.groups$/.test(f)).sort();
const tmpFiles = (pool) => readdirSync(pool).filter((f) => f.startsWith('.tmp-'));
const ticketPath = (r, n) => path.join(r.pool, `ticket-${String(n).padStart(12, '0')}.lock`);
const readTicket = (r, n) => JSON.parse(readFileSync(ticketPath(r, n), 'utf8'));
const hold = (r, k, pid = process.pid) => writeFileSync(path.join(r.pool, `slot-${k}.lock`), JSON.stringify({ pid }));
const killPidFile = (f) => { try { process.kill(Number(readFileSync(f, 'utf8')), 'SIGKILL'); } catch { /* gone */ } };
const stopAll = (ws) => { for (const w of ws) { if (w && w.code === null) w.child.kill('SIGKILL'); } };
/** Tells if a process group still has a member (EPERM counts as alive). */
const groupLive = (pgid) => { try { process.kill(-pgid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
/** Gives the pid in a pid file, or null when the file is missing or holds no number. */
const pidIn = (f) => { try { const n = Number(readFileSync(f, 'utf8').trim()); return n > 0 ? n : null; } catch { return null; } };
/** Counts the parts that the wrapper said it starts: the "part <i>/<n> started" lines, or 1 for the one-ticket line. */
const partsSaid = (w) => (w ? (w.out.match(/part \d+\/\d+ started/g) || []).length || (/: 1 ticket, /.test(w.out) ? 1 : 0) : 0);

/**
 * Stops the wrappers in ws and every fake suite and grandchild they started, and waits until all ended, so
 * cleanup() never races a process that still writes. (1) It writes waitFile, so each fake suite stops waiting and
 * exits by itself, also one whose pid file is not written yet. (2) It kills each wrapper that still runs and awaits
 * its exit, so no new part starts. (3) It kills each pid of the fake pid files in r.pids and of gcFiles that still
 * runs, and each process group of the groups files in r.pool that still has a member, until none runs and each
 * part that a wrapper said has its pid file (bound 5000 ms). A missing pid file is
 * not an error; at the bound it throws an error that names the pids that still run.
 */
async function stopTree(r, ws, { waitFile, gcFiles = [] } = {}) {
  if (waitFile) { try { writeFileSync(waitFile, ''); } catch { /* the folder is gone */ } }
  for (const w of ws) {
    if (w && w.code === null) { w.child.kill('SIGKILL'); await w.exit; }
  }
  const said = ws.reduce((n, w) => n + partsSaid(w), 0);
  let live = [];
  const done = () => {
    let fakes = [];
    try { fakes = readdirSync(r.pids).filter((f) => /^fake-.+\.pid$/.test(f)).map((f) => path.join(r.pids, f)); } catch { /* gone */ }
    live = [...fakes, ...gcFiles].map(pidIn).filter((p) => p !== null && running(p));
    for (const p of live) { try { process.kill(p, 'SIGKILL'); } catch { /* gone */ } }
    // each part shell writes its group id before the fake starts, and the grandchild stays in that
    // group: a grandchild whose pid file the killed fake never wrote still ends with its group
    let groups = [];
    try { groups = groupFiles(r.pool).flatMap((f) => readFileSync(path.join(r.pool, f), 'utf8').split('\n')).map(Number).filter((g) => g > 0); } catch { /* gone */ }
    const liveGroups = groups.filter(groupLive);
    for (const g of liveGroups) { try { process.kill(-g, 'SIGKILL'); } catch { /* gone */ } }
    live.push(...liveGroups.map((g) => `group ${g}`));
    return live.length === 0 && fakes.length >= said;
  };
  try {
    await until(done, 5000, 'the stop of the tree');
  } catch {
    throw new Error(`stopTree: after 5000 ms, still running: ${live.join(', ') || 'none'}; parts said: ${said}`);
  }
}

/**
 * Writes a ticket file of the test process (or of pid) with the given need and state; a "run"
 * ticket holds cores = need. Returns its path.
 */
function holdTicket(r, { need = 4, state = 'run', pid = process.pid, number = 1, start, blocked } = {}) {
  const s = start ?? (pid === process.pid ? startOf(pid) : null);
  const data = { pid, ...(s ? { start: s } : {}), need, part: 1, parts: 1, state, ...(state === 'run' ? { cores: need } : {}), ...(blocked !== undefined ? { blocked } : {}) };
  const file = ticketPath(r, number);
  writeFileSync(file, JSON.stringify(data) + '\n');
  return file;
}

/** Returns the most runs at the same time, from the start and end lines of the log. */
function maxOverlap(log) {
  const ev = readFileSync(log, 'utf8').trim().split('\n').map((l) => l.split(' ')).map(([k, t]) => [Number(t), k === 'start' ? 1 : -1]);
  ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let cur = 0, max = 0;
  for (const [, d] of ev) { cur += d; max = Math.max(max, cur); }
  return max;
}

/** Returns the "<id> <shard>" of each start line of the log, in log order. */
const starts = (log) => readFileSync(log, 'utf8').trim().split('\n').map((l) => l.split(' ')).filter((p) => p[0] === 'start').map((p) => `${p[2]} ${p[3]}`.trim());

test('parseArgs: full, e2e and one with extra arguments; other suites give usage', () => {
  assert.deepEqual(parseArgs(['full']), { suite: 'full', extra: [] });
  assert.deepEqual(parseArgs(['e2e']), { suite: 'e2e', extra: [] });
  assert.deepEqual(parseArgs(['e2e', 'test/a.e2e.js']), { suite: 'e2e', extra: ['test/a.e2e.js'] });
  assert.deepEqual(parseArgs(['one', 'a.test.mjs']), { suite: 'one', extra: ['a.test.mjs'] });
  assert.deepEqual(parseArgs(['unit']), { usage: true });
  assert.deepEqual(parseArgs([]), { usage: true });
});

test('suiteCommand: the trimmed command, null when empty or missing; one reads testScoped', () => {
  assert.equal(suiteCommand({ stack: { commands: { test: ' pnpm test ' } } }, 'full'), 'pnpm test');
  assert.equal(suiteCommand({ stack: { commands: { testScoped: 'pnpm vitest run <file>' } } }, 'one'), 'pnpm vitest run <file>');
  assert.equal(suiteCommand({ stack: { commands: { testE2e: '' } } }, 'e2e'), null);
  assert.equal(suiteCommand({}, 'e2e'), null);
});

test('fillMarks and shownCommand: every mark replaced, <file> is "$@" for the shell and the arguments on stderr', () => {
  assert.equal(fillMarks('jest --maxWorkers=<workers> --shard=<shard>/<shards> -w <workers>', { workers: 4, shard: 2, shards: 3 }), 'jest --maxWorkers=4 --shard=2/3 -w 4');
  assert.equal(fillMarks('pnpm test', { workers: 4, shard: 1, shards: 1 }), 'pnpm test');
  assert.equal(fillMarks('vitest run --maxWorkers=<workers> <file>', { workers: 2, shard: 1, shards: 1 }), 'vitest run --maxWorkers=2 "$@"');
  assert.equal(shownCommand('vitest run <file> --bail', { workers: 2, shard: 1, shards: 1, args: ['a.test.mjs', 'b.test.mjs'] }), 'vitest run a.test.mjs b.test.mjs --bail');
  assert.equal(shownCommand('pnpm test', { workers: 2, shard: 1, shards: 1, args: ['a.test.mjs'] }), 'pnpm test a.test.mjs');
  assert.equal(shownCommand('pnpm test', { workers: 2, shard: 1, shards: 1 }), 'pnpm test');
});

test('commandProblem: one allows <workers> and <file>, the suites allow <workers>, <shard>, <shards>; a self-call gives a reason', () => {
  assert.equal(commandProblem('vitest run --maxWorkers=<workers> <file>', 'one'), null);
  assert.match(commandProblem('vitest run --shard=<shard>/<shards> <file>', 'one'), /<shard>/);
  assert.match(commandProblem('pnpm test:e2e <file>'), /<file>/);
  assert.match(commandProblem('pnpm test:e2e <file>', 'full'), /<file>/);
  assert.match(commandProblem('node .claude/scripts/check-slot.mjs full'), /check-slot\.mjs/);
  assert.match(commandProblem('node .claude/scripts/check-slot.mjs one <file>', 'one'), /check-slot\.mjs/);
  assert.equal(commandProblem('jest --maxWorkers=<workers>'), null);
});

test('shardCount: missing is 1, a whole number 1-16 is kept, else it throws', () => {
  assert.equal(shardCount({}, 'full'), 1);
  assert.equal(shardCount({ pipeline: { shards: { full: 3 } } }, 'full'), 3);
  assert.equal(shardCount({ pipeline: { shards: { full: 3 } } }, 'e2e'), 1);
  for (const v of [0, 17, 2.5, '2']) assert.throws(() => shardCount({ pipeline: { shards: { full: v } } }, 'full'), /1 to 16/);
});

test('splitArgs: paths of the repo and options; more than 20 paths make parts of 20 with the options first', () => {
  const r = repo();
  try {
    assert.deepEqual(splitArgs(['a.test.mjs', '--reporter=dot'], r.repo), { paths: 1, parts: [{ args: ['a.test.mjs', '--reporter=dot'], paths: 1 }] });
    assert.deepEqual(splitArgs(['missing.test.mjs', '--verbose'], r.repo), { paths: 0, parts: [] });
    assert.deepEqual(splitArgs(['.'], r.repo).paths, 1, 'a folder counts as one path');
    // a test selector after an existing path (pytest node id, a line filter) is still a path
    assert.deepEqual(splitArgs(['a.test.mjs::adds two'], r.repo), { paths: 1, parts: [{ args: ['a.test.mjs::adds two'], paths: 1 }] });
    assert.equal(splitArgs(['a.test.mjs:42'], r.repo).paths, 1);
    assert.equal(splitArgs(['missing.test.mjs::adds two', 'missing.test.mjs:42'], r.repo).paths, 0);
    const many = Array.from({ length: 25 }, (_, i) => `t${String(i + 1).padStart(2, '0')}.test.mjs`);
    for (const f of many) writeFileSync(path.join(r.repo, f), '');
    const s = splitArgs([...many.slice(0, 10), '--bail', ...many.slice(10)], r.repo);
    assert.equal(s.paths, 25);
    assert.equal(s.parts.length, 2);
    assert.deepEqual(s.parts[0], { args: ['--bail', ...many.slice(0, 20)], paths: 20 });
    assert.deepEqual(s.parts[1], { args: ['--bail', ...many.slice(20)], paths: 5 });
  } finally { cleanup(r); }
});

test('budgetOf: the test hook, then budget.json, then max(1, floor(cores / 2), cores - 4), never above the cores', () => {
  const r = repo();
  try {
    assert.equal(budgetOf({}, 14, r.pool), 10);
    assert.equal(budgetOf({}, 8, r.pool), 4);
    assert.equal(budgetOf({}, 4, r.pool), 2);
    assert.equal(budgetOf({}, 1, r.pool), 1);
    assert.equal(budgetOf({ CHECK_SLOT_BUDGET: '3' }, 8, r.pool), 3);
    assert.equal(budgetOf({ CHECK_SLOT_BUDGET: '99' }, 8, r.pool), 8);
    writeFileSync(path.join(r.pool, 'budget.json'), JSON.stringify({ cores: 6 }));
    assert.equal(budgetOf({}, 8, r.pool), 6);
    writeFileSync(path.join(r.pool, 'budget.json'), '{"cores": "x"');
    assert.equal(budgetOf({}, 8, r.pool), 4, 'a bad file gives the default');
  } finally { cleanup(r); }
});

test('suiteBudgetOf: keeps up to 2 cores free for one calls and stays more than half of the budget', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 10, 14].map(suiteBudgetOf), [1, 2, 2, 3, 3, 4, 8, 12]);
  for (let b = 1; b <= 32; b++) {
    const sb = suiteBudgetOf(b);
    assert.ok(sb > b - sb, `budget ${b}: a second suite must not fit next to the first`);
    assert.ok(b - sb <= 2, `budget ${b}: the reserve is at most 2`);
  }
});

test('needOf: one and filtered calls take at most 2, shard parts share the suite budget, a suite with no shards takes the suite budget', () => {
  assert.equal(needOf({ suite: 'one', paths: 1, budget: 10 }), 1);
  assert.equal(needOf({ suite: 'one', paths: 3, budget: 10 }), 2);
  assert.equal(needOf({ suite: 'full', shards: 12, budget: 10 }), 2);
  assert.equal(needOf({ suite: 'full', shards: 2, budget: 10 }), 4);
  assert.equal(needOf({ suite: 'full', shards: 1, budget: 10 }), 8);
  assert.equal(needOf({ suite: 'e2e', shards: 1, budget: 10 }), 8);
  assert.equal(needOf({ suite: 'full', shards: 2, filtered: true, budget: 10 }), 2);
  for (const c of [{ suite: 'one', paths: 3 }, { suite: 'full', shards: 12 }, { suite: 'full', shards: 2 }, { suite: 'e2e', shards: 1 }, { suite: 'full', filtered: true }]) {
    assert.equal(needOf({ ...c, budget: 1 }), 1, JSON.stringify(c));
  }
});

test('isStale: the stale rule', () => {
  const o = (aliveOwner, groupsAlive) => ({ alive: () => aliveOwner, groupAlive: (g) => groupsAlive.includes(g), staleMs: 30000 });
  const info = { pid: 4242 };
  assert.equal(isStale({ info, ageMs: 60000, groups: [] }, o(false, [])), true);
  assert.equal(isStale({ info, ageMs: 1000, groups: [] }, o(false, [])), false, 'launch grace');
  assert.equal(isStale({ info, ageMs: 60000, groups: [11, 12] }, o(false, [12])), false, 'a group still runs');
  assert.equal(isStale({ info, ageMs: 60000, groups: [] }, o(true, [])), false, 'a live owner keeps its ticket');
  const withStart = { pid: 4242, start: 'Fri Dec 11 09:00:00 2026' };
  const h3 = 3 * 3600 * 1000;
  const big = 4 * 3600 * 1000;
  assert.equal(isStale({ info: withStart, ageMs: h3, groups: [] }, { ...o(true, []), sameProcess: () => true }), false, 'a live, proven owner keeps a 3-hour-old ticket (a sleep)');
  assert.equal(isStale({ info: withStart, ageMs: h3, groups: [] }, { ...o(true, []), sameProcess: () => false }), true, 'a reused PID loses a 3-hour-old ticket');
  assert.equal(isStale({ info: withStart, ageMs: h3, groups: [11] }, o(false, [11])), true, 'a dead owner loses a 3-hour-old ticket, also with a live group');
  assert.equal(isStale({ info, ageMs: h3, groups: [11] }, o(true, [11])), true, 'older than 2 hours with no start time: the owner is not proven');
  assert.equal(isStale({ info: null, ageMs: h3, groups: [] }, { ...o(false, []), staleMs: big }), true, 'a bad text older than 2 hours is stale, also when staleMs is bigger');
  assert.equal(isStale({ info, ageMs: h3, groups: [] }, { ...o(true, []), staleMs: big }), true, 'the fresh-file grace does not skip the start rule after 2 hours');
  assert.equal(isStale({ info: withStart, ageMs: h3, groups: [] }, { ...o(true, []), staleMs: big, sameProcess: () => false }), true, 'a reused PID after 2 hours, also when staleMs is bigger');
  assert.equal(isStale({ info, ageMs: 2 * 3600 * 1000, groups: [] }, o(true, [])), false, 'exactly 2 hours old is not older than 2 hours');
  assert.equal(isStale({ info, ageMs: 3600 * 1000, groups: [] }, { ...o(true, []), staleMs: big }), false, 'the fresh grace still holds below 2 hours');
  assert.equal(isStale({ info: null, ageMs: 1000, groups: [] }, o(false, [])), false);
  assert.equal(isStale({ info: null, ageMs: 60000, groups: [] }, o(false, [])), true);
  const reused = (groupsAlive) => ({ ...o(true, groupsAlive), sameProcess: () => false });
  assert.equal(isStale({ info, ageMs: 60000, groups: [] }, reused([])), true, 'a reused PID is no owner');
  assert.equal(isStale({ info, ageMs: 60000, groups: [11] }, reused([11])), false, 'a reused PID, but a group still runs');
  assert.equal(isStale({ info, ageMs: 1000, groups: [] }, reused([])), false, 'a fresh file: no start check');
  assert.equal(isStale({ info, ageMs: 60000, groups: [] }, { ...o(true, []), sameProcess: () => true }), false, 'the same process keeps its ticket');
});

test('sameProcess and reclaim: a live PID with another start time is no owner', { skip: !startOf(process.pid) && 'ps gives no start time here' }, () => {
  assert.equal(sameProcess({ pid: process.pid }), true, 'no start time: the PID alone decides');
  assert.equal(sameProcess({ pid: process.pid, start: startOf(process.pid) }), true);
  assert.equal(sameProcess({ pid: process.pid, start: 'Thu Jan  1 00:00:00 1970' }), false);
  const r = repo();
  try {
    const f1 = holdTicket(r, { number: 1, start: 'Thu Jan  1 00:00:00 1970' });
    const f2 = holdTicket(r, { number: 2 });
    old(f1, 60000);
    old(f2, 60000);
    assert.equal(reclaim(r.pool, 30000), 1);
    assert.equal(existsSync(f1), false, 'the reused PID ticket is freed');
    assert.equal(existsSync(f2), true, 'the real owner keeps its ticket');
  } finally { cleanup(r); }
});

test('reclaim: a live owner keeps a ticket older than 2 hours (a sleep)', { skip: !startOf(process.pid) && 'ps gives no start time here' }, () => {
  const r = repo();
  try {
    const f1 = holdTicket(r, { number: 1 });
    const f2 = holdTicket(r, { number: 2, start: 'Thu Jan  1 00:00:00 1970' });
    old(f1, 3 * 3600 * 1000);
    old(f2, 3 * 3600 * 1000);
    assert.equal(reclaim(r.pool, 30000), 1);
    assert.equal(existsSync(f1), true, 'the real owner keeps its ticket after a sleep');
    assert.equal(existsSync(f2), false, 'the reused PID ticket is freed');
  } finally { cleanup(r); }
});

test('startHead: a waiting ticket of a reused PID or a dead PID is deleted at the next check, with no stale wait', { skip: !startOf(process.pid) && 'ps gives no start time here' }, () => {
  const r = repo();
  try {
    const reused = holdTicket(r, { number: 1, state: 'wait', need: 1, start: 'Thu Jan  1 00:00:00 1970' });
    const dead = holdTicket(r, { number: 2, state: 'wait', need: 1, pid: deadPid() });
    const mine = holdTicket(r, { number: 3, state: 'wait', need: 1 });
    const calls = [];
    startHead(r.pool, 30000, 4, { starts: (pids) => { calls.push(pids); return startsOf(pids); } });
    assert.equal(calls.length, 0, 'no ps call: this process needs none, and a dead owner is not asked');
    assert.equal(existsSync(reused), false);
    assert.equal(existsSync(dead), false);
    assert.equal(readTicket(r, 3).state, 'run', 'the live waiting ticket starts');
    assert.equal(readTicket(r, 3).cores, 1);
    assert.ok(existsSync(mine));
  } finally { cleanup(r); }
});

test('startsOf and startHead: one ps call for all waiting owners, the same text as startOf; no call for this process', { skip: !startOf(process.pid) && 'ps gives no start time here' }, async () => {
  const kids = [0, 1].map(() => spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' }));
  const r = repo();
  try {
    await sleep(100);
    const [a, b] = kids.map((k) => k.pid);
    const gone = deadPid();
    const map = startsOf([a, b, gone]);
    assert.equal(map.get(a), startOf(a), 'the batch text equals the startOf text');
    assert.equal(map.get(b), startOf(b));
    assert.equal(map.has(gone), false, 'a gone PID is not in the Map, the others still are');
    assert.equal(startsOf([]).size, 0);
    holdTicket(r, { number: 1, state: 'wait', need: 1, pid: a, start: startOf(a) });
    const reusedB = holdTicket(r, { number: 2, state: 'wait', need: 1, pid: b, start: 'Thu Jan  1 00:00:00 1970' });
    holdTicket(r, { number: 3, state: 'wait', need: 1, pid: a, start: startOf(a) });
    holdTicket(r, { number: 4, state: 'wait', need: 1 });
    const calls = [];
    startHead(r.pool, 30000, 8, { starts: (pids) => { calls.push([...pids].sort()); return startsOf(pids); } });
    assert.deepEqual(calls, [[a, b].sort()], 'one call with each other live owner once');
    assert.equal(existsSync(reusedB), false, 'the reused PID ticket is deleted');
    assert.deepEqual([1, 3, 4].map((n) => readTicket(r, n).state), ['run', 'run', 'run']);
    // a live owner that ps does not list counts as the same process: its ticket stays and starts
    holdTicket(r, { number: 5, state: 'wait', need: 1, pid: b, start: 'Thu Jan  1 00:00:00 1970' });
    startHead(r.pool, 30000, 8, { starts: () => new Map() });
    assert.equal(readTicket(r, 5).state, 'run', 'an empty ps answer keeps the ticket');
  } finally {
    for (const k of kids) k.kill('SIGKILL');
    cleanup(r);
  }
});

test('startHead and coresInUse: a strict line (backfill 0) starts in number order while the cores fit, and stops at the first that does not', () => {
  const r = repo();
  try {
    holdTicket(r, { number: 1, state: 'wait', need: 2 });
    holdTicket(r, { number: 2, state: 'wait', need: 3 });
    holdTicket(r, { number: 3, state: 'wait', need: 1 });
    assert.deepEqual(startHead(r.pool, 30000, 4, { backfillMs: 0 }), { used: 2 });
    assert.equal(readTicket(r, 1).state, 'run');
    assert.equal(readTicket(r, 2).state, 'wait', '3 cores do not fit in 4 - 2');
    assert.equal(readTicket(r, 3).state, 'wait', 'no ticket jumps the line');
    assert.equal(readTicket(r, 2).blocked, undefined, 'a strict line writes no blocked time');
    assert.equal(coresInUse(r.pool, 30000, 4), 2);
    hold(r, 1);
    assert.equal(coresInUse(r.pool, 30000, 4), 4, 'a live old slot file counts as half the budget');
    rmSync(path.join(r.pool, 'slot-1.lock'));
    rmSync(ticketPath(r, 1));
    startHead(r.pool, 30000, 4, { backfillMs: 0 });
    assert.equal(readTicket(r, 2).state, 'run');
    assert.equal(readTicket(r, 3).state, 'run');
    rmSync(ticketPath(r, 2));
    rmSync(ticketPath(r, 3));
    holdTicket(r, { number: 4, state: 'wait', need: 6 });
    startHead(r.pool, 30000, 4, { backfillMs: 0 });
    assert.equal(readTicket(r, 4).state, 'run', 'the first ticket starts when nothing is in use');
    assert.equal(readTicket(r, 4).cores, 4, 'with at most the budget');
    assert.deepEqual(tmpFiles(r.pool), []);
  } finally { cleanup(r); }
});

test('startHead backfill: while the blocker waits less than the backfill time, later tickets that fit start; after it, none', () => {
  const r = repo();
  try {
    // 1 core in use, a full suite (need 10) first in line, then small runs: the case of a busy machine
    holdTicket(r, { number: 1, state: 'run', need: 1 });
    holdTicket(r, { number: 2, state: 'wait', need: 10 });
    holdTicket(r, { number: 3, state: 'wait', need: 2 });
    holdTicket(r, { number: 4, state: 'wait', need: 8 });
    holdTicket(r, { number: 5, state: 'wait', need: 1 });
    const t0 = 1_000_000;
    assert.deepEqual(startHead(r.pool, 30000, 10, { now: t0, backfillMs: 120000 }), { used: 4 });
    assert.equal(readTicket(r, 2).state, 'wait', 'the blocker needs 10 of 9 free cores');
    assert.equal(readTicket(r, 2).blocked, t0, 'the blocker gets its blocked time');
    assert.equal(readTicket(r, 3).state, 'run', 'a later ticket that fits starts in the free cores');
    assert.equal(readTicket(r, 3).cores, 2);
    assert.equal(readTicket(r, 4).state, 'wait', '8 cores do not fit in the 7 left: it waits, and is no second blocker');
    assert.equal(readTicket(r, 4).blocked, undefined, 'only the first ticket that does not fit gets a blocked time');
    assert.equal(readTicket(r, 5).state, 'run', 'a ticket after a skipped one still starts when it fits');
    // a later check keeps the first blocked time
    holdTicket(r, { number: 6, state: 'wait', need: 1 });
    startHead(r.pool, 30000, 10, { now: t0 + 60000, backfillMs: 120000 });
    assert.equal(readTicket(r, 2).blocked, t0, 'the blocked time is written once');
    assert.equal(readTicket(r, 6).state, 'run', 'still inside the backfill time');
    // past the backfill time: nothing starts past the blocker, also when it fits
    holdTicket(r, { number: 7, state: 'wait', need: 1 });
    startHead(r.pool, 30000, 10, { now: t0 + 120000, backfillMs: 120000 });
    assert.equal(readTicket(r, 7).state, 'wait', 'no ticket jumps the blocker after the backfill time');
    // the running tickets end: the blocker starts with its cores
    for (const n of [1, 3, 5, 6]) rmSync(ticketPath(r, n));
    startHead(r.pool, 30000, 10, { now: t0 + 130000, backfillMs: 120000 });
    assert.equal(readTicket(r, 2).state, 'run', 'the blocker starts when nothing is in use');
    assert.equal(readTicket(r, 2).cores, 10);
    assert.deepEqual(tmpFiles(r.pool), []);
  } finally { cleanup(r); }
});

test('startHead reserve: past the backfill time, small tickets still start while they stay in the reserve; the blocked suite then gets its cores', () => {
  const r = repo();
  try {
    // budget 10: suite A runs with 8, suite B (need 8) waits past the backfill time, small runs behind it
    const t0 = 1_000_000;
    holdTicket(r, { number: 1, state: 'run', need: 8 });
    holdTicket(r, { number: 2, state: 'wait', need: 8, blocked: t0 });
    holdTicket(r, { number: 3, state: 'wait', need: 1 });
    holdTicket(r, { number: 4, state: 'wait', need: 2 });
    holdTicket(r, { number: 5, state: 'wait', need: 1 });
    startHead(r.pool, 30000, 10, { now: t0 + 600000, backfillMs: 120000 });
    assert.equal(readTicket(r, 2).state, 'wait', 'suite B needs 8 of 2 free cores');
    assert.equal(readTicket(r, 3).state, 'run', 'a small ticket starts in the reserve past the backfill time');
    assert.equal(readTicket(r, 4).state, 'wait', '1 + 2 cores do not fit in the reserve of 2');
    assert.equal(readTicket(r, 5).state, 'run', 'the next small ticket that fits in the reserve starts');
    holdTicket(r, { number: 6, state: 'wait', need: 1 });
    startHead(r.pool, 30000, 10, { now: t0 + 610000, backfillMs: 120000 });
    assert.equal(readTicket(r, 6).state, 'wait', 'the reserve is full');
    // suite A ends while the small tickets still run: suite B fits next to them
    rmSync(ticketPath(r, 1));
    startHead(r.pool, 30000, 10, { now: t0 + 620000, backfillMs: 120000 });
    assert.equal(readTicket(r, 2).state, 'run', 'the small tickets never take the cores of suite B');
    assert.equal(readTicket(r, 2).cores, 8);
    assert.deepEqual(tmpFiles(r.pool), []);
  } finally { cleanup(r); }
});

test('backfillMsOf: a whole number of at least 0 is kept (0 = a strict line), anything else gives the default', () => {
  assert.equal(backfillMsOf({}), DEFAULT_BACKFILL_MS);
  assert.equal(DEFAULT_BACKFILL_MS, 120000);
  assert.equal(backfillMsOf({ CHECK_SLOT_BACKFILL_MS: '0' }), 0);
  assert.equal(backfillMsOf({ CHECK_SLOT_BACKFILL_MS: '5000' }), 5000);
  for (const bad of ['', '-1', '1.5', 'abc']) assert.equal(backfillMsOf({ CHECK_SLOT_BACKFILL_MS: bad }), DEFAULT_BACKFILL_MS, bad);
});

test('lineTickets: the live tickets in number order with their fields; bad, stale and gone files are skipped', () => {
  const r = repo();
  try {
    writeFileSync(ticketPath(r, 1), JSON.stringify({ pid: process.pid, need: 2, part: 1, parts: 2, state: 'run', cores: 2, suite: 'full', root: '/tmp/acme-web', at: 1000 }) + '\n');
    writeFileSync(ticketPath(r, 2), JSON.stringify({ pid: process.pid, need: 2, part: 2, parts: 2, state: 'wait', suite: 'full', root: '/tmp/acme-web', at: 1000 }) + '\n');
    writeFileSync(ticketPath(r, 3), 'not json');
    holdTicket(r, { number: 4, state: 'run', need: 1, pid: deadPid() });
    old(ticketPath(r, 4), 60000);
    holdTicket(r, { number: 5, state: 'wait', need: 1 });
    symlinkSync(path.join(r.pool, 'missing-file'), ticketPath(r, 6));
    const got = lineTickets(r.pool, 30000);
    assert.deepEqual(got.map((t) => t.number), [1, 2, 5], 'the bad text, the stale ticket and the dangling link are skipped');
    assert.deepEqual(got[0], { number: 1, pid: process.pid, state: 'run', need: 2, cores: 2, part: 1, parts: 2, suite: 'full', root: '/tmp/acme-web', at: 1000 });
    assert.deepEqual(got[1], { number: 2, pid: process.pid, state: 'wait', need: 2, cores: null, part: 2, parts: 2, suite: 'full', root: '/tmp/acme-web', at: 1000 });
    assert.equal(got[2].suite, null, 'a ticket with no suite gives null');
    assert.equal(got[2].root, null);
    assert.equal(got[2].at, null);
    assert.deepEqual(lineTickets(path.join(r.dir, 'no-pool'), 30000), []);
  } finally { cleanup(r); }
});

test('liveOldSlots and coresInUse: a live old slot counts, a stale one and a dangling link do not', () => {
  const r = repo();
  try {
    hold(r, 1);
    hold(r, 2, deadPid());
    old(path.join(r.pool, 'slot-2.lock'), 60000);
    symlinkSync(path.join(r.pool, 'missing-file'), path.join(r.pool, 'slot-3.lock'));
    assert.equal(liveOldSlots(r.pool, 30000), 1);
    assert.equal(coresInUse(r.pool, 30000, 4), 2, 'the live slot-1.lock is half the budget; the dangling slot-3.lock adds nothing');
    assert.equal(liveOldSlots(path.join(r.dir, 'no-pool'), 30000), 0);
  } finally { cleanup(r); }
});

test('reclaim: frees a stale ticket, an old stale slot file and the temp files of dead PIDs, keeps a live ticket', () => {
  const r = repo();
  try {
    const dead = deadPid();
    const t1 = holdTicket(r, { number: 1, pid: dead });
    writeFileSync(path.join(r.pool, 'ticket-000000000001.groups'), '');
    old(t1, 60000);
    hold(r, 1, dead);
    old(path.join(r.pool, 'slot-1.lock'), 60000);
    holdTicket(r, { number: 2 });
    writeFileSync(path.join(r.pool, `.tmp-${dead}-t1`), '{}');
    assert.equal(reclaim(r.pool, 30000), 2);
    assert.equal(existsSync(t1), false);
    assert.equal(existsSync(path.join(r.pool, 'ticket-000000000001.groups')), false);
    assert.equal(existsSync(path.join(r.pool, 'slot-1.lock')), false);
    assert.equal(existsSync(path.join(r.pool, `.tmp-${dead}-t1`)), false);
    assert.equal(existsSync(ticketPath(r, 2)), true);
    assert.equal(existsSync(path.join(r.pool, 'reclaim.lock')), false);
  } finally { cleanup(r); }
});

test('reclaim: a fresh reclaim lock blocks; an old one is broken, then the next call frees the ticket', () => {
  const r = repo();
  try {
    old(holdTicket(r, { pid: deadPid() }), 60000);
    const lock = path.join(r.pool, 'reclaim.lock');
    mkdirSync(lock);
    writeFileSync(path.join(lock, '999-abc'), '');
    assert.equal(reclaim(r.pool, 30000), 0);
    assert.equal(existsSync(ticketPath(r, 1)), true);
    old(path.join(lock, '999-abc'), 60000);
    assert.equal(reclaim(r.pool, 30000), 0);
    assert.equal(existsSync(lock), false);
    assert.equal(reclaim(r.pool, 30000), 1);
    assert.equal(existsSync(ticketPath(r, 1)), false);
    assert.deepEqual(readdirSync(r.pool).filter((f) => f.startsWith('reclaim.lock')), []);
  } finally { cleanup(r); }
});

test('breakReclaimLock and restoreIfFresh: a fresh lock is never broken, a fresh moved lock is put back', () => {
  const r = repo();
  try {
    const lock = path.join(r.pool, 'reclaim.lock');
    mkdirSync(lock);
    writeFileSync(path.join(lock, '999-abc'), '');
    assert.equal(breakReclaimLock(r.pool, Date.now()), false);
    assert.equal(existsSync(lock), true);
    rmSync(lock, { recursive: true });
    const moved = path.join(r.pool, 'reclaim.lock.old-x');
    mkdirSync(moved);
    writeFileSync(path.join(moved, '999-def'), '');
    assert.equal(restoreIfFresh(moved, r.pool), true);
    assert.equal(existsSync(path.join(lock, '999-def')), true);
    assert.equal(existsSync(moved), false);
  } finally { cleanup(r); }
});

test('restoreIfFresh: a new reclaim lock of a third caller is never replaced', () => {
  const r = repo();
  try {
    const lock = path.join(r.pool, 'reclaim.lock');
    mkdirSync(lock); // a third caller made its lock and has not written its token yet
    const moved = path.join(r.pool, 'reclaim.lock.old-y');
    mkdirSync(moved);
    writeFileSync(path.join(moved, '999-ghi'), '');
    assert.equal(restoreIfFresh(moved, r.pool), false);
    assert.deepEqual(readdirSync(lock), [], 'the third caller\'s lock keeps no foreign token');
    assert.equal(existsSync(path.join(moved, '999-ghi')), true, 'the moved folder stays for a later reclaim');
  } finally { cleanup(r); }
});

test('reclaim: a holder whose lock was broken while it stalled deletes no ticket', () => {
  const r = repo();
  try {
    old(holdTicket(r, { pid: deadPid() }), 60000);
    // the hook plays the stall: another caller breaks the lock (moves it away) before the first file
    const breakIt = (lockDir) => renameSync(lockDir, path.join(r.pool, 'reclaim.lock.old-z'));
    assert.equal(reclaim(r.pool, 30000, { beforeSlot: breakIt }), 0);
    assert.equal(existsSync(ticketPath(r, 1)), true, 'the lost holder deleted nothing');
    assert.equal(reclaim(r.pool, 30000), 1, 'the next holder frees it');
  } finally { cleanup(r); }
});

test('reclaim: deletes a moved reclaim lock with an old token, keeps one with a fresh token', () => {
  const r = repo();
  try {
    const stale = path.join(r.pool, 'reclaim.lock.old-1-aaa');
    const fresh = path.join(r.pool, 'reclaim.lock.old-2-bbb');
    mkdirSync(stale);
    writeFileSync(path.join(stale, '999-abc'), '');
    old(path.join(stale, '999-abc'), 60000);
    mkdirSync(fresh);
    writeFileSync(path.join(fresh, '999-def'), '');
    assert.equal(reclaim(r.pool, 30000), 0);
    assert.equal(existsSync(stale), false);
    assert.equal(existsSync(fresh), true);
  } finally { cleanup(r); }
});

test('tryLineLock and withLineLock: busy while another caller holds the lock, a pool error throws', { skip: ROOT_USER && 'root ignores the folder mode' }, async () => {
  const r = repo();
  try {
    const l = tryLineLock(r.pool);
    assert.equal(l.busy, undefined);
    assert.equal(l.holds(), true);
    assert.deepEqual(tryLineLock(r.pool), { busy: true });
    assert.deepEqual(await withLineLock(r.pool, () => 1, { waitMs: 200 }), { busy: true });
    l.free();
    assert.equal(existsSync(path.join(r.pool, 'reclaim.lock')), false);
    assert.deepEqual(await withLineLock(r.pool, (holds) => holds() && 7), { busy: false, value: 7 });
    chmodSync(r.pool, 0o555);
    assert.throws(() => tryLineLock(r.pool), (e) => ['EACCES', 'EPERM'].includes(e.code));
  } finally { cleanup(r); }
});

test('enqueue: tickets in part order with the next numbers, complete at once, no temp file left', () => {
  const r = repo();
  try {
    writeFileSync(path.join(r.pool, 'line.seq'), '7\n');
    const t0 = Date.now();
    const made = enqueue(r.pool, [{ need: 2, part: 1, parts: 2, suite: 'full', root: r.repo }, { need: 2, part: 2, parts: 2, suite: 'full', root: r.repo }]);
    assert.deepEqual(made.map((t) => t.number), [8, 9]);
    assert.equal(readFileSync(path.join(r.pool, 'line.seq'), 'utf8').trim(), '9');
    const start = startOf(process.pid);
    const t8 = readTicket(r, 8);
    assert.ok(t8.at >= t0 && t8.at <= Date.now(), 'at is the join time');
    assert.deepEqual(t8, { pid: process.pid, ...(start ? { start } : {}), need: 2, part: 1, parts: 2, state: 'wait', suite: 'full', root: r.repo, at: t8.at });
    assert.equal(readTicket(r, 9).part, 2);
    assert.deepEqual(tmpFiles(r.pool), []);
  } finally { cleanup(r); }
});

test('enqueue: a crash after the counter leaves no ticket and a raised counter; the next run gets a number above the gap', () => {
  const r = repo();
  try {
    assert.throws(() => enqueue(r.pool, [{ need: 1, part: 1, parts: 1 }], { afterSeq: () => { throw new Error('crash'); } }), /crash/);
    assert.deepEqual(tickets(r.pool), []);
    assert.equal(readFileSync(path.join(r.pool, 'line.seq'), 'utf8').trim(), '1');
    const res = run(r, ['one', 'a.test.mjs']);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.equal(readFileSync(path.join(r.pool, 'line.seq'), 'utf8').trim(), '2');
    assert.deepEqual(tickets(r.pool), []);
  } finally { cleanup(r); }
});

test('enqueue: a taken ticket name makes it take the numbers after it', () => {
  const r = repo();
  try {
    // another process wrote ticket 1 after this call read the counter
    const made = enqueue(r.pool, [{ need: 1, part: 1, parts: 1 }], { afterSeq: () => { if (!existsSync(ticketPath(r, 1))) holdTicket(r, { number: 1, state: 'wait', need: 1 }); } });
    assert.deepEqual(made.map((t) => t.number), [2]);
    assert.deepEqual(tickets(r.pool), ['ticket-000000000001.lock', 'ticket-000000000002.lock']);
    assert.deepEqual(tmpFiles(r.pool), []);
  } finally { cleanup(r); }
});

test('giveBack: a ticket that another check started is still deleted with its groups file', async () => {
  const r = repo();
  try {
    const [t] = enqueue(r.pool, [{ need: 1, part: 1, parts: 1 }]);
    writeFileSync(t.groupsFile, '');
    // the hook plays startHead of another process: it starts the ticket just before the give-back
    const ok = await giveBack(r.pool, t, { beforeGiveBack: () => writeFileSync(t.file, JSON.stringify({ ...readTicket(r, t.number), state: 'run', cores: 1 })) });
    assert.equal(ok, true);
    assert.equal(existsSync(t.file), false);
    assert.equal(existsSync(t.groupsFile), false);
    // a ticket file that names another process stays
    const other = holdTicket(r, { number: 5, pid: deadPid() });
    assert.equal(await giveBack(r.pool, { file: other, groupsFile: other.replace(/\.lock$/, '.groups') }), true);
    assert.equal(existsSync(other), true);
  } finally { cleanup(r); }
});

test('one run in a free line: the budget, the held env, the run line, nothing left in the pool', () => {
  const r = repo();
  try {
    const res = run(r, ['full']);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.match(res.stdout, /args: --workers=3/, 'a full suite takes the budget minus the reserve');
    assert.match(res.stdout, /CHECK_SLOT_WORKERS=3/);
    assert.match(res.stdout, /CHECK_SLOT_HELD=1/);
    assert.match(res.stderr, /\[check-slot\] full: 1 ticket, 3 workers, budget 4: .*fake-suite\.mjs --workers=3\n/);
    assert.doesNotMatch(res.stderr, /in line:/);
    assert.deepEqual(tickets(r.pool), []);
    assert.deepEqual(groupFiles(r.pool), []);
    assert.deepEqual(tmpFiles(r.pool), []);
  } finally { cleanup(r); }
});

test('a groups file that cannot be written: the child stops with exit 2 before the suite starts', () => {
  const r = repo();
  try {
    const log = r.file('runs.log');
    // A folder in the place of the first ticket's groups file makes the shell's >> fail.
    mkdirSync(path.join(r.pool, 'ticket-000000000001.groups'), { recursive: true });
    const res = run(r, ['full'], { FAKE_LOG: log });
    assert.equal(res.status, 2, res.stdout + res.stderr);
    assert.match(res.stderr, /cannot write the groups file/);
    assert.equal(existsSync(log), false, 'the fake suite never started');
  } finally { cleanup(r); }
});

test('one: the paths after the command, need 1 per path up to 2; no path is exit 2 with no ticket', () => {
  const r = repo();
  try {
    let res = run(r, ['one', 'a.test.mjs', '--reporter=dot']);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.match(res.stdout, /args: one --workers=1 a\.test\.mjs --reporter=dot/);
    assert.match(res.stderr, /\[check-slot\] one: 1 ticket, 1 workers, budget 4: .*fake-suite\.mjs one --workers=1 a\.test\.mjs --reporter=dot/);
    res = run(r, ['one', 'a.test.mjs', 'b.test.mjs', 'c.test.mjs']);
    assert.match(res.stdout, /CHECK_SLOT_WORKERS=2/);
    for (const args of [['one'], ['one', '--verbose'], ['one', 'missing.test.mjs']]) {
      res = run(r, args);
      assert.equal(res.status, 2, args.join(' '));
      assert.match(res.stderr, /\[check-slot\] one: give at least one test file/);
      assert.doesNotMatch(res.stdout, /args:/);
    }
    assert.deepEqual(tickets(r.pool), []);
    assert.equal(existsSync(path.join(r.pool, 'line.seq')), true);
  } finally { cleanup(r); }
});

test('one with <file>: the child gets the arguments in place of the mark and nothing after the command', () => {
  const r = repo({ testScoped: `${NODE} fake-suite.mjs one <file> --end` });
  try {
    const res = run(r, ['one', '--bail', 'b.test.mjs']);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.match(res.stdout, /args: one --bail b\.test\.mjs --end\n/);
    assert.match(res.stderr, /fake-suite\.mjs one --bail b\.test\.mjs --end \(no <workers> mark: the runner picks its workers\)/);
  } finally { cleanup(r); }
});

test('one with 25 paths: 2 parts, each with the options and its own paths, the shard lines and the summary on stdout', () => {
  const r = repo();
  try {
    const many = Array.from({ length: 25 }, (_, i) => `t${String(i + 1).padStart(2, '0')}.test.mjs`);
    for (const f of many) writeFileSync(path.join(r.repo, f), '');
    const res = run(r, ['one', '--bail', ...many]);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    const out = res.stdout;
    const at = [1, 2].map((i) => out.indexOf(`[check-slot] shard ${i}/2 exit 0`));
    assert.ok(at[0] >= 0 && at[0] < at[1], out);
    assert.match(out.slice(at[0], at[1]), new RegExp(`args: one --workers=2 --bail ${many.slice(0, 20).join(' ').replaceAll('.', '\\.')}\n`));
    assert.match(out.slice(at[1]), new RegExp(`args: one --workers=2 --bail ${many.slice(20).join(' ').replaceAll('.', '\\.')}\n`));
    assert.match(out.trim().split('\n').at(-2), /^\[check-slot\] one: 2 shards, failed: none$/);
    assert.equal(out.trim().split('\n').at(-1), '[check-slot] done: exit 0');
    assert.match(res.stderr, /\[check-slot\] one: 2 parts, need 2 each, budget 4: /);
    assert.match(res.stderr, /part 1\/2 started, 2 workers/);
    assert.match(res.stderr, /part 2\/2 started, 2 workers/);
  } finally { cleanup(r); }
});

test('a command with no <workers> mark: the run line says so', () => {
  const r = repo({ test: `${NODE} fake-suite.mjs` });
  try {
    const res = run(r, ['full']);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.match(res.stderr.split('\n')[0], /^\[check-slot\] full: 1 ticket, 3 workers, budget 4: .* \(no <workers> mark: the runner picks its workers\)$/);
    assert.match(res.stdout, /CHECK_SLOT_WORKERS=3/);
  } finally { cleanup(r); }
});

test('the command runs in a shell: a glob is expanded', () => {
  const r = repo({ test: `${NODE} fake-suite.mjs suite/*.txt` });
  try {
    mkdirSync(path.join(r.repo, 'suite'));
    writeFileSync(path.join(r.repo, 'suite', 'a.txt'), '');
    writeFileSync(path.join(r.repo, 'suite', 'b.txt'), '');
    const res = run(r, ['full']);
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /args: suite\/a\.txt suite\/b\.txt/);
  } finally { cleanup(r); }
});

test('the exit code passes through, and the ticket is given back', () => {
  const r = repo();
  try {
    const res = run(r, ['full'], { FAKE_EXIT: '3' });
    assert.equal(res.status, 3);
    assert.equal(res.stdout.trim().split('\n').at(-1), '[check-slot] done: exit 3');
    assert.deepEqual(tickets(r.pool), []);
  } finally { cleanup(r); }
});

test('the wait line: a held budget → "in line" and no run; the budget given back → the run and "started after"', async () => {
  const r = repo();
  try {
    const held = holdTicket(r, { need: 4 });
    const w = launch(r, ['full']);
    await until(() => /\[check-slot\] in line: 1 tickets ahead, 4\/4 cores in use; waiting…/.test(w.out), 15000, 'wait line');
    await sleep(300);
    assert.doesNotMatch(w.out, /args:/);
    assert.equal(readTicket(r, 2).state, 'wait');
    rmSync(held);
    assert.equal(await w.exit, 0, w.out);
    assert.match(w.out, /started after \d+s/);
    assert.equal(w.out.split('in line:').length - 1, 1, 'the wait line is printed once');
    assert.match(w.out, /args: --workers=3/);
  } finally { cleanup(r); }
});

test('the ticket names its suite, its repo root and its join time', async () => {
  const r = repo();
  try {
    const held = holdTicket(r, { need: 4 });
    const t0 = Date.now();
    const w = launch(r, ['one', 'a.test.mjs']);
    await until(() => /in line:/.test(w.out), 15000, 'wait line');
    const t = readTicket(r, 2);
    assert.equal(t.suite, 'one');
    assert.equal(t.root, realpathSync(r.repo));
    assert.ok(t.at >= t0 && t.at <= Date.now(), `at ${t.at} is within the test`);
    rmSync(held);
    assert.equal(await w.exit, 0, w.out);
  } finally { cleanup(r); }
});

test('the line order: A, B and C start in the order they joined; C (need 1) never jumps the line', async () => {
  const r = repo();
  const ws = [];
  try {
    const log = r.file('runs.log');
    const env = { CHECK_SLOT_BUDGET: '2', FAKE_LOG: log, FAKE_SLEEP_MS: '200' };
    const held = holdTicket(r, { need: 2 });
    const calls = [['A', ['full']], ['B', ['one', 'a.test.mjs', 'b.test.mjs']], ['C', ['one', 'c.test.mjs']]];
    for (const [id, args] of calls) {
      const w = launch(r, args, { ...env, FAKE_ID: id });
      ws.push(w);
      await until(() => /in line:/.test(w.out), 15000, `wait line of ${id}`);
    }
    rmSync(held);
    const codes = await Promise.all(ws.map((w) => w.exit));
    assert.deepEqual(codes, [0, 0, 0], ws.map((w) => w.out).join('\n'));
    assert.deepEqual(starts(log), ['A 1', 'B 1', 'C 1']);
    assert.match(ws[1].out, /in line: 2 tickets ahead/);
  } finally { stopAll(ws); cleanup(r); }
});

test('parts: 12 shards with budget 2 start in part order; two wrappers at the same moment do not mix their parts', async () => {
  const r = repo({ test: `${NODE} fake-suite.mjs --shard=<shard>/<shards> --workers=<workers>`, shards: { full: 12 } });
  try {
    const log = r.file('runs.log');
    // FAKE_SLEEP_MS: a part with no sleep can log start and end in the same ms, and maxOverlap then counts 0.
    let res = run(r, ['full'], { CHECK_SLOT_BUDGET: '2', FAKE_LOG: log, FAKE_SLEEP_MS: '20' });
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.deepEqual(starts(log), Array.from({ length: 12 }, (_, i) => `${i + 1}`));
    assert.match(res.stderr, /full: 12 parts, need 2 each, budget 2: .*--shard=<shard>\/12 --workers=2/);
    assert.equal(maxOverlap(log), 1);
    rmSync(log);
    const r3 = repo({ test: `${NODE} fake-suite.mjs --shard=<shard>/<shards> --workers=<workers>`, shards: { full: 3 } });
    try {
      const log3 = r3.file('runs.log');
      const ws = ['A', 'B'].map((id) => launch(r3, ['full'], { CHECK_SLOT_BUDGET: '2', FAKE_LOG: log3, FAKE_ID: id }));
      assert.deepEqual(await Promise.all(ws.map((w) => w.exit)), [0, 0], ws.map((w) => w.out).join('\n'));
      const ids = starts(log3).map((s) => s.split(' ')[0]);
      assert.ok(ids.join('') === 'AAABBB' || ids.join('') === 'BBBAAA', ids.join(''));
    } finally { cleanup(r3); }
  } finally { cleanup(r); }
});

test('parts: 4 shards with budget 4 run 2 at a time with 2 workers each, one groups file per ticket, output in part order', async () => {
  const r = repo({ test: `${NODE} fake-suite.mjs --shard=<shard>/<shards> --workers=<workers>`, shards: { full: 4 } });
  const go = r.file('go');
  let w;
  try {
    const log = r.file('runs.log');
    w = launch(r, ['full'], { FAKE_LOG: log, FAKE_WAIT_FILE: go });
    await until(() => groupFiles(r.pool).length === 2 && groupFiles(r.pool).every((f) => readFileSync(path.join(r.pool, f), 'utf8').trim() !== ''), 15000, 'two groups files');
    await sleep(300);
    assert.equal(tickets(r.pool).filter((f) => JSON.parse(readFileSync(path.join(r.pool, f), 'utf8')).state === 'run').length, 2);
    for (const f of groupFiles(r.pool)) assert.equal(readFileSync(path.join(r.pool, f), 'utf8').trim().split('\n').length, 1);
    writeFileSync(go, '');
    assert.equal(await w.exit, 0, w.out);
    assert.ok(maxOverlap(log) <= 2, `overlap ${maxOverlap(log)}`);
    const at = [1, 2, 3, 4].map((i) => w.out.indexOf(`[check-slot] shard ${i}/4 exit 0`));
    assert.ok(at.every((x, i) => x >= 0 && (i === 0 || x > at[i - 1])), w.out);
    for (const i of [1, 2, 3, 4]) assert.match(w.out.slice(at[i - 1], i < 4 ? at[i] : undefined), new RegExp(`args: --shard=${i}/4 --workers=2[\\s\\S]*CHECK_SLOT_WORKERS=2`));
    assert.match(w.out, /full: 4 shards, failed: none/);
    assert.deepEqual(tickets(r.pool), []);
  } finally {
    writeFileSync(go, '');
    stopAll([w]);
    cleanup(r);
  }
});

test('shards: output in shard order with each share, a summary line, no temp file left', () => {
  const r = repo({ test: `${NODE} fake-suite.mjs --shard=<shard>/<shards> --workers=<workers>`, shards: { full: 3 } });
  try {
    let res = run(r, ['full']);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    const out = res.stdout;
    const at = [1, 2, 3].map((i) => out.indexOf(`[check-slot] shard ${i}/3 exit 0`));
    assert.ok(at[0] >= 0 && at[0] < at[1] && at[1] < at[2], out);
    for (const i of [1, 2, 3]) {
      const part = out.slice(at[i - 1], i < 3 ? at[i] : undefined);
      assert.match(part, new RegExp(`args: --shard=${i}/3 --workers=2`));
      assert.match(part, /CHECK_SLOT_WORKERS=2/);
    }
    assert.match(out.trim().split('\n').at(-2), /^\[check-slot\] full: 3 shards, failed: none$/);
    assert.equal(out.trim().split('\n').at(-1), '[check-slot] done: exit 0');
    assert.deepEqual(readdirSync(r.tmp), []);
    res = run(r, ['full'], { FAKE_EXIT_SHARD: '2' });
    assert.equal(res.status, 1);
    assert.match(res.stdout, /shard 2\/3 exit 1/);
    assert.match(res.stdout, /full: 3 shards, failed: 2/);
    // the exit code is the code of the first failed shard in shard order, not a fixed 1
    res = run(r, ['full'], { FAKE_EXIT_SHARD: '2,3', FAKE_EXIT_PLUS_SHARD: '1' });
    assert.equal(res.status, 12, res.stdout);
    assert.match(res.stdout, /shard 3\/3 exit 13/);
    assert.match(res.stdout, /full: 3 shards, failed: 2, 3/);
    assert.deepEqual(tickets(r.pool), []);
  } finally { cleanup(r); }
});

test('failLines: the node:test summary lines, else each ✖ or not ok line, trimmed and once', () => {
  const node = [
    '✖ bad two (0.3ms)', '  ✖ inner bad (0.1ms)', '✖ grp (0.2ms)', 'ℹ fail 2', '',
    '✖ failing tests:', '', 'test at test/a.test.mjs:3:1', '✖ bad two (0.3ms)', '  AssertionError [ERR_ASSERTION]: 1 !== 2', '',
    'test at test/a.test.mjs:4:31', '✖ inner bad (0.1ms)', '  Error: boom',
  ].join('\n');
  assert.deepEqual(failLines(node), ['test at test/a.test.mjs:3:1', '✖ bad two (0.3ms)', 'test at test/a.test.mjs:4:31', '✖ inner bad (0.1ms)']);
  assert.deepEqual(failLines('ok 1 - fine\r\nnot ok 2 - broken\n  ✖ x (1ms)\n✖ x (1ms)\n'), ['not ok 2 - broken', '✖ x (1ms)']);
  assert.deepEqual(failLines('✔ all good\nℹ fail 0\n'), []);
});

test('parts: each failed part gets its failing lines before the summary line; a part with none says so; more than 20 are cut', () => {
  const r = repo({ test: `${NODE} fake-suite.mjs --shard=<shard>/<shards> --workers=<workers>`, shards: { full: 3 } });
  try {
    const text = ['✖ failing tests:', '', 'test at test/s<shard>.test.mjs:7:1', '✖ case <shard> (2ms)', '  AssertionError: no'].join('\n');
    let res = run(r, ['full'], { FAKE_EXIT_SHARD: '1,3', FAKE_FAIL_TEXT: text });
    assert.equal(res.status, 1, res.stdout);
    const lines = res.stdout.trim().split('\n');
    const end = lines.slice(lines.indexOf('[check-slot] failing in part 1/3 (exit 1):'));
    assert.deepEqual(end, [
      '[check-slot] failing in part 1/3 (exit 1):', 'test at test/s1.test.mjs:7:1', '✖ case 1 (2ms)',
      '[check-slot] failing in part 3/3 (exit 1):', 'test at test/s3.test.mjs:7:1', '✖ case 3 (2ms)',
      '[check-slot] full: 3 shards, failed: 1, 3', '[check-slot] done: exit 1',
    ]);
    // no failing line in the output: the block says where to look
    res = run(r, ['full'], { FAKE_EXIT_SHARD: '2' });
    assert.match(res.stdout, /^\[check-slot\] failing in part 2\/3 \(exit 1\): no "✖" or "not ok" line; read the output of the part above$/m);
    // more than MAX_FAIL_LINES failing lines: the first ones and a count of the rest
    const many = Array.from({ length: MAX_FAIL_LINES + 3 }, (_, k) => `not ok ${k + 1} - t${k + 1}`).join('\n');
    res = run(r, ['full'], { FAKE_EXIT_SHARD: '2', FAKE_FAIL_TEXT: many });
    assert.match(res.stdout, new RegExp(`not ok ${MAX_FAIL_LINES} - t${MAX_FAIL_LINES}\\n\\[check-slot\\] 3 more failing lines in part 2/3\\n`));
    assert.doesNotMatch(res.stdout.slice(res.stdout.indexOf('[check-slot] failing in part')), new RegExp(`not ok ${MAX_FAIL_LINES + 1} `));
    // a green run has no block
    res = run(r, ['full']);
    assert.doesNotMatch(res.stdout, /failing in part/);
  } finally { cleanup(r); }
});

test('the budget: 6 one wrappers with budget 2 never run more than 2 suites at the same time', async () => {
  const r = repo();
  try {
    const log = r.file('runs.log');
    const ws = Array.from({ length: 6 }, () => launch(r, ['one', 'a.test.mjs'], { CHECK_SLOT_BUDGET: '2', FAKE_LOG: log, FAKE_SLEEP_MS: '300' }));
    const codes = await Promise.all(ws.map((w) => w.exit));
    assert.deepEqual(codes, [0, 0, 0, 0, 0, 0], ws.map((w) => w.out).join('\n'));
    assert.ok(maxOverlap(log) <= 2, `overlap ${maxOverlap(log)}`);
    assert.deepEqual(tickets(r.pool), []);
  } finally { cleanup(r); }
});

test('concurrent reclaim: 4 wrappers and 2 dead old slot files never run more than 1 full suite at the same time', async () => {
  const r = repo();
  try {
    for (const k of [1, 2]) { hold(r, k, deadPid()); old(path.join(r.pool, `slot-${k}.lock`), 60000); }
    const log = r.file('runs.log');
    const ws = Array.from({ length: 4 }, () => launch(r, ['full'], { CHECK_SLOT_BUDGET: '2', FAKE_LOG: log, FAKE_SLEEP_MS: '300', CHECK_SLOT_STALE_MS: '600' }));
    const codes = await Promise.all(ws.map((w) => w.exit));
    assert.deepEqual(codes, [0, 0, 0, 0], ws.map((w) => w.out).join('\n'));
    assert.equal(maxOverlap(log), 1);
    assert.deepEqual(slotLocks(r.pool), []);
  } finally { cleanup(r); }
});

test('a budget that drops: running tickets keep their cores, new starts use the new budget', async () => {
  const r = repo();
  const go = r.file('go');
  const ws = [];
  try {
    const budget = path.join(r.pool, 'budget.json');
    writeFileSync(budget, JSON.stringify({ cores: 4 }));
    const a = launch(r, ['full'], { FAKE_WAIT_FILE: go });
    ws.push(a);
    await until(() => /CHECK_SLOT_WORKERS=3/.test(a.out), 15000, 'A runs with 3 (budget 4 minus the reserve)');
    writeFileSync(budget, JSON.stringify({ cores: 2 }));
    const b = launch(r, ['one', 'a.test.mjs']);
    ws.push(b);
    await until(() => /in line:/.test(b.out), 15000, 'B waits');
    await sleep(1500);
    assert.doesNotMatch(b.out, /args:/, '3 cores in use do not leave 1 of 2');
    writeFileSync(go, '');
    assert.equal(await a.exit, 0, a.out);
    assert.equal(await b.exit, 0, b.out);
    assert.match(b.out, /CHECK_SLOT_WORKERS=1/);
    // a waiting suite with need 3 starts with the new budget of 2
    writeFileSync(budget, JSON.stringify({ cores: 4 }));
    const held = holdTicket(r, { number: 50, need: 2 });
    const c = launch(r, ['full']);
    ws.push(c);
    await until(() => /in line:/.test(c.out), 15000, 'C waits');
    assert.equal(JSON.parse(readFileSync(path.join(r.pool, tickets(r.pool).at(-1)), 'utf8')).need, 3);
    writeFileSync(budget, JSON.stringify({ cores: 2 }));
    rmSync(held);
    assert.equal(await c.exit, 0, c.out);
    assert.match(c.out, /CHECK_SLOT_WORKERS=2/);
  } finally {
    writeFileSync(go, '');
    stopAll(ws);
    cleanup(r);
  }
});

test('old slot files: a live slot-1.lock counts as half the budget', async () => {
  const r = repo();
  let w;
  try {
    hold(r, 1);
    const res = run(r, ['one', 'a.test.mjs', 'b.test.mjs']);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.match(res.stdout, /CHECK_SLOT_WORKERS=2/, '2 + 2 fit in 4');
    hold(r, 2);
    w = launch(r, ['one', 'a.test.mjs']);
    await until(() => /in line: 0 tickets ahead, 4\/4 cores in use/.test(w.out), 15000, 'wait line');
    rmSync(path.join(r.pool, 'slot-2.lock'));
    assert.equal(await w.exit, 0, w.out);
  } finally { stopAll([w]); cleanup(r); }
});

test('a busy line lock: the wrapper waits for it and runs in the line', async () => {
  const r = repo();
  let w;
  try {
    const lock = path.join(r.pool, 'reclaim.lock');
    mkdirSync(lock);
    writeFileSync(path.join(lock, `${process.pid}-abcdef`), '');
    w = launch(r, ['one', 'a.test.mjs']);
    await sleep(1000);
    assert.doesNotMatch(w.out, /args:/);
    rmSync(lock, { recursive: true });
    assert.equal(await w.exit, 0, w.out);
    assert.doesNotMatch(w.out, /no line/);
    assert.match(w.out, /one: 1 ticket, 1 workers/);
  } finally { stopAll([w]); cleanup(r); }
});

test('a ticket that is gone: the wrapper joins the line again and runs later', async () => {
  const r = repo();
  let w;
  try {
    const held = holdTicket(r, { need: 4 });
    w = launch(r, ['one', 'a.test.mjs']);
    await until(() => /in line:/.test(w.out), 15000, 'wait line');
    rmSync(ticketPath(r, 2));
    await until(() => /ticket 2 was gone; in line again/.test(w.out), 15000, 'gone line');
    const again = readTicket(r, 3);
    assert.equal(again.pid, w.child.pid);
    assert.equal(again.suite, 'one', 'the new ticket keeps the suite');
    assert.equal(again.root, realpathSync(r.repo), 'the new ticket keeps the project folder');
    rmSync(held);
    assert.equal(await w.exit, 0, w.out);
    assert.match(w.out, /args:/);
  } finally { stopAll([w]); cleanup(r); }
});

test('stale tickets: an old run ticket of a dead PID does not block, a waiting ticket of a dead PID goes at once', () => {
  const r = repo();
  try {
    old(holdTicket(r, { number: 1, need: 4, pid: deadPid() }), 60000);
    holdTicket(r, { number: 2, state: 'wait', need: 4, pid: deadPid() });
    const lock = path.join(r.pool, 'reclaim.lock');
    mkdirSync(lock);
    old(lock, 60000);
    const t0 = Date.now();
    const res = run(r, ['full'], { CHECK_SLOT_STALE_MS: '30000' });
    assert.equal(res.status, 0, res.stderr);
    assert.ok(Date.now() - t0 < 15000);
    assert.match(res.stdout, /--workers=3/);
    assert.doesNotMatch(res.stderr, /in line:/);
    assert.deepEqual(tickets(r.pool), []);
    assert.deepEqual(readdirSync(r.pool).filter((f) => f.startsWith('reclaim.lock')), []);
  } finally { cleanup(r); }
});

test('heartbeat: the ticket file time stays fresh during the run', async () => {
  const r = repo();
  try {
    // the suite waits for the go file, so a slow machine cannot end it before the checks;
    // with no heartbeat, the file time never changes after the ticket started. No wall-clock
    // limit: a loaded machine can delay one touch, but each touch moves the file time on.
    const go = r.file('go');
    const w = launch(r, ['full'], { CHECK_SLOT_HEARTBEAT_MS: '100', FAKE_WAIT_FILE: go });
    const lock = ticketPath(r, 1);
    try {
      await until(() => /args:/.test(w.out), 15000, 'fake start');
      for (let i = 0; i < 3; i++) {
        const t = statSync(lock).mtimeMs;
        await until(() => statSync(lock).mtimeMs > t, 15000, `heartbeat touch ${i + 1}`);
      }
    } finally { writeFileSync(go, ''); }
    assert.equal(await w.exit, 0, w.out);
  } finally { cleanup(r); }
});

test('release keeps a ticket file that names another process', async () => {
  const r = repo();
  try {
    const go = r.file('go');
    const w = launch(r, ['full'], { FAKE_WAIT_FILE: go });
    await until(() => /args:/.test(w.out), 15000, 'fake start');
    holdTicket(r, { number: 1 });
    writeFileSync(go, '');
    assert.equal(await w.exit, 0, w.out);
    assert.equal(readTicket(r, 1).pid, process.pid);
  } finally { cleanup(r); }
});

test('left-over processes: the wrapper ends only after the grandchild is gone, then gives the ticket back', () => {
  const r = repo();
  const gc = r.file('gc');
  try {
    const res = run(r, ['full'], { FAKE_GRANDCHILD: gc });
    assert.equal(res.status, 0, res.stderr);
    const pid = Number(readFileSync(`${gc}-1`, 'utf8'));
    assert.equal(running(pid), false, 'the grandchild still runs');
    assert.deepEqual(tickets(r.pool), []);
  } finally {
    // a failed case must not leave the grandchild running
    killPidFile(`${gc}-1`);
    cleanup(r);
  }
});

test('killed wrapper: the ticket stays held while its process group runs', async () => {
  const r = repo();
  const gc = r.file('gc');
  let a, b;
  let waitingFake = 0;
  try {
    const env = { CHECK_SLOT_BUDGET: '2', CHECK_SLOT_STALE_MS: '600' };
    a = launch(r, ['full'], { ...env, FAKE_GRANDCHILD: gc, FAKE_WAIT_FILE: r.file('never') });
    await until(() => existsSync(`${gc}-1`) && existsSync(path.join(r.pids, 'fake-1.pid')), 15000, 'grandchild');
    // b's fake writes the same pid file later: keep the PID of a's waiting fake now
    waitingFake = Number(readFileSync(path.join(r.pids, 'fake-1.pid'), 'utf8'));
    a.child.kill('SIGKILL');
    await a.exit;
    b = launch(r, ['full'], env);
    await until(() => /waiting…/.test(b.out), 15000, 'wait line');
    // longer than one poll (1 s) after the stale time (600 ms): without the group check, b runs in this time
    await sleep(2500);
    assert.doesNotMatch(b.out, /args:/);
    process.kill(waitingFake, 'SIGKILL');
    waitingFake = 0; // stopped: never signal a PID that the OS can give to another process
    killPidFile(`${gc}-1`);
    assert.equal(await b.exit, 0, b.out);
    assert.match(b.out, /args: --workers=2/);
  } finally {
    // a failed case must not leave a's waiting fake (it holds the output pipe open) or the grandchild running
    if (waitingFake) { try { process.kill(waitingFake, 'SIGKILL'); } catch { /* gone */ } }
    killPidFile(`${gc}-1`);
    stopAll([a, b]);
    cleanup(r);
  }
});

test('killed wrapper with shards: the running part keeps its ticket through its groups file', async () => {
  const r = repo({ test: `${NODE} fake-suite.mjs --shard=<shard>/<shards> --workers=<workers>`, shards: { full: 2 } });
  const go = r.file('go');
  let a, b;
  let waitingShard = 0;
  try {
    const env = { CHECK_SLOT_BUDGET: '2', CHECK_SLOT_STALE_MS: '600' };
    a = launch(r, ['full'], { ...env, FAKE_WAIT_FILE: go, FAKE_WAIT_SHARD: '2' });
    const groups = path.join(r.pool, 'ticket-000000000002.groups');
    await until(() => existsSync(path.join(r.pids, 'fake-2.pid')) && existsSync(groups) && readFileSync(groups, 'utf8').trim() !== '', 15000, 'part 2 group');
    // b's shard 2 writes the same pid file later: keep the PID of a's waiting shard now
    waitingShard = Number(readFileSync(path.join(r.pids, 'fake-2.pid'), 'utf8'));
    a.child.kill('SIGKILL');
    await a.exit;
    assert.equal(readFileSync(groups, 'utf8').trim().split('\n').length, 1);
    b = launch(r, ['full'], env);
    await until(() => /waiting…/.test(b.out), 15000, 'wait line');
    // longer than one poll (1 s) after the stale time (600 ms): without the group check, b runs in this time
    await sleep(2500);
    assert.doesNotMatch(b.out, /part 1\/2 started/);
    writeFileSync(go, '');
    assert.equal(await b.exit, 0, b.out);
    assert.match(b.out, /full: 2 shards, failed: none/);
    waitingShard = 0; // it ended: never signal a PID that the OS can give to another process
  } finally {
    writeFileSync(go, '');
    // a failed case must not leave the waiting shard or a wrapper running (cleanup deletes the go file)
    if (waitingShard) { try { process.kill(waitingShard, 'SIGKILL'); } catch { /* gone */ } }
    stopAll([a, b]);
    cleanup(r);
  }
});

test('nested and CI: run at once with no line; CI=false and CI=0 wait in the line', async () => {
  const r = repo();
  try {
    holdTicket(r, { need: 4 });
    let res = run(r, ['full'], { CHECK_SLOT_HELD: '1', CHECK_SLOT_WORKERS: '3' });
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stderr, /no line \(nested\), 3 workers/);
    assert.match(res.stdout, /--workers=3/);
    res = run(r, ['full'], { CI: '1' });
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stderr, /no line \(CI\), 8 workers/);
    for (const ci of ['false', '0']) {
      const w = launch(r, ['full'], { CI: ci });
      await until(() => /waiting…/.test(w.out), 15000, `wait line with CI=${ci}`);
      w.child.kill('SIGTERM');
      assert.equal(await w.exit, 143);
      assert.doesNotMatch(w.out, /args:/);
    }
    assert.deepEqual(tickets(r.pool), ['ticket-000000000001.lock']);
  } finally { cleanup(r); }
});

test('no line: the parts of a one run run one after the other', () => {
  const r = repo();
  try {
    const many = Array.from({ length: 21 }, (_, i) => `t${String(i + 1).padStart(2, '0')}.test.mjs`);
    for (const f of many) writeFileSync(path.join(r.repo, f), '');
    const log = r.file('runs.log');
    const res = run(r, ['one', ...many], { CI: '1', FAKE_LOG: log, FAKE_SLEEP_MS: '200' });
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.match(res.stderr, /no line \(CI\), 8 workers/);
    assert.equal(maxOverlap(log), 1);
    assert.match(res.stdout, /one: 2 shards, failed: none/);
  } finally { cleanup(r); }
});

test('a pool folder that cannot be made runs the suite with no line', () => {
  const r = repo();
  try {
    writeFileSync(r.file('afile'), '');
    const res = run(r, ['full'], { CHECK_SLOT_DIR: path.join(r.file('afile'), 'pool') });
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stderr, /no line \(pool: E[A-Z]+\), 8 workers/);
  } finally { cleanup(r); }
});

test('a read-only pool: no line at once, no wait for the lock', { skip: ROOT_USER && 'root ignores the folder mode' }, () => {
  const r = repo();
  try {
    chmodSync(r.pool, 0o555);
    const t0 = Date.now();
    const res = run(r, ['one', 'a.test.mjs']);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.match(res.stderr, /no line \(pool: (EACCES|EPERM)\), 8 workers/);
    assert.ok(Date.now() - t0 < 8000, 'no 10 s lock wait');
  } finally { cleanup(r); }
});

test('a pool error after the tickets: no part runs outside the line; a short error passes, a long one is exit 2', { skip: ROOT_USER && 'root ignores the folder mode' }, async () => {
  const r = repo();
  const ws = [];
  try {
    const held = holdTicket(r, { need: 4 });
    const a = launch(r, ['one', 'a.test.mjs']);
    ws.push(a);
    await until(() => /in line:/.test(a.out), 15000, 'wait line');
    chmodSync(r.pool, 0o555);
    await sleep(2500);
    assert.doesNotMatch(a.out, /args:|no line/);
    chmodSync(r.pool, 0o755);
    rmSync(held);
    assert.equal(await a.exit, 0, a.out);
    assert.match(a.out, /args:/);

    const held2 = holdTicket(r, { number: 90, need: 4 });
    const b = launch(r, ['one', 'a.test.mjs'], { CHECK_SLOT_POOL_ERROR_MS: '500' });
    ws.push(b);
    await until(() => /in line:/.test(b.out), 15000, 'wait line');
    chmodSync(r.pool, 0o555);
    assert.equal(await b.exit, 2, b.out);
    assert.match(b.out, /\[check-slot\] cannot run: pool (EACCES|EPERM)/);
    assert.doesNotMatch(b.out, /args:/);
    chmodSync(r.pool, 0o755);
    rmSync(held2);
  } finally { stopAll(ws); cleanup(r); }
});

test('a pool error when a part ends: its ticket stays held, the give-back is tried again, the next part starts', { skip: ROOT_USER && 'root ignores the folder mode' }, async () => {
  const r = repo({ test: `${NODE} fake-suite.mjs --shard=<shard>/<shards> --workers=<workers>`, shards: { full: 2 } });
  const go = r.file('go');
  let w;
  try {
    w = launch(r, ['full'], { CHECK_SLOT_BUDGET: '2', FAKE_WAIT_FILE: go });
    await until(() => /part 1\/2 started/.test(w.out), 15000, 'part 1 starts');
    // the child shell writes its groups file after the start line: make the pool read-only only after that write
    await until(() => groupFiles(r.pool).some((f) => readFileSync(path.join(r.pool, f), 'utf8').trim() !== ''), 15000, 'part 1 wrote its groups file');
    chmodSync(r.pool, 0o555);
    writeFileSync(go, '');
    await sleep(2500);
    assert.doesNotMatch(w.out, /part 2\/2 started/);
    assert.equal(tickets(r.pool).length, 2, 'the ticket of part 1 is not given back yet');
    chmodSync(r.pool, 0o755);
    await until(() => /part 2\/2 started/.test(w.out), 15000, 'part 2 starts after the pool error');
    assert.equal(await w.exit, 0, w.out);
    assert.deepEqual(tickets(r.pool), []);
  } finally { chmodSync(r.pool, 0o755); stopAll(w ? [w] : []); cleanup(r); }
});

test('the reserve: a one call starts next to a running full suite, a second full suite waits', async () => {
  const r = repo({ test: `${NODE} fake-suite.mjs --workers=<workers>` });
  const go = r.file('go');
  const ws = [];
  try {
    const env = { CHECK_SLOT_CORES: '14', CHECK_SLOT_BUDGET: '10', FAKE_WAIT_FILE: go };
    ws.push(launch(r, ['full'], env));
    await until(() => /full: 1 ticket, 8 workers, budget 10: .*--workers=8/.test(ws[0].out), 15000, 'the full suite starts with 8 of 10 cores');
    const one = run(r, ['one', 'a.test.mjs'], { CHECK_SLOT_CORES: '14', CHECK_SLOT_BUDGET: '10' });
    assert.equal(one.status, 0, one.stderr);
    assert.doesNotMatch(one.stderr, /in line:/, 'the one call did not wait');
    ws.push(launch(r, ['full'], env));
    await until(() => /in line:/.test(ws[1].out), 15000, 'the second full suite waits');
    writeFileSync(go, '');
    assert.equal(await ws[0].exit, 0, ws[0].out);
    assert.equal(await ws[1].exit, 0, ws[1].out);
  } finally { stopAll(ws); cleanup(r); }
});

test('filtered run: takes a ticket with need 2, the filter after the command, one child with shards', async () => {
  const r = repo({ testE2e: `${NODE} fake-suite.mjs e2e --shard=<shard>/<shards>`, shards: { e2e: 2 } });
  let w;
  try {
    const res = run(r, ['e2e', 'test/a.e2e.js']);
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stderr, /e2e: 1 ticket, 2 workers, budget 4: /);
    assert.match(res.stdout, /args: e2e --shard=1\/1 test\/a\.e2e\.js/);
    assert.doesNotMatch(res.stdout, /shards, failed/);
    holdTicket(r, { need: 4 });
    w = launch(r, ['e2e', 'test/a.e2e.js']);
    await until(() => /in line:/.test(w.out), 15000, 'a filtered call waits');
    w.child.kill('SIGTERM');
    assert.equal(await w.exit, 143);
  } finally { stopAll([w]); cleanup(r); }
});

test('not available and bad marks: exit 2, no ticket file', () => {
  const r = repo({ testE2e: '', testScoped: `${NODE} fake-suite.mjs --shard=<shard>` });
  try {
    let res = run(r, ['e2e']);
    assert.equal(res.status, 2);
    assert.match(res.stderr, /e2e: the command is not available yet \(stack\.commands\.testE2e in \.claude\/bootstrap\.json\)/);
    res = run(r, ['one', 'a.test.mjs']);
    assert.equal(res.status, 2);
    assert.match(res.stderr, /one: the command has the mark <shard>.*\(stack\.commands\.testScoped\)/);
    assert.deepEqual(tickets(r.pool), []);
    const r2 = repo({ test: `${NODE} fake-suite.mjs <file>` });
    try {
      res = run(r2, ['full']);
      assert.equal(res.status, 2);
      assert.match(res.stderr, /<file>/);
      assert.deepEqual(tickets(r2.pool), []);
    } finally { cleanup(r2); }
    // shards over 1 with no <shard> mark would run the whole suite in each shard
    const r3 = repo({ shards: { full: 2 } });
    try {
      res = run(r3, ['full']);
      assert.equal(res.status, 2, res.stdout + res.stderr);
      assert.match(res.stderr, /full: pipeline\.shards\.full is 2, but stack\.commands\.test has no <shard> mark/);
      assert.doesNotMatch(res.stdout, /args:/);
      assert.deepEqual(tickets(r3.pool), []);
    } finally { cleanup(r3); }
  } finally { cleanup(r); }
});

test('usage, a folder outside a git work tree and a bad answers file: exit 2, no ticket file', () => {
  const r = repo();
  try {
    let res = run(r, ['unit']);
    assert.equal(res.status, 2, res.stderr);
    assert.match(res.stderr, /<full\|e2e\|one>/);
    const outside = r.file('not-a-repo');
    mkdirSync(outside);
    res = spawnSync(process.execPath, [SCRIPT, 'full'], { cwd: outside, env: { ...r.env, GIT_CEILING_DIRECTORIES: r.dir }, encoding: 'utf8', timeout: 60000 });
    assert.equal(res.status, 2, res.stderr);
    assert.match(res.stderr, /is not inside a git work tree/);
    writeFileSync(path.join(r.repo, '.claude', 'bootstrap.json'), '{');
    res = run(r, ['full']);
    assert.equal(res.status, 2, res.stderr);
    assert.match(res.stderr, /cannot read \.claude\/bootstrap\.json/);
    assert.doesNotMatch(res.stdout, /args: /);
    assert.deepEqual(tickets(r.pool), []);
  } finally { cleanup(r); }
});

test('an error of the wrapper is exit 2 with a cannot-run line, not a failed suite, and no ticket is left', () => {
  const r = repo({ test: `${NODE} fake-suite.mjs --shard=<shard>/<shards>`, shards: { full: 2 } });
  try {
    // the shard output folder cannot be made in a temp folder that does not exist
    const res = run(r, ['full'], { TMPDIR: path.join(r.dir, 'no-such-folder') });
    assert.equal(res.status, 2, res.stdout + res.stderr);
    assert.match(res.stderr, /\[check-slot\] cannot run: /);
    assert.doesNotMatch(res.stdout, /args: /);
    assert.deepEqual(tickets(r.pool), []);
  } finally { cleanup(r); }
});

test('signal: SIGTERM stops the suite and its grandchild, exit 143, the ticket is given back', async () => {
  const r = repo();
  const gc = r.file('gc');
  let w;
  try {
    w = launch(r, ['full'], { FAKE_GRANDCHILD: gc, FAKE_WAIT_FILE: r.file('never') });
    const groups = path.join(r.pool, 'ticket-000000000001.groups');
    await until(() => existsSync(`${gc}-1`) && existsSync(groups) && readFileSync(groups, 'utf8').trim() !== '', 15000, 'group');
    const fake = Number(readFileSync(path.join(r.pids, 'fake-1.pid'), 'utf8'));
    const grand = Number(readFileSync(`${gc}-1`, 'utf8'));
    const t0 = Date.now();
    w.child.kill('SIGTERM');
    assert.equal(await w.exit, 143, w.out);
    assert.ok(Date.now() - t0 < 15000);
    assert.equal(running(fake), false);
    assert.equal(running(grand), false);
    assert.deepEqual(tickets(r.pool), []);
    assert.deepEqual(groupFiles(r.pool), []);
  } finally {
    try { await stopTree(r, [w], { waitFile: r.file('never'), gcFiles: [`${gc}-1`] }); } finally { cleanup(r); }
  }
});

test('signal while one part runs and one waits: exit 143, the waiting ticket goes at once, the running one after its group ended', async () => {
  const r = repo({ test: `${NODE} fake-suite.mjs --shard=<shard>/<shards> --workers=<workers>`, shards: { full: 2 } });
  const gc = r.file('gc');
  let w;
  try {
    // part 1 has a grandchild that ignores SIGTERM: its group lives until the SIGKILL after KILL_WAIT_MS
    w = launch(r, ['full'], { CHECK_SLOT_BUDGET: '2', FAKE_WAIT_FILE: r.file('never'), FAKE_WAIT_SHARD: '1', FAKE_GRANDCHILD: gc, FAKE_GRANDCHILD_SHARD: '1', FAKE_GRANDCHILD_TRAP: '1' });
    await until(() => /part 1\/2 started/.test(w.out) && existsSync(path.join(r.pids, 'fake-1.pid')) && existsSync(`${gc}-1.ready`), 15000, 'part 1 runs');
    // readTicket() throws while the ticket file is missing; the until() of this file does not catch
    await until(() => { try { return readTicket(r, 2).state === 'wait'; } catch { return false; } }, 15000, 'part 2 waits');
    const fake = Number(readFileSync(path.join(r.pids, 'fake-1.pid'), 'utf8'));
    const grand = Number(readFileSync(`${gc}-1`, 'utf8'));
    w.child.kill('SIGTERM');
    const ticket1 = path.join(r.pool, 'ticket-000000000001.lock');
    const ticket2 = path.join(r.pool, 'ticket-000000000002.lock');
    await until(() => !existsSync(ticket2), 5000, 'the waiting ticket goes at once');
    assert.ok(existsSync(ticket1), 'the running ticket stays while its group runs');
    assert.equal(running(grand), true);
    assert.equal(await w.exit, 143, w.out);
    assert.equal(running(fake), false);
    assert.equal(running(grand), false);
    assert.doesNotMatch(w.out, /part 2\/2 started/);
    assert.deepEqual(tickets(r.pool), []);
  } finally {
    try { await stopTree(r, [w], { waitFile: r.file('never'), gcFiles: [`${gc}-1`] }); } finally { cleanup(r); }
  }
});

test('signal during the wait: exit 143, the suite never starts, its ticket is gone', async () => {
  const r = repo();
  try {
    holdTicket(r, { need: 4 });
    const w = launch(r, ['full']);
    await until(() => /waiting…/.test(w.out), 15000, 'wait line');
    w.child.kill('SIGTERM');
    assert.equal(await w.exit, 143);
    assert.doesNotMatch(w.out, /args:/);
    assert.deepEqual(tickets(r.pool), ['ticket-000000000001.lock']);
  } finally { cleanup(r); }
});

test('doneCode: the last done line wins, the Bash tool line is the fallback, no line is null', () => {
  assert.equal(doneLine(4), '[check-slot] done: exit 4');
  assert.equal(doneCode('ℹ pass 3\n[check-slot] done: exit 0\n'), 0);
  assert.equal(doneCode('[check-slot] done: exit 1\nretry\n[check-slot] done: exit 0\n[exited with code 9]\n'), 0);
  assert.equal(doneCode('ℹ fail 1\n\n[exited with code 1]\n'), 1);
  // the TAP and spec summary lines are no end line: a run that printed them can still be running
  assert.equal(doneCode('# pass 3\nℹ pass 3\n  [check-slot] done: exit 0'), null);
  assert.ok(DEFAULT_WAIT_MS < 600000, 'one wait call stays below the 10-minute foreground limit');
});

test('wait: returns the exit code and the tail of a run that ends while it waits', async () => {
  const r = repo();
  try {
    const out = r.file('run.output');
    writeFileSync(out, 'ℹ pass 2\n');
    const w = launch(r, ['wait', out], { CHECK_SLOT_WAIT_POLL_MS: '20' });
    await sleep(200);
    assert.equal(w.code, null, 'still waiting: a pass line is no end line');
    writeFileSync(out, `${Array.from({ length: 50 }, (_, i) => `line ${i + 1}`).join('\n')}\nℹ fail 1\n[check-slot] done: exit 1\n`);
    assert.equal(await w.exit, 1, w.out);
    assert.match(w.out, /ℹ fail 1\n\[check-slot\] done: exit 1\n$/);
    assert.doesNotMatch(w.out, /^line 1$/m, 'only the last 40 lines');
    assert.doesNotMatch(w.out, /done: exit 0/, 'wait prints no done line of its own');
    assert.deepEqual(tickets(r.pool), [], 'wait takes no ticket');
  } finally { cleanup(r); }
});

test('wait: a real background run of the wrapper ends with its done line, and wait gives its code', async () => {
  const r = repo();
  try {
    const out = r.file('bg.output');
    const res = run(r, ['full'], { FAKE_EXIT: '5' });
    writeFileSync(out, res.stderr + res.stdout);
    const w = run(r, ['wait', out]);
    assert.equal(w.status, 5, w.stdout + w.stderr);
    assert.match(w.stdout, /\[check-slot\] done: exit 5\n$/);
  } finally { cleanup(r); }
});

test('wait: exit 124 when the time ends first, 2 for a missing file or bad arguments', () => {
  const r = repo();
  try {
    const out = r.file('slow.output');
    writeFileSync(out, 'ℹ tests 3\n');
    let res = run(r, ['wait', out], { CHECK_SLOT_WAIT_MS: '100', CHECK_SLOT_WAIT_POLL_MS: '20' });
    assert.equal(res.status, 124, res.stderr);
    assert.match(res.stderr, /still running after 0 s: run the same wait again/);
    res = run(r, ['wait', r.file('missing.output')]);
    assert.equal(res.status, 2);
    assert.match(res.stderr, /wait: cannot read .*missing\.output \(ENOENT\)/);
    for (const args of [['wait'], ['wait', out, 'extra']]) {
      res = run(r, args);
      assert.equal(res.status, 2, args.join(' '));
      assert.match(res.stderr, /usage: .*wait <output file>/);
    }
  } finally { cleanup(r); }
});
