#!/usr/bin/env node
// Runs each test file alone and prints its wall time, its CPU time and its pass and fail counts, sorted by CPU:
//
//   node scripts/test-cost.mjs [--json] [--busy <n>] [--fail-log <file>] [<test file> ...]
//
// Without files it runs the files of npm test: every apps/*/test/*.test.mjs and test/*.test.mjs of the repo.
// A file argument resolves against the current folder. The files run one after another (never two at once),
// each as `/usr/bin/time -p node --test <file>` in its own process group, from the repo root.
// Below the row of a file, the table prints one line per failing test: `  not ok  <name>  (<file>:<line>)  [<kind>]`.
// The name is the path of its parents and itself, joined with ' > '. The kind (timeout, hook failed, cancelled) is shown
// when the failure is not a plain test failure; such failures are not in the fail column, so the list can be longer.
// --busy <n> (1 to 64) starts n busy-loop processes for the whole run, to measure the files under CPU load.
// --json prints { busy, coresAvailable, rows } instead of the table; each row has `failures: [{ name, location, kind }]`.
// --fail-log <file> writes the full failure text of each failing test to <file> after the run (`no failing tests` when
// there is none). It only makes a new file: a path that exists is a bad argument. The failure text is the raw runner text,
// so it can hold absolute paths: it is a local diagnostic file. A failed write exits 2.
// It exits 0 when every file passed, 1 when a file failed, 2 on bad arguments or a failed --fail-log write,
// 130 or 143 on SIGINT or SIGTERM.
// Test hooks: TEST_COST_PID_FILE=<f> writes each PID it starts to f ("busy <pid>", "test <pid>");
// TEST_COST_BUSY_IDLE=1 makes the load processes idle (no CPU load). It uses only Node built-ins.

import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, lstatSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const SELF = fileURLToPath(import.meta.url);
const ROOT = path.dirname(path.dirname(SELF));
const USAGE = 'usage: node scripts/test-cost.mjs [--json] [--busy <n>] [--fail-log <file>] [<test file> ...]   (n: a whole number from 1 to 64; file: a new file in an existing folder)';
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

