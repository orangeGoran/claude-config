import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  BACKOFF_MS, checkedLookup, cleanHome, main, makeWorker, POLL_TIMEOUT_MS, REFUSED, stamp, tailOf, takeLock, urlOk,
} from '../worker.mjs';
import { normalizeOrigin } from '../../../skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WORKER = path.join(HERE, '..', 'worker.mjs');
const TEMPLATE = path.join(HERE, '..', '..', '..', 'skills', 'bootstrap-project', 'templates', 'core', 'dot-claude', 'scripts');
const TOKEN = 'sk-test-' + '0'.repeat(56);
const GIT_ENV = { GIT_AUTHOR_NAME: 'Ana Example', GIT_AUTHOR_EMAIL: 'ana@example.test', GIT_COMMITTER_NAME: 'Ana Example',
  GIT_COMMITTER_EMAIL: 'ana@example.test', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' };

// The fake suite: prints its shard, CHECK_SLOT_PART, CHECK_SLOT_NO_REMOTE and its folder; FAKE_BIG prints 2 MB; FAKE_SLEEP waits;
// FAKE_LOG gets one line per start; the exit code comes from the file exit-code of the commit.
const FAKE_SUITE = `import { appendFileSync, readFileSync } from 'node:fs';
if (process.env.FAKE_LOG) appendFileSync(process.env.FAKE_LOG, 'start ' + process.argv[2] + '\\n');
console.log('shard ' + process.argv[2] + '/' + process.argv[3] + ' part=' + (process.env.CHECK_SLOT_PART || '-') + ' noremote=' + (process.env.CHECK_SLOT_NO_REMOTE || '-') + ' cwd=' + process.cwd());
if (process.env.FAKE_BIG) process.stdout.write('y'.repeat(2 * 1024 * 1024) + '\\n');
if (process.env.FAKE_SLEEP) await new Promise((r) => setTimeout(r, Number(process.env.FAKE_SLEEP)));
process.exitCode = Number(readFileSync('exit-code', 'utf8'));
`;

let tmp; let origin; let seed; const shas = {};
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, ...GIT_ENV } }).trim();

/** Writes the files of a commit and commits them on `branch`; gives the sha. */
function commit(branch, { answers, files = {}, wrapper = true, exitCode = '0' } = {}) {
  git(seed, 'checkout', '-q', '-B', branch, 'base');
  mkdirSync(path.join(seed, '.claude', 'scripts'), { recursive: true });
  copyFileSync(path.join(TEMPLATE, 'check-slot.mjs'), path.join(seed, '.claude', 'scripts', 'check-slot.mjs'));
  if (wrapper) copyFileSync(path.join(TEMPLATE, 'check-slot-remote.mjs'), path.join(seed, '.claude', 'scripts', 'check-slot-remote.mjs'));
  writeFileSync(path.join(seed, '.claude', 'bootstrap.json'), JSON.stringify(answers ?? {
    stack: { commands: { test: 'node fake-suite.mjs <shard> <shards>' } }, pipeline: { shards: { full: 3 } },
  }));
  writeFileSync(path.join(seed, 'fake-suite.mjs'), FAKE_SUITE);
  writeFileSync(path.join(seed, 'exit-code'), exitCode);
  for (const [f, t] of Object.entries(files)) writeFileSync(path.join(seed, f), t);
  git(seed, 'add', '-A');
  git(seed, 'commit', '-q', '-m', branch);
  git(seed, 'push', '-q', '-f', 'origin', branch);
  return git(seed, 'rev-parse', 'HEAD');
}

before(() => {
  tmp = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'test-worker-')));
  origin = path.join(tmp, 'origin.git');
  seed = path.join(tmp, 'seed');
  git(tmp, 'init', '-q', '--bare', origin);
  git(tmp, 'init', '-q', seed);
  git(seed, 'remote', 'add', 'origin', origin);
  writeFileSync(path.join(seed, 'README.md'), 'made-up repo\n');
  git(seed, 'add', '-A');
  git(seed, 'commit', '-q', '-m', 'base');
  git(seed, 'branch', 'base');
  shas.main = commit('main');
  shas.red = commit('red', { exitCode: '1' });
  shas.install = commit('install', { answers: { stack: { installCmd: 'npm ci', commands: { test: 'node fake-suite.mjs' } } } });
  shas.submodules = commit('submods', { files: { '.gitmodules': '[submodule "x"]\n\tpath = x\n\turl = ../x\n' } });
  shas.oldWrapper = commit('old-wrapper', { wrapper: false });
  shas.gone = commit('gone', { files: { 'gone.txt': 'gone\n' } });
});

after(() => rmSync(tmp, { recursive: true, force: true }));

/**
 * Starts a fake coordinator on 127.0.0.1 and a free port. `beat(n)` and `done(n, body)` give the status of the n-th call
 * (0 drops the answer). `next(n)` gives the job of the n-th poll, null (204 after 30 ms), 'redirect' or 'hold' (no
 * answer). Gives `{ url, calls, close }`.
 */
