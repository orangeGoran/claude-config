import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, symlinkSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { installKeyOf } from '../../core/install-step.mjs';
import { RM_RETRY } from '../../test/teardown.mjs';
import { testTmpDir } from '../../../../test/test-tmp.mjs';
import { readRecords } from '../../../test-worker/snapshot-format.mjs';
import { listSnapshot, makeSnaps, nulSplit, packBatch, readEntry } from './snapshot.mjs';

const tmp = testTmpDir('test-workers-snapshot-');
after(() => rmSync(tmp, RM_RETRY));
writeFileSync(path.join(tmp, 'gitconfig'), '');
// the module gives git the environment of this process: no global config of the owner
Object.assign(process.env, { GIT_CONFIG_GLOBAL: path.join(tmp, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0',
  GIT_AUTHOR_NAME: 'Ana Example', GIT_AUTHOR_EMAIL: 'ana@example.test', GIT_COMMITTER_NAME: 'Ana Example', GIT_COMMITTER_EMAIL: 'ana@example.test' });

const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const gitRaw = (root, args) => new Promise((resolve) => execFile('git', ['-C', root, ...args], (err, out) => resolve({ ok: !err, out: String(out || '') })));
const sha = (b) => createHash('sha256').update(b).digest('hex');
const list = (root, limits) => listSnapshot(root, { gitRaw, limits });
/** Gives the list as an object of path → [mode, size, sha256]. */
const byPath = (l) => Object.fromEntries(l.files.map(([p, ...rest]) => [p, rest]));

let n = 0;
/** Makes a git repo with one commit of `files` (path → text); gives its root. */
function repo(files = { 'a.txt': 'aaaa' }) {
  const root = path.join(tmp, `repo-${++n}`);
  mkdirSync(root);
  git(root, 'init', '-q');
  for (const [p, t] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, p)), { recursive: true });
    writeFileSync(path.join(root, p), t);
  }
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'base');
  return root;
}
/** The contents of the records of a packBatch() answer. */
const texts = (r) => readRecords(zlib.gunzipSync(r.gz)).map((x) => x.bytes.toString());

test('listSnapshot: tracked, changed, new, executable and symlink entries; no ignored and no deleted file', async () => {
  const root = repo({ 'src/a.mjs': 'one', 'b.txt': 'old', 'gone.txt': 'x', 'gone/deep.txt': 'x', '.gitignore': '.env.test\n' });
  writeFileSync(path.join(root, 'b.txt'), 'changed');
  writeFileSync(path.join(root, 'new č.txt'), 'new');
  writeFileSync(path.join(root, 'run.sh'), '#!/bin/sh\n');
  chmodSync(path.join(root, 'run.sh'), 0o755);
  symlinkSync('src/a.mjs', path.join(root, 'link'));
  writeFileSync(path.join(root, '.env.test'), 'KEY=sk-test-0000\n');
  unlinkSync(path.join(root, 'gone.txt'));
  rmSync(path.join(root, 'gone'), RM_RETRY);
  writeFileSync(path.join(root, 'gone'), 'a file now');
  const l = await list(root);
  const want = { '.gitignore': '.env.test\n', 'b.txt': 'changed', gone: 'a file now', link: 'src/a.mjs', 'new č.txt': 'new', 'run.sh': '#!/bin/sh\n', 'src/a.mjs': 'one' };
  const modes = { link: '120000', 'run.sh': '100755' };
  assert.deepEqual(byPath(l), Object.fromEntries(Object.entries(want).map(([p, t]) => [p, [modes[p] ?? '100644', Buffer.byteLength(t), sha(t)]])));
  assert.deepEqual(l.files.map((e) => e[0]), l.files.map((e) => e[0]).sort());
  assert.equal(l.bytes, Object.values(want).reduce((s, t) => s + Buffer.byteLength(t), 0));
  assert.equal(l.subs, '');
});