// turns the TAP escapes \\ and \# of a name back into `\` and `#`, in one left-to-right pass.
// An escaped control character (\n, \t, \r) stays as its two visible characters, so a name is always one line.
const unescapeName = (s) => s.replace(/\\([\\#])/g, '$1');

// the kind of a failureType; undefined means "leave the entry out" (a parent whose child is listed)
const KINDS = { subtestsFailed: undefined, testCodeFailure: null, testTimeoutFailure: 'timeout', hookFailed: 'hook failed', cancelledByParent: 'cancelled' };

// gives [own name, true when a TODO directive follows] for the text after `not ok <n> - `.
// A backslash skips the next character, so `\\` is one backslash and `\#` one `#`; the first unskipped ` #` starts the directive.
const splitDirective = (rest) => {
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '\\') { i++; continue; }
    if (rest[i] === ' ' && rest[i + 1] === '#') return [rest.slice(0, i), /^ # TODO\b/i.test(rest.slice(i))];
  }
  return [rest, false];
};

/**
 * Reads the failing tests of a TAP report (node --test --test-reporter=tap). Gives an array of { name, location, kind, text }:
 * name is the path of the parent subtests and the test, joined with ' > '; location is `short(path) + ':' + line`, or null;
 * kind is null for a plain test failure, else 'timeout', 'hook failed', 'cancelled' or the raw failureType;
 * text is the YAML block of the failure without its block indent. A TODO test and a parent whose subtests failed are left out.
 * The list can be longer than the `# fail` count: a timeout, a cancelled test and a failed suite hook are not counted there.
 * `short` maps an absolute path (a location, or a name part that is the path of the test file) to the name to show.
 * `testFile` is the absolute path of the test file that made the report (null when not known): a name part equal to it is shortened.
 */
export const parseFailures = (tap, short = (p) => p, testFile = null) => {
  const lines = String(tap ?? '').split(/\r?\n/);
  const stack = [], out = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const open = /^( *)---$/.exec(line);
    if (open) {   // a YAML block that does not belong to a `not ok` line: skip it to its `...` line at the same indent
      const end = open[1] + '...';
      while (i + 1 < lines.length && lines[i + 1] !== end) i++;
      i++;
      continue;
    }
    const sub = /^( *)# Subtest: (.*)$/.exec(line);
    if (sub) {
      const d = Math.floor(sub[1].length / 4);
      stack.length = d;
      stack[d] = unescapeName(sub[2]);
      continue;
    }
    const bad = /^( *)not ok \d+ - (.*)$/.exec(line);
    if (!bad) continue;
    const ind = bad[1].length, d = Math.floor(ind / 4);
    const [rawName, todo] = splitDirective(bad[2]);
    // the YAML block of this line: `---` at indent + 2 up to `...` at the same indent
    const pad = ' '.repeat(ind + 2), block = [];
    if (lines[i + 1] === pad + '---') {
      i += 2;
      while (i < lines.length && lines[i] !== pad + '...') block.push(lines[i++]);
    }
    if (todo) continue;
    // only the keys at the block indent: a deeper line is part of a value (for example a multi-line error message)
    const key = (k) => { const re = new RegExp(`^${pad}${k}: '(.*)'\\s*$`); return block.map((l) => re.exec(l)).find(Boolean)?.[1]; };
    const type = key('failureType');
    const kind = type == null ? null : Object.hasOwn(KINDS, type) ? KINDS[type] : type;
    if (kind === undefined) continue;
    const loc = key('location')?.replace(/''/g, "'");
    const m = loc == null ? null : /^(.*):(\d+):(\d+)$/.exec(loc);
    const file = !m ? null : m[1].startsWith('file://') ? fileURLToPath(m[1]) : m[1];
    const location = m ? `${short(file)}:${m[2]}` : null;
    // a name part is shortened only when it is the path of the test file (a crashed file, a file wrapper),
    // so a test name such as '/api/state gives the plans' stays as it is
    const part = (s) => (s === file || (testFile != null && s === testFile) ? short(s) : s);
    let own = part(unescapeName(rawName));
    if (file == null && d === 0 && path.isAbsolute(own)) own = short(own);
    out.push({
      name: [...stack.slice(0, d).map(part), own].join(' > '),
      location,
      kind,
      text: block.map((l) => (l.startsWith(pad) ? l.slice(pad.length) : l.trimStart())).join('\n'),
    });
  }
  return out;
};

const round = (n, d) => Math.round(n * 10 ** d) / 10 ** d;

/**
 * Gives one row { file, wallS, cpuS, cores, pass, fail, failures, ok, why } from a child result
 * r = { error, signal, status, stdout, stderr } (the shape of spawnSync). `why` names the first failed condition, else null.
 * failures is the list of parseFailures(r.stdout, short) without the `text` of each entry ([] when no test failed);
 * a caller that has that list already gives it as `all`.
 */
export const rowOf = (file, r, short = (p) => p, all = parseFailures(r.stdout, short)) => {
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
  const failures = all.map(({ name, location, kind }) => ({ name, location, kind }));
  return { file, wallS, cpuS, cores, pass, fail, failures, ok: why === null, why };
};

/** Gives the rows sorted by CPU seconds, largest first. */
export const costRows = (rows) => [...rows].sort((a, b) => b.cpuS - a.cpuS);

/**
 * Gives the text of the --fail-log file from files = [{ file, why, failures }] (failures as parseFailures gives them).
 * Each failing test is one block `## <file> > <name> (<location>)[ [<kind>]]`, an empty line, its text and an empty line.
 * A failed file with no failure entries is one block `## <file>: <why> (no test names in the TAP output)`.
 * With no failure at all the text is the line `no failing tests`.
 */
export const failLogText = (files) => {
  const blocks = [];
  for (const f of files) {
    for (const e of f.failures) {
      blocks.push(`## ${f.file} > ${e.name} (${e.location ?? 'no location'})${e.kind ? ` [${e.kind}]` : ''}\n\n${e.text}\n`);
    }
    if (f.why != null && f.failures.length === 0) blocks.push(`## ${f.file}: ${f.why} (no test names in the TAP output)\n`);
  }
  return blocks.length ? blocks.join('\n') : 'no failing tests\n';
};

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

/** Reads the arguments. Gives { json, busy, failLog, files } (absolute paths; failLog null when not set), or null after it printed the usage. */
const parseArgs = (args) => {
  let json = false, busy = 0, failLog = null;
  const files = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--json') json = true;
    else if (a === '--busy') {
      const v = args[++i];
      if (!/^\d+$/.test(v ?? '') || +v < 1 || +v > 64) return bad('--busy needs a whole number from 1 to 64');
      busy = +v;
    } else if (a === '--fail-log') {
      const v = args[++i];
      const abs = v == null || v === '' || v.startsWith('-') ? null : path.resolve(process.cwd(), v);
      const dir = abs && path.dirname(abs);
      // lstat: a link counts as an existing path also when its target is missing (the `wx` write refuses it too)
      const taken = abs != null && (() => { try { lstatSync(abs); return true; } catch { return false; } })();
      if (!abs || !existsSync(dir) || !statSync(dir).isDirectory() || taken) return bad('--fail-log needs a new file in an existing folder');
      failLog = abs;
    } else if (a === '-h' || a === '--help') { console.log(USAGE); return null; }
    else if (a.startsWith('-')) return bad('unknown option: ' + a);
    else {
      const abs = path.resolve(process.cwd(), a);
      if (!existsSync(abs) || !statSync(abs).isFile()) return bad('no such file: ' + a);
      files.push(abs);
    }
  }
  return { json, busy, failLog, files: files.length ? files : defaultFiles(ROOT).map((f) => path.join(ROOT, f)) };
};