async function coordinator({ beat = () => 200, done = () => 200, next = () => null, patch = () => ({ code: 404 }) } = {}) {
  const calls = { beat: [], done: [], next: [], other: [], auth: [], patch: [] };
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
      if (u.pathname === '/worker/done') { calls.done.push(body); const c = done(calls.done.length, body); return c ? answer(c, {}) : req.socket.destroy(); }
      if (u.pathname === '/worker/next') {
        calls.next.push(Object.fromEntries(u.searchParams));
        const job = next(calls.next.length);
        if (job === 'redirect') { res.writeHead(302, { location: 'http://127.0.0.1:9/x' }); return res.end(); }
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
      calls.other.push(u.pathname);
      return answer(404, {});
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}`, calls, close: () => new Promise((r) => { server.close(r); server.closeAllConnections(); }) };
}

/**
 * Makes a worker with a temp home and pool and short test hooks. `platform` is 'darwin' unless a test sets it, so
 * the job tests (jobs with no os) also run on a Linux computer.
 */
function worker(c, { env = {}, repos = [normalizeOrigin(origin)], platform = 'darwin', ...over } = {}) {
  const home = mkdtempSync(path.join(tmp, 'home-'));
  const pool = mkdtempSync(path.join(tmp, 'pool-'));
  const jobEnv = { ...process.env, ...GIT_ENV, CHECK_SLOT_DIR: pool, CHECK_SLOT_BUDGET: '4', ...env };
  delete jobEnv.CHECK_SLOT_HELD;
  delete jobEnv.CI;
  const w = makeWorker({ url: c.url, token: TOKEN, repos, name: 'mini', home, env: jobEnv, log: () => {}, platform,
    beatMs: 100, doneRetryMs: 100, doneMaxMs: 3000, backoffMs: [50, 100], pollTimeoutMs: 5000, ...over });
  return { w, home, pool };
}

let n = 0;
const job = (sha, over = {}) => ({ id: `100-${++n}-1`, origin: normalizeOrigin(origin), sha, suite: 'full', part: 1, parts: 1, args: [], ...over });

test('a job of an allowed origin runs at its sha and posts done with the code, the real job folder and no done line', async () => {
  const c = await coordinator();
  try {
    const { w, home } = worker(c);
    const j = job(shas.main);
    await w.runJob(j);
    assert.equal(c.calls.done.length, 1);
    const d = c.calls.done[0];
    assert.equal(d.id, j.id);
    assert.equal(d.code, 0);
    assert.equal(d.root, realpathSync(path.join(home, 'jobs')) + '/' + j.id);
    assert.match(d.output, /shard 1\/3 part=- noremote=1 cwd=/, 'a worker job never spills again');
    assert.match(d.output, /shard 3\/3/);
    assert.doesNotMatch(d.output, /\[check-slot\] done: exit/);
    assert.ok(c.calls.beat.length >= 1, 'a beat at once');
    assert.equal(existsSync(path.join(home, 'jobs', j.id)), false, 'the job worktree is gone');
    const red = job(shas.red);
    await w.runJob(red);
    assert.equal(c.calls.done[1].code, 1);
    assert.equal(c.calls.auth.every((a) => a === 'Bearer ' + TOKEN), true);
  } finally { await c.close(); }
});

test('CHECK_SLOT_PART=2/3 runs only shard 2 of a 3-shard suite, and the test command does not get CHECK_SLOT_PART', async () => {
  const c = await coordinator();
  try {
    const { w } = worker(c);
    await w.runJob(job(shas.main, { part: 2, parts: 3 }));
    const out = c.calls.done[0].output;
    assert.match(out, /shard 2\/3 part=- /);
    assert.doesNotMatch(out, /shard 1\/3/);
  } finally { await c.close(); }
});

test('an origin not in --repo → refused, no clone', async () => {
  const c = await coordinator();
  try {
    const { w, home } = worker(c, { repos: ['https://github.com/example/other.git'] });
    await w.runJob(job(shas.main));
    assert.deepEqual(c.calls.done.map((d) => d.refused), [REFUSED.origin]);
    assert.equal(existsSync(path.join(home, 'repos')), false);
  } finally { await c.close(); }
});

test('an offer option that is not on the list → refused before the clone; a name pattern runs', async () => {
  const c = await coordinator();
  try {
    const { w, home } = worker(c);
    await w.runJob(job(shas.main, { args: ['--import=data:text/javascript,process.exit(7)'] }));
    await w.runJob(job(shas.main, { args: ['../outside.test.mjs'] }));
    assert.deepEqual(c.calls.done.map((d) => d.refused), [REFUSED.args, REFUSED.args]);
    assert.equal(existsSync(path.join(home, 'repos')), false, 'nothing was cloned');
    await w.runJob(job(shas.main, { args: ['--test-name-pattern=jobState'] }));
    assert.equal(c.calls.done[2].refused, undefined);
  } finally { await c.close(); }
});

test('on linux: a job with os darwin or with no os → needs macos before the clone; os any runs; on darwin os darwin runs', async () => {
  const c = await coordinator();
  try {
    const { w, home } = worker(c, { platform: 'linux' });
    await w.runJob(job(shas.main, { os: 'darwin' }));
    await w.runJob(job(shas.main));
    assert.deepEqual(c.calls.done.map((d) => d.refused), [REFUSED.os, REFUSED.os]);
    assert.equal(REFUSED.os, 'needs macos');
    assert.equal(existsSync(path.join(home, 'repos')), false, 'nothing was cloned');
    await w.runJob(job(shas.main, { os: 'any' }));
    assert.equal(c.calls.done[2].refused, undefined);
    assert.equal(c.calls.done[2].code, 0);
    const mac = worker(c, { platform: 'darwin' });
    await mac.w.runJob(job(shas.main, { os: 'darwin' }));
    assert.equal(c.calls.done[3].refused, undefined);
    assert.equal(c.calls.done[3].code, 0);
  } finally { await c.close(); }
});

test('a sha that origin lacks, and a sha of a deleted branch that the warm clone still has → commit not on origin', async () => {
  const c = await coordinator();
  try {
    const { w } = worker(c);
    await w.runJob(job('d'.repeat(40)));
    await w.runJob(job(shas.gone));
    assert.equal(c.calls.done[1].code, 0, 'the gone branch still exists here');
    git(seed, 'push', '-q', 'origin', '--delete', 'gone');
    await w.runJob(job(shas.gone));
    assert.deepEqual(c.calls.done.map((d) => d.refused), [REFUSED.commit, undefined, REFUSED.commit]);
  } finally {
    git(seed, 'push', '-q', 'origin', 'gone');
    await c.close();
  }
});

test('install command, submodules and an old wrapper are refused', async () => {
  const c = await coordinator();
  try {
    const { w } = worker(c);
    await w.runJob(job(shas.install));
    await w.runJob(job(shas.submodules));
    await w.runJob(job(shas.oldWrapper));
    assert.deepEqual(c.calls.done.map((d) => d.refused), [REFUSED.install, REFUSED.submodules, REFUSED.wrapper]);
  } finally { await c.close(); }
});

// --- patch jobs (a run with uncommitted changes) ---

/** Gives the patch (a Buffer) of the changes that `edit(dir)` makes on a fresh clone at `sha` (git diff-index, as the wrapper). */
function makePatch(sha, edit) {
  const dir = mkdtempSync(path.join(tmp, 'patch-'));
  try {
    git(tmp, 'clone', '-q', origin, dir);
    git(dir, 'checkout', '-q', '--detach', sha);
    edit(dir);
    git(dir, 'add', '-A');
    return execFileSync('git', ['diff-index', '--cached', '-p', '--binary', '--full-index', sha, '--'], { cwd: dir, env: { ...process.env, ...GIT_ENV } });
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
const sha256 = (b) => createHash('sha256').update(b).digest('hex');
/** A coordinator option that serves `bytes` (or `serve`, when given) for the patch download. */
const serving = (bytes, serve = bytes) => ({ patch: () => ({ code: 200, bytes: serve }) });
const patchJob = (bytes, over = {}) => job(shas.main, { patch: { sha256: sha256(bytes), bytes: bytes.length }, ...over });

test('a patch job runs the suite on the patched tree (a changed tracked file and a new file) and posts done; the poll sends caps=patch', async () => {
  const bytes = makePatch(shas.main, (d) => {
    writeFileSync(path.join(d, 'fake-suite.mjs'), "console.log('patched-value');\n" + FAKE_SUITE);
    writeFileSync(path.join(d, 'new.test.mjs'), 'export {};\n');
  });
  const c = await coordinator(serving(bytes));
  try {
    const { w, home } = worker(c);
    const j = patchJob(bytes);
    await w.runJob(j);
    assert.equal(c.calls.done.length, 1);
    assert.equal(c.calls.done[0].refused, undefined);
    assert.equal(c.calls.done[0].code, 0);
    assert.match(c.calls.done[0].output, /patched-value/);
    assert.deepEqual(c.calls.patch, [{ id: j.id, name: 'mini' }]);
    assert.equal(existsSync(path.join(home, 'jobs', `${j.id}.patch`)), false, 'the patch file is gone after done');
    // the poll
    const p = worker(c);
    const loop = p.w.loop();
    while (c.calls.next.length === 0) await new Promise((r) => setTimeout(r, 20));
    p.w.stop();
    await loop;
    assert.equal(c.calls.next[0].caps, 'patch');
  } finally { await c.close(); }
});

test('a patch whose bytes do not match the sha256, one that does not apply, and a longer answer → patch failed, no test starts', async () => {
  const good = makePatch(shas.main, (d) => writeFileSync(path.join(d, 'README.md'), 'changed\n'));
  // made on red (exit-code 1), so its old line is not in main (exit-code 0)
  const noApply = makePatch(shas.red, (d) => writeFileSync(path.join(d, 'exit-code'), '7'));
  // a valid patch of the same length that applies too: only the sha256 check can refuse it
  const other = makePatch(shas.main, (d) => writeFileSync(path.join(d, 'README.md'), 'CHANGED\n'));
  assert.equal(other.length, good.length);
  assert.notDeepEqual(other, good);
  const cases = [
    { bytes: good, serve: Buffer.concat([good.subarray(0, -1), Buffer.from('x')]) },
    { bytes: good, serve: other },
    { bytes: noApply, serve: noApply },
    { bytes: good, serve: Buffer.concat([good, Buffer.from('more')]) },
  ];
  for (const k of cases) {
    const c = await coordinator(serving(k.bytes, k.serve));
    try {
      const log = path.join(tmp, `log-patch-${n}`);
      const { w } = worker(c, { env: { FAKE_LOG: log } });
      await w.runJob(patchJob(k.bytes));
      assert.deepEqual(c.calls.done.map((d) => d.refused), [REFUSED.patch]);
      assert.equal(REFUSED.patch, 'patch failed');
      assert.equal(existsSync(log), false, 'the suite never started');
    } finally { await c.close(); }
  }
});

test('a patch file that cannot be written → patch failed (not a lost job), no test starts, the link is gone', async () => {
  const bytes = makePatch(shas.main, (d) => writeFileSync(path.join(d, 'README.md'), 'changed\n'));
  const c = await coordinator(serving(bytes));
  try {
    const log = path.join(tmp, 'log-patch-nowrite');
    const { w, home } = worker(c, { env: { FAKE_LOG: log } });
    const j = patchJob(bytes);
    // the patch file path is a link into a folder that does not exist: the write fails with ENOENT
    const file = path.join(home, 'jobs', `${j.id}.patch`);
    mkdirSync(path.dirname(file), { recursive: true });
    symlinkSync(path.join(tmp, 'no-such-folder', 'x.patch'), file);
    await w.runJob(j);
    assert.deepEqual(c.calls.done.map((d) => d.refused), [REFUSED.patch]);
    assert.equal(existsSync(log), false, 'the suite never started');
    assert.throws(() => lstatSync(file), /ENOENT/);
  } finally { await c.close(); }
});

test('a 410 on the download → no test starts, no done, the job folder and the patch file are gone', async () => {
  const bytes = makePatch(shas.main, (d) => writeFileSync(path.join(d, 'README.md'), 'changed\n'));
  const c = await coordinator({ patch: () => ({ code: 410 }) });
  try {
    const log = path.join(tmp, 'log-patch-410');
    const { w, home } = worker(c, { env: { FAKE_LOG: log } });
    const j = patchJob(bytes);
    await w.runJob(j);
    assert.equal(c.calls.done.length, 0);
    assert.equal(existsSync(log), false);
    assert.equal(existsSync(path.join(home, 'jobs', j.id)), false);
    assert.equal(existsSync(path.join(home, 'jobs', `${j.id}.patch`)), false);
  } finally { await c.close(); }
});

test('a 410 with a JSON body on the download of a 0-byte patch → the job is gone (no patch failed done)', async () => {
  const bytes = Buffer.alloc(0);
  const c = await coordinator({ patch: () => ({ code: 410 }) });
  try {
    const log = path.join(tmp, 'log-patch-410-empty');
    const { w } = worker(c, { env: { FAKE_LOG: log } });
    await w.runJob(job(shas.main, { patch: { sha256: sha256(bytes), bytes: 0 } }));
    assert.equal(c.calls.patch.length, 1);
    assert.equal(c.calls.done.length, 0, 'the body of the 410 is more than 0 bytes, and the job still counts as gone');
    assert.equal(existsSync(log), false);
  } finally { await c.close(); }
});

test('the checks read the patched tree: a patch that adds .gitmodules → submodules; one that sets installCmd → install command', async () => {
  const subs = makePatch(shas.main, (d) => writeFileSync(path.join(d, '.gitmodules'), '[submodule "x"]\n\tpath = x\n\turl = ../x\n'));
  const install = makePatch(shas.main, (d) => writeFileSync(path.join(d, '.claude', 'bootstrap.json'),
    JSON.stringify({ stack: { installCmd: 'npm ci', commands: { test: 'node fake-suite.mjs' } } })));
  for (const [bytes, want] of [[subs, REFUSED.submodules], [install, REFUSED.install]]) {
    const c = await coordinator(serving(bytes));
    try {
      const { w } = worker(c);
      await w.runJob(patchJob(bytes));
      assert.deepEqual(c.calls.done.map((d) => d.refused), [want]);
    } finally { await c.close(); }
  }
});

test('an empty patch (0 bytes) → no git apply, the suite runs at the base and done has its code', async () => {
  const bytes = Buffer.alloc(0);
  const c = await coordinator(serving(bytes));
  try {
    const { w, home } = worker(c);
    const j = job(shas.red, { patch: { sha256: sha256(bytes), bytes: 0 } });
    await w.runJob(j);
    assert.equal(c.calls.patch.length, 1);
    assert.equal(c.calls.done[0].refused, undefined);
    assert.equal(c.calls.done[0].code, 1);
    assert.equal(existsSync(path.join(home, 'jobs', `${j.id}.patch`)), false);
  } finally { await c.close(); }
});

test('a beat 404 or 410 at the start → no test starts, no done, the job folder is gone', async () => {
  for (const code of [404, 410]) {
    const c = await coordinator({ beat: () => code });
    try {
      const log = path.join(tmp, `log-${code}`);
      const { w, home } = worker(c, { env: { FAKE_LOG: log } });
      const j = job(shas.main);
      await w.runJob(j);
      assert.equal(c.calls.done.length, 0);
      assert.equal(existsSync(log), false, 'the suite never started');
      assert.equal(existsSync(path.join(home, 'jobs', j.id)), false);
    } finally { await c.close(); }
  }
});

test('a 410 beat while the job runs stops the child group and sends no done', async () => {
  const log = path.join(tmp, 'log-running');
  const c = await coordinator({ beat: () => (existsSync(log) ? 410 : 200) });
  try {
    const { w } = worker(c, { env: { FAKE_LOG: log, FAKE_SLEEP: '20000' } });
    const t0 = Date.now();
    await w.runJob(job(shas.main, { part: 1, parts: 3 }));
    assert.ok(Date.now() - t0 < 15000, 'the child was stopped');
    assert.ok(existsSync(log));
    assert.equal(c.calls.done.length, 0);
    assert.ok(c.calls.beat.length >= 2, 'beats arrive while the job runs');
  } finally { await c.close(); }
});

test('a lost answer to the first done → done again, then the job folder is removed', async () => {
  const c = await coordinator({ done: (i) => (i === 1 ? 0 : 200) });
  try {
    const { w, home } = worker(c);
    const j = job(shas.main);
    await w.runJob(j);
    assert.equal(c.calls.done.length, 2);
    assert.deepEqual(c.calls.done[0], c.calls.done[1]);
    assert.equal(existsSync(path.join(home, 'jobs', j.id)), false);
  } finally { await c.close(); }
});

test('a 410 or a 404 on done ends the done rule at once: one done, and the job folder is removed', async () => {
  for (const status of [410, 404]) {
    const c = await coordinator({ done: () => status });
    try {
      const lines = [];
      const { w, home } = worker(c, { log: (l) => lines.push(l) });
      const j = job(shas.main);
      await w.runJob(j);
      assert.equal(c.calls.done.length, 1, String(status));
      assert.match(lines.at(-1), new RegExp(` job ${j.id} lost \\(the coordinator answered ${status}\\)$`), lines.join('\n'));
      assert.equal(lines.some((l) => / done exit /.test(l)), false, 'a done that did not count logs no done line');
      assert.equal(existsSync(path.join(home, 'jobs', j.id)), false, String(status));
    } finally { await c.close(); }
  }
});

test('a done that the coordinator never accepts logs its line with not sent (status or no answer)', async () => {
  for (const [answer, why] of [[500, '500'], [0, 'no answer']]) {
    const c = await coordinator({ done: () => answer });
    try {
      const lines = [];
      const { w } = worker(c, { repos: ['https://github.com/example/other.git'], doneMaxMs: 250, log: (l) => lines.push(l) });
      const j = job(shas.main);
      await w.runJob(j);
      assert.ok(c.calls.done.length >= 2, 'the done rule tried again');
      assert.match(lines.at(-1), new RegExp(` job ${j.id} refused \\(${REFUSED.origin}\\); not sent \\(${why}\\)$`), lines.join('\n'));
    } finally { await c.close(); }
  }
});

test('a beat and a done that both get 410 log the lost line once, and no stopped line', async () => {
  const c = await coordinator({ beat: () => 410, done: () => 410 });
  try {
    const lines = [];
    const { w } = worker(c, { repos: ['https://github.com/example/other.git'], log: (l) => lines.push(l) });
    const j = job(shas.main);
    await w.runJob(j);
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(c.calls.beat.length >= 1 && c.calls.done.length, 1, 'the beat and the done were both sent');
    assert.equal(lines.filter((l) => / lost \(the coordinator answered 410\)$/.test(l)).length, 1, lines.join('\n'));
    assert.equal(lines.some((l) => / stopped$/.test(l)), false);
  } finally { await c.close(); }
});

test('a 413 on done → one more done with at most 1 MB of output', async () => {
  const c = await coordinator({ done: (i) => (i === 1 ? 413 : 200) });
  try {
    const { w } = worker(c, { env: { FAKE_BIG: '1' } });
    await w.runJob(job(shas.main, { part: 1, parts: 3 }));
    assert.equal(c.calls.done.length, 2);
    assert.ok(Buffer.byteLength(c.calls.done[0].output) > 1024 * 1024);
    assert.ok(Buffer.byteLength(c.calls.done[1].output) <= 1024 * 1024);
    assert.ok(c.calls.done[1].cut > 0);
  } finally { await c.close(); }
});

test('two jobs of one origin at the same time both run (one clone, serial git work)', async () => {
  const c = await coordinator();
  try {
    const { w, home } = worker(c);
    await Promise.all([w.runJob(job(shas.main, { part: 1, parts: 3 })), w.runJob(job(shas.red, { part: 2, parts: 3 }))]);
    assert.deepEqual(c.calls.done.map((d) => d.code).sort(), [0, 1]);
    assert.equal(readdirSync(path.join(home, 'repos')).length, 1);
  } finally { await c.close(); }
});

test('the poll sends the budget of budget.json, and a changed budget.json at the next poll; a job from next runs', async () => {
  let pool;
  let w;
  const c = await coordinator({
    next: (i) => {
      if (i === 1) writeFileSync(path.join(pool, 'budget.json'), JSON.stringify({ cores: 2 }));
      if (i === 2) return job(shas.main, { part: 3, parts: 3 });
      // stop only after the job sent its done: stop() also stops running jobs
      if (i >= 3 && c.calls.done.length) setTimeout(() => w.stop(), 0);
      return null;
    },
  });
  try {
    const made = worker(c);
    w = made.w;
    pool = made.pool;
    writeFileSync(path.join(pool, 'budget.json'), JSON.stringify({ cores: 1 }));
    await w.loop();
    assert.equal(c.calls.next[0].budget, '1');
    assert.equal(c.calls.next[1].budget, '2');
    assert.equal(c.calls.next[0].name, 'mini');
    assert.equal(c.calls.next[0].os, process.platform);
    for (let i = 0; i < 100 && !c.calls.done.length; i++) await new Promise((r) => setTimeout(r, 100));
    assert.match(c.calls.done[0]?.output || '', /shard 3\/3/);
  } finally { await c.close(); }
});

test('a coordinator that answers with a redirect → the request fails and the target gets no request', async () => {
  const target = await coordinator();
  const c = await coordinator({ next: () => 'redirect' });
  try {
    const { w } = worker(c);
    await assert.rejects(w.request('GET', '/worker/next?name=mini&budget=1'), /redirect/);
    assert.equal(target.calls.next.length + target.calls.other.length, 0);
  } finally { await c.close(); await target.close(); }
});

test('a lookup that answers 192.168.1.10 at request time → the request fails and the fake gets no token', async () => {
  const c = await coordinator();
  try {
    const port = new URL(c.url).port;
    const resolve = (host, opts, cb) => cb(null, [{ address: '192.168.1.10', family: 4 }]);
    const { w } = worker({ url: `http://coordinator.test:${port}` }, { resolve });
    await assert.rejects(w.request('GET', '/worker/next?name=mini&budget=1'), /not a Tailscale or loopback/);
    assert.equal(c.calls.auth.length, 0);
  } finally { await c.close(); }
});