test('listSnapshot: a tracked file that is a folder now is deleted, and the new files of the folder are listed', async () => {
  const root = repo({ 'a.txt': 'aaaa', lib: 'a file', old: 'a file', '.gitignore': '*.log\n' });
  for (const p of ['lib', 'old']) { unlinkSync(path.join(root, p)); mkdirSync(path.join(root, p)); }
  writeFileSync(path.join(root, 'lib', 'x.txt'), 'xxxx');
  // git does not list this file, so nothing below `old` is in the list
  writeFileSync(path.join(root, 'old', 'run.log'), 'log');
  assert.deepEqual((await list(root)).files?.map((e) => e[0]), ['.gitignore', 'a.txt', 'lib/x.txt']);
});

test('listSnapshot: a tracked path that is another git repo now → failed', async () => {
  const root = repo({ 'a.txt': 'aaaa', lib: 'a file' });
  unlinkSync(path.join(root, 'lib'));
  renameSync(repo({ 'x.txt': 'xxxx' }), path.join(root, 'lib'));
  assert.deepEqual(await list(root), { error: 'failed' });
});

test('listSnapshot: a checked-out submodule gives its files and its status line; one that is not checked out gives failed', async () => {
  const lib = repo({ 'lib.txt': 'lib' });
  const root = repo({ 'a.txt': 'a' });
  git(root, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', lib, 'sub');
  git(root, 'commit', '-q', '-m', 'sub');
  const l = await list(root);
  assert.deepEqual(byPath(l)['sub/lib.txt'], ['100644', 3, sha('lib')]);
  assert.match(l.subs, new RegExp(`^ ${git(lib, 'rev-parse', 'HEAD')} sub`));
  git(root, 'submodule', 'deinit', '-q', '-f', 'sub');
  assert.deepEqual(await list(root), { error: 'failed' });
});

/** Makes a repo with the submodule `contracts`, which has the submodule `inner`, all checked out; gives its root. */
function nestedRepo() {
  const file = ['-c', 'protocol.file.allow=always'];
  const inner = repo({ 'in.txt': 'in' });
  const lib = repo({ 'lib.txt': 'lib', 'gone.txt': 'x', '.gitignore': '*.log\n' });
  git(lib, ...file, 'submodule', 'add', '-q', inner, 'inner');
  git(lib, 'commit', '-q', '-m', 'inner');
  const root = repo({ 'a.txt': 'a' });
  git(root, ...file, 'submodule', 'add', '-q', lib, 'contracts');
  git(root, ...file, 'submodule', 'update', '-q', '--init', '--recursive');
  git(root, 'commit', '-q', '-m', 'contracts');
  return root;
}
/** Gives the `files` lines of the subs text of the list of `root`. */
const filesLines = async (root) => (await list(root)).subs.split('\n').filter((l) => l.startsWith('files '));

test('listSnapshot: the edited, new, staged and deleted files of a submodule and of a nested one, as on the disk', async () => {
  const root = nestedRepo();
  const sub = path.join(root, 'contracts');
  writeFileSync(path.join(sub, 'lib.txt'), 'edited');
  writeFileSync(path.join(sub, 'new č.txt'), 'new');
  writeFileSync(path.join(sub, 'staged.txt'), 'staged');
  git(sub, 'add', 'staged.txt');
  writeFileSync(path.join(sub, 'run.log'), 'log');
  unlinkSync(path.join(sub, 'gone.txt'));
  writeFileSync(path.join(sub, 'inner', 'deep.txt'), 'deep');
  const got = byPath(await list(root));
  const want = { 'contracts/lib.txt': 'edited', 'contracts/new č.txt': 'new', 'contracts/staged.txt': 'staged',
    'contracts/inner/in.txt': 'in', 'contracts/inner/deep.txt': 'deep' };
  for (const [p, t] of Object.entries(want)) assert.deepEqual(got[p], ['100644', Buffer.byteLength(t), sha(t)], p);
  assert.deepEqual(Object.keys(got).sort(), ['.gitmodules', 'a.txt', 'contracts/.gitignore', 'contracts/.gitmodules', ...Object.keys(want)].sort());
});

test('listSnapshot: a submodule on another commit with one more edit gives the files of that commit with the edit', async () => {
  const root = nestedRepo();
  const sub = path.join(root, 'contracts');
  writeFileSync(path.join(sub, 'next.txt'), 'next');
  git(sub, 'add', 'next.txt');
  git(sub, 'commit', '-q', '-m', 'next');
  writeFileSync(path.join(sub, 'lib.txt'), 'edited');
  const l = await list(root);
  assert.deepEqual(byPath(l)['contracts/next.txt'], ['100644', 4, sha('next')]);
  assert.deepEqual(byPath(l)['contracts/lib.txt'], ['100644', 6, sha('edited')]);
  assert.match(l.subs, new RegExp(`^\\+${git(sub, 'rev-parse', 'HEAD')} contracts`));
});

test('listSnapshot: the files line of subs changes with each submodule edit only, and so does the install key', async () => {
  const root = nestedRepo();
  const first = await list(root);
  assert.match(first.subs, /\nfiles [0-9a-f]{64}\n$/);
  const entries = first.files.filter(([p]) => p.startsWith('contracts/')).map(([p, mode, , hash]) => [p, mode, hash]);
  assert.ok(first.subs.endsWith(`files ${sha(JSON.stringify(entries))}\n`), 'the digest uses the specified entries');
  const seen = await filesLines(root);
  assert.equal(seen.length, 1);
  assert.deepEqual(await filesLines(root), seen, 'the same tree');
  writeFileSync(path.join(root, 'a.txt'), 'changed');
  assert.deepEqual(await filesLines(root), seen, 'a change outside the submodule');
  for (const [p, t] of [['lib.txt', 'edited'], ['new.txt', 'new'], ['inner/in.txt', 'edited']]) {
    writeFileSync(path.join(root, 'contracts', p), t);
    const [line] = await filesLines(root);
    assert.ok(!seen.includes(line), p);
    seen.push(line);
  }
  chmodSync(path.join(root, 'contracts', 'lib.txt'), 0o755);
  const [modeLine] = await filesLines(root);
  assert.ok(!seen.includes(modeLine), 'a mode-only change changes the digest');
  const key = (subs) => installKeyOf('npm ci', ['a1b2c3'], subs);
  assert.notEqual(key((await list(root)).subs), key(first.subs));
});

test('listSnapshot: a git repo that is not tracked in the submodule, a submodule that is gone or a symlink → failed', async () => {
  const root = nestedRepo();
  const sub = path.join(root, 'contracts');
  const other = path.join(sub, 'other');
  renameSync(repo(), other);
  assert.deepEqual(await list(root), { error: 'failed' });
  rmSync(other, RM_RETRY);
  assert.ok((await list(root)).files, 'good again');
  const moved = path.join(tmp, 'moved-contracts');
  renameSync(sub, moved);
  assert.deepEqual(await list(root), { error: 'failed' });
  symlinkSync(moved, sub);
  assert.deepEqual(await list(root), { error: 'failed' });
});

test('listSnapshot: a folder that is no git repo → failed', async () => {
  const dir = path.join(tmp, 'plain');
  mkdirSync(dir);
  assert.deepEqual(await list(dir), { error: 'failed' });
});

test('listSnapshot: a file over the file limit → too big, not read; 50 files of 8 bytes with a limit of 10 pass', async (t) => {
  const big = repo({ 'big.txt': 'x'.repeat(11) });
  const open = t.mock.method(fsp, 'open');
  assert.deepEqual(await list(big, { file: 10 }), { error: 'too big' });
  assert.equal(open.mock.callCount(), 0);
  const many = repo(Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`f${i}.txt`, '12345678'])));
  const l = await list(many, { file: 10 });
  assert.equal(l.files.length, 50);
  assert.equal(l.bytes, 400);
});

