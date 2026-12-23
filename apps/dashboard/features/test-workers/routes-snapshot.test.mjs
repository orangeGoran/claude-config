import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { mkdirSync, realpathSync, rmSync, symlinkSync, writeFileSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { RM_RETRY } from '../../test/teardown.mjs';
import { testTmpDir } from '../../../../test/test-tmp.mjs';
import { HERE_NAME, makeBook } from './book.mjs';
import { jobLine, offerOf, testWorkersRoutes } from './routes.mjs';

// The snapshot switch of workers.json and the root check of POST /api/workers/offer.

const ORIGIN = 'https://github.com/example/acme-web.git';
const OTHER = 'https://github.com/example/acme-api.git';
const tmp = realpathSync(testTmpDir('test-workers-routes-snapshot-'));
after(() => rmSync(tmp, RM_RETRY));
writeFileSync(path.join(tmp, 'gitconfig'), '');
const env = { ...process.env, GIT_CONFIG_GLOBAL: path.join(tmp, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0',
  GIT_AUTHOR_NAME: 'Ana Example', GIT_AUTHOR_EMAIL: 'ana@example.test', GIT_COMMITTER_NAME: 'Ana Example', GIT_COMMITTER_EMAIL: 'ana@example.test' };
const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const realGit = (root, args) => new Promise((resolve) => execFile('git', ['-C', root, ...args], { env },
  (err, out) => resolve({ ok: !err, code: err ? 1 : 0, out: String(out || ''), err: '' })));

let n = 0;
/** Makes a git repo with one commit and the origin `origin`; gives its root. */
function repo(origin = ORIGIN) {
  const root = path.join(tmp, `repo-${++n}`);
  mkdirSync(path.join(root, 'src'), { recursive: true });
  git(root, 'init', '-q');
  writeFileSync(path.join(root, 'src', 'a.txt'), 'a');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'base');
  git(root, 'remote', 'add', 'origin', origin);
  return root;
}
const project = (name, root) => ({ name, root, testWorkers: true });

/**
 * Builds the routes with the `projects`, a real git (or `gitRaw`) and `workers.json` of `conf`. `offer(more)` sends an
 * offer with changes (a new id, or the `id` of `more`) and gives `{ id, code, obj, spec }` (`spec` as the book got it, null
 * when the book got none); `gits` holds the args of each git call, `logs` the job lines of the book.
 * An offer waits 60 s for the root check and the check gets 60 s, so a loaded computer cannot make a good root late, or a
 * late check look like a refusal; `null` for `rootCheckMs` or `rootLimitMs` keeps the limit of the server.
 * `caps` are the caps of the one worker `mini`.
 */
function build(projects, { conf = { snapshot: true }, gitRaw = realGit, rootCheckMs = 60000, rootLimitMs = 60000, caps = ['patch', 'snapshot'] } = {}) {
  const central = path.join(tmp, `central-${++n}`);
  mkdirSync(central);
  if (conf) writeFileSync(path.join(central, 'workers.json'), JSON.stringify(conf));
  const logs = [];
  const real = makeBook({ note: (e, f) => logs.push(jobLine(e, f)) });
  real.seen('mini', { budget: 64, os: 'darwin', caps, speed: null });
  real.wait('mini');
  // the last spec of each id: offers that run together do not mix
  const specs = new Map();
  const book = { ...real, offer: (s) => { specs.set(s.id, s); return real.offer(s); } };
  const gits = [];
  const ctx = {
    json: (res, code, obj) => { res.answer = { code, obj }; },
    ENV: { CHECK_SLOT_DIR: path.join(central, 'pool') },
    allProjects: () => projects,
    gitRaw: (root, args, timeout) => { gits.push({ root, args, timeout }); return gitRaw(root, args, timeout); },
    CENTRAL: central,
    PORT: 4898,
    // the worker alarms (health.mjs): no saved file, no lock, so nothing rings
    loadJson: (_file, fallback) => fallback, writeJsonFile: () => {}, holdsLock: () => false, notifyMac: () => {}, telegramNow: () => null,
  };
  const made = testWorkersRoutes(ctx, { book, log: () => {}, here: { start() {}, stop() {}, state: () => null },
    rootCheckMs: rootCheckMs ?? undefined, rootLimitMs: rootLimitMs ?? undefined });
  const { handler } = made.routes.find((r) => r.path === '/api/workers/offer');
  let last = 0;
  const offer = async (more) => {
    const res = {};
    const b = { id: `100-${++last}-1`, origin: ORIGIN, sha: 'c'.repeat(40), suite: 'full', part: 1, parts: 1, args: [], need: 1, patch: true, ...more };
    specs.delete(b.id);
    await handler({ res, b });
    return { id: b.id, ...res.answer, spec: specs.get(b.id) ?? null };
  };
  return { offer, gits, logs, book, close: () => made.close() };
}

/** Waits until `ok()` is true, at most 20 s. */
async function until(ok, what) {
  const t0 = performance.now();
  while (!ok()) {
    assert.ok(performance.now() - t0 < 20000, what);
    await new Promise((r) => setTimeout(r, 5));
  }
}
/** Sends the offer `more` again until the answer is not 204 and not the `none` of a late check, at most 20 s; gives that answer. */
async function offerUntil(s, more) {
  const t0 = performance.now();
  for (;;) {
    const r = await s.offer(more);
    if (r.code !== 204 && !(r.obj.state === 'none' && r.obj.reason === 'root check not ready')) return r;
    assert.ok(performance.now() - t0 < 20000, 'the offer still gets 204 or a late check');
    await new Promise((done) => setTimeout(done, 5));
  }
}
/** Offers a clean run until it is taken, so the origin of the project is kept before the tested offer. */
const warm = (s) => offerUntil(s, { patch: undefined });

/**
 * A real git whose calls that match `pick(root, args)` wait for `release()` (default: the calls of the root check).
 * `ended` holds the args of the held calls that ended.
 */
function heldGit(pick = (root, args) => args[0] === 'rev-parse' || args[0] === 'submodule') {
  let release;
  const gate = new Promise((r) => { release = r; });
  const ended = [];
  const gitRaw = async (root, args) => {
    if (!pick(root, args)) return realGit(root, args);
    await gate;
    const r = await realGit(root, args);
    ended.push(args);
    return r;
  };
  return { gitRaw, release, ended };
}
const count = (s, word, root) => s.gits.filter((g) => g.args[0] === word && (root === undefined || g.root === root)).length;
/** The `stays a patch` lines, without the time: `<id> <reason>`. */
const stays = (s) => s.logs.map((l) => /^test workers: \S+ \S+ job (\S+) stays a patch \((.*)\)$/.exec(l)).filter(Boolean).map((m) => `${m[1]} ${m[2]}`);

test('offerOf(): an absolute root stays; a relative, NUL, too long or non-text root is dropped, the offer stays valid', () => {
  const b = { id: '1-1-1', origin: ORIGIN, sha: 'c'.repeat(40), suite: 'full', part: 1, parts: 1, args: [], need: 1, patch: true };
  const plain = offerOf(b);
  assert.equal('root' in plain, false);
  assert.deepEqual(offerOf({ ...b, root: '/runs/acme-web' }), { ...plain, root: '/runs/acme-web' });
  for (const root of ['runs/acme-web', '/runs/a\0b', '/' + 'a'.repeat(4096), 7, null, '']) assert.deepEqual(offerOf({ ...b, root }), plain);
  assert.deepEqual(offerOf({ ...b, snapshot: true }), plain, 'the caller cannot set the snapshot');
});

test('a work tree of a registered project gets a snapshot: the root, a worktree of it, and a symlink to it', async () => {
  const root = repo();
  const wt = path.join(tmp, 'wt');
  git(root, 'worktree', 'add', '-q', wt);
  const link = path.join(tmp, 'link');
  symlinkSync(root, link);
  const s = build([project('acme-web', root)]);
  try {
    for (const r of [root, wt, link]) {
      const { code, obj, spec } = await s.offer({ root: r });
      assert.deepEqual([code, obj], [200, { state: 'reserved', worker: 'mini', snapshot: true }], r);
      assert.equal(spec.snapshot, true);
      assert.equal(spec.root, r === link ? root : r, 'the job gets the real path');
      assert.equal(spec.project, 'acme-web');
    }
    const before = s.gits.length;
    await s.offer({ root });
    assert.equal(s.gits.length, before, 'the result is kept');
  } finally { await s.close(); }
});

test('a symlink that gets another target after its check: the job keeps the checked folder, a new offer gets no snapshot', async () => {
  const [root, other] = [repo(), repo(OTHER)];
  const link = path.join(tmp, 'moved-link');
  symlinkSync(root, link);
  const s = build([project('acme-web', root)]);
  try {
    const first = await s.offer({ root: link });
    assert.equal(first.spec.snapshot, true);
    // not rmSync(): on Linux it can refuse a link to a folder
    unlinkSync(link);
    symlinkSync(other, link);
    assert.equal(first.spec.root, root);
    assert.equal('snapshot' in (await s.offer({ root: link })).spec, false, 'the kept result is of the first target');
  } finally { await s.close(); }
});

test('two projects with one origin: the root of the second clone gets a snapshot too', async () => {
  const [a, b] = [repo(), repo()];
  const s = build([project('acme-web', a), project('acme-web-2', b)]);
  try {
    const { spec } = await s.offer({ root: b });
    assert.equal(spec.snapshot, true);
    assert.equal(spec.project, 'acme-web', 'the project name stays the first match');
  } finally { await s.close(); }
});

test('a root that passed for one origin does not pass for another origin while its result is kept', async () => {
  const [a, b] = [repo(), repo(OTHER)];
  const s = build([project('acme-web', a), project('acme-api', b)]);
  try {
    assert.equal((await s.offer({ root: a })).spec.snapshot, true);
    const other = await s.offer({ root: a, origin: OTHER });
    assert.equal('snapshot' in other.spec, false);
    assert.deepEqual(other.obj, { state: 'reserved', worker: 'mini' });
  } finally { await s.close(); }
});

test('no snapshot: another repo, a subfolder, a missing folder, a project with testWorkers off, a missing submodule, a bad root', async () => {
  const root = repo();
  const off = repo();
  const lib = repo(OTHER);
  const subs = repo();
  git(subs, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', lib, 'sub');
  git(subs, 'commit', '-q', '-m', 'sub');
  const s = build([project('acme-web', root), { name: 'off', root: off }, project('subs', subs)]);
  try {
    assert.equal((await s.offer({ root: subs })).spec.snapshot, true, 'a submodule that is checked out');
    // the folder of a submodule is a repo of its own
    assert.equal('snapshot' in (await s.offer({ root: path.join(subs, 'sub') })).spec, false);
    git(subs, 'submodule', 'deinit', '-q', '-f', 'sub');
    for (const r of [repo(), path.join(root, 'src'), path.join(tmp, 'none'), off, 'relative']) {
      const { code, spec } = await s.offer({ root: r });
      assert.equal(code, 200, r);
      assert.equal('snapshot' in spec, false, r);
    }
  } finally { await s.close(); }
  // new routes: the first ones keep the good result of this folder
  const later = build([project('subs', subs)]);
  try {
    const { code, spec } = await later.offer({ root: subs });
    assert.equal(code, 200);
    assert.equal('snapshot' in spec, false, 'a submodule that is not checked out');
  } finally { await later.close(); }
});

test('no root check for a clean offer, an offer with no root, or with the switch off', async () => {
  const root = repo();
  const checks = (s) => s.gits.filter((g) => g.args[0] !== 'remote').length;
  const on = build([project('acme-web', root)]);
  try {
    assert.equal('snapshot' in (await on.offer({ root, patch: undefined })).spec, false);
    assert.equal('snapshot' in (await on.offer({})).spec, false);
    assert.equal(checks(on), 0);
  } finally { await on.close(); }
  for (const conf of [null, {}, { snapshot: 'true' }]) {
    const s = build([project('acme-web', root)], { conf });
    try {
      const { obj, spec } = await s.offer({ root });
      assert.equal('snapshot' in spec, false);
      assert.deepEqual(obj, { state: 'reserved', worker: 'mini' });
      assert.equal(checks(s), 0);
    } finally { await s.close(); }
  }
});

test('a cancelled job drops its file list, with no new question of the worker; the list of another job stays', async () => {
  const root = repo();
  const central = path.join(tmp, `central-${++n}`);
  mkdirSync(central);
  writeFileSync(path.join(central, 'workers.json'), JSON.stringify({ bind: '127.0.0.1', port: 4999, snapshot: true }));
  let answer = null;
  let opts = null;
  const made = testWorkersRoutes({
    json: (res, code, obj) => { answer = { code, obj }; },
    ENV: { CHECK_SLOT_DIR: path.join(central, 'pool') },
    allProjects: () => [project('acme-web', root)],
    gitRaw: realGit,
    CENTRAL: central,
    PORT: 4898,
    // the worker alarms (health.mjs): no saved file, no lock, so nothing rings
    loadJson: (_file, fallback) => fallback, writeJsonFile: () => {}, holdsLock: () => false, notifyMac: () => {}, telegramNow: () => null,
  }, {
    // the port is not opened: the test uses the book and the lists that the port would get
    start: (o) => { opts = o; return { ready: Promise.resolve(), close: async () => {} }; },
    log: () => {}, here: { start() {}, stop() {}, state: () => null }, rootCheckMs: 60000, rootLimitMs: 60000,
  });
  const post = async (name, b) => { await made.routes.find((r) => r.path === `/api/workers/${name}`).handler({ res: {}, b }); return answer; };
  try {
    await made.started;
    const { book, snaps } = opts;
    book.seen('mini', { budget: 64, os: 'darwin', caps: ['patch', 'snapshot'], speed: null });
    book.wait('mini');
    const ids = ['100-1-1', '200-1-1'];
    for (const id of ids) {
      const { obj } = await post('offer', { id, origin: ORIGIN, sha: 'c'.repeat(40), suite: 'full', part: 1, parts: 1, args: [], need: 1, patch: true, root });
      assert.equal(obj.snapshot, true, id);
      const t0 = Date.now();
      while (snaps.manifest(id, root).state !== 'ready') {
        assert.ok(Date.now() - t0 < 20000, 'the list is not ready');
        await new Promise((r) => setTimeout(r, 10));
      }
    }
    assert.deepEqual((await post('cancel', { id: ids[0] })).obj, { ok: true });
    assert.deepEqual(await snaps.batch(ids[0], []), { error: 'unknown' });
    assert.ok((await snaps.batch(ids[1], [])).gz);
  } finally { await made.close(); }
});

test('a late root check: 204 and no job, the check goes on, and the same id offered again gets the snapshot', async () => {
  const root = repo();
  const held = heldGit();
  const s = build([project('acme-web', root)], { gitRaw: held.gitRaw, rootCheckMs: 50 });
  try {
    await warm(s);
    const pending = s.offer({ id: '200-1-1', root });
    await until(() => count(s, 'rev-parse') === 1, 'the root check did not start');
    const first = await pending;
    assert.equal(first.code, 204);
    assert.equal(first.spec, null, 'the book got no offer');
    held.release();
    const { obj, spec } = await offerUntil(s, { id: '200-1-1', root });
    assert.deepEqual(obj, { state: 'reserved', worker: 'mini', snapshot: true });
    assert.equal(spec.root, root);
    assert.equal(count(s, 'submodule'), 1, 'one check for all offers');
    assert.deepEqual(stays(s), []);
  } finally { held.release(); await s.close(); }
});

test('the limits of the server: a held check gives 204 after 1 s, and the check itself has 10 s', async (t) => {
  const root = repo();
  const held = heldGit();
  const s = build([project('acme-web', root)], { gitRaw: held.gitRaw, rootCheckMs: null, rootLimitMs: null });
  try {
    await warm(s);
    t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
    const t0 = performance.now();
    const pending = s.offer({ root });
    await until(() => count(s, 'rev-parse') === 1, 'the root check did not start');
    const { code } = await pending;
    const ms = performance.now() - t0;
    assert.equal(code, 204);
    assert.ok(ms >= 900 && ms < 1500, `${ms} ms`);
    const check = s.gits.find((g) => g.args[0] === 'rev-parse');
    assert.equal(check.timeout, 10000);
  } finally { held.release(); await s.close(); }
});

test('a late project lookup: 204, the lookup goes on, and a later offer gets the snapshot with one lookup per project', async () => {
  const [a, b] = [repo(), repo(OTHER)];
  const held = heldGit((root, args) => args[0] === 'remote');
  const s = build([project('acme-web', a), project('acme-api', b)], { gitRaw: held.gitRaw, rootCheckMs: 50 });
  try {
    for (let i = 0; i < 2; i++) {
      const r = await s.offer({ id: '200-1-1', root: a });
      assert.equal(r.code, 204);
      assert.equal(r.spec, null);
    }
    held.release();
    assert.equal((await offerUntil(s, { id: '200-1-1', root: a })).obj.snapshot, true);
    assert.deepEqual([count(s, 'remote', a), count(s, 'remote', b)], [1, 1]);
  } finally { held.release(); await s.close(); }
});

test('projects whose lookup failed and now hangs do not hide a good project after them', async (t) => {
  const bad = [repo(OTHER), repo(OTHER), repo(OTHER)];
  const good = repo();
  let hang = false;
  const held = heldGit((root) => hang && bad.includes(root));
  const gitRaw = (root, args) => (!hang && bad.includes(root) ? Promise.resolve({ ok: false, code: 1, out: '', err: '' }) : held.gitRaw(root, args));
  const s = build([...bad.map((root, i) => project(`acme-api-${i}`, root)), project('acme-web', good)], { gitRaw, rootCheckMs: 2000 });
  try {
    // the first lookups ran 31 s ago, past ROOT_BAD_KEEP_MS (30 s); after the reset the clock is the real one
    t.mock.timers.enable({ apis: ['Date'], now: Date.now() - 31_000 });
    await warm(s);
    t.mock.timers.reset();
    hang = true;
    const { code, spec } = await s.offer({ patch: undefined });
    assert.equal(code, 200);
    assert.equal(spec.project, 'acme-web');
    assert.deepEqual(bad.map((root) => count(s, 'remote', root)), [2, 2, 2], 'each failed lookup runs again');
  } finally { held.release(); await s.close(); }
});

/** A git that answers at once with no process, for the tests of a short limit; a call that matches `hang(root, args)` never ends. */
const instantGit = (hang) => (root, args) => {
  if (hang(root, args)) return new Promise(() => {});
  const out = { remote: `${ORIGIN}\n`, 'rev-parse': `${root}\n.git\n`, submodule: '' }[args[0]];
  return Promise.resolve({ ok: true, code: 0, out, err: '' });
};

/** Lets the promise work that needs no timer end: for a test whose `setTimeout` is mocked, with instantGit(). */
const flush = async () => { for (let i = 0; i < 50; i++) await new Promise((r) => setImmediate(r)); };
/** Notes when the offer `run` has its answer: `{ answer }`, null until then. */
const watch = (run) => { const w = { answer: null }; run.then((r) => { w.answer = r; }); return w; };

test('the project lookup and the root check share the one second of an offer', async (t) => {
  const root = repo();
  let found;
  const lookup = new Promise((r) => { found = r; });
  const hang = instantGit((dir, args) => args[0] === 'rev-parse');
  const s = build([project('acme-web', root)], { gitRaw: (dir, args) => (args[0] === 'remote' ? lookup : hang(dir, args)), rootCheckMs: null, rootLimitMs: null });
  try {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1_800_000_000_000 });
    const w = watch(s.offer({ root }));
    await flush();
    t.mock.timers.tick(600);
    found({ ok: true, code: 0, out: `${ORIGIN}\n`, err: '' });
    await flush();
    assert.equal(count(s, 'rev-parse'), 1, 'the root check runs');
    t.mock.timers.tick(399);
    await flush();
    assert.equal(w.answer, null, 'the offer still waits at 999 ms');
    t.mock.timers.tick(1);
    await flush();
    assert.equal(w.answer?.code, 204);
  } finally { t.mock.timers.reset(); await s.close(); }
});

