// test-worker: macos-only
// The snapshot jobs of the test worker, end to end: the real worker process against a fake coordinator, and once against
// the real worker port, job book and snapshot module of the dashboard.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, writeFileSync } from 'node:fs';
import { packRecords } from '../snapshot-format.mjs';
import { makeBook } from '../../dashboard/features/test-workers/book.mjs';
import { makeSnaps } from '../../dashboard/features/test-workers/snapshot.mjs';
import { startWorkerPort } from '../../dashboard/features/test-workers/worker-port.mjs';
import { answersOf, coordinator, FAKE_INSTALL, FAKE_SUITE, fixture, keyOf, TEMPLATE, TOKEN, WORKER } from './worker-helpers.mjs';

const fx = fixture('test-worker-snap-');
const { tmp, git } = fx;
after(() => fx.cleanup());

// the origin of the jobs does not exist: a clone or a fetch would fail
const ORIGIN = path.join(tmp, 'gone', 'acme-web.git');
const KEY = keyOf(ORIGIN);
const SHA = 'a'.repeat(40);
const T = { timeout: 60000 };

const sha256 = (b) => createHash('sha256').update(b).digest('hex');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** Waits up to `ms` for `fn()` to be true; fails with `what` after it. */
async function until(fn, what, ms = 30000) {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await wait(25)) if (fn()) return;
  assert.fail(`no ${what} after ${ms} ms`);
}

/**
 * Makes the snapshot of a run: the wrapper scripts, the answers, the fake suite and the extra `files` (path → text, or
 * `{ link }` for a symlink; null removes a path). Gives `{ list, bytes }`: the list answer and a Map of SHA-256 → bytes.
 */
function snapOf(files = {}, { subs = '', answers = answersOf() } = {}) {
  const all = {
    '.claude/scripts/check-slot.mjs': readFileSync(path.join(TEMPLATE, 'check-slot.mjs'), 'utf8'),
    '.claude/scripts/check-slot-remote.mjs': readFileSync(path.join(TEMPLATE, 'check-slot-remote.mjs'), 'utf8'),
    '.claude/bootstrap.json': JSON.stringify(answers), '.gitignore': 'node_modules/\n',
    'fake-suite.mjs': FAKE_SUITE, 'exit-code': '0', 'a.txt': 'one\n', 'link-to-a': { link: 'a.txt' }, ...files,
  };
  const bytes = new Map();
  const entries = Object.entries(all).filter(([, v]) => v !== null).map(([p, v]) => {
    // not `v.link`: each string has a built-in link() method
    const isLink = typeof v !== 'string';
    const b = Buffer.from(isLink ? v.link : v);
    bytes.set(sha256(b), b);
    return [p, isLink ? '120000' : '100644', b.length, sha256(b)];
  }).sort((x, y) => (x[0] < y[0] ? -1 : 1));
  return { list: { bytes: entries.reduce((s, e) => s + e[2], 0), subs, files: entries }, bytes };
}

/** The files answer with the records of `want` from the snapshot `s`. */
const recordsOf = (s, want) => ({ code: 200, bytes: gzipSync(packRecords(want.map((h) => ({ sha256: h, bytes: s.bytes.get(h) })))) });

/**
 * Starts the real worker command against `url`. Every git call goes through a script that writes its arguments to a log.
 * Gives `{ home, folder(n), text(), gitCalls(), idle(), stop() }`: `idle()` waits until no snapshot folder is busy.
 */