test('a tracked path that is a FIFO now → failed; a FIFO behind an old lstat → changed; no hang', { timeout: 10000 }, async (t) => {
  const root = repo({ 'a.txt': 'aaaa' });
  const file = path.join(root, 'a.txt');
  const old = await fsp.lstat(file);
  unlinkSync(file);
  execFileSync('mkfifo', [file]);
  assert.equal(await readEntry(root, 'a.txt'), 'type');
  assert.deepEqual(await list(root), { error: 'failed' });
  t.mock.method(fsp, 'lstat', async () => old);
  assert.equal(await readEntry(root, 'a.txt'), 'changed');
});

test('readEntry: another file at the path after the open → changed; a file that is not there → changed', async (t) => {
  const root = repo({ 'a.txt': 'aaaa', 'b.txt': 'bbbb' });
  assert.equal(await readEntry(root, 'none.txt'), 'changed');
  const real = fsp.lstat;
  t.mock.method(fsp, 'lstat', async (p, o) => {
    // the second lstat (after the read) finds another file
    if (o?.bigint) renameSync(path.join(root, 'b.txt'), path.join(root, 'a.txt'));
    return real.call(fsp, p, o);
  });
  assert.equal(await readEntry(root, 'a.txt'), 'changed');
});

test('a folder that becomes a symlink to a folder outside the root: failed on the list, changed on a batch', async () => {
  const root = repo({ 'dir/a.txt': 'aaaa' });
  const l = await list(root);
  const outside = path.join(tmp, 'outside');
  renameSync(path.join(root, 'dir'), outside);
  symlinkSync(outside, path.join(root, 'dir'));
  assert.equal(await readEntry(root, 'dir/a.txt'), 'escape');
  assert.deepEqual(await list(root), { error: 'failed' });
  assert.deepEqual(await packBatch(root, l, [sha('aaaa')]), { error: 'changed' });
});