// True when a relative path leaves its base folder (.., ../x or an absolute path); a folder named ..cache stays inside.
const outside = (rel) => rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel);

// a name for the table: relative to the repo root, or to the current folder, else only the file name (never a home folder)
const shown = (abs) => {
  const r = path.relative(ROOT, abs);
  if (!outside(r)) return r;
  const c = path.relative(process.cwd(), abs);
  return !outside(c) ? c : path.basename(abs);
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

/**
 * Gives the table lines below one row: `  not ok  <name>  (<location>)  [<kind>]` for each failure
 * (without the location or kind part when it is null), or `  not ok  (no test names in the TAP output)`
 * when the row has failed tests but no names. A row with no failure gives [].
 */
export const failureLines = (r) => {
  const lines = r.failures.map((f) => `  not ok  ${f.name}${f.location ? `  (${f.location})` : ''}${f.kind ? `  [${f.kind}]` : ''}`);
  if (r.fail > 0 && r.failures.length === 0) lines.push('  not ok  (no test names in the TAP output)');
  return lines;
};

/** Prints the cost table: one row per file (with one `not ok` line per failing test below it), then the total, the busy count and the cores. */
const printTable = (rows, busy) => {
  const w = Math.max(4, ...rows.map((r) => r.file.length));
  console.log(`${pad('file', w)}  ${pad('wall s', 8, true)}  ${pad('CPU s', 8, true)}  ${pad('cores', 5, true)}  ${pad('pass', 5, true)}  ${pad('fail', 5, true)}  why`);
  for (const r of rows) {
    console.log(`${pad(r.file, w)}  ${pad(r.wallS.toFixed(2), 8, true)}  ${pad(r.cpuS.toFixed(2), 8, true)}  ${pad(r.cores.toFixed(1), 5, true)}  ${pad(r.pass, 5, true)}  ${pad(r.fail, 5, true)}  ${r.why ?? ''}`);
    for (const l of failureLines(r)) console.log(l);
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
  const rows = [], logFiles = [];
  for (const abs of opts.files) {
    if (state.stopping) return;
    const result = await runFile(abs, env, state);
    const failures = parseFailures(result.stdout, shown, abs);
    const row = rowOf(shown(abs), result, shown, failures);
    rows.push(row);
    if (opts.failLog) logFiles.push({ file: row.file, why: row.why, failures });
  }
  if (state.stopping) return;
  await stopLoad();
  const sorted = costRows(rows);
  if (opts.json) console.log(JSON.stringify({ busy: opts.busy, coresAvailable: coresAvailable(), rows: sorted }, null, 2));
  else printTable(sorted, opts.busy);
  process.exitCode = sorted.every((r) => r.ok) ? 0 : 1;
  if (opts.failLog) {
    try { writeFileSync(opts.failLog, failLogText(logFiles), { flag: 'wx' }); } catch (e) {
      console.error(`test-cost: cannot write --fail-log: ${e.code || e.message}`);
      process.exitCode = 2;
    }
  }
};

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(SELF)) await main(process.argv.slice(2));