test('checkedLookup: a list with options.all, else one address; one non-Tailscale answer fails', async () => {
  const good = (h, o, cb) => cb(null, [{ address: '100.64.0.10', family: 4 }, { address: 'fd7a:115c:a1e0::10', family: 6 }]);
  const mixed = (h, o, cb) => cb(null, [{ address: '100.64.0.10', family: 4 }, { address: '192.168.1.10', family: 4 }]);
  const all = await new Promise((r) => checkedLookup(good)('mini', { all: true }, (e, l) => r([e, l])));
  assert.equal(all[0], null);
  assert.equal(all[1].length, 2);
  const one = await new Promise((r) => checkedLookup(good)('mini', {}, (e, a, f) => r([e, a, f])));
  assert.deepEqual(one, [null, '100.64.0.10', 4]);
  const bad = await new Promise((r) => checkedLookup(mixed)('mini', { all: true }, (e) => r(e)));
  assert.equal(bad.code, 'EADDRNOTALLOWED');
  assert.equal(await urlOk('http://192.168.1.10:4897', dnsFake('192.168.1.10')), false);
  assert.equal(await urlOk('http://mini:4897', dnsFake('100.64.0.10')), true);
  assert.equal(await urlOk('https://example.test'), true);
  assert.equal(await urlOk('ftp://example.test'), false);
});