test('a tracked folder whose name got another letter case on the disk is listed and packed', async () => {
  const root = repo({ 'Src/a.txt': 'aaaa' });
  renameSync(path.join(root, 'Src'), path.join(root, 'src'));
  const l = await list(root);
  // git gives the old name on a disk that ignores the case (macOS), the new name on another disk
  assert.deepEqual(l.files?.map(([p, ...rest]) => [p.toLowerCase(), ...rest]), [['src/a.txt', '100644', 4, sha('aaaa')]]);
  assert.deepEqual(texts(await packBatch(root, l, [sha('aaaa')])), ['aaaa']);
});

test('packBatch: the want order, the batch limit, a large first file alone, and bad for an unknown SHA-256', async () => {
  const root = repo({ '1.txt': 'aaaa', '2.txt': 'bbbb', '3.txt': 'cccc', 'copy.txt': 'aaaa' });
  const l = await list(root);
  const want = [sha('cccc'), sha('aaaa'), sha('bbbb')];
  assert.deepEqual(texts(await packBatch(root, l, want)), ['cccc', 'aaaa', 'bbbb']);
  assert.deepEqual(texts(await packBatch(root, l, want, { limits: { batch: 10 } })), ['cccc', 'aaaa']);
  assert.deepEqual(texts(await packBatch(root, l, want, { limits: { batch: 3 } })), ['cccc']);
  assert.deepEqual(await packBatch(root, l, [sha('aaaa'), sha('other')]), { error: 'bad' });
});

test('packBatch: a file written again, a symlink with another target, a symlink that is a file now, another mode → changed', async () => {
  const root = repo({ 'a.txt': 'aaaa' });
  const [file, link] = [path.join(root, 'a.txt'), path.join(root, 'link')];
  symlinkSync('a.txt', link);
  const l = await list(root);
  assert.deepEqual(texts(await packBatch(root, l, [sha('a.txt'), sha('aaaa')])), ['a.txt', 'aaaa']);
  unlinkSync(link);
  symlinkSync('b.txt', link);
  assert.deepEqual(await packBatch(root, l, [sha('a.txt')]), { error: 'changed' });
  unlinkSync(link);
  writeFileSync(link, 'a.txt');
  assert.deepEqual(await packBatch(root, l, [sha('a.txt')]), { error: 'changed' });
  chmodSync(file, 0o755);
  assert.deepEqual(await packBatch(root, l, [sha('aaaa')]), { error: 'changed' });
  chmodSync(file, 0o644);
  writeFileSync(file, 'bbbb');
  assert.deepEqual(await packBatch(root, l, [sha('aaaa')]), { error: 'changed' });
});

test('nulSplit: one chunk and each cut give the same paths, also a cut inside a character', async () => {
  const paths = ['a.txt', 'dir/č.txt', 'b'];
  const all = Buffer.from(paths.map((p) => p + '\0').join(''));
  const read = async (chunks) => { const out = []; for await (const p of nulSplit(chunks)) out.push(p); return out; };
  assert.deepEqual(await read([all]), paths);
  for (let i = 0; i <= all.length; i++) assert.deepEqual(await read([all.subarray(0, i), all.subarray(i)]), paths, String(i));
  assert.deepEqual(await read([...all].map((b) => Buffer.from([b]))), paths);
  assert.deepEqual(await read([]), []);
});