test('the root check of the server ends after 10 s, also when git ignores its time limit', async (t) => {
  const root = repo();
  const s = build([project('acme-web', root)], { gitRaw: instantGit((dir, args) => args[0] === 'rev-parse'), rootCheckMs: null, rootLimitMs: null });
  try {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1_800_000_000_000 });
    const first = watch(s.offer({ id: '200-1-1', root }));
    await flush();
    assert.equal(count(s, 'rev-parse'), 1, 'the root check runs');
    t.mock.timers.tick(9500);
    await flush();
    assert.equal(first.answer?.code, 204);
    const second = watch(s.offer({ id: '200-1-1', root }));
    await flush();
    t.mock.timers.tick(499);
    await flush();
    assert.equal(second.answer, null, 'the check still runs at 9999 ms');
    t.mock.timers.tick(1);
    await flush();
    assert.deepEqual([second.answer?.code, second.answer?.obj], [200, { state: 'reserved', worker: 'mini' }]);
    assert.deepEqual(stays(s), ['200-1-1 root check timeout']);
    assert.equal(count(s, 'rev-parse'), 1);
  } finally { t.mock.timers.reset(); await s.close(); }
});

test('a good root check is kept 5 min, then a new check runs', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_800_000_000_000 });
  const root = repo();
  const s = build([project('acme-web', root)], { gitRaw: instantGit(() => false) });
  try {
    assert.equal((await s.offer({ root })).spec.snapshot, true);
    assert.equal(count(s, 'submodule'), 1);
    t.mock.timers.tick(5 * 60_000 - 1);
    assert.equal((await s.offer({ root })).spec.snapshot, true);
    assert.equal(count(s, 'submodule'), 1, 'kept');
    t.mock.timers.tick(1);
    assert.equal((await s.offer({ root })).spec.snapshot, true);
    assert.equal(count(s, 'submodule'), 2, 'a new check');
  } finally { await s.close(); }
});