/** A fake dns.lookup that always answers `addr`. */
function dnsFake(addr) { return (h, o, cb) => cb(null, [{ address: addr, family: addr.includes(':') ? 6 : 4 }]); }

test('--url http://192.168.1.10:4897 → exit 2 before the token file is read', async () => {
  const lines = [];
  const code = await main(['--url', 'http://192.168.1.10:4897', '--token-file', path.join(tmp, 'missing-token'), '--repo', origin,
    '--home', path.join(tmp, 'home-url')], process.env, { log: (l) => lines.push(l) });
  assert.equal(code, 2);
  assert.match(lines[0], /--url must be https/);
  assert.equal(existsSync(path.join(tmp, 'home-url')), false, 'no lock was taken');
});

test('a second worker with the same --home → exit 2, and the first worker job folder stays', async () => {
  const home = mkdtempSync(path.join(tmp, 'home-busy-'));
  mkdirSync(path.join(home, 'jobs', '1-1-1'), { recursive: true });
  // a live lock: this test process
  assert.equal(takeLock(home), true);
  try {
    const lines = [];
    const code = await main(['--url', 'http://127.0.0.1:9', '--token-file', path.join(tmp, 'missing-token'), '--repo', origin, '--home', home],
      process.env, { log: (l) => lines.push(l) });
    assert.equal(code, 2);
    assert.match(lines[0], /another worker uses/);
    assert.equal(existsSync(path.join(home, 'jobs', '1-1-1')), true);
  } finally { rmSync(path.join(home, 'worker.lock'), { force: true }); }
});