/** Asks for the list until the build ends. */
async function ready(snaps, id, root) {
  for (let i = 0; i < 1000; i++) {
    const r = snaps.manifest(id, root);
    if (r.state !== 'building') return r;
    await new Promise((res) => setTimeout(res, 5));
  }
  throw new Error('the build did not end');
}
const tick = () => new Promise((r) => setImmediate(r));

test('makeSnaps: building, then ready; the parts of one run share a build; another pid gets a new one; batch and drop', async () => {
  const root = repo({ 'a.txt': 'aaaa' });
  let builds = 0;
  const snaps = makeSnaps({ gitRaw, list: (...a) => { builds++; return listSnapshot(...a); } });
  assert.deepEqual(snaps.manifest('100-1-1', root), { state: 'building' });
  assert.deepEqual(await snaps.batch('100-1-1', [sha('aaaa')]), { error: 'unknown' }, 'no list yet');
  assert.deepEqual(snaps.manifest('100-2-1', root), { state: 'building' }, 'joins the running build');
  const first = await ready(snaps, '100-1-1', root);
  assert.equal(first.state, 'ready');
  assert.deepEqual(byPath(first), { 'a.txt': ['100644', 4, sha('aaaa')] });
  assert.deepEqual(await ready(snaps, '100-2-1', root), first);
  assert.deepEqual(snaps.manifest('100-3-1', root), first, 'a late part gets the ready list at once');
  assert.equal(builds, 1);
  assert.deepEqual(texts(await snaps.batch('100-3-1', [sha('aaaa')])), ['aaaa']);
  writeFileSync(path.join(root, 'a.txt'), 'bbbb');
  assert.deepEqual(byPath(await ready(snaps, '200-1-1', root)), { 'a.txt': ['100644', 4, sha('bbbb')] });
  assert.equal(builds, 2);
  assert.deepEqual(await snaps.batch('100-1-1', [sha('aaaa')]), { error: 'changed' });
  snaps.drop('100-1-1');
  assert.deepEqual(await snaps.batch('100-1-1', [sha('aaaa')]), { error: 'unknown' });
});

test('makeSnaps: a too big list and a failed list; a list that throws is failed; the queue goes on', async () => {
  const answers = { '/a': async () => ({ error: 'too big' }), '/b': async () => { throw new Error('x'); }, '/c': async () => ({ bytes: 0, subs: '', files: [] }) };
  const snaps = makeSnaps({ gitRaw, list: (root) => answers[root]() });
  for (const [i, r] of ['/a', '/b', '/c'].entries()) snaps.manifest(`1-${i + 1}-1`, r);
  assert.deepEqual(await ready(snaps, '1-1-1', '/a'), { state: 'too big' });
  assert.deepEqual(await ready(snaps, '1-2-1', '/b'), { state: 'failed' });
  assert.equal((await ready(snaps, '1-3-1', '/c')).state, 'ready');
});

/** Gives makeSnaps() with a fake clock and a `list` hook that ends only when the test calls `end(root)`; `runs` is the start order. */
function held(parallel = 1) {
  let t = 0;
  const runs = [];
  const open = new Map();
  const list = (root, { signal }) => new Promise((resolve) => {
    runs.push(root);
    open.set(root, { signal, resolve });
    signal.addEventListener('abort', () => resolve({ error: 'failed' }));
  });
  const snaps = makeSnaps({ gitRaw, now: () => t, list, parallel });
  return { snaps, runs, move: (ms) => { t += ms; }, signal: (root) => open.get(root).signal,
    end: async (root) => { open.get(root).resolve({ bytes: 0, subs: '', files: [] }); await tick(); } };
}