test('a failed project lookup is kept 30 s, then it runs again', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_800_000_000_000 });
  const [bad, good] = [repo(OTHER), repo()];
  const gitRaw = (root, args) => (root === bad ? Promise.resolve({ ok: false, code: 1, out: '', err: '' }) : instantGit(() => false)(root, args));
  const s = build([project('acme-api', bad), project('acme-web', good)], { gitRaw });
  try {
    for (const [ms, lookups] of [[0, 1], [29_999, 1], [1, 2]]) {
      t.mock.timers.tick(ms);
      assert.equal((await s.offer({ patch: undefined })).spec.project, 'acme-web');
      assert.equal(count(s, 'remote', bad), lookups, `after ${ms} ms more`);
    }
  } finally { await s.close(); }
});

test('an ahead offer with a late project lookup: 204 and no job, because there is no project', async () => {
  const root = repo();
  const s = build([project('acme-web', root)], { gitRaw: instantGit((dir, args) => args[0] === 'remote'), rootCheckMs: 50 });
  try {
    s.book.setRank(new Map([['mini', 1], [HERE_NAME, 2]]));
    const { code, spec } = await s.offer({ root, ahead: true });
    assert.equal(code, 204);
    assert.equal(spec, null);
    assert.deepEqual(stays(s), []);
  } finally { await s.close(); }
});

