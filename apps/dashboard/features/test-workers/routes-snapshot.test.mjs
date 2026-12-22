import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { mkdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { RM_RETRY } from '../../test/teardown.mjs';
import { testTmpDir } from '../../../../test/test-tmp.mjs';
import { makeBook } from './book.mjs';
import { offerOf, testWorkersRoutes } from './routes.mjs';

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
 * offer with changes and gives `{ code, obj, spec }` (`spec` as the book got it); `gits` holds the args of each git call.
 * The root check gets 60 s, so a loaded computer cannot make a good root late, or a late check look like a refusal;
 * `rootCheckMs: null` keeps the 1 s limit of the server.
 */
function build(projects, { conf = { snapshot: true }, gitRaw = realGit, rootCheckMs = 60000 } = {}) {
  const central = path.join(tmp, `central-${++n}`);
  mkdirSync(central);
  if (conf) writeFileSync(path.join(central, 'workers.json'), JSON.stringify(conf));
  const real = makeBook();
  real.seen('mini', { budget: 64, os: 'darwin', caps: ['patch', 'snapshot'], speed: null });
  real.wait('mini');
  let spec = null;
  const book = { ...real, offer: (s) => { spec = s; return real.offer(s); } };
  const gits = [];
  let answer = null;
  const ctx = {
    json: (res, code, obj) => { answer = { code, obj }; },
    ENV: { CHECK_SLOT_DIR: path.join(central, 'pool') },
    allProjects: () => projects,
    gitRaw: (root, args, timeout) => { gits.push({ root, args, timeout }); return gitRaw(root, args, timeout); },
    CENTRAL: central,
    PORT: 4898,
  };
  const made = testWorkersRoutes(ctx, { book, log: () => {}, here: { start() {}, stop() {}, state: () => null }, rootCheckMs: rootCheckMs ?? undefined });
  const { handler } = made.routes.find((r) => r.path === '/api/workers/offer');
  let id = 0;
  const offer = async (more) => {
    spec = null;
    await handler({ res: {}, b: { id: `100-${++id}-1`, origin: ORIGIN, sha: 'c'.repeat(40), suite: 'full', part: 1, parts: 1, args: [], need: 1, patch: true, ...more } });
    return { ...answer, spec };
  };
  return { offer, gits, close: () => made.close() };
}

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
    rmSync(link);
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
  }, {
    // the port is not opened: the test uses the book and the lists that the port would get
    start: (o) => { opts = o; return { ready: Promise.resolve(), close: async () => {} }; },
    log: () => {}, here: { start() {}, stop() {}, state: () => null }, rootCheckMs: 60000,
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

test('a slow git: the offer answers in less than 1.5 s with no snapshot, and a later offer checks again', async () => {
  const [a, b] = [repo(), repo()];
  let slow = true;
  const gitRaw = async (root, args) => {
    // the origin of the first project is fast, so only the root check is slow
    if (slow && !(root === a && args[0] === 'remote')) await new Promise((r) => setTimeout(r, 2000));
    return realGit(root, args);
  };
  const s = build([project('acme-web', a), project('acme-web-2', b)], { gitRaw, rootCheckMs: null });
  try {
    const t0 = Date.now();
    const { code, spec } = await s.offer({ root: b });
    assert.ok(Date.now() - t0 < 1500, `${Date.now() - t0} ms`);
    assert.equal(code, 200);
    assert.equal('snapshot' in spec, false);
    const check = s.gits.find((g) => g.args[0] === 'rev-parse');
    assert.ok(check.timeout >= 1 && check.timeout <= 1000, String(check.timeout));
    slow = false;
    // the real git can be late too on a loaded computer, so ask again; a kept refusal would never change
    let good = false;
    for (let i = 0; i < 30 && !good; i++) good = (await s.offer({ root: b })).spec.snapshot === true;
    assert.equal(good, true, 'the late check is not kept as a refusal');
  } finally { await s.close(); }
});
