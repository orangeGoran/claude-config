#!/usr/bin/env node
// check-slot.selftest.mjs — tests of check-slot.mjs, against temp git repos with a fake suite and a temp pool folder.
//
//   node --test .claude/scripts/check-slot.selftest.mjs
//
// Every fixture is made up (project acme-web, author Ana Example). Each test makes a new temp git
// repo with .claude/bootstrap.json and fake-suite.mjs, and a new temp pool folder (CHECK_SLOT_DIR),
// so it never uses the real pool. Each case starts from an env without CHECK_SLOT_* and CI.
// The same in every repo that has this script (template: claude-config skills/bootstrap-project).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, readdirSync, statSync, utimesSync, renameSync } from 'node:fs';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
// explicit imports: a repo whose ESLint config has no Node globals still lints this file
import process from 'node:process';
import {
  parseArgs, fairShare, fillMarks, commandProblem, shardCount, slotCount, isStale, reclaim,
  breakReclaimLock, restoreIfFresh, tryAcquire, suiteCommand, sameProcess, startOf,
} from './check-slot.mjs';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'check-slot.mjs');
const NODE = `"${process.execPath}"`;

// The fake suite: prints its arguments and the env, logs start and end, can wait for a file,
// can start a grandchild in its own process group, and exits with a given code.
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
if (env.FAKE_LOG) appendFileSync(env.FAKE_LOG, 'start ' + Date.now() + '\\n');
writeFileSync(env.FAKE_PIDS_DIR ? env.FAKE_PIDS_DIR + '/fake-' + shard + '.pid' : '/dev/null', String(process.pid));
if (env.FAKE_GRANDCHILD && (!env.FAKE_GRANDCHILD_SHARD || env.FAKE_GRANDCHILD_SHARD === shard)) {
  const gc = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  writeFileSync(env.FAKE_GRANDCHILD + '-' + shard, String(gc.pid));
  gc.unref();
}
const waitFile = env.FAKE_WAIT_FILE && (!env.FAKE_WAIT_SHARD || env.FAKE_WAIT_SHARD === shard) ? env.FAKE_WAIT_FILE : null;
const sleepMs = Number(env.FAKE_SLEEP_MS || 0);
const t0 = Date.now();
while ((waitFile && !existsSync(waitFile)) || Date.now() - t0 < sleepMs) await new Promise((r) => setTimeout(r, 25));
if (env.FAKE_LOG) appendFileSync(env.FAKE_LOG, 'end ' + Date.now() + '\\n');
// FAKE_EXIT_SHARD: the shards that fail (a comma list); FAKE_EXIT_PLUS_SHARD=1: a failed shard exits 10 + its number
const failing = env.FAKE_EXIT_SHARD ? env.FAKE_EXIT_SHARD.split(',').includes(shard) : false;
const fail = env.FAKE_EXIT_SHARD ? (failing ? (env.FAKE_EXIT_PLUS_SHARD ? 10 + Number(shard) : 1) : 0) : Number(env.FAKE_EXIT || 0);
process.exit(fail);
`;

const baseEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('CHECK_SLOT') && k !== 'CI'));

/** Makes a temp repo with the answers, the fake suite, a pool folder and a temp folder. */
function repo({ test: testCmd = `${NODE} fake-suite.mjs --workers=<workers>`, testE2e = `${NODE} fake-suite.mjs e2e`, shards } = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'check-slot-test-'));
  const repoDir = path.join(dir, 'acme-web');
  mkdirSync(path.join(dir, 'acme-web', '.claude'), { recursive: true });
  execFileSync('git', ['init', '-q'], { cwd: repoDir });
  const answers = { version: 1, project: { name: 'acme-web' }, stack: { commands: { test: testCmd, testE2e } }, ...(shards ? { pipeline: { shards } } : {}) };
  writeFileSync(path.join(repoDir, '.claude', 'bootstrap.json'), JSON.stringify(answers, null, 2));
  writeFileSync(path.join(repoDir, 'fake-suite.mjs'), FAKE);
  const pool = path.join(dir, 'pool');
  const tmp = path.join(dir, 'tmp');
  const pids = path.join(dir, 'pids');
  mkdirSync(pool);
  mkdirSync(tmp);
  mkdirSync(pids);
  const env = { ...baseEnv(), CHECK_SLOT_DIR: pool, CHECK_SLOT_CORES: '8', TMPDIR: tmp, FAKE_PIDS_DIR: pids };
  return { dir, repo: repoDir, pool, tmp, pids, env, file: (f) => path.join(dir, f) };
}

const cleanup = (r) => rmSync(r.dir, { recursive: true, force: true });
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
const old = (file, ms) => { const t = new Date(Date.now() - ms); utimesSync(file, t, t); };
const slotLocks = (pool) => readdirSync(pool).filter((f) => /^slot-\d+\.lock$/.test(f));
const tmpFiles = (pool) => readdirSync(pool).filter((f) => f.startsWith('.tmp-'));
const hold = (r, k, pid = process.pid) => writeFileSync(path.join(r.pool, `slot-${k}.lock`), JSON.stringify({ pid }));
const killPidFile = (f) => { try { process.kill(Number(readFileSync(f, 'utf8')), 'SIGKILL'); } catch { /* gone */ } };

/** Returns the most runs at the same time, from the start and end lines of the log. */
function maxOverlap(log) {
  const ev = readFileSync(log, 'utf8').trim().split('\n').map((l) => l.split(' ')).map(([k, t]) => [Number(t), k === 'start' ? 1 : -1]);
  ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let cur = 0, max = 0;
  for (const [, d] of ev) { cur += d; max = Math.max(max, cur); }
  return max;
}

test('parseArgs: full and e2e with extra arguments; other suites give usage', () => {
  assert.deepEqual(parseArgs(['full']), { suite: 'full', extra: [] });
  assert.deepEqual(parseArgs(['e2e']), { suite: 'e2e', extra: [] });
  assert.deepEqual(parseArgs(['e2e', 'test/a.e2e.js']), { suite: 'e2e', extra: ['test/a.e2e.js'] });
  assert.deepEqual(parseArgs(['unit']), { usage: true });
  assert.deepEqual(parseArgs([]), { usage: true });
});

test('suiteCommand: the trimmed command, null when empty or missing', () => {
  assert.equal(suiteCommand({ stack: { commands: { test: ' pnpm test ' } } }, 'full'), 'pnpm test');
  assert.equal(suiteCommand({ stack: { commands: { testE2e: '' } } }, 'e2e'), null);
  assert.equal(suiteCommand({}, 'e2e'), null);
});

test('fairShare: cores divided by the runs, at least 1', () => {
  assert.equal(fairShare(8, 0), 8);
  assert.equal(fairShare(8, 1), 4);
  assert.equal(fairShare(8, 2), 2);
  assert.equal(fairShare(14, 2), 4);
  assert.equal(fairShare(1, 3), 1);
});

test('fillMarks: every mark replaced, a command without marks stays', () => {
  assert.equal(fillMarks('jest --maxWorkers=<workers> --shard=<shard>/<shards> -w <workers>', { workers: 4, shard: 2, shards: 3 }), 'jest --maxWorkers=4 --shard=2/3 -w 4');
  assert.equal(fillMarks('pnpm test', { workers: 4, shard: 1, shards: 1 }), 'pnpm test');
});

test('commandProblem: other marks and a self-call give a reason', () => {
  assert.match(commandProblem('pnpm test:e2e <file>'), /<file>/);
  assert.match(commandProblem('node .claude/scripts/check-slot.mjs full'), /check-slot\.mjs/);
  assert.equal(commandProblem('jest --maxWorkers=<workers>'), null);
});

test('shardCount: missing is 1, a whole number 1-16 is kept, else it throws', () => {
  assert.equal(shardCount({}, 'full'), 1);
  assert.equal(shardCount({ pipeline: { shards: { full: 3 } } }, 'full'), 3);
  assert.equal(shardCount({ pipeline: { shards: { full: 3 } } }, 'e2e'), 1);
  for (const v of [0, 17, 2.5, '2']) assert.throws(() => shardCount({ pipeline: { shards: { full: v } } }, 'full'), /1 to 16/);
});

test('slotCount: CHECK_SLOTS 1-16, else 2', () => {
  assert.equal(slotCount({}), 2);
  assert.equal(slotCount({ CHECK_SLOTS: '3' }), 3);
  assert.equal(slotCount({ CHECK_SLOTS: '0' }), 2);
  assert.equal(slotCount({ CHECK_SLOTS: 'x' }), 2);
});

test('isStale: the stale rule', () => {
  const o = (aliveOwner, groupsAlive) => ({ alive: () => aliveOwner, groupAlive: (g) => groupsAlive.includes(g), staleMs: 30000 });
  const info = { pid: 4242 };
  assert.equal(isStale({ info, ageMs: 60000, groups: [] }, o(false, [])), true);
  assert.equal(isStale({ info, ageMs: 1000, groups: [] }, o(false, [])), false, 'launch grace');
  assert.equal(isStale({ info, ageMs: 60000, groups: [11, 12] }, o(false, [12])), false, 'a group still runs');
  assert.equal(isStale({ info, ageMs: 60000, groups: [] }, o(true, [])), false, 'a live owner keeps its slot');
  assert.equal(isStale({ info, ageMs: 3 * 3600 * 1000, groups: [11] }, o(true, [11])), true, 'older than 2 hours');
  assert.equal(isStale({ info: null, ageMs: 1000, groups: [] }, o(false, [])), false);
  assert.equal(isStale({ info: null, ageMs: 60000, groups: [] }, o(false, [])), true);
  const reused = (groupsAlive) => ({ ...o(true, groupsAlive), sameProcess: () => false });
  assert.equal(isStale({ info, ageMs: 60000, groups: [] }, reused([])), true, 'a reused PID is no owner');
  assert.equal(isStale({ info, ageMs: 60000, groups: [11] }, reused([11])), false, 'a reused PID, but a group still runs');
  assert.equal(isStale({ info, ageMs: 1000, groups: [] }, reused([])), false, 'a fresh file: no start check');
  assert.equal(isStale({ info, ageMs: 60000, groups: [] }, { ...o(true, []), sameProcess: () => true }), false, 'the same process keeps its slot');
});

test('sameProcess and reclaim: a live PID with another start time is no owner', { skip: !startOf(process.pid) && 'ps gives no start time here' }, () => {
  assert.equal(sameProcess({ pid: process.pid }), true, 'no start time: the PID alone decides');
  assert.equal(sameProcess({ pid: process.pid, start: startOf(process.pid) }), true);
  assert.equal(sameProcess({ pid: process.pid, start: 'Thu Jan  1 00:00:00 1970' }), false);
  const r = repo();
  try {
    const f1 = path.join(r.pool, 'slot-1.lock');
    const f2 = path.join(r.pool, 'slot-2.lock');
    writeFileSync(f1, JSON.stringify({ pid: process.pid, start: 'Thu Jan  1 00:00:00 1970' }));
    writeFileSync(f2, JSON.stringify({ pid: process.pid, start: startOf(process.pid) }));
    old(f1, 60000);
    old(f2, 60000);
    assert.equal(reclaim(r.pool, 30000), 1);
    assert.equal(existsSync(f1), false, 'the reused PID slot is freed');
    assert.equal(existsSync(f2), true, 'the real owner keeps its slot');
  } finally { cleanup(r); }
});

test('reclaim: frees a stale slot and the temp files of dead PIDs, keeps a live slot', () => {
  const r = repo();
  try {
    const dead = deadPid();
    hold(r, 1, dead);
    writeFileSync(path.join(r.pool, 'slot-1.groups'), '');
    old(path.join(r.pool, 'slot-1.lock'), 60000);
    hold(r, 2);
    writeFileSync(path.join(r.pool, `.tmp-${dead}-1`), '{}');
    assert.equal(reclaim(r.pool, 30000), 1);
    assert.equal(existsSync(path.join(r.pool, 'slot-1.lock')), false);
    assert.equal(existsSync(path.join(r.pool, 'slot-1.groups')), false);
    assert.equal(existsSync(path.join(r.pool, `.tmp-${dead}-1`)), false);
    assert.equal(existsSync(path.join(r.pool, 'slot-2.lock')), true);
    assert.equal(existsSync(path.join(r.pool, 'reclaim.lock')), false);
  } finally { cleanup(r); }
});

test('reclaim: a fresh reclaim lock blocks; an old one is broken, then the next call frees the slot', () => {
  const r = repo();
  try {
    hold(r, 1, deadPid());
    old(path.join(r.pool, 'slot-1.lock'), 60000);
    const lock = path.join(r.pool, 'reclaim.lock');
    mkdirSync(lock);
    writeFileSync(path.join(lock, '999-abc'), '');
    assert.equal(reclaim(r.pool, 30000), 0);
    assert.equal(existsSync(path.join(r.pool, 'slot-1.lock')), true);
    old(path.join(lock, '999-abc'), 60000);
    assert.equal(reclaim(r.pool, 30000), 0);
    assert.equal(existsSync(lock), false);
    assert.equal(reclaim(r.pool, 30000), 1);
    assert.equal(existsSync(path.join(r.pool, 'slot-1.lock')), false);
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

test('reclaim: a holder whose lock was broken while it stalled deletes no slot', () => {
  const r = repo();
  try {
    hold(r, 1, deadPid());
    old(path.join(r.pool, 'slot-1.lock'), 60000);
    // the hook plays the stall: another caller breaks the lock (moves it away) before the first slot
    const breakIt = (lockDir) => renameSync(lockDir, path.join(r.pool, 'reclaim.lock.old-z'));
    assert.equal(reclaim(r.pool, 30000, { beforeSlot: breakIt }), 0);
    assert.equal(existsSync(path.join(r.pool, 'slot-1.lock')), true, 'the lost holder deleted nothing');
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

test('tryAcquire: the slot file is complete at once, the groups file is empty, no temp file is left', () => {
  const r = repo();
  try {
    const s = tryAcquire(r.pool, 2, 30000);
    assert.equal(s.k, 1);
    assert.equal(s.running, 0);
    const start = startOf(process.pid);
    assert.deepEqual(JSON.parse(readFileSync(path.join(r.pool, 'slot-1.lock'), 'utf8')), start ? { pid: process.pid, start } : { pid: process.pid });
    assert.equal(readFileSync(path.join(r.pool, 'slot-1.groups'), 'utf8'), '');
    assert.deepEqual(tmpFiles(r.pool), []);
  } finally { cleanup(r); }
});

test('tryAcquire: a groups file that cannot be written gives the slot back and throws', () => {
  const r = repo();
  try {
    mkdirSync(path.join(r.pool, 'slot-1.groups'));
    assert.throws(() => tryAcquire(r.pool, 2, 30000), { code: 'EISDIR' });
    assert.deepEqual(slotLocks(r.pool), []);
    assert.deepEqual(tmpFiles(r.pool), []);
  } finally { cleanup(r); }
});

test('one run in a free pool: all workers, held env, nothing left in the pool', () => {
  const r = repo();
  try {
    const res = run(r, ['full']);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.match(res.stdout, /args: --workers=8/);
    assert.match(res.stdout, /CHECK_SLOT_WORKERS=8/);
    assert.match(res.stdout, /CHECK_SLOT_HELD=1/);
    assert.match(res.stderr, /\[check-slot\] slot 1 of 2, 8 workers: /);
    assert.deepEqual(slotLocks(r.pool), []);
    assert.deepEqual(tmpFiles(r.pool), []);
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

test('the exit code passes through, and the slot is given back', () => {
  const r = repo();
  try {
    const res = run(r, ['full'], { FAKE_EXIT: '3' });
    assert.equal(res.status, 3);
    assert.deepEqual(slotLocks(r.pool), []);
  } finally { cleanup(r); }
});

test('fair share: a held slot halves the workers, also one above CHECK_SLOTS', () => {
  const r = repo();
  try {
    hold(r, 1);
    let res = run(r, ['full']);
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stderr, /slot 2 of 2, 4 workers/);
    assert.match(res.stdout, /--workers=4/);
    rmSync(path.join(r.pool, 'slot-1.lock'));
    hold(r, 3);
    res = run(r, ['full'], { CHECK_SLOTS: '2' });
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /--workers=4/);
  } finally { cleanup(r); }
});

test('wait: all slots held → the wait line and no run; a freed slot → the run and the got line', async () => {
  const r = repo();
  try {
    hold(r, 1);
    const w = launch(r, ['full'], { CHECK_SLOTS: '1' });
    await until(() => /all 1 check slots are in use \(other worktrees\); waiting…/.test(w.out), 15000, 'wait line');
    await sleep(300);
    assert.doesNotMatch(w.out, /args:/);
    rmSync(path.join(r.pool, 'slot-1.lock'));
    assert.equal(await w.exit, 0, w.out);
    assert.match(w.out, /got a slot after \d+s/);
    assert.match(w.out, /args: --workers=8/);
  } finally { cleanup(r); }
});

test('heartbeat: the slot file time stays fresh during the run', async () => {
  const r = repo();
  try {
    // the suite waits for the go file, so a slow machine cannot end it before the checks;
    // with no heartbeat, the file time never changes after the slot was taken. No wall-clock
    // limit: a loaded machine can delay one touch, but each touch moves the file time on.
    const go = r.file('go');
    const w = launch(r, ['full'], { CHECK_SLOT_HEARTBEAT_MS: '100', FAKE_WAIT_FILE: go });
    const lock = path.join(r.pool, 'slot-1.lock');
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

test('release keeps a slot file that names another process', async () => {
  const r = repo();
  try {
    const go = r.file('go');
    const w = launch(r, ['full'], { FAKE_WAIT_FILE: go });
    await until(() => /args:/.test(w.out), 15000, 'fake start');
    hold(r, 1);
    writeFileSync(go, '');
    assert.equal(await w.exit, 0, w.out);
    assert.equal(existsSync(path.join(r.pool, 'slot-1.lock')), true);
  } finally { cleanup(r); }
});

test('concurrent: 6 wrappers with 2 slots never run more than 2 suites at the same time', async () => {
  const r = repo();
  try {
    const log = r.file('runs.log');
    const ws = Array.from({ length: 6 }, () => launch(r, ['full'], { FAKE_LOG: log, FAKE_SLEEP_MS: '300' }));
    const codes = await Promise.all(ws.map((w) => w.exit));
    assert.deepEqual(codes, [0, 0, 0, 0, 0, 0], ws.map((w) => w.out).join('\n'));
    assert.ok(maxOverlap(log) <= 2, `overlap ${maxOverlap(log)}`);
    assert.deepEqual(slotLocks(r.pool), []);
  } finally { cleanup(r); }
});

test('concurrent reclaim: 4 wrappers and 2 dead slots never run more than 2 suites at the same time', async () => {
  const r = repo();
  try {
    for (const k of [1, 2]) { hold(r, k, deadPid()); old(path.join(r.pool, `slot-${k}.lock`), 60000); }
    const log = r.file('runs.log');
    const ws = Array.from({ length: 4 }, () => launch(r, ['full'], { FAKE_LOG: log, FAKE_SLEEP_MS: '300', CHECK_SLOT_STALE_MS: '600' }));
    const codes = await Promise.all(ws.map((w) => w.exit));
    assert.deepEqual(codes, [0, 0, 0, 0], ws.map((w) => w.out).join('\n'));
    assert.ok(maxOverlap(log) <= 2, `overlap ${maxOverlap(log)}`);
  } finally { cleanup(r); }
});

test('stale: a dead slot and an old reclaim lock do not block', () => {
  const r = repo();
  try {
    hold(r, 1, deadPid());
    old(path.join(r.pool, 'slot-1.lock'), 60000);
    const lock = path.join(r.pool, 'reclaim.lock');
    mkdirSync(lock);
    old(lock, 60000);
    const res = run(r, ['full'], { CHECK_SLOTS: '1' });
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /--workers=8/);
    assert.deepEqual(readdirSync(r.pool).filter((f) => f.startsWith('reclaim.lock')), []);
  } finally { cleanup(r); }
});

test('left-over processes: the wrapper ends only after the grandchild is gone, then frees the slot', () => {
  const r = repo();
  const gc = r.file('gc');
  try {
    const res = run(r, ['full'], { FAKE_GRANDCHILD: gc });
    assert.equal(res.status, 0, res.stderr);
    const pid = Number(readFileSync(`${gc}-1`, 'utf8'));
    assert.equal(alive(pid), false, 'the grandchild still runs');
    assert.deepEqual(slotLocks(r.pool), []);
  } finally {
    // a failed case must not leave the grandchild running
    killPidFile(`${gc}-1`);
    cleanup(r);
  }
});

test('killed wrapper: the slot stays held while its process group runs', async () => {
  const r = repo();
  const gc = r.file('gc');
  let a, b;
  let waitingFake = 0;
  try {
    const env = { CHECK_SLOTS: '1', CHECK_SLOT_STALE_MS: '600' };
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
    assert.match(b.out, /args: --workers=8/);
  } finally {
    // a failed case must not leave a's waiting fake (it holds the output pipe open) or the grandchild running
    if (waitingFake) { try { process.kill(waitingFake, 'SIGKILL'); } catch { /* gone */ } }
    killPidFile(`${gc}-1`);
    // a failed case must not leave a wrapper running
    for (const w of [a, b]) { if (w && w.code === null) w.child.kill('SIGKILL'); }
    cleanup(r);
  }
});

test('killed wrapper with shards: every shard group is in the groups file and keeps the slot', async () => {
  const r = repo({ test: `${NODE} fake-suite.mjs --shard=<shard>/<shards> --workers=<workers>`, shards: { full: 2 } });
  const go = r.file('go');
  let a, b;
  let waitingShard = 0;
  try {
    const env = { CHECK_SLOTS: '1', CHECK_SLOT_STALE_MS: '600' };
    a = launch(r, ['full'], { ...env, FAKE_WAIT_FILE: go, FAKE_WAIT_SHARD: '2' });
    const groups = path.join(r.pool, 'slot-1.groups');
    await until(() => existsSync(path.join(r.pids, 'fake-2.pid')) && existsSync(groups) && readFileSync(groups, 'utf8').trim().split('\n').length === 2, 15000, 'two groups');
    // b's shard 2 writes the same pid file later: keep the PID of a's waiting shard now
    waitingShard = Number(readFileSync(path.join(r.pids, 'fake-2.pid'), 'utf8'));
    await sleep(300);
    a.child.kill('SIGKILL');
    await a.exit;
    assert.equal(readFileSync(groups, 'utf8').trim().split('\n').length, 2);
    b = launch(r, ['full'], env);
    await until(() => /waiting…/.test(b.out), 15000, 'wait line');
    // longer than one poll (1 s) after the stale time (600 ms): without the group check, b runs in this time
    await sleep(2500);
    assert.doesNotMatch(b.out, /shard 1\/2/);
    writeFileSync(go, '');
    assert.equal(await b.exit, 0, b.out);
    assert.match(b.out, /full: 2 shards, failed: none/);
    waitingShard = 0; // it ended: never signal a PID that the OS can give to another process
  } finally {
    writeFileSync(go, '');
    // a failed case must not leave the waiting shard or a wrapper running (cleanup deletes the go file)
    if (waitingShard) { try { process.kill(waitingShard, 'SIGKILL'); } catch { /* gone */ } }
    for (const w of [a, b]) { if (w && w.code === null) w.child.kill('SIGKILL'); }
    cleanup(r);
  }
});

test('nested and CI: run at once with no slot; CI=false and CI=0 wait', async () => {
  const r = repo();
  try {
    hold(r, 1);
    hold(r, 2);
    let res = run(r, ['full'], { CHECK_SLOT_HELD: '1', CHECK_SLOT_WORKERS: '3' });
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stderr, /no slot \(nested\), 3 workers/);
    assert.match(res.stdout, /--workers=3/);
    res = run(r, ['full'], { CI: '1' });
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stderr, /no slot \(CI\), 8 workers/);
    for (const ci of ['false', '0']) {
      const w = launch(r, ['full'], { CI: ci });
      await until(() => /waiting…/.test(w.out), 15000, `wait line with CI=${ci}`);
      w.child.kill('SIGTERM');
      assert.equal(await w.exit, 143);
      assert.doesNotMatch(w.out, /args:/);
    }
  } finally { cleanup(r); }
});

test('a pool folder that cannot be made runs the suite with no slot', () => {
  const r = repo();
  try {
    writeFileSync(r.file('afile'), '');
    const res = run(r, ['full'], { CHECK_SLOT_DIR: path.join(r.file('afile'), 'pool') });
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stderr, /no slot \(pool: E[A-Z]+\), 8 workers/);
  } finally { cleanup(r); }
});

test('filtered run: runs at once with no slot, the filter after the command, one child with shards', () => {
  const r = repo({ testE2e: `${NODE} fake-suite.mjs e2e --shard=<shard>/<shards>`, shards: { e2e: 2 } });
  try {
    hold(r, 1);
    hold(r, 2);
    const res = run(r, ['e2e', 'test/a.e2e.js']);
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stderr, /no slot \(filtered run\)/);
    assert.match(res.stdout, /args: e2e --shard=1\/1 test\/a\.e2e\.js/);
    assert.doesNotMatch(res.stdout, /shards, failed/);
  } finally { cleanup(r); }
});

test('not available and bad marks: exit 2, no slot file', () => {
  const r = repo({ testE2e: '' });
  try {
    let res = run(r, ['e2e']);
    assert.equal(res.status, 2);
    assert.match(res.stderr, /e2e: the command is not available yet \(stack\.commands\.testE2e in \.claude\/bootstrap\.json\)/);
    assert.deepEqual(slotLocks(r.pool), []);
    const r2 = repo({ test: `${NODE} fake-suite.mjs <file>` });
    try {
      res = run(r2, ['full']);
      assert.equal(res.status, 2);
      assert.match(res.stderr, /<file>/);
      assert.deepEqual(slotLocks(r2.pool), []);
    } finally { cleanup(r2); }
    // shards over 1 with no <shard> mark would run the whole suite in each shard
    const r3 = repo({ shards: { full: 2 } });
    try {
      res = run(r3, ['full']);
      assert.equal(res.status, 2, res.stdout + res.stderr);
      assert.match(res.stderr, /full: pipeline\.shards\.full is 2, but stack\.commands\.test has no <shard> mark/);
      assert.doesNotMatch(res.stdout, /args:/);
      assert.deepEqual(slotLocks(r3.pool), []);
    } finally { cleanup(r3); }
  } finally { cleanup(r); }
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
    assert.match(out.trim().split('\n').at(-1), /^\[check-slot\] full: 3 shards, failed: none$/);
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
  } finally { cleanup(r); }
});

test('usage, a folder outside a git work tree and a bad answers file: exit 2, no slot file', () => {
  const r = repo();
  try {
    let res = run(r, ['unit']);
    assert.equal(res.status, 2, res.stderr);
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
    assert.deepEqual(slotLocks(r.pool), []);
  } finally { cleanup(r); }
});

test('running leaves out a stale slot file that no reclaim removed yet', () => {
  const r = repo();
  try {
    // a fresh reclaim lock of another caller: no reclaim in this run, so the stale file stays
    const lock = path.join(r.pool, 'reclaim.lock');
    mkdirSync(lock);
    writeFileSync(path.join(lock, `${process.pid}-abcdef`), '');
    hold(r, 2, deadPid());
    old(path.join(r.pool, 'slot-2.lock'), 60000);
    const res = run(r, ['full'], { CHECK_SLOT_STALE_MS: '600' });
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stderr, /slot 1 of 2, 8 workers/);
    assert.match(res.stdout, /args: --workers=8/);
  } finally { cleanup(r); }
});

test('an error of the wrapper is exit 2 with a cannot-run line, not a failed suite, and the slot is given back', () => {
  const r = repo({ test: `${NODE} fake-suite.mjs --shard=<shard>/<shards>`, shards: { full: 2 } });
  try {
    // the shard output folder cannot be made in a temp folder that does not exist
    const res = run(r, ['full'], { TMPDIR: path.join(r.dir, 'no-such-folder') });
    assert.equal(res.status, 2, res.stdout + res.stderr);
    assert.match(res.stderr, /\[check-slot\] cannot run: /);
    assert.doesNotMatch(res.stdout, /args: /);
    assert.deepEqual(slotLocks(r.pool), []);
  } finally { cleanup(r); }
});

test('signal: SIGTERM stops the suite and its grandchild, exit 143, the slot is free', async () => {
  const r = repo();
  const gc = r.file('gc');
  try {
    const w = launch(r, ['full'], { FAKE_GRANDCHILD: gc, FAKE_WAIT_FILE: r.file('never') });
    const groups = path.join(r.pool, 'slot-1.groups');
    await until(() => existsSync(`${gc}-1`) && existsSync(groups) && readFileSync(groups, 'utf8').trim() !== '', 15000, 'group');
    const fake = Number(readFileSync(path.join(r.pids, 'fake-1.pid'), 'utf8'));
    const grand = Number(readFileSync(`${gc}-1`, 'utf8'));
    const t0 = Date.now();
    w.child.kill('SIGTERM');
    assert.equal(await w.exit, 143, w.out);
    assert.ok(Date.now() - t0 < 15000);
    assert.equal(alive(fake), false);
    assert.equal(alive(grand), false);
    assert.deepEqual(slotLocks(r.pool), []);
  } finally {
    killPidFile(`${gc}-1`);
    cleanup(r);
  }
});

test('signal during the wait: exit 143, the suite never starts', async () => {
  const r = repo();
  try {
    hold(r, 1);
    const w = launch(r, ['full'], { CHECK_SLOTS: '1' });
    await until(() => /waiting…/.test(w.out), 15000, 'wait line');
    w.child.kill('SIGTERM');
    assert.equal(await w.exit, 143);
    assert.doesNotMatch(w.out, /args:/);
  } finally { cleanup(r); }
});