test('a git call of the root check that throws: the offer goes on as a patch with the reason git error', async () => {
  const root = repo();
  const gitRaw = (dir, args) => (args[0] === 'rev-parse' ? Promise.reject(new Error('spawn failed')) : instantGit(() => false)(dir, args));
  const s = build([project('acme-web', root)], { gitRaw });
  try {
    const { id, code, obj } = await s.offer({ root });
    assert.deepEqual([code, obj], [200, { state: 'reserved', worker: 'mini' }]);
    assert.deepEqual(stays(s), [`${id} git error`]);
  } finally { await s.close(); }
});

test('a project lookup that never ends, also after its time limit, does not hide the good project after it', async () => {
  const [bad, good] = [repo(OTHER), repo()];
  const s = build([project('acme-api', bad), project('acme-web', good)], { gitRaw: instantGit((root) => root === bad), rootCheckMs: 50, rootLimitMs: 100 });
  try {
    const { code, spec } = await offerUntil(s, { patch: undefined });
    assert.equal(code, 200);
    assert.equal(spec.project, 'acme-web');
  } finally { await s.close(); }
});

test('a project whose lookup hangs again does not end the root check of a good project: a later offer gets the snapshot', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_800_000_000_000 });
  const [good, bad] = [repo(), repo(OTHER)];
  const s = build([project('acme-web', good), project('acme-api', bad)], { gitRaw: instantGit((root) => root === bad), rootCheckMs: 50, rootLimitMs: 1000 });
  try {
    await offerUntil(s, { id: '200-1-1', root: good });
    assert.deepEqual(stays(s), ['200-1-1 root check timeout']);
    // the limit of the lookup ends a moment after the limit of the check that started it
    await new Promise((r) => setTimeout(r, 200));
    // the clock stands still, so the first check still has time and goes on after its limit: count from here
    const before = count(s, 'submodule');
    // past ROOT_BAD_KEEP_MS (30 s): the lookup and the root check run again
    t.mock.timers.tick(30_001);
    await s.offer({ id: '200-2-1', root: good });
    await until(() => count(s, 'submodule') > before, 'the root check did not get past the project that hangs');
    const { obj } = await s.offer({ id: '200-3-1', root: good });
    assert.deepEqual(obj, { state: 'reserved', worker: 'mini', snapshot: true });
    assert.equal(count(s, 'remote', bad), 2);
  } finally { await s.close(); }
});