function startWorker(url, { env = {}, home = mkdtempSync(path.join(tmp, 'home-')) } = {}) {
  const bin = mkdtempSync(path.join(tmp, 'bin-'));
  const gitLog = path.join(bin, 'git.log');
  const realGit = execFileSync('/bin/sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  writeFileSync(path.join(bin, 'git'), `#!/bin/sh\nprintf '%s\\n' "$*" >> "${gitLog}"\nexec "${realGit}" "$@"\n`, { mode: 0o755 });
  const tokenFile = path.join(bin, 'token');
  writeFileSync(tokenFile, TOKEN + '\n');
  const childEnv = { ...process.env, ...fx.gitEnv, CHECK_SLOT_DIR: mkdtempSync(path.join(tmp, 'pool-')), CHECK_SLOT_BUDGET: '4',
    PATH: `${bin}${path.delimiter}${process.env.PATH}`, ...env };
  delete childEnv.CHECK_SLOT_HELD;
  delete childEnv.CI;
  const child = spawn(process.execPath, [WORKER, '--url', url, '--token-file', tokenFile, '--home', home, '--name', 'mini',
    '--bench', 'off', '--page', 'off'], { env: childEnv, stdio: ['ignore', 'ignore', 'pipe'] });
  let text = '';
  child.stderr.on('data', (d) => { text += d; });
  const ended = new Promise((r) => child.on('exit', r));
  const busy = () => {
    const root = path.join(home, 'snaps');
    return existsSync(root) && readdirSync(root).some((k) => readdirSync(path.join(root, k)).some((f) => f.endsWith('.busy')));
  };
  return {
    home, folder: (n) => path.join(home, 'snaps', KEY, String(n)), text: () => text,
    gitCalls: () => (existsSync(gitLog) ? readFileSync(gitLog, 'utf8').split('\n').filter(Boolean) : []),
    idle: () => until(() => !busy(), 'idle folder'),
    stop: async () => { if (child.exitCode === null && child.signalCode === null) process.kill(child.pid, 'SIGTERM'); await ended; },
  };
}

/**
 * Runs `fn({ c, w, run })` with a fake coordinator and the real worker. `run(snap, { manifest, files })` hands one
 * snapshot job, waits for its done and gives the done body; the two options replace the answers of the coordinator.
 */
async function withWorker(opts, fn) {
  const queue = [];
  let answers = {};
  const c = await coordinator({
    next: () => queue.shift() ?? null, manifest: (...a) => answers.manifest(...a), files: (...a) => answers.files(...a),
  });
  const w = startWorker(c.url, opts);
  const hand = (snap, over = {}) => {
    answers = { manifest: () => ({ code: 200, body: snap.list }), files: (n, want) => recordsOf(snap, want), ...over };
    queue.push(fx.job(ORIGIN, SHA, { snapshot: true }));
  };
  const run = async (snap, over) => {
    const before = c.calls.done.length;
    hand(snap, over);
    await until(() => c.calls.done.length > before, `done; worker output:\n${w.text()}`);
    // the worker gives the folder back after the done answer
    await w.idle();
    return c.calls.done.at(-1);
  };
  try { await fn({ c, w, run, hand }); } finally { await w.stop(); await c.close(); }
}

/** The folder numbers of the job repo. */
const numbers = (w) => readdirSync(path.join(w.home, 'snaps', KEY)).filter((f) => /^\d+$/.test(f)).sort();

test('a snapshot job runs in its own folder with a local git repo; the next job asks only for the changed file', T, async () => {
  await withWorker({ env: { FAKE_WRITE: '1' } }, async ({ c, w, run }) => {
    const one = snapOf();
    const d1 = await run(one);
    assert.equal(d1.code, 0, JSON.stringify(d1));
    assert.match(w.text(), / got job \S+ [0-9a-f]{7} full \(snapshot\)$/m);
    assert.equal(c.calls.next[0].caps, 'patch,snapshot,update');
    assert.equal(c.calls.manifest[0].name, 'mini');
    assert.equal(c.calls.files.length, 1);
    assert.deepEqual([...c.calls.files[0]].sort(), [...one.bytes.keys()].sort());
    assert.ok(d1.output.includes(`cwd=${w.folder(1)}`), d1.output);
    assert.match(d1.output, /junk=no keep=no/);
    assert.equal(readlinkSync(path.join(w.folder(1), 'link-to-a')), 'a.txt');
    assert.equal(git(w.folder(1), 'rev-list', '--count', 'HEAD'), '1');
    assert.equal(git(w.folder(1), 'remote'), '');
    assert.equal(existsSync(path.join(w.folder(1), 'junk.txt')), true, 'the tests of job 1 wrote a file');

    const two = snapOf({ 'a.txt': 'two\n' });
    const d2 = await run(two);
    assert.equal(d2.code, 0, JSON.stringify(d2));
    assert.deepEqual(c.calls.files.slice(1), [[sha256('two\n')]]);
    assert.ok(d2.output.includes(`cwd=${w.folder(1)}`), d2.output);
    assert.match(d2.output, /junk=no keep=yes/, 'the file of job 1 is gone, the ignored output stays');
    assert.equal(readFileSync(path.join(w.folder(1), 'a.txt'), 'utf8'), 'two\n');
    assert.equal(git(w.folder(1), 'rev-list', '--count', 'HEAD'), '1');
    assert.deepEqual(numbers(w), ['1']);

    assert.ok(w.gitCalls().some((l) => l.includes('commit')), 'the git log works');
    assert.deepEqual(w.gitCalls().filter((l) => l.includes('gone') || /\b(clone|fetch|submodule|remote)\b/.test(l)), []);
    assert.equal(existsSync(path.join(w.home, 'repos', KEY)), false);
    assert.deepEqual(readdirSync(path.join(w.home, 'jobs')), [], 'the stage folder is gone');
  });
});

test('413 → snapshot too big; 409 → snapshot changed and the folder is kept for the next job', T, async () => {
  await withWorker({}, async ({ c, w, run }) => {
    const s = snapOf();
    assert.equal((await run(s, { manifest: () => ({ code: 413, body: { state: 'too big' } }) })).refused, 'snapshot too big');
    assert.equal(c.calls.files.length, 0);
    assert.equal((await run(s)).code, 0);
    assert.equal((await run(snapOf({ 'a.txt': 'two\n' }), { files: () => ({ code: 409 }) })).refused, 'snapshot changed');
    assert.equal(readFileSync(path.join(w.folder(1), 'a.txt'), 'utf8'), 'one\n', 'the folder did not change');
    const d = await run(s);
    assert.equal(d.code, 0);
    assert.ok(d.output.includes(`cwd=${w.folder(1)}`), d.output);
    assert.equal(c.calls.files.length, 2, 'the last job has every file');
  });
});

test('a record with other bytes, and a list entry outside the folder → snapshot failed', T, async () => {
  await withWorker({}, async ({ c, w, run }) => {
    const s = snapOf();
    const bad = { files: (n, want) => ({ code: 200, bytes: gzipSync(packRecords(want.map((h) => {
      const b = Buffer.from(s.bytes.get(h));
      b[0] ^= 1;
      return { sha256: h, bytes: b };
    }))) }) };
    assert.equal((await run(s, bad)).refused, 'snapshot failed');
    const asked = c.calls.files.length;
    assert.equal((await run(snapOf({ '../x': 'out\n' }))).refused, 'snapshot failed');
    assert.equal(c.calls.files.length, asked, 'a bad list: no download');
    assert.equal(existsSync(path.join(w.home, 'snaps', KEY, 'x')), false);
  });
});

test('a list answer 410 → the job line says lost, and no done', T, async () => {
  await withWorker({}, async ({ c, w, hand }) => {
    hand(snapOf(), { manifest: () => ({ code: 410, body: { state: 'gone' } }) });
    await until(() => / job \S+ lost \(/.test(w.text()), 'lost line');
    await w.idle();
    assert.equal(c.calls.done.length, 0);
    assert.doesNotMatch(w.text(), / job \S+ (refused|stopped)/);
  });
});

test('a list with .gitmodules → no git submodule call', T, async () => {
  await withWorker({}, async ({ w, run }) => {
    const s = snapOf({ '.gitmodules': `[submodule "x"]\n\tpath = x\n\turl = ${ORIGIN}\n`, 'x/sub.txt': 'sub-one\n' },
      { subs: ` ${'1'.repeat(40)} x (v1)\n` });
    const d = await run(s);
    assert.equal(d.code, 0, JSON.stringify(d));
    assert.match(d.output, /sub=sub-one/);
    assert.deepEqual(w.gitCalls().filter((l) => /\bsubmodule\b/.test(l)), []);
    assert.doesNotMatch(readFileSync(path.join(w.home, 'logs', `snap-${KEY}-1-setup.log`), 'utf8'), /submodule/);
  });
});

test('the submodule state of the run is in the install key: other subs → the install runs again, the same subs → not', T, async () => {
  const log = path.join(tmp, 'install.log');
  const starts = () => (existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter((l) => l.startsWith('start')).length : 0);
  await withWorker({ env: { FAKE_INSTALL_LOG: log } }, async ({ run }) => {
    const files = { 'install.mjs': FAKE_INSTALL, 'package.json': '{"name":"acme-web"}\n' };
    const snap = (digit) => snapOf(files, { subs: ` ${digit.repeat(40)} x (v1)\n`, answers: answersOf({ install: 'node install.mjs' }) });
    const d = await run(snap('1'));
    assert.match(d.output, /marker=yes/);
    assert.equal(starts(), 1);
    await run(snap('1'));
    assert.equal(starts(), 1, 'the same subs');
    await run(snap('2'));
    assert.equal(starts(), 2, 'another submodule commit');
  });
});

test('a worker start removes a busy snapshot folder and keeps an idle one', T, async () => {
  const home = mkdtempSync(path.join(tmp, 'home-busy-'));
  const dir = path.join(home, 'snaps', KEY);
  for (const n of ['1', '2']) mkdirSync(path.join(dir, n), { recursive: true });
  writeFileSync(path.join(dir, '2.busy'), '');
  await withWorker({ home }, async ({ c, run, w }) => {
    await until(() => c.calls.next.length > 0, 'poll');
    assert.deepEqual(readdirSync(dir).sort(), ['1']);
    const d = await run(snapOf());
    assert.ok(d.output.includes(`cwd=${w.folder(1)}`), d.output);
  });
});

test('the real worker port, job book and snapshot module: a run with submodule edits → the contents on disk; an edit with no commit → the newest content and one more install; no change → no install', T, async () => {
  const log = path.join(tmp, 'install-sub.log');
  const starts = () => (existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter((l) => l.startsWith('start')).length : 0);
  const src = path.join(tmp, 'contracts-src');
  git(tmp, 'init', '-q', src);
  writeFileSync(path.join(src, 'sub.txt'), 'committed\n');
  git(src, 'add', '-A');
  git(src, 'commit', '-q', '-m', 'contracts');
  const r = fx.repo('acme-sub');
  r.commit('work', { answers: answersOf({ install: 'node install.mjs' }), files: {
    '.gitignore': 'node_modules/\n', 'install.mjs': FAKE_INSTALL, 'package.json': '{"name":"acme-api"}\n',
    'fake-suite.mjs': "import { readFileSync as read } from 'node:fs';\nconsole.log('new=' + read('x/new.txt', 'utf8').trim() + ' moved=' + read('x/moved.txt', 'utf8').trim());\n" + FAKE_SUITE,
  } });
  git(r.seed, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', src, 'x');
  git(r.seed, 'commit', '-q', '-m', 'add x');
  git(r.seed, 'push', '-q', 'origin', 'work');
  const sha = git(r.seed, 'rev-parse', 'HEAD');
  // the submodule is on another commit than HEAD names, with an edited file and a new file that is not staged
  const sub = path.join(r.seed, 'x');
  writeFileSync(path.join(sub, 'moved.txt'), 'local-commit\n');
  git(sub, 'add', '-A');
  git(sub, 'commit', '-q', '-m', 'a local commit');
  writeFileSync(path.join(sub, 'sub.txt'), 'edit-one\n');
  writeFileSync(path.join(sub, 'new.txt'), 'new-file\n');
  const gitRaw = (root, args) => new Promise((resolve) => {
    execFile('git', ['-C', root, ...args], { env: { ...process.env, ...fx.gitEnv } }, (err, out) => resolve({ ok: !err, out: String(out || '') }));
  });
  const book = makeBook();
  const port = startWorkerPort({ bind: '127.0.0.1', port: 0, token: TOKEN, book, snaps: makeSnaps({ gitRaw }), log: () => {}, pollMs: 1000 });
  await port.ready;
  const w = startWorker(`http://127.0.0.1:${port.server.address().port}`, { env: { FAKE_INSTALL_LOG: log } });
  // each job has its own wrapper pid: the parts of one pid share a list for 60 s
  const run = async (pid) => {
    const id = `${pid}-1-1`;
    const spec = { id, origin: r.norm, sha, suite: 'full', part: 1, parts: 1, args: [], need: 1, os: 'any', patch: true, snapshot: true, snapshotOnly: true, root: r.seed, project: 'acme-api' };
    let got = null;
    await until(() => { got = book.offer(spec); return got?.state === 'reserved'; }, 'reservation');
    assert.equal(got.snapshot, true);
    assert.equal(book.confirm(id), 'given');
    await until(() => ['done', 'refused', 'lost'].includes(book.job(id).state), 'end of the job');
    await w.idle();
    const j = book.job(id);
    assert.equal(j.state, 'done', JSON.stringify(j));
    assert.equal(j.code, 0, j.output);
    assert.equal(j.root, path.join(w.home, 'snaps', r.key, '1'), 'the same warm folder');
    assert.match(j.output, /new=new-file moved=local-commit/);
    assert.match(j.output, /marker=yes/);
    return j.output;
  };
  try {
    assert.match(await run(5001), /sub=edit-one /);
    assert.equal(starts(), 1);
    writeFileSync(path.join(sub, 'sub.txt'), 'edit-two\n');
    assert.match(await run(5002), /sub=edit-two /);
    assert.equal(starts(), 2, 'an edit in the submodule installs again');
    assert.match(await run(5003), /sub=edit-two /);
    assert.equal(starts(), 2, 'no change, no install');
  } finally { await w.stop(); await port.close(); }
});

test('the real worker port, job book and snapshot module: a run with changes goes through, exit 0', T, async () => {
  const r = fx.repo('acme-real');
  const sha = r.commit('work', { answers: answersOf() });
  // the uncommitted changes of the run: a changed tracked file and a new file
  writeFileSync(path.join(r.seed, 'fake-suite.mjs'), "import { readFileSync as read } from 'node:fs';\nconsole.log('changed ' + read('new.txt', 'utf8').trim());\n" + FAKE_SUITE);
  writeFileSync(path.join(r.seed, 'new.txt'), 'new-file\n');
  const gitRaw = (root, args) => new Promise((resolve) => {
    execFile('git', ['-C', root, ...args], { env: { ...process.env, ...fx.gitEnv } }, (err, out) => resolve({ ok: !err, out: String(out || '') }));
  });
  const book = makeBook();
  const port = startWorkerPort({ bind: '127.0.0.1', port: 0, token: TOKEN, book, snaps: makeSnaps({ gitRaw }), log: () => {}, pollMs: 1000 });
  await port.ready;
  const w = startWorker(`http://127.0.0.1:${port.server.address().port}`);
  try {
    const id = '4242-1-1';
    const spec = { id, origin: r.norm, sha, suite: 'full', part: 1, parts: 1, args: [], need: 1, os: 'any', patch: true, snapshot: true, root: r.seed, project: 'acme-real' };
    let got = null;
    await until(() => { got ||= book.offer(spec); return got?.state === 'reserved'; }, 'reservation');
    assert.equal(got.snapshot, true);
    assert.equal(book.confirm(id), 'given');
    await until(() => ['done', 'refused', 'lost'].includes(book.job(id).state), 'end of the job');
    const j = book.job(id);
    assert.equal(j.state, 'done', JSON.stringify(j));
    assert.equal(j.code, 0, j.output);
    assert.match(j.output, /changed new-file/);
    assert.equal(j.root, path.join(w.home, 'snaps', r.key, '1'));
  } finally { await w.stop(); await port.close(); }
});
