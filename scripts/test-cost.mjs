#!/usr/bin/env node
// Runs each test file alone and prints its wall time, its CPU time and its pass and fail counts, sorted by CPU:
//
//   node scripts/test-cost.mjs [--json] [--busy <n>] [<test file> ...]
//
// Without files it runs the files of npm test: every apps/*/test/*.test.mjs and test/*.test.mjs of the repo.
// A file argument resolves against the current folder. The files run one after another (never two at once),
// each as `/usr/bin/time -p node --test <file>` in its own process group, from the repo root.
// --busy <n> (1 to 64) starts n busy-loop processes for the whole run, to measure the files under CPU load.
// --json prints { busy, coresAvailable, rows } instead of the table.
// It exits 0 when every file passed, 1 when a file failed, 2 on bad arguments, 130 or 143 on SIGINT or SIGTERM.
// Test hooks: TEST_COST_PID_FILE=<f> writes each PID it starts to f ("busy <pid>", "test <pid>");
// TEST_COST_BUSY_IDLE=1 makes the load processes idle (no CPU load). It uses only Node built-ins.

import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, readdirSync, realpathSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const SELF = fileURLToPath(import.meta.url);
const ROOT = path.dirname(path.dirname(SELF));
const USAGE = 'usage: node scripts/test-cost.mjs [--json] [--busy <n>] [<test file> ...]   (n: a whole number from 1 to 64)';
const OUTPUT_MAX = 64 * 1024 * 1024;   // stdout + stderr of one test file
// os.availableParallelism() needs Node 18.14+; an older Node counts the CPUs
const coresAvailable = () => (typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length);

/** Gives the last match of `re` (with one group) in `text` as a number, or null. A comma is a decimal mark. */
const lastNumber = (text, re) => {
  let v = null;
  for (const m of String(text ?? '').matchAll(re)) v = Number(m[1].replace(',', '.'));
  return v != null && Number.isFinite(v) ? v : null;
};

/** Reads the real, user and sys seconds of `/usr/bin/time -p` from `text`. Gives { real, user, sys } or null. */
export const parseTime = (text) => {
  const real = lastNumber(text, /^real\s+([\d.,]+)\s*$/gm);
  const user = lastNumber(text, /^user\s+([\d.,]+)\s*$/gm);
  const sys = lastNumber(text, /^sys\s+([\d.,]+)\s*$/gm);
  return real == null || user == null || sys == null ? null : { real, user, sys };
};