test('makeSnaps: two roots build one after the other; a ready build is shared for keepMs; an id is forgotten after idleMs', async () => {
  const h = held();
  h.snaps.manifest('1-1-1', '/a');
  h.snaps.manifest('1-2-1', '/b');
  await tick();
  assert.deepEqual(h.runs, ['/a']);
  await h.end('/a');
  assert.deepEqual(h.runs, ['/a', '/b']);
  await h.end('/b');
  h.move(59999);
  assert.equal(h.snaps.manifest('1-3-1', '/a').state, 'ready');
  h.move(1);
  assert.equal(h.snaps.manifest('1-4-1', '/a').state, 'building', 'the ready build is 60 s old');
  assert.equal(h.snaps.manifest('1-1-1', '/a').state, 'ready', 'a known id keeps its list');
  h.move(599999);
  assert.equal(h.snaps.manifest('1-1-1', '/a').state, 'ready');
  h.move(1);
  assert.deepEqual(await h.snaps.batch('1-3-1', []), { error: 'unknown' }, 'no call for 10 min');
  h.move(599999);
  assert.deepEqual(await h.snaps.batch('1-1-1', []), { error: 'unknown' });
});

test('makeSnaps: 3 roots build at the same time, the fourth starts when one ends; a dropped build frees its place', async () => {
  const h3 = held(3);
  for (const [i, r] of ['/a', '/b', '/c', '/d', '/e'].entries()) h3.snaps.manifest(`${i + 1}-1-1`, r);
  await tick();
  assert.deepEqual(h3.runs, ['/a', '/b', '/c']);
  await h3.end('/b');
  assert.deepEqual(h3.runs, ['/a', '/b', '/c', '/d']);
  h3.snaps.drop('1-1-1');
  await tick();
  assert.deepEqual(h3.runs, ['/a', '/b', '/c', '/d', '/e']);
  assert.equal(h3.snaps.manifest('5-1-1', '/e').state, 'building');
  await h3.end('/e');
  assert.equal(h3.snaps.manifest('5-1-1', '/e').state, 'ready');
});

test('makeSnaps: a snapshot-only part shares no build with a normal part of the same run; two snapshot-only parts share one', async () => {
  const h = held();
  h.snaps.manifest('1-1-1', '/a');
  await tick();
  await h.end('/a');
  assert.equal(h.snaps.manifest('1-2-1', '/a', true).state, 'building', 'the ready list of the normal part can be old');
  await tick();
  await h.end('/a');
  assert.equal(h.snaps.manifest('1-3-1', '/a', true).state, 'ready');
  assert.equal(h.snaps.manifest('1-4-1', '/a').state, 'ready');
  assert.deepEqual(h.runs, ['/a', '/a']);
});

test('makeSnaps: a build whose ids were all dropped is stopped, and a waiting one is skipped', async () => {
  const h = held();
  h.snaps.manifest('1-1-1', '/a');
  h.snaps.manifest('1-2-1', '/a');
  h.snaps.manifest('1-3-1', '/b');
  h.snaps.manifest('1-4-1', '/c');
  await tick();
  h.snaps.drop('1-1-1');
  assert.equal(h.signal('/a').aborted, false, 'one id is left');
  h.snaps.drop('1-3-1');
  h.snaps.drop('1-2-1');
  assert.equal(h.signal('/a').aborted, true);
  await tick();
  assert.deepEqual(h.runs, ['/a', '/c'], 'the next build starts; the dropped /b never does');
  // the idle rule stops a build too
  h.move(600000);
  h.snaps.manifest('2-1-1', '/d');
  assert.equal(h.signal('/c').aborted, true);
  await tick();
  assert.deepEqual(h.runs, ['/a', '/c', '/d']);
});

test('makeSnaps: a drop while git submodule status hangs lets the next build start', { timeout: 10000 }, async () => {
  const root = repo({ 'a.txt': 'aaaa' });
  const asked = [];
  const snaps = makeSnaps({ parallel: 1, gitRaw: (r, args) => { asked.push(r); return r === '/slow' ? new Promise(() => {}) : gitRaw(r, args); } });
  snaps.manifest('1-1-1', '/slow');
  snaps.manifest('2-1-1', root);
  await tick();
  assert.deepEqual(asked, ['/slow']);
  snaps.drop('1-1-1');
  assert.equal((await ready(snaps, '2-1-1', root)).state, 'ready');
});

