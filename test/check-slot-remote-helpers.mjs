// Helpers of the wrapper tests (check-slot-remote*.test.mjs): the template check-slot.mjs runs as a child in a temp repo
// whose origin is a temp bare repo, with a fake coordinator on a free port.
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { startOf } from '../skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs';

/** The folder of the template scripts. */
export const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'bootstrap-project', 'templates', 'core', 'dot-claude', 'scripts');
/** The template check-slot.mjs. */
export const SCRIPT = path.join(SCRIPTS, 'check-slot.mjs');
const NODE = `"${process.execPath}"`;
const GIT_ENV = { GIT_AUTHOR_NAME: 'Ana Example', GIT_AUTHOR_EMAIL: 'ana@example.test', GIT_COMMITTER_NAME: 'Ana Example',
  GIT_COMMITTER_EMAIL: 'ana@example.test', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' };
/** The job folder of the fake worker. */
export const WROOT = '/worker-home/jobs/100-1-1';
/** The Mac-only mark as the first line of a file (built in a one-line string: this file itself has no mark line). */
export const MARK = '// test-worker: macos-only\n';

// The fake suite: logs "start <shard or one> <args>" to FAKE_LOG and exits with FAKE_EXIT.
const FAKE = `import { appendFileSync } from 'node:fs';
const args = process.argv.slice(2);
const part = process.env.CHECK_SLOT_PART ? ' CHECK_SLOT_PART=' + process.env.CHECK_SLOT_PART : '';
if (process.env.FAKE_LOG) appendFileSync(process.env.FAKE_LOG, 'start ' + args.join(' ') + part + '\\n');
if (process.env.FAKE_SLEEP_MS) await new Promise((r) => setTimeout(r, Number(process.env.FAKE_SLEEP_MS)));
console.log('local run: ' + args.join(' '));
process.exitCode = Number(process.env.FAKE_EXIT || 0);
`;

/** Runs git in `cwd` with a fixed author; gives the trimmed output. */
export const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, ...GIT_ENV } }).trim();
const baseEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('CHECK_SLOT') && k !== 'CI'));

/**
 * Makes a temp repo (committed, pushed to a temp bare origin), a pool folder with no remote.json yet, and a log file.
 * `shards`: pipeline.shards.full; `files`: the count of x<n>.test.mjs files.
 */
export function repo({ shards, files = 3, marked = [] } = {}) {
  const dir = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'check-slot-remote-')));
  const root = path.join(dir, 'acme-web');
  const origin = path.join(dir, 'origin.git');
  const pool = path.join(dir, 'pool');
  mkdirSync(path.join(root, '.claude'), { recursive: true });
  mkdirSync(pool);
  mkdirSync(path.join(dir, 'tmp'));
  git(dir, 'init', '-q', '--bare', origin);
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'remote', 'add', 'origin', origin);
  const answers = { version: 1, project: { name: 'acme-web' }, stack: { commands: {
    test: shards ? `${NODE} fake-suite.mjs --shard=<shard>/<shards>` : `${NODE} fake-suite.mjs full`,
    testE2e: `${NODE} fake-suite.mjs e2e`, testScoped: `${NODE} fake-suite.mjs one`,
  } }, ...(shards ? { pipeline: { shards: { full: shards } } } : {}) };
  writeFileSync(path.join(root, '.claude', 'bootstrap.json'), JSON.stringify(answers, null, 2));
  writeFileSync(path.join(root, 'fake-suite.mjs'), FAKE);
  for (let i = 1; i <= files; i++) writeFileSync(path.join(root, `x${i}.test.mjs`), marked.includes(i) ? MARK : '');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'base');
  git(root, 'push', '-q', '-u', 'origin', 'main');
  const log = path.join(dir, 'suite.log');
  const env = { ...baseEnv(), CHECK_SLOT_DIR: pool, CHECK_SLOT_CORES: '8', CHECK_SLOT_BUDGET: '2', TMPDIR: path.join(dir, 'tmp'),
    FAKE_LOG: log, CHECK_SLOT_OFFER_GAP_MS: '300', CHECK_SLOT_CONFIRM_MS: '500', CHECK_SLOT_LOST_MS: '800' };
  return { dir, root, origin, pool, log, env, starts: () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : []) };
}

/** Writes the held ticket of the test process: a run ticket of 2 cores, so every part of the wrapper waits. */
export function hold(r) {
  const file = path.join(r.pool, 'ticket-000000000001.lock');
  writeFileSync(file, JSON.stringify({ pid: process.pid, start: startOf(process.pid), need: 2, part: 1, parts: 1, state: 'run', cores: 2 }) + '\n');
  return () => rmSync(file, { force: true });
}

/** Writes remote.json of the fake coordinator (the pid of this test process is alive). */
export const remoteFile = (r, c, over = {}) => writeFileSync(path.join(r.pool, 'remote.json'), JSON.stringify({ url: c.url, pid: process.pid, ...over }));

