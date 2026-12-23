// The shared helpers of the worker tests (worker.test.mjs, warm-folders.test.mjs): made-up git repos with file origins,
// a fake coordinator on 127.0.0.1 and a worker with a temp home and short test hooks.
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makeWorker } from '../worker.mjs';
import { normalizeOrigin } from '../../../skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const WORKER = path.join(HERE, '..', 'worker.mjs');
export const TEMPLATE = path.join(HERE, '..', '..', '..', 'skills', 'bootstrap-project', 'templates', 'core', 'dot-claude', 'scripts');
export const TOKEN = 'sk-test-' + '0'.repeat(56);

// The fake suite: prints its shard, CHECK_SLOT_PART, CHECK_SLOT_NO_REMOTE and its folder, then one line with the warm
// folder facts (node_modules/marker, x/sub.txt, junk.txt, node_modules/keep.txt, GIT_CONFIG_COUNT); FAKE_WRITE writes
// junk.txt and node_modules/keep.txt; FAKE_BIG prints 2 MB; FAKE_TESTS prints spec-reporter lines (3 passed, 1 failed,
// the failing tests list and the totals) before FAKE_SLEEP waits; FAKE_LOG gets one line per start;
// FAKE_GATE_DIR (after the FAKE_TESTS lines): prints "gate: running" every 50 ms until <dir>/quiet or <dir>/end exists,
// then prints nothing until <dir>/end exists, then goes on (readProgress() ignores the plain line); each of the two
// waits ends after FAKE_GATE_MAX_MS (default 30000), so a test that fails before it writes a gate file does not hang;
// the exit code comes from the file exit-code of the commit.
export const FAKE_SUITE = `import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
if (process.env.FAKE_LOG) appendFileSync(process.env.FAKE_LOG, 'start ' + process.argv[2] + '\\n');
console.log('shard ' + process.argv[2] + '/' + process.argv[3] + ' part=' + (process.env.CHECK_SLOT_PART || '-') + ' noremote=' + (process.env.CHECK_SLOT_NO_REMOTE || '-') + ' cwd=' + process.cwd());
const has = (f) => (existsSync(f) ? 'yes' : 'no');
console.log('marker=' + has('node_modules/marker') + ' sub=' + (existsSync('x/sub.txt') ? readFileSync('x/sub.txt', 'utf8').trim() : '-')
  + ' junk=' + has('junk.txt') + ' keep=' + has('node_modules/keep.txt') + ' gcc=' + (process.env.GIT_CONFIG_COUNT ?? '-'));
if (process.env.FAKE_WRITE) { writeFileSync('junk.txt', 'junk\\n'); mkdirSync('node_modules', { recursive: true }); writeFileSync('node_modules/keep.txt', 'keep\\n'); }
if (process.env.FAKE_BIG) process.stdout.write('y'.repeat(2 * 1024 * 1024) + '\\n');
if (process.env.FAKE_TESTS) {
  for (let i = 1; i <= 3; i++) console.log('✔ fake test ' + i + ' (1ms)');
  console.log('✖ fake test 4 (1ms)');
  console.log('✖ failing tests:');
  console.log('✖ fake test 4');
  console.log('ℹ pass 3');
  console.log('ℹ fail 1');
  console.log('ℹ skipped 0');
}
if (process.env.FAKE_GATE_DIR) {
  const gate = (f) => existsSync(process.env.FAKE_GATE_DIR + '/' + f);
  const maxMs = Number(process.env.FAKE_GATE_MAX_MS || 30000);
  const wait = async (stop, each) => {
    const t0 = Date.now();
    while (!stop() && Date.now() - t0 < maxMs) { if (each) each(); await new Promise((r) => setTimeout(r, 50)); }
  };
  await wait(() => gate('quiet') || gate('end'), () => console.log('gate: running'));
  await wait(() => gate('end'));
}
if (process.env.FAKE_SLEEP) await new Promise((r) => setTimeout(r, Number(process.env.FAKE_SLEEP)));
process.exitCode = Number(readFileSync('exit-code', 'utf8'));
`;

// The fake install: appends "start HUSKY=<value> <args>" to FAKE_INSTALL_LOG, waits FAKE_INSTALL_SLEEP ms, exits with
// the code of the file install-exit of the commit (when it exists) or writes node_modules/marker, then appends "end".
// FAKE_INSTALL_ENV_LOG gets one line per start: "gcc=<GIT_CONFIG_COUNT> ci=<CI> nr=<CHECK_SLOT_NO_REMOTE> held=<CHECK_SLOT_HELD>".
export const FAKE_INSTALL = `import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const log = process.env.FAKE_INSTALL_LOG;
const v = (k) => process.env[k] ?? '-';
if (process.env.FAKE_INSTALL_ENV_LOG) appendFileSync(process.env.FAKE_INSTALL_ENV_LOG, 'gcc=' + v('GIT_CONFIG_COUNT') + ' ci=' + v('CI') + ' nr=' + v('CHECK_SLOT_NO_REMOTE') + ' held=' + v('CHECK_SLOT_HELD') + '\\n');
if (log) appendFileSync(log, 'start HUSKY=' + (process.env.HUSKY ?? '-') + ' ' + process.argv.slice(2).join(' ') + '\\n');
if (process.env.FAKE_INSTALL_SLEEP) await new Promise((r) => setTimeout(r, Number(process.env.FAKE_INSTALL_SLEEP)));
if (existsSync('install-exit')) process.exitCode = Number(readFileSync('install-exit', 'utf8'));
else { mkdirSync('node_modules', { recursive: true }); writeFileSync('node_modules/marker', 'ok\\n'); }
if (log) appendFileSync(log, 'end\\n');
`;