test('a clone whose lookup failed before and is slow now still counts: the root check waits for it before it says no', async (t) => {
  const [first, second] = [repo(), repo()];
  let calls = 0;
  const gitRaw = (root, args) => {
    if (root !== second || args[0] !== 'remote') return instantGit(() => false)(root, args);
    if (++calls === 1) return Promise.resolve({ ok: false, code: 1, out: '', err: '' });
    // later than half of rootLimitMs, before its end
    return new Promise((r) => setTimeout(() => r({ ok: true, code: 0, out: `${ORIGIN}\n`, err: '' }), 2000));
  };
  const s = build([project('acme-web', first), project('acme-web-2', second)], { gitRaw, rootLimitMs: 3000 });
  try {
    t.mock.timers.enable({ apis: ['Date'], now: Date.now() - 31_000 });
    assert.equal('snapshot' in (await s.offer({ root: second })).spec, false);
    t.mock.timers.reset();
    const { obj } = await s.offer({ root: second });
    assert.deepEqual(obj, { state: 'reserved', worker: 'mini', snapshot: true });
    assert.equal(calls, 2);
  } finally { await s.close(); }
});

test('ten offers at once share one root check and one lookup per project; each id has its own snapshot answer', async () => {
  const [a, b] = [repo(), repo(OTHER)];
  const s = build([project('acme-web', a), project('acme-api', b)]);
  try {
    const all = await Promise.all(Array.from({ length: 10 }, (_, i) => s.offer({ id: `200-${i + 1}-1`, root: a })));
    for (const [i, r] of all.entries()) {
      assert.equal(r.id, `200-${i + 1}-1`);
      assert.equal(r.spec.id, r.id);
      assert.equal(r.spec.snapshot, true, r.id);
      assert.ok(r.code === 202 || r.obj.snapshot === true, r.id);
    }
    assert.equal(count(s, 'submodule'), 1);
    assert.deepEqual([count(s, 'remote', a), count(s, 'remote', b)], [1, 1]);
  } finally { await s.close(); }
});