test('a lock of a dead pid is replaced; a left job folder is deleted at start', async () => {
  const home = mkdtempSync(path.join(tmp, 'home-stale-'));
  const dead = spawnSync(process.execPath, ['-e', '']).pid;
  writeFileSync(path.join(home, 'worker.lock'), JSON.stringify({ pid: dead, start: null }));
  assert.equal(takeLock(home), true);
  assert.equal(JSON.parse(readFileSync(path.join(home, 'worker.lock'), 'utf8')).pid, process.pid);
  assert.ok(existsSync(path.join(home, `worker.lock.old-${dead}`)));
  mkdirSync(path.join(home, 'jobs', '9-9-9'), { recursive: true });
  await cleanHome(home);
  assert.equal(existsSync(path.join(home, 'jobs')), false);
});

test('two workers that start on one stale lock → exactly one takes it', async () => {
  const home = mkdtempSync(path.join(tmp, 'home-race-'));
  const dead = spawnSync(process.execPath, ['-e', '']).pid;
  writeFileSync(path.join(home, 'worker.lock'), JSON.stringify({ pid: dead, start: null }));
  const script = `const { takeLock } = await import(${JSON.stringify(WORKER)});
console.log(takeLock(${JSON.stringify(home)}) ? 'took' : 'busy');
await new Promise((r) => setTimeout(r, 1500));`;
  const run = () => new Promise((resolve) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', script], { stdio: ['ignore', 'pipe', 'inherit'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.on('exit', () => resolve(out.trim()));
  });
  const results = await Promise.all([run(), run()]);
  assert.deepEqual(results.sort(), ['busy', 'took']);
});