/** The bootstrap answers of a commit: the fake suite as the test command and, with `install`, an install command. */
export const answersOf = ({ install, shards = 0 } = {}) => ({
  stack: { ...(install ? { installCmd: install } : {}), commands: { test: 'node fake-suite.mjs <shard> <shards>' } },
  ...(shards ? { pipeline: { shards: { full: shards } } } : {}),
});

/** Gives the repo key of the worker for an origin path (the first 12 hex of the sha256 of the normalized origin). */
export const keyOf = (origin) => createHash('sha256').update(normalizeOrigin(origin)).digest('hex').slice(0, 12);

/**
 * Makes a test folder with a git environment whose global config is an empty file of the folder (a `gh auth
 * setup-git` line of the owner's ~/.gitconfig does not change a result). Gives `{ tmp, gitEnv, git, repo, worker,
 * job, cleanup }`.
 */
export function fixture(prefix = 'test-worker-') {
  const tmp = realpathSync(mkdtempSync(path.join(os.tmpdir(), prefix)));
  const globalCfg = path.join(tmp, 'gitconfig-global');
  writeFileSync(globalCfg, '');
  const gitEnv = { GIT_AUTHOR_NAME: 'Ana Example', GIT_AUTHOR_EMAIL: 'ana@example.test', GIT_COMMITTER_NAME: 'Ana Example',
    GIT_COMMITTER_EMAIL: 'ana@example.test', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: globalCfg, GIT_TERMINAL_PROMPT: '0' };
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, ...gitEnv } }).trim();

  /**
   * Makes the bare repo `<name>.git` and a seed clone with a `base` commit; gives `{ origin, norm (the normalized
   * origin), seed, commit, key }`. `commit(branch, opts)` writes the files of
   * a commit on top of `base` and pushes it; gives the sha. Options: `answers` (bootstrap.json; default the fake suite
   * in 3 shards), `files`, `wrapper` (copy check-slot-remote.mjs), `exitCode`, `gitlinks` (`{ <path>: <sha> }`).
   */
  const repo = (name = 'origin') => {
    const origin = path.join(tmp, `${name}.git`);
    const seed = path.join(tmp, `${name}-seed`);
    git(tmp, 'init', '-q', '--bare', origin);
    git(tmp, 'init', '-q', seed);
    git(seed, 'remote', 'add', 'origin', origin);
    writeFileSync(path.join(seed, 'README.md'), 'made-up repo\n');
    git(seed, 'add', '-A');
    git(seed, 'commit', '-q', '-m', 'base');
    git(seed, 'branch', 'base');
    const commit = (branch, { answers, files = {}, wrapper = true, exitCode = '0', gitlinks = {} } = {}) => {
      git(seed, 'checkout', '-q', '-f', '-B', branch, 'base');
      git(seed, 'clean', '-ffdq');
      mkdirSync(path.join(seed, '.claude', 'scripts'), { recursive: true });
      copyFileSync(path.join(TEMPLATE, 'check-slot.mjs'), path.join(seed, '.claude', 'scripts', 'check-slot.mjs'));
      if (wrapper) copyFileSync(path.join(TEMPLATE, 'check-slot-remote.mjs'), path.join(seed, '.claude', 'scripts', 'check-slot-remote.mjs'));
      writeFileSync(path.join(seed, '.claude', 'bootstrap.json'), JSON.stringify(answers ?? answersOf({ shards: 3 })));
      writeFileSync(path.join(seed, 'fake-suite.mjs'), FAKE_SUITE);
      writeFileSync(path.join(seed, 'exit-code'), exitCode);
      for (const [f, t] of Object.entries(files)) writeFileSync(path.join(seed, f), t);
      git(seed, 'add', '-A');
      for (const [p, sha] of Object.entries(gitlinks)) git(seed, 'update-index', '--add', '--cacheinfo', `160000,${sha},${p}`);
      git(seed, 'commit', '-q', '-m', branch);
      git(seed, 'push', '-q', '-f', 'origin', branch);
      return git(seed, 'rev-parse', 'HEAD');
    };
    return { origin, norm: normalizeOrigin(origin), seed, commit, key: keyOf(origin) };
  };

  /**
   * Makes a worker with a temp home (or `home`) and pool and short test hooks. `platform` is 'darwin' unless a test
   * sets it, so the job tests (jobs with no os) also run on a Linux computer. `rawEnv` goes into the worker env after
   * CHECK_SLOT_HELD and CI are removed (a test of a worker env that has them).
   */
  const worker = (c, { env = {}, rawEnv = {}, repos, platform = 'darwin', home, ...over } = {}) => {
    const h = home || mkdtempSync(path.join(tmp, 'home-'));
    const pool = mkdtempSync(path.join(tmp, 'pool-'));
    const jobEnv = { ...process.env, ...gitEnv, CHECK_SLOT_DIR: pool, CHECK_SLOT_BUDGET: '4', ...env };
    delete jobEnv.CHECK_SLOT_HELD;
    delete jobEnv.CI;
    Object.assign(jobEnv, rawEnv);
    const w = makeWorker({ url: c.url, token: TOKEN, repos, name: 'mini', home: h, env: jobEnv, log: () => {}, platform,
      beatMs: 100, doneRetryMs: 100, doneMaxMs: 3000, backoffMs: [50, 100], pollTimeoutMs: 5000, ...over });
    return { w, home: h, pool, env: jobEnv };
  };

  let n = 0;
  /** Gives a job of `origin` at `sha` with a new id. */
  const job = (origin, sha, over = {}) => ({ id: `100-${++n}-1`, origin: normalizeOrigin(origin), sha, suite: 'full', part: 1, parts: 1, args: [], ...over });

  return { tmp, gitEnv, git, repo, worker, job, cleanup: () => rmSync(tmp, { recursive: true, force: true }) };
}