test('a root check that never ends: the offer goes on as a patch with one log line, and a late end of git changes nothing', async () => {
  const root = repo();
  const held = heldGit();
  const s = build([project('acme-web', root)], { gitRaw: held.gitRaw, rootCheckMs: 50, rootLimitMs: 300 });
  try {
    await warm(s);
    const pending = s.offer({ id: '200-1-1', root });
    await until(() => count(s, 'rev-parse') === 1, 'the root check did not start');
    assert.equal((await pending).code, 204);
    const { code, obj } = await offerUntil(s, { id: '200-1-1', root });
    assert.deepEqual([code, obj], [200, { state: 'reserved', worker: 'mini' }]);
    assert.deepEqual(stays(s), ['200-1-1 root check timeout']);
    const before = s.gits.length;
    held.release();
    await until(() => held.ended.length === 1, 'the held call did not end');
    await new Promise((r) => setTimeout(r, 20));
    const later = await s.offer({ id: '200-2-1', root });
    assert.deepEqual(later.obj, { state: 'reserved', worker: 'mini' });
    assert.deepEqual(stays(s), ['200-1-1 root check timeout', '200-2-1 root check timeout']);
    assert.equal(s.gits.length, before, 'the stopped check starts no more git calls');
  } finally { held.release(); await s.close(); }
});

test('a late retry after a kept timeout: a new check starts, and the offer goes on as a patch, not with one more 204', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_800_000_000_000 });
  const root = repo();
  const held = heldGit();
  const s = build([project('acme-web', root)], { gitRaw: held.gitRaw, rootCheckMs: 50, rootLimitMs: 300 });
  try {
    await warm(s);
    await offerUntil(s, { id: '200-1-1', root });
    assert.equal(count(s, 'rev-parse'), 1);
    // past ROOT_BAD_KEEP_MS (30 s)
    t.mock.timers.tick(30_001);
    const { code, obj } = await s.offer({ id: '200-2-1', root });
    assert.equal(count(s, 'rev-parse'), 2, 'a new check');
    assert.deepEqual([code, obj], [200, { state: 'reserved', worker: 'mini' }]);
    assert.deepEqual(stays(s), ['200-1-1 root check timeout', '200-2-1 root check timeout']);
  } finally { held.release(); await s.close(); }
});

test('the limit of the root check stops the walk over the projects: no lookup of the next project after it', async () => {
  const [a, b, c] = [repo(), repo(), repo()];
  const held = heldGit((root, args) => args[0] === 'remote' && root === b);
  const s = build([project('acme-web', a), project('acme-web-2', b), project('acme-web-3', c)], { gitRaw: held.gitRaw, rootCheckMs: 50, rootLimitMs: 3000 });
  try {
    await warm(s);
    assert.equal(count(s, 'remote', b), 0, 'the project lookup ends at the first project');
    await s.offer({ id: '200-1-1', root: b });
    await until(() => count(s, 'remote', b) === 1, 'the lookup of the second project did not start');
    await offerUntil(s, { id: '200-1-1', root: b });
    assert.deepEqual(stays(s), ['200-1-1 root check timeout']);
    held.release();
    await until(() => held.ended.length === 1, 'the held lookup did not end');
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(count(s, 'remote', c), 0);
  } finally { held.release(); await s.close(); }
});

test('an ahead offer with a late root check goes on as a patch, because the wrapper sends it only once', async () => {
  const root = repo();
  const held = heldGit();
  const s = build([project('acme-web', root)], { gitRaw: held.gitRaw, rootCheckMs: 50 });
  try {
    s.book.setRank(new Map([['mini', 1], [HERE_NAME, 2]]));
    await warm(s);
    const pending = s.offer({ id: '200-0-1', root, ahead: true });
    await until(() => count(s, 'rev-parse') === 1, 'the root check did not start');
    const { code, obj } = await pending;
    assert.deepEqual([code, obj], [200, { state: 'reserved', worker: 'mini' }]);
    assert.deepEqual(stays(s), ['200-0-1 root check not ready']);
  } finally { held.release(); await s.close(); }
});

// --- the snapshot-only offer (patch: 'snapshot'): a run with submodule edits ---