/** Starts the wrapper as its own process (stdout to `outFile` when given). */
export function launch(r, args, env = {}, { script = SCRIPT, outFile } = {}) {
  const fd = outFile ? openSync(outFile, 'w') : null;
  const child = spawn(process.execPath, [script, ...args], { cwd: r.root, env: { ...r.env, ...env }, stdio: ['ignore', fd ?? 'pipe', 'pipe'] });
  if (fd !== null) closeSync(fd);
  const res = { child, out: '', err: '', code: null };
  child.stdout?.on('data', (d) => { res.out += d; });
  child.stderr.on('data', (d) => { res.err += d; });
  res.exit = new Promise((resolve) => child.on('exit', (code, sig) => { res.code = code ?? sig; resolve(res.code); }));
  return res;
}

/** Waits until `fn()` is true; throws after `ms`. */
export async function until(fn, ms = 20000, what = 'condition') {
  const t0 = Date.now();
  while (!fn()) {
    if (Date.now() - t0 > ms) throw new Error(`timeout waiting for ${what}`);
    await sleep(25);
  }
}

/**
 * Starts a fake coordinator. Each handler gets (body, n) (n: the count of calls of that kind, from 1) and gives a
 * status, [status, object], 'drop' (the socket is closed with no answer) or { delay, answer }. Defaults: offer →
 * reserved by mini, confirm → given, job → done with code 0, cancel → 200, patch (the upload) → 200 { ok: true }.
 */
export async function coordinator(h = {}) {
  const calls = { offer: [], confirm: [], job: [], cancel: [], patch: [] };
  const handlers = {
    offer: () => [200, { state: 'reserved', worker: 'mini' }],
    patch: () => [200, { ok: true }],
    confirm: () => [200, { state: 'given' }],
    job: () => [200, { state: 'done', worker: 'mini', code: 0, output: `${WROOT}/x1.test.mjs ok\n[check-slot] done: exit 0\n`, root: WROOT }],
    cancel: () => 200,
    ...h,
  };
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (d) => chunks.push(d));
    req.on('end', async () => {
      const u = new URL(req.url, 'http://x');
      const kind = u.pathname.replace('/api/workers/', '');
      if (!calls[kind]) { res.writeHead(404); return res.end(); }
      let body = null;
      try { body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : { id: u.searchParams.get('id') }; } catch { body = null; }
      if (kind === 'job') body = { id: u.searchParams.get('id') };
      calls[kind].push({ ...body, at: Date.now() });
      let a = handlers[kind](body, calls[kind].length);
      if (a && typeof a === 'object' && !Array.isArray(a) && 'delay' in a) { await sleep(a.delay); a = a.answer; }
      if (a === 'drop') return req.socket.destroy();
      const [status, obj] = Array.isArray(a) ? a : [a, null];
      res.writeHead(status, obj ? { 'content-type': 'application/json' } : {});
      res.end(obj ? JSON.stringify(obj) : '');
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}`, calls, close: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }) };
}

/**
 * Runs the wrapper once in a new repo against its own fake coordinator: `setup(r)` changes the repo first,
 * the held ticket ends after `freeAfter` ms. `h` is the handlers object, or a function that gets the `free` of the
 * held ticket and gives the handlers (so a handler can end the ticket at its answer, not on a clock).
 * Gives { r, c, w, code }; the caller removes r.dir.
 */
export async function spillRun(setup, h = {}, { freeAfter = 2500, args = ['full'], env = {}, files } = {}) {
  const r = repo(files ? { files } : {});
  const free = hold(r);
  const c = await coordinator(typeof h === 'function' ? h(free) : h);
  const timer = setTimeout(free, freeAfter);
  try {
    remoteFile(r, c);
    setup(r);
    const w = launch(r, args, env);
    const code = await w.exit;
    return { r, c, w, code };
  } finally { clearTimeout(timer); free(); await c.close(); }
}

/** Makes a temp source repo `<name>-src` of the repo r with one committed file. Gives its path. */
const sourceRepo = (r, name, file, text) => {
  const src = path.join(r.dir, `${name}-src`);
  git(r.dir, 'init', '-q', '-b', 'main', src);
  writeFileSync(path.join(src, file), text);
  git(src, 'add', '-A');
  git(src, 'commit', '-q', '-m', name);
  return src;
};

/**
 * Adds the submodule `contracts` (a temp repo with one file) to the repo r, commits it and pushes it to origin.
 * With `nested` true, `contracts` has its own submodule `schemas` with one file, also checked out.
 * Gives the path of the submodule folder in r.
 */
export const withSubmodule = (r, { nested = false } = {}) => {
  const src = sourceRepo(r, 'contracts', 'api.yaml', 'version: 1\n');
  if (nested) {
    git(src, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', sourceRepo(r, 'schemas', 'user.json', '{}\n'), 'schemas');
    git(src, 'commit', '-q', '-m', 'add schemas');
  }
  git(r.root, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', src, 'contracts');
  if (nested) git(r.root, '-c', 'protocol.file.allow=always', 'submodule', 'update', '-q', '--init', '--recursive');
  git(r.root, 'commit', '-q', '-m', 'add contracts');
  git(r.root, 'push', '-q', 'origin', 'main');
  return path.join(r.root, 'contracts');
};

/** A changed tracked file (x1.test.mjs) and a new untracked file (new.test.mjs). */
export const dirty = (r) => {
  writeFileSync(path.join(r.root, 'x1.test.mjs'), 'patched x1\n');
  writeFileSync(path.join(r.root, 'new.test.mjs'), 'new file\n');
};