/**
 * Starts a fake coordinator on 127.0.0.1 and a free port. `beat(n, body)` and `done(n, body)` give the status of the
 * n-th call (0 drops the answer); `done` may also give a promise of that status, so a test can hold a done answer. `next(n)` gives the job of the n-th poll, null (204 after 30 ms), 'redirect',
 * 'taken' (409 `{ error: 'name in use' }`) or 'hold' (no answer). `patch(n, query)` gives the answer of the n-th patch download: `{ code, bytes }` (no bytes: a
 * JSON body). `manifest(n, query)` gives the answer of the n-th list request of a snapshot job: `{ code, body }` (a JSON
 * body); `files(n, want)` gives the answer of the n-th files request: `{ code, bytes }` (no bytes: a JSON body). `calls.files`
 * holds the `want` list of each files request. Gives `{ url, calls, close }`.
 */
export async function coordinator({
  beat = () => 200, done = () => 200, next = () => null, patch = () => ({ code: 404 }), manifest = () => ({ code: 404 }), files = () => ({ code: 404 }),
} = {}) {
  const calls = { beat: [], done: [], next: [], other: [], auth: [], patch: [], manifest: [], files: [] };
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      calls.auth.push(req.headers.authorization);
      const u = new URL(req.url, 'http://x');
      let body = null;
      try { body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : null; } catch { body = null; }
      const answer = (code, obj) => { res.writeHead(code, obj ? { 'content-type': 'application/json' } : {}); res.end(obj ? JSON.stringify(obj) : ''); };
      if (u.pathname === '/worker/beat') { calls.beat.push(body); const c = beat(calls.beat.length, body); return c ? answer(c, {}) : req.socket.destroy(); }
      if (u.pathname === '/worker/done') {
        calls.done.push(body);
        return Promise.resolve(done(calls.done.length, body)).then((c) => (c ? answer(c, {}) : req.socket.destroy()));
      }
      if (u.pathname === '/worker/next') {
        calls.next.push(Object.fromEntries(u.searchParams));
        const job = next(calls.next.length);
        if (job === 'redirect') { res.writeHead(302, { location: 'http://127.0.0.1:9/x' }); return res.end(); }
        if (job === 'taken') return answer(409, { error: 'name in use' });
        // 'hold': the poll gets no answer (a poll that the coordinator does not end)
        if (job === 'hold') return undefined;
        return job ? answer(200, job) : setTimeout(() => answer(204), 30);
      }
      if (u.pathname === '/worker/patch') {
        calls.patch.push(Object.fromEntries(u.searchParams));
        const p = patch(calls.patch.length, Object.fromEntries(u.searchParams));
        if (!p.bytes) return answer(p.code, {});
        res.writeHead(p.code, { 'content-type': 'application/octet-stream', 'content-length': p.bytes.length });
        return res.end(p.bytes);
      }
      if (req.method === 'GET' && u.pathname === '/worker/manifest') {
        calls.manifest.push(Object.fromEntries(u.searchParams));
        const m = manifest(calls.manifest.length, Object.fromEntries(u.searchParams));
        return answer(m.code, m.body ?? {});
      }
      if (req.method === 'POST' && u.pathname === '/worker/files') {
        calls.files.push(body?.want);
        const f = files(calls.files.length, body?.want);
        if (!f.bytes) return answer(f.code, {});
        res.writeHead(f.code, { 'content-type': 'application/gzip', 'content-length': f.bytes.length });
        return res.end(f.bytes);
      }
      calls.other.push(u.pathname);
      return answer(404, {});
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}`, calls, close: () => new Promise((r) => { server.close(r); server.closeAllConnections(); }) };
}