const ONLY = { patch: 'snapshot' };
/** Checks that the offer answer `r` is `none` with `reason`, that the book has no job of the id, and that no line says `stays a patch`. */
function isNone(s, r, reason) {
  assert.deepEqual([r.code, r.obj], [200, { state: 'none', reason }]);
  assert.equal(s.book.job(r.id), null, reason);
  assert.deepEqual(stays(s), [], reason);
}

test("offerOf(): patch 'snapshot' gives patch and snapshotOnly; another text gives null", () => {
  const b = { id: '1-1-1', origin: ORIGIN, sha: 'c'.repeat(40), suite: 'full', part: 1, parts: 1, args: [], need: 1 };
  assert.deepEqual(offerOf({ ...b, patch: 'snapshot' }), { ...offerOf({ ...b, patch: true }), snapshotOnly: true });
  assert.equal('snapshotOnly' in offerOf({ ...b, patch: true, snapshotOnly: true }), false, 'the caller cannot set the key');
  for (const patch of ['other', '', false, null, 1]) assert.equal(offerOf({ ...b, patch }), null, String(patch));
});

test('a snapshot-only offer with a good root gets the snapshot, also as an ahead offer', async () => {
  const root = repo();
  const s = build([project('acme-web', root)]);
  try {
    s.book.setRank(new Map([['mini', 1], [HERE_NAME, 2]]));
    for (const more of [{}, { ahead: true }]) {
      const { code, obj, spec } = await s.offer({ ...ONLY, root, ...more });
      assert.deepEqual([code, obj], [200, { state: 'reserved', worker: 'mini', snapshot: true }]);
      assert.equal(spec.snapshotOnly, true);
    }
  } finally { await s.close(); }
});