/** Lets every file count as settled: the clock of the module is 1 min ahead. Gives the count of the opened files. */
function settledReads(t) {
  const now = Date.now;
  t.mock.method(Date, 'now', () => now() + 60000);
  const open = t.mock.method(fsp, 'open');
  return () => { const c = open.mock.callCount(); open.mock.resetCalls(); return c; };
}

test('hashes: the next list of a root reads only the changed file, also with the same size and mtime', async (t) => {
  const reads = settledReads(t);
  const root = repo({ 'a.txt': 'aaaa', 'd/b.txt': 'bbbb', 'c.txt': 'cccc' });
  const hashes = new Map();
  const again = () => listSnapshot(root, { gitRaw, hashes });
  const first = await again();
  assert.equal(reads(), 3);
  assert.deepEqual(await again(), first);
  assert.equal(reads(), 0, 'nothing changed');
  const { atime, mtime } = statSync(path.join(root, 'a.txt'));
  writeFileSync(path.join(root, 'a.txt'), 'AAAA');
  utimesSync(path.join(root, 'a.txt'), atime, mtime);
  unlinkSync(path.join(root, 'c.txt'));
  writeFileSync(path.join(root, 'new.txt'), 'new');
  chmodSync(path.join(root, 'd/b.txt'), 0o755);
  assert.deepEqual(byPath(await again()), { 'a.txt': ['100644', 4, sha('AAAA')], 'd/b.txt': ['100755', 4, sha('bbbb')], 'new.txt': ['100644', 3, sha('new')] });
  assert.equal(reads(), 3);
  assert.deepEqual([...hashes.get(root).keys()].sort(), ['a.txt', 'd/b.txt', 'new.txt'], 'a deleted file leaves');
});

test('hashes: a file that changed just before the list is read again; the file limit counts for a kept file', async (t) => {
  const root = repo({ 'a.txt': 'aaaa' });
  const hashes = new Map();
  // the clock of the module says that the file is new
  const { ctimeMs } = statSync(path.join(root, 'a.txt'));
  const clock = t.mock.method(Date, 'now', () => ctimeMs + 1000);
  await listSnapshot(root, { gitRaw, hashes });
  assert.equal(hashes.get(root).size, 0);
  clock.mock.mockImplementation(() => ctimeMs + 3000);
  await listSnapshot(root, { gitRaw, hashes });
  assert.equal(hashes.get(root).size, 1);
  assert.deepEqual(await listSnapshot(root, { gitRaw, hashes, limits: { file: 3 } }), { error: 'too big' });
});

test('hashes: a kept file whose folder is a symlink to outside the root now → failed', async (t) => {
  settledReads(t);
  const root = repo({ 'a.txt': 'aaaa', 'd/b.txt': 'bbbb' });
  const hashes = new Map();
  assert.equal((await listSnapshot(root, { gitRaw, hashes })).files.length, 2);
  const outside = path.join(tmp, 'moved-out');
  renameSync(path.join(root, 'd'), outside);
  symlinkSync(outside, path.join(root, 'd'));
  assert.deepEqual(await listSnapshot(root, { gitRaw, hashes }), await list(root), 'the same answer as with no kept hash');
});

test('hashes: only the last 16 roots stay, and makeSnaps() uses the kept hashes for another run', async (t) => {
  const reads = settledReads(t);
  const root = repo({ 'a.txt': 'aaaa' });
  const hashes = new Map(Array.from({ length: 16 }, (_, i) => [`/old-${i}`, new Map()]));
  await listSnapshot(root, { gitRaw, hashes });
  assert.equal(hashes.size, 16);
  assert.ok(!hashes.has('/old-0') && hashes.has('/old-1') && hashes.has(root));
  reads();
  const snaps = makeSnaps({ gitRaw });
  const first = await ready(snaps, '100-1-1', root);
  assert.equal(reads(), 1);
  assert.deepEqual(await ready(snaps, '200-1-1', root), first);
  assert.equal(reads(), 0);
});

test('listSnapshot: an aborted signal → failed', async () => {
  const root = repo({ 'a.txt': 'aaaa' });
  const stop = new AbortController();
  stop.abort();
  assert.deepEqual(await listSnapshot(root, { gitRaw, signal: stop.signal }), { error: 'failed' });
  assert.deepEqual(readdirSync(root).sort(), ['.git', 'a.txt']);
});