test('the command: --budget 6 writes {"cores": 6} into the pool budget.json; SIGTERM ends it and drops the lock', async () => {
  const c = await coordinator();
  const home = mkdtempSync(path.join(tmp, 'home-cli-'));
  const pool = mkdtempSync(path.join(tmp, 'pool-cli-'));
  const tokenFile = path.join(tmp, 'token-cli');
  writeFileSync(tokenFile, TOKEN + '\n');
  const env = { ...process.env, CHECK_SLOT_DIR: pool };
  delete env.CHECK_SLOT_HELD;
  const child = spawn(process.execPath, [WORKER, '--url', c.url, '--token-file', tokenFile, '--repo', origin, '--home', home, '--budget', '6', '--name', 'mini'],
    { env, stdio: 'ignore' });
  try {
    for (let i = 0; i < 100 && !c.calls.next.length; i++) await new Promise((r) => setTimeout(r, 100));
    assert.deepEqual(JSON.parse(readFileSync(path.join(pool, 'budget.json'), 'utf8')), { cores: 6 });
    assert.ok(c.calls.next.length >= 1);
    const ended = new Promise((r) => child.on('exit', r));
    process.kill(child.pid, 'SIGTERM');
    await ended;
    assert.equal(existsSync(path.join(home, 'worker.lock')), false);
  } finally {
    if (child.exitCode === null) process.kill(child.pid, 'SIGKILL');
    await c.close();
  }
});