/** Reads the `# pass <n>` and `# fail <n>` lines of a TAP report. Gives { pass, fail } or null. */
export const parseCounts = (tap) => {
  const pass = lastNumber(tap, /^# pass (\d+)\s*$/gm);
  const fail = lastNumber(tap, /^# fail (\d+)\s*$/gm);
  return pass == null || fail == null ? null : { pass, fail };
};

const round = (n, d) => Math.round(n * 10 ** d) / 10 ** d;

/**
 * Gives one row { file, wallS, cpuS, cores, pass, fail, ok, why } from a child result
 * r = { error, signal, status, stdout, stderr } (the shape of spawnSync). `why` names the first failed condition, else null.
 */
export const rowOf = (file, r) => {
  const t = parseTime(r.stderr), c = parseCounts(r.stdout);
  const wallS = t ? t.real : 0;
  const cpuS = t ? round(t.user + t.sys, 2) : 0;
  const cores = wallS > 0 ? round(cpuS / wallS, 1) : 0;
  const pass = c ? c.pass : 0, fail = c ? c.fail : 0;
  const why = r.error ? `spawn error: ${r.error.code || r.error.message || r.error}`
    : r.signal != null ? `signal ${r.signal}`
    : !t ? 'no time output'
    : !c ? 'no test counts'
    : fail > 0 ? `${fail} failed`
    : r.status !== 0 ? `exit ${r.status}`
    : null;
  return { file, wallS, cpuS, cores, pass, fail, ok: why === null, why };
};

/** Gives the rows sorted by CPU seconds, largest first. */
export const costRows = (rows) => [...rows].sort((a, b) => b.cpuS - a.cpuS);

/** Gives the test files of npm test under `root` (apps/<x>/test/*.test.mjs and test/*.test.mjs), sorted, relative to `root`. */
export const defaultFiles = (root) => {
  const tests = (dir) => {
    const abs = path.join(root, dir);
    if (!existsSync(abs) || !statSync(abs).isDirectory()) return [];
    return readdirSync(abs).filter((f) => f.endsWith('.test.mjs')).map((f) => dir + '/' + f);
  };
  const apps = path.join(root, 'apps');
  const appDirs = existsSync(apps) ? readdirSync(apps).filter((d) => statSync(path.join(apps, d)).isDirectory()) : [];
  return [...appDirs.flatMap((d) => tests('apps/' + d + '/test')), ...tests('test')].sort();
};

/**
 * Gives the code of one load process. It ends when its parent is not `parentPid` any more (also at its start).
 * idle false: a busy loop that checks the parent after each 1e7 steps. idle true: no CPU load, a check every 200 ms.
 */
export const busyCode = (idle, parentPid) => {
  const head = `const P = ${Number(parentPid)}; if (process.ppid !== P) process.exit(0);`;
  return idle
    ? `${head} setInterval(() => { if (process.ppid !== P) process.exit(0); }, 200);`
    : `${head} for (;;) { for (let i = 0; i < 1e7; i++); if (process.ppid !== P) process.exit(0); }`;
};

// ---------- main ----------

const bad = (why) => { console.error((why ? why + '\n' : '') + USAGE); process.exitCode = 2; return null; };

/** Reads the arguments. Gives { json, busy, files } (absolute paths), or null after it printed the usage. */
const parseArgs = (args) => {
  let json = false, busy = 0;
  const files = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--json') json = true;
    else if (a === '--busy') {
      const v = args[++i];
      if (!/^\d+$/.test(v ?? '') || +v < 1 || +v > 64) return bad('--busy needs a whole number from 1 to 64');
      busy = +v;
    } else if (a === '-h' || a === '--help') { console.log(USAGE); return null; }
    else if (a.startsWith('-')) return bad('unknown option: ' + a);
    else {
      const abs = path.resolve(process.cwd(), a);
      if (!existsSync(abs) || !statSync(abs).isFile()) return bad('no such file: ' + a);
      files.push(abs);
    }
  }
  return { json, busy, files: files.length ? files : defaultFiles(ROOT).map((f) => path.join(ROOT, f)) };
};

// a name for the table: relative to the repo root, or to the current folder, else only the file name (never a home folder)
const shown = (abs) => {
  const r = path.relative(ROOT, abs);
  if (!r.startsWith('..') && !path.isAbsolute(r)) return r;
  const c = path.relative(process.cwd(), abs);
  return !c.startsWith('..') && !path.isAbsolute(c) ? c : path.basename(abs);
};

const notePid = (kind, pid) => { if (process.env.TEST_COST_PID_FILE && pid) appendFileSync(process.env.TEST_COST_PID_FILE, `${kind} ${pid}\n`); };

// resolves when the child has ended (at once when it has ended already)
const ended = (child) => (child.exitCode != null || child.signalCode != null || !child.pid
  ? Promise.resolve() : new Promise((r) => child.once('exit', r)));

const killGroup = (child) => {
  if (!child.pid) return;   // the spawn failed: there is no group to stop
  try { process.kill(-child.pid, 'SIGTERM'); } catch (e) { if (e.code !== 'ESRCH') throw e; }
};

/** Runs one test file under /usr/bin/time in its own process group. Gives the spawnSync-shaped result. */
const runFile = (abs, env, state) => new Promise((resolve) => {
  const out = [], err = [];
  let size = 0, error = null;
  const child = spawn('/usr/bin/time', ['-p', process.execPath, '--test', '--test-timeout=600000', '--test-reporter=tap', abs],
    { cwd: ROOT, env, detached: true });
  state.child = child;
  notePid('test', child.pid);
  const take = (list) => (c) => {
    if (error) return;
    size += c.length;
    if (size > OUTPUT_MAX) { error = { code: 'output limit' }; killGroup(child); return; }
    list.push(c);
  };
  child.stdout.on('data', take(out));
  child.stderr.on('data', take(err));
  child.on('error', (e) => { error = error || { code: e.code || String(e) }; });
  child.on('close', (status, signal) => {
    state.child = null;
    resolve({ error, signal, status, stdout: Buffer.concat(out).toString('utf8'), stderr: Buffer.concat(err).toString('utf8') });
  });
});

const pad = (s, n, right = false) => (right ? String(s).padStart(n) : String(s).padEnd(n));

/** Prints the cost table: one row per file, then the total, the busy count and the cores. */
const printTable = (rows, busy) => {
  const w = Math.max(4, ...rows.map((r) => r.file.length));
  console.log(`${pad('file', w)}  ${pad('wall s', 8, true)}  ${pad('CPU s', 8, true)}  ${pad('cores', 5, true)}  ${pad('pass', 5, true)}  ${pad('fail', 5, true)}  why`);
  for (const r of rows) {
    console.log(`${pad(r.file, w)}  ${pad(r.wallS.toFixed(2), 8, true)}  ${pad(r.cpuS.toFixed(2), 8, true)}  ${pad(r.cores.toFixed(1), 5, true)}  ${pad(r.pass, 5, true)}  ${pad(r.fail, 5, true)}  ${r.why ?? ''}`);
  }
  const wall = round(rows.reduce((s, r) => s + r.wallS, 0), 2), cpu = round(rows.reduce((s, r) => s + r.cpuS, 0), 2);
  console.log(`${pad('total', w)}  ${pad(wall.toFixed(2), 8, true)}  ${pad(cpu.toFixed(2), 8, true)}`);
  console.log(`busy: ${busy}`);
  console.log(`cores available: ${coresAvailable()}`);
};

/** Runs the script with the command-line arguments. Sets process.exitCode. */
const main = async (args) => {
  const opts = parseArgs(args);
  if (!opts) return;
  // a node --test parent (NODE_TEST_CONTEXT) makes a child node --test report to it instead of running as its own suite
  const env = { ...process.env, LC_ALL: 'C' };
  delete env.NODE_TEST_CONTEXT;
  const state = { child: null, stopping: false };
  const load = [];
  const stopLoad = async () => {
    for (const c of load) if (c.exitCode == null && c.signalCode == null) c.kill();
    await Promise.all(load.map(ended));
  };
  const onSignal = (sig) => async () => {
    if (state.stopping) return;
    state.stopping = true;
    const running = state.child;
    if (running) killGroup(running);
    await Promise.all([stopLoad(), running ? ended(running) : null]);
    process.exit(sig === 'SIGINT' ? 130 : 143);
  };
  process.on('SIGINT', onSignal('SIGINT'));
  process.on('SIGTERM', onSignal('SIGTERM'));
  for (let i = 0; i < opts.busy; i++) {
    const c = spawn(process.execPath, ['-e', busyCode(process.env.TEST_COST_BUSY_IDLE === '1', process.pid)], { stdio: 'ignore' });
    c.on('error', () => {});
    load.push(c);
    notePid('busy', c.pid);
  }
  const rows = [];
  for (const abs of opts.files) {
    if (state.stopping) return;
    rows.push(rowOf(shown(abs), await runFile(abs, env, state)));
  }
  if (state.stopping) return;
  await stopLoad();
  const sorted = costRows(rows);
  if (opts.json) console.log(JSON.stringify({ busy: opts.busy, coresAvailable: coresAvailable(), rows: sorted }, null, 2));
  else printTable(sorted, opts.busy);
  process.exitCode = sorted.every((r) => r.ok) ? 0 : 1;
};

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(SELF)) await main(process.argv.slice(2));