test('a snapshot-only offer that no snapshot can serve gets none with its reason, never a patch job', async () => {
  const root = repo();
  const subs = repo();
  git(subs, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', repo(OTHER), 'sub');
  git(subs, 'commit', '-q', '-m', 'sub');
  git(subs, 'submodule', 'deinit', '-q', '-f', 'sub');
  const projects = [project('acme-web', root), project('subs', subs)];
  const s = build(projects);
  try {
    isNone(s, await s.offer({ ...ONLY, root, origin: OTHER }), 'no test worker project');
    isNone(s, await s.offer({ ...ONLY }), 'no run folder');
    isNone(s, await s.offer({ ...ONLY, root: path.join(tmp, 'none') }), 'no run folder');
    isNone(s, await s.offer({ ...ONLY, root: repo() }), 'other origin');
    isNone(s, await s.offer({ ...ONLY, root: subs }), 'submodule not checked out');
    isNone(s, await s.offer({ ...ONLY, root: subs, ahead: true }), 'submodule not checked out');
  } finally { await s.close(); }
  const off = build(projects, { conf: {} });
  try {
    isNone(off, await off.offer({ ...ONLY, root }), 'snapshot switch off');
    assert.equal(off.gits.length, 0);
  } finally { await off.close(); }
  const old = build(projects, { caps: ['patch'] });
  try {
    isNone(old, await old.offer({ ...ONLY, root }), 'no snapshot worker');
    assert.deepEqual((await old.offer({ root })).obj, { state: 'reserved', worker: 'mini' }, 'a normal run stays a patch');
  } finally { await old.close(); }
});

test('a snapshot-only ahead offer with a busy worker gets none (no snapshot worker free); a normal one gets 204', async () => {
  const root = repo();
  const s = build([project('acme-web', root)]);
  try {
    s.book.setRank(new Map([['mini', 1], [HERE_NAME, 2]]));
    assert.equal((await s.offer({ root, need: 64 })).obj.snapshot, true);
    isNone(s, await s.offer({ ...ONLY, root, ahead: true }), 'no snapshot worker free');
    assert.equal((await s.offer({ root, ahead: true })).code, 204);
    assert.deepEqual([(await s.offer({ ...ONLY, root })).code], [202], 'a part in the line is queued');
  } finally { await s.close(); }
});

test('a snapshot-only offer with a late root check gets none, also as an ahead offer; the same id gets the snapshot later', async () => {
  const root = repo();
  const held = heldGit();
  const s = build([project('acme-web', root)], { gitRaw: held.gitRaw, rootCheckMs: 50 });
  try {
    s.book.setRank(new Map([['mini', 1], [HERE_NAME, 2]]));
    await warm(s);
    isNone(s, await s.offer({ ...ONLY, id: '200-0-1', root, ahead: true }), 'root check not ready');
    isNone(s, await s.offer({ ...ONLY, id: '200-1-1', root }), 'root check not ready');
    held.release();
    const { obj } = await offerUntil(s, { ...ONLY, id: '200-1-1', root });
    assert.deepEqual(obj, { state: 'reserved', worker: 'mini', snapshot: true });
  } finally { held.release(); await s.close(); }
});

test('a snapshot-only offer with a late project lookup gets none, then the same id gets the snapshot', async () => {
  const root = repo();
  const held = heldGit((dir, args) => args[0] === 'remote');
  const s = build([project('acme-web', root)], { gitRaw: held.gitRaw, rootCheckMs: 50 });
  try {
    isNone(s, await s.offer({ ...ONLY, id: '200-1-1', root }), 'root check not ready');
    isNone(s, await s.offer({ ...ONLY, id: '200-0-1', root, ahead: true }), 'root check not ready');
    held.release();
    const { code, obj } = await offerUntil(s, { ...ONLY, id: '200-1-1', root });
    assert.deepEqual([code, obj], [200, { state: 'reserved', worker: 'mini', snapshot: true }]);
    assert.equal(count(s, 'remote', root), 1);
  } finally { held.release(); await s.close(); }
});

test('a snapshot-only offer with a root check that times out gets none each time, also ahead, never a patch', async () => {
  const root = repo();
  const held = heldGit();
  const s = build([project('acme-web', root)], { gitRaw: held.gitRaw, rootCheckMs: 50, rootLimitMs: 300 });
  try {
    await warm(s);
    isNone(s, await offerUntil(s, { ...ONLY, id: '200-1-1', root }), 'root check timeout');
    isNone(s, await s.offer({ ...ONLY, id: '200-1-1', root }), 'root check timeout');
    isNone(s, await s.offer({ ...ONLY, id: '200-0-1', root, ahead: true }), 'root check timeout');
    isNone(s, await s.offer({ ...ONLY, id: '200-0-1', root, ahead: true }), 'root check timeout');
  } finally { held.release(); await s.close(); }
});

test('a snapshot-only id that got its job while its own offer waited gives that job, not none', async () => {
  const root = repo();
  const held = heldGit();
  const s = build([project('acme-web', root)], { gitRaw: held.gitRaw, rootCheckMs: 500 });
  try {
    await warm(s);
    const waiting = s.offer({ ...ONLY, id: '200-1-1', root });
    const spec = offerOf({ id: '200-1-1', origin: ORIGIN, sha: 'c'.repeat(40), suite: 'full', part: 1, parts: 1, args: [], need: 1, ...ONLY, root });
    s.book.offer({ ...spec, snapshot: true });
    const { code, obj } = await waiting;
    assert.deepEqual([code, obj], [200, { state: 'reserved', worker: 'mini', snapshot: true }]);
  } finally { held.release(); await s.close(); }
});

test('a known id gets the answer of the book: no git call, no line, also with a root that is not checked yet', async () => {
  const root = repo();
  const wt = path.join(tmp, 'wt-known');
  git(root, 'worktree', 'add', '-q', wt);
  const held = heldGit((dir) => dir === wt);
  const s = build([project('acme-web', root)], { gitRaw: held.gitRaw });
  try {
    const answer = { state: 'reserved', worker: 'mini', snapshot: true };
    assert.deepEqual((await s.offer({ id: '200-1-1', root })).obj, answer);
    const before = s.gits.length;
    for (const r of [root, wt]) assert.deepEqual((await s.offer({ id: '200-1-1', root: r })).obj, answer, r);
    assert.equal(s.gits.length, before);
    assert.deepEqual(stays(s), []);
  } finally { held.release(); await s.close(); }
});

test('an id that got its job while its own offer waited for the root check: the offer gives that job, not 204', async () => {
  const root = repo();
  const held = heldGit();
  const s = build([project('acme-web', root)], { gitRaw: held.gitRaw, rootCheckMs: 500 });
  try {
    await warm(s);
    const waiting = s.offer({ id: '200-1-1', root });
    const spec = offerOf({ id: '200-1-1', origin: ORIGIN, sha: 'c'.repeat(40), suite: 'full', part: 1, parts: 1, args: [], need: 1, patch: true, root });
    // the offer waits now: its handler already asked the book for the id
    s.book.offer({ ...spec, snapshot: true });
    const { code, obj } = await waiting;
    assert.deepEqual([code, obj], [200, { state: 'reserved', worker: 'mini', snapshot: true }]);
  } finally { held.release(); await s.close(); }
});

test('the log says why a run with changes stays a patch: one line with the job id and a fixed reason, no path', async () => {
  const root = repo();
  const lib = repo(OTHER);
  const subs = repo();
  git(subs, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', lib, 'sub');
  git(subs, 'commit', '-q', '-m', 'sub');
  git(subs, 'submodule', 'deinit', '-q', '-f', 'sub');
  const broken = repo();
  const gitRaw = async (dir, args) => (dir === broken && args[0] === 'submodule' ? { ok: false, code: 1, out: '', err: 'fatal' } : realGit(dir, args));
  const projects = [project('acme-web', root), project('subs', subs), project('broken', broken)];
  const s = build(projects, { gitRaw });
  try {
    const want = [
      [repo(), 'other origin'],
      [path.join(root, 'src'), 'not a work tree'],
      [path.join(tmp, 'none'), 'no run folder'],
      [subs, 'submodule not checked out'],
      [broken, 'git error'],
    ];
    const lines = [];
    for (const [r, reason] of want) {
      const { id, obj } = await s.offer({ root: r });
      assert.deepEqual(obj, { state: 'reserved', worker: 'mini' }, reason);
      lines.push(`${id} ${reason}`);
    }
    assert.deepEqual(stays(s), lines);
    assert.equal(s.logs.some((l) => l.includes(tmp)), false);
    // a good root, a clean offer and an offer with no root
    assert.equal((await s.offer({ root })).obj.snapshot, true);
    await s.offer({ root, patch: undefined });
    await s.offer({});
    assert.deepEqual(stays(s), lines);
  } finally { await s.close(); }
  const off = build(projects, { conf: {}, gitRaw });
  try {
    assert.equal((await off.offer({ root: path.join(root, 'src') })).code, 200);
    assert.deepEqual(off.logs, []);
  } finally { await off.close(); }
});