test('the command: a second SIGTERM during a git call that hangs exits at once with 143 and drops the lock', async () => {
  const home = mkdtempSync(path.join(tmp, 'home-hang-'));
  mkdirSync(path.join(home, 'repos', 'abc'), { recursive: true });
  const bin = mkdtempSync(path.join(tmp, 'bin-hang-'));
  const mark = path.join(bin, 'git.pid');
  // a git that writes its pid and then hangs: the start cleanup (git worktree prune) waits on it
  writeFileSync(path.join(bin, 'git'), `#!/bin/sh\necho $$ > "${mark}"\nexec sleep 30\n`, { mode: 0o755 });
  const tokenFile = path.join(tmp, 'token-hang');
  writeFileSync(tokenFile, TOKEN + '\n');
  const env = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` };
  delete env.CHECK_SLOT_HELD;
  const child = spawn(process.execPath, [WORKER, '--url', 'http://127.0.0.1:9', '--token-file', tokenFile, '--repo', origin, '--home', home],
    { env, stdio: 'ignore' });
  const ended = new Promise((r) => child.on('exit', (code) => r(code)));
  try {
    for (let i = 0; i < 100 && !existsSync(mark); i++) await new Promise((r) => setTimeout(r, 100));
    assert.ok(existsSync(mark), 'the worker calls git');
    process.kill(child.pid, 'SIGTERM');
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(child.exitCode, null, 'the first signal waits for the git call');
    process.kill(child.pid, 'SIGTERM');
    assert.equal(await ended, 143);
    assert.equal(existsSync(path.join(home, 'worker.lock')), false);
  } finally {
    if (child.exitCode === null) process.kill(child.pid, 'SIGKILL');
    try { process.kill(Number(readFileSync(mark, 'utf8').trim()), 'SIGKILL'); } catch { /* gone */ }
  }
});

test('the command: one SIGTERM during the start cleanup → exit 0, no poll, and the lock is gone', async () => {
  const c = await coordinator();
  const home = mkdtempSync(path.join(tmp, 'home-start-'));
  mkdirSync(path.join(home, 'repos', 'abc'), { recursive: true });
  const bin = mkdtempSync(path.join(tmp, 'bin-start-'));
  const mark = path.join(bin, 'git.pid');
  // a git that writes its pid and ends after 1 s: the start cleanup (git worktree prune) waits on it
  writeFileSync(path.join(bin, 'git'), `#!/bin/sh\necho $$ > "${mark}"\nsleep 1\n`, { mode: 0o755 });
  const tokenFile = path.join(tmp, 'token-start');
  writeFileSync(tokenFile, TOKEN + '\n');
  const env = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` };
  delete env.CHECK_SLOT_HELD;
  const child = spawn(process.execPath, [WORKER, '--url', c.url, '--token-file', tokenFile, '--repo', origin, '--home', home],
    { env, stdio: 'ignore' });
  const ended = new Promise((r) => child.on('exit', (code) => r(code)));
  try {
    for (let i = 0; i < 100 && !existsSync(mark); i++) await new Promise((r) => setTimeout(r, 50));
    assert.ok(existsSync(mark), 'the worker calls git');
    process.kill(child.pid, 'SIGTERM');
    assert.equal(await ended, 0);
    assert.equal(c.calls.next.length, 0, 'a stop during the start asks for no work');
    assert.equal(existsSync(path.join(home, 'worker.lock')), false);
  } finally {
    if (child.exitCode === null) process.kill(child.pid, 'SIGKILL');
    await c.close();
  }
});

test('tailOf(): reads only the last bytes of a big output file, at a character start, and counts the bytes before', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'tw-tail-'));
  try {
    const file = path.join(dir, 'out');
    writeFileSync(file, 'a'.repeat(100) + 'é' + 'z'.repeat(10));
    const t = tailOf(file, 11);
    assert.equal(t.text, 'z'.repeat(10), 'the cut inside é moves to the next character start');
    assert.equal(t.cut, 102);
    const small = tailOf(file, 1000);
    assert.equal(small.cut, 0);
    assert.equal(small.text.length, 111);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// --- the job lines (#316) ---

const STAMP = String.raw`\d{4}-\d\d-\d\d \d\d:\d\d:\d\d`;

test('a job of an allowed origin logs got job and done exit; a refused origin logs refused', async () => {
  const c = await coordinator();
  try {
    const lines = [];
    const { w } = worker(c, { log: (l) => lines.push(l) });
    const j = job(shas.main);
    await w.runJob(j);
    assert.equal(lines.length, 2, lines.join('\n'));
    assert.match(lines[0], new RegExp(`^test worker mini: ${STAMP} job ${j.id} got job origin ${shas.main.slice(0, 7)} full$`));
    assert.match(lines[1], new RegExp(`^test worker mini: ${STAMP} job ${j.id} done exit 0 in \\d+ s$`));

    const part = job(shas.main, { part: 2, parts: 3 });
    await w.runJob(part);
    assert.match(lines[2], new RegExp(`job ${part.id} got job origin ${shas.main.slice(0, 7)} full part 2/3$`));

    const other = worker(c, { repos: ['https://github.com/example/other.git'], log: (l) => lines.push(l) });
    const r = job(shas.main);
    await other.w.runJob(r);
    assert.match(lines.at(-1), new RegExp(`^test worker mini: ${STAMP} job ${r.id} refused \\(origin not allowed\\)$`));
  } finally { await c.close(); }
});

test('a 410 or a 404 beat while the job runs logs only the lost line; stop() of a running job logs stopped', async () => {
  for (const status of [410, 404]) {
    const log = path.join(tmp, `log-lost-line-${status}`);
    const c = await coordinator({ beat: () => (existsSync(log) ? status : 200) });
    try {
      const lines = [];
      const { w } = worker(c, { env: { FAKE_LOG: log, FAKE_SLEEP: '20000' }, log: (l) => lines.push(l) });
      await w.runJob(job(shas.main, { part: 1, parts: 3 }));
      assert.equal(lines.filter((l) => l.endsWith(` lost (the coordinator answered ${status})`)).length, 1, lines.join('\n'));
      assert.equal(lines.some((l) => / stopped$/.test(l)), false);
    } finally { await c.close(); }
  }

  const startLog = path.join(tmp, 'log-stopped-line');
  const c2 = await coordinator();
  try {
    const lines = [];
    const { w } = worker(c2, { env: { FAKE_LOG: startLog, FAKE_SLEEP: '20000' }, log: (l) => lines.push(l) });
    const run = w.runJob(job(shas.main, { part: 1, parts: 3 }));
    for (let i = 0; i < 200 && !existsSync(startLog); i++) await new Promise((r) => setTimeout(r, 50));
    w.stop();
    await run;
    assert.match(lines.at(-1), new RegExp(`^test worker mini: ${STAMP} job \\S+ stopped$`));
    assert.equal(lines.some((l) => / lost /.test(l)), false);
  } finally { await c2.close(); }
});

test('the same job id from two polls while the first runs → one run, one done, one again line', async () => {
  const log = path.join(tmp, 'log-twice');
  let w;
  const twice = job(shas.main, { part: 1, parts: 3 });
  const c = await coordinator({
    next: (i) => {
      if (i <= 2) return twice;
      if (c.calls.done.length) setTimeout(() => w.stop(), 0);
      return null;
    },
  });
  try {
    const lines = [];
    const made = worker(c, { env: { FAKE_LOG: log, FAKE_SLEEP: '500' }, log: (l) => lines.push(l) });
    w = made.w;
    await w.loop();
    assert.equal(readFileSync(log, 'utf8').split('\n').filter(Boolean).length, 1, 'one run');
    assert.equal(c.calls.done.length, 1);
    assert.equal(lines.filter((l) => l.endsWith(`job ${twice.id} again; already running`)).length, 1, lines.join('\n'));
  } finally { await c.close(); }
});

test('the poll timeout and the back-off defaults: 55000 and 5000', () => {
  assert.equal(POLL_TIMEOUT_MS, 55000);
  assert.equal(BACKOFF_MS[0], 5000);
  assert.match(stamp(new Date(2026, 11, 15, 9, 5, 7)), /^2026-12-15 09:05:07$/);
});

test('makeWorker with no pollTimeoutMs sends its poll with the request timeout POLL_TIMEOUT_MS (55 s)', async (t) => {
  let w;
  const c = await coordinator({ next: () => { setTimeout(() => w.stop(), 0); return null; } });
  try {
    const spy = t.mock.method(http, 'request');
    w = worker(c, { pollTimeoutMs: undefined }).w;
    await w.loop();
    const polls = spy.mock.calls.map((x) => x.arguments[0]).filter((o) => String(o?.path).startsWith('/worker/next'));
    assert.ok(polls.length >= 1, 'the worker polled');
    assert.deepEqual([...new Set(polls.map((o) => o.timeout))], [55000]);
  } finally { await c.close(); }
});

test('a poll that the coordinator never answers ends after pollTimeoutMs, and the worker asks again', async () => {
  let w;
  const c = await coordinator({
    next: (i) => {
      if (i === 1) return 'hold';
      setTimeout(() => w.stop(), 0);
      return null;
    },
  });
  try {
    w = worker(c, { pollTimeoutMs: 300 }).w;
    const t0 = Date.now();
    await w.loop();
    assert.ok(c.calls.next.length >= 2, 'the next poll arrived');
    assert.ok(Date.now() - t0 < 5000);
  } finally { await c.close(); }
});

test('normalizeOrigin(): SSH, trailing slash, a login → null', () => {
  assert.equal(normalizeOrigin('git@github.com:example/claude-config.git'), 'https://github.com/example/claude-config.git');
  assert.equal(normalizeOrigin('https://GitHub.com/example/claude-config/'), 'https://github.com/example/claude-config');
  assert.equal(normalizeOrigin('https://ana:sk-test-0000@github.com/example/claude-config.git'), null);
});
