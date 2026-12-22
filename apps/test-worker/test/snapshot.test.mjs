// Tests of the worker side of a snapshot (snapshot.mjs): the folder functions, the need list, the download and the
// build, with a fake request function and temp folders.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import {
  existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, statSync, symlinkSync, utimesSync, writeFileSync,
} from 'node:fs';
import { dropSnapFolder, giveBackSnap, runSnapshot, snapFolderOf, snapFolders, snapLogOf, takeSnapFolder } from '../snapshot.mjs';
import { packRecords } from '../snapshot-format.mjs';
import { fixture } from './worker-helpers.mjs';

const f = fixture('test-worker-snapshot-');
after(f.cleanup);
const MB = 1024 * 1024;
const KEY = '3f2a1b9c0d4e';
const shaOf = (s) => createHash('sha256').update(s).digest('hex');
const read = (...p) => readFileSync(path.join(...p), 'utf8');

/** Gives the list of `files` (`{ <path>: <text> or [<text>, <mode>] }`) and a Map of SHA-256 → bytes. */
function listOf(files, subs = '') {
  const contents = new Map();
  let bytes = 0;
  const entries = Object.entries(files).map(([p, v]) => {
    const [text, mode] = Array.isArray(v) ? v : [v, '100644'];
    const b = Buffer.from(text);
    contents.set(shaOf(b), b);
    bytes += b.length;
    return [p, mode, b.length, shaOf(b)];
  });
  return { list: { bytes, subs, files: entries }, contents };
}

/** Gives a files answer (200) with the records of the SHA-256 values. */
const batchOf = (contents, shas) => ({ status: 200, raw: gzipSync(packRecords(shas.map((sha256) => ({ sha256, bytes: contents.get(sha256) })))) });

/**
 * Makes a snapshot folder with a `run(files, over)` that runs one job against a fake request function. `over.manifest(n)`
 * and `over.files(n, want)` replace an answer; the other keys go to runSnapshot(). Gives the result with the calls.
 */
function bench() {
  const home = mkdtempSync(path.join(f.tmp, 'home-'));
  const folder = path.join(home, '1');
  mkdirSync(folder);
  let n = 0;
  const run = async (files, { manifest, files: filesOf, subs, stage = path.join(home, `stage-${++n}`), ...over } = {}) => {
    const { list, contents } = listOf(files, subs);
    const calls = { manifest: [], files: [], build: 0 };
    const request = async (method, route, data, timeoutMs, opts) => {
      if (route.startsWith('/worker/manifest?')) {
        calls.manifest.push({ method, route, timeoutMs, opts });
        return (await manifest?.(calls.manifest.length)) ?? { status: 200, raw: Buffer.from(JSON.stringify(list)) };
      }
      calls.files.push({ method, route, want: data.want, timeoutMs, opts });
      return (await filesOf?.(calls.files.length, data.want, contents)) ?? batchOf(contents, data.want);
    };
    const r = await runSnapshot({
      request, q: 'name=mini', job: { id: '100-1-1' }, folder, stage, env: process.env, onBuild: () => { calls.build++; }, sleep: async () => {}, ...over,
    });
    return { ...r, calls };
  };
  const git = (...args) => f.git(folder, ...args);
  return { home, folder, run, git };
}

test('takeSnapFolder, giveBackSnap, dropSnapFolder: a new number, the lowest free one, never a used number', () => {
  const home = mkdtempSync(path.join(f.tmp, 'home-'));
  const snaps = { free: {}, next: {} };
  const at = (n, ext = '') => snapFolderOf(home, KEY, n) + ext;
  assert.equal(takeSnapFolder(home, snaps, KEY), 1);
  assert.equal(takeSnapFolder(home, snaps, KEY), 2);
  assert.ok(statSync(at(1)).isDirectory());
  assert.ok(existsSync(at(1, '.busy')));
  giveBackSnap(home, snaps, KEY, 2);
  giveBackSnap(home, snaps, KEY, 1);
  assert.deepEqual(snaps.free[KEY], [1, 2]);
  assert.ok(!existsSync(at(1, '.busy')));
  assert.equal(takeSnapFolder(home, snaps, KEY), 1);
  mkdirSync(path.join(home, 'logs'));
  for (const p of [at(1, '.install-key'), at(1, '.manifest.json'), snapLogOf(home, KEY, 1)]) writeFileSync(p, 'x');
  dropSnapFolder(home, KEY, 1, { keepLog: true });
  for (const p of [at(1), at(1, '.busy'), at(1, '.install-key'), at(1, '.manifest.json')]) assert.ok(!existsSync(p), p);
  assert.ok(existsSync(snapLogOf(home, KEY, 1)));
  dropSnapFolder(home, KEY, 1);
  assert.ok(!existsSync(snapLogOf(home, KEY, 1)));
  assert.equal(takeSnapFolder(home, snaps, KEY), 2);
  assert.equal(takeSnapFolder(home, snaps, KEY), 3);
  assert.equal(takeSnapFolder(home, { free: {}, next: {} }, KEY), 4, 'the next file holds the number');
});

test('snapFolders: a busy folder goes with its files, a mark with no folder and an old log go, the good ones stay', () => {
  const home = mkdtempSync(path.join(f.tmp, 'home-'));
  const dir = path.join(home, 'snaps', KEY);
  for (const d of ['1', '2', '10']) mkdirSync(path.join(dir, d), { recursive: true });
  for (const nm of ['1.manifest.json', '1.install-key', '2.busy', '2.manifest.json', '2.install-key', '7.busy', '8.manifest.json']) writeFileSync(path.join(dir, nm), '');
  const logs = path.join(home, 'logs');
  mkdirSync(logs);
  for (const nm of [`snap-${KEY}-1-setup.log`, `snap-${KEY}-2-setup.log`, `${KEY}-2-setup.log`]) writeFileSync(path.join(logs, nm), '');
  assert.deepEqual(snapFolders(home, () => {}), { free: { [KEY]: [1, 10] }, next: { [KEY]: 11 } });
  for (const nm of ['2', '2.busy', '2.manifest.json', '2.install-key', '7.busy', '8.manifest.json']) assert.ok(!existsSync(path.join(dir, nm)), nm);
  assert.ok(existsSync(path.join(dir, '1.manifest.json')));
  assert.ok(existsSync(path.join(dir, '1.install-key')));
  assert.ok(existsSync(path.join(logs, `snap-${KEY}-1-setup.log`)));
  assert.ok(!existsSync(path.join(logs, `snap-${KEY}-2-setup.log`)));
  assert.ok(existsSync(path.join(logs, `${KEY}-2-setup.log`)), 'the log of a warm folder is not of this function');
  assert.deepEqual(snapFolders(mkdtempSync(path.join(f.tmp, 'home-')), () => {}), { free: {}, next: {} });
});

test('the first job: all files, the modes, a symlink, the subs and the requests', async () => {
  const b = bench();
  const r = await b.run({ 'src/a.js': 'a\n', 'run.sh': ['#!/bin/sh\n', '100755'], link: ['src/a.js', '120000'], empty: '' }, { subs: ' abc sub (v1)\n' });
  assert.equal(r.result, 'ok');
  assert.equal(r.subs, ' abc sub (v1)\n');
  assert.equal(r.calls.build, 1);
  assert.equal(read(b.folder, 'src/a.js'), 'a\n');
  assert.equal(read(b.folder, 'empty'), '');
  assert.equal(statSync(path.join(b.folder, 'run.sh')).mode & 0o777, 0o755);
  assert.equal(statSync(path.join(b.folder, 'src/a.js')).mode & 0o777, 0o644);
  assert.equal(readlinkSync(path.join(b.folder, 'link')), 'src/a.js');
  assert.equal(r.calls.files.length, 1);
  const [c] = r.calls.files;
  assert.deepEqual([c.method, c.route, c.timeoutMs, c.opts.rawMax], ['POST', '/worker/files?id=100-1-1&name=mini', 120000, 129 * MB]);
  assert.equal(r.calls.manifest[0].route, '/worker/manifest?id=100-1-1&name=mini');
  assert.equal(b.git('status', '--porcelain'), '');
});

test('rawMax: the larger of the batch and the file limit + 1 MB, also with a batch limit above the file limit', async () => {
  const b = bench();
  // 3 MB in one answer: more than the file limit + 1 MB, less than the batch limit + 1 MB
  const files = Object.fromEntries(['x', 'y', 'z'].map((c) => [c, c.repeat(MB)]));
  const r = await b.run(files, { limits: { file: MB, batch: 4 * MB } });
  assert.equal(r.result, 'ok');
  assert.equal(r.calls.files[0].opts.rawMax, 5 * MB);
  assert.equal((await b.run({ x: 'x' }, { limits: { file: 2 * MB, batch: 10 }, files: (n, want, c) => batchOf(c, want) })).calls.files[0].opts.rawMax, 3 * MB);
});

test('an answer with only some of the files → the rest is asked again', async () => {
  const b = bench();
  const r = await b.run({ a: '1', b: '2', c: '3' }, { files: (n, want, c) => batchOf(c, want.slice(0, 1)) });
  assert.equal(r.result, 'ok');
  assert.deepEqual(r.calls.files.map((c) => c.want.length), [3, 2, 1]);
});

test('a rename and a swap need no download', async () => {
  const b = bench();
  await b.run({ 'a.js': 'same\n', p: 'P', q: 'Q' });
  const r = await b.run({ 'b.js': 'same\n', p: 'Q', q: 'P' });
  assert.equal(r.result, 'ok');
  assert.equal(r.calls.files.length, 0);
  assert.equal(read(b.folder, 'b.js'), 'same\n');
  assert.ok(!existsSync(path.join(b.folder, 'a.js')));
  assert.equal(read(b.folder, 'p') + read(b.folder, 'q'), 'QP');
});

test('a file in place keeps its change time; a changed file with the same size and time is asked again; a mode change is written', async () => {
  const b = bench();
  const files = { keep: 'keep', edit: 'good', mode: 'm' };
  await b.run(files);
  const old = new Date('2026-01-02T03:04:05Z');
  for (const p of ['keep', 'edit']) utimesSync(path.join(b.folder, p), old, old);
  writeFileSync(path.join(b.folder, 'edit'), 'evil');
  utimesSync(path.join(b.folder, 'edit'), old, old);
  const r = await b.run({ ...files, mode: ['m', '100755'] });
  assert.equal(r.result, 'ok');
  assert.deepEqual(r.calls.files.map((c) => c.want), [[shaOf('good')]]);
  assert.equal(statSync(path.join(b.folder, 'keep')).mtimeMs, old.getTime());
  assert.equal(read(b.folder, 'edit'), 'good');
  assert.equal(statSync(path.join(b.folder, 'mode')).mode & 0o777, 0o755);
});

test('a file becomes a folder, a folder becomes a file, an empty folder goes', async () => {
  const b = bench();
  await b.run({ a: 'file', 'd/x': 'x', 'gone/deep/y': 'y' });
  assert.equal((await b.run({ 'a/b': 'b', d: 'now a file' })).result, 'ok');
  assert.equal(read(b.folder, 'a/b'), 'b');
  assert.equal(read(b.folder, 'd'), 'now a file');
  assert.ok(!existsSync(path.join(b.folder, 'gone')));
});

test('three builds → a git repo with one commit and no remote', async () => {
  const b = bench();
  for (const v of ['1', '2', '3']) assert.equal((await b.run({ a: v })).result, 'ok');
  assert.equal(b.git('rev-list', '--count', 'HEAD'), '1');
  assert.equal(b.git('remote'), '');
  assert.equal(b.git('show', 'HEAD:a'), '3');
});

test('a file and an ignore line that a test added are gone after the next build; ignored output stays', async () => {
  const b = bench();
  const files = { '.gitignore': 'node_modules/\n', a: 'a' };
  await b.run(files);
  writeFileSync(path.join(b.folder, 'junk.txt'), 'junk');
  writeFileSync(path.join(b.folder, '.gitignore'), 'node_modules/\njunk.txt\n');
  mkdirSync(path.join(b.folder, 'node_modules'));
  writeFileSync(path.join(b.folder, 'node_modules', 'marker'), 'ok');
  assert.equal((await b.run(files)).result, 'ok');
  assert.equal(read(b.folder, '.gitignore'), 'node_modules/\n');
  assert.ok(!existsSync(path.join(b.folder, 'junk.txt')));
  assert.equal(read(b.folder, 'node_modules/marker'), 'ok');
});

test('the commit has exactly the paths of the list: an ignored one, and a name with a * as a plain name', async () => {
  const b = bench();
  assert.equal((await b.run({ '.gitignore': 'dist/\nab.txt\n', 'dist/keep.js': 'k', 'a*b.txt': 'star', ':(top)x': 'magic' })).result, 'ok');
  writeFileSync(path.join(b.folder, 'ab.txt'), 'ignored, not in the list');
  assert.equal((await b.run({ '.gitignore': 'dist/\nab.txt\n', 'dist/keep.js': 'k', 'a*b.txt': 'star', ':(top)x': 'magic' })).result, 'ok');
  assert.deepEqual(b.git('ls-files', '-z').split('\0').filter(Boolean).sort(), ['.gitignore', ':(top)x', 'a*b.txt', 'dist/keep.js']);
  assert.ok(existsSync(path.join(b.folder, 'ab.txt')));
});

test('a folder with two letter cases, and a folder that got another case: each file of the list stays and is in the commit', async () => {
  const b = bench();
  const stays = async (files, name) => {
    assert.equal((await b.run(files)).result, 'ok', name);
    for (const [p, text] of Object.entries(files)) assert.ok(existsSync(path.join(b.folder, p)) && read(b.folder, p) === text, `${name}: ${p}`);
    assert.deepEqual(b.git('ls-files', '-z').split('\0').filter(Boolean).sort(), Object.keys(files).sort(), name);
  };
  // git keeps `Src/a.txt`; the disk folder of the run is `src`, so a new file is `src/new.txt`
  await stays({ '.gitignore': 'out/\n', 'Src/a.txt': 'a', 'src/new.txt': 'new' }, 'two cases');
  // the ignored output keeps the old folder name on a disk that ignores the case
  mkdirSync(path.join(b.folder, 'Src', 'out'), { recursive: true });
  writeFileSync(path.join(b.folder, 'Src', 'out', 'x'), 'x');
  await stays({ '.gitignore': 'out/\n', 'src/a.txt': 'a', 'src/new.txt': 'new' }, 'renamed');
});

test('a file name in the decomposed Unicode form stays and is in the commit', async () => {
  const b = bench();
  const name = 'cafe\u0301.txt';
  assert.equal((await b.run({ [name]: 'x', a: 'a' })).result, 'ok');
  assert.ok(existsSync(path.join(b.folder, name)));
  assert.equal(b.git('ls-tree', '--name-only', '-z', 'HEAD').split('\0').filter(Boolean).length, 2);
});

test('a git repo that a test made in a folder of the list: the files of the folder stay and are in the commit', async () => {
  const b = bench();
  const files = { a: 'a', 'fixture/x.txt': 'x' };
  await b.run(files);
  const inner = path.join(b.folder, 'fixture');
  f.git(inner, 'init', '-q');
  f.git(inner, 'add', '.');
  f.git(inner, '-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test', 'commit', '-q', '-m', 'inner');
  assert.equal((await b.run(files)).result, 'ok');
  assert.ok(existsSync(path.join(inner, 'x.txt')));
  assert.deepEqual(b.git('ls-tree', '-r', '--name-only', '-z', 'HEAD').split('\0').filter(Boolean), ['a', 'fixture/x.txt']);
});

test('a folder that a test replaced by a symlink → snapFailed, and nothing is written behind it', async () => {
  const b = bench();
  await b.run({ 'src/a': 'a' });
  const outside = mkdtempSync(path.join(f.tmp, 'outside-'));
  writeFileSync(path.join(outside, 'a'), 'mine');
  f.git(b.folder, 'rm', '-r', '-q', 'src');
  symlinkSync(outside, path.join(b.folder, 'src'));
  const r = await b.run({ 'src/a': 'a' });
  assert.equal(r.result, 'snapFailed');
  assert.deepEqual(r.calls.files.map((c) => c.want), [[shaOf('a')]], 'a file behind a symlink does not count');
  assert.equal(r.calls.build, 1);
  assert.equal(read(outside, 'a'), 'mine');
  // a path that left the list behind a symlink is not deleted there
  assert.equal((await b.run({ b: 'b' })).result, 'ok');
  assert.equal(read(outside, 'a'), 'mine');
});

test('202 answers: asked again with no limit; stopped while it waits → stop', async () => {
  const b = bench();
  let naps = 0;
  const r = await b.run({ a: 'a' }, { manifest: (n) => (n <= 20 ? { status: 202, raw: Buffer.from('{}') } : null), sleep: async (ms) => { assert.equal(ms, 1000); naps++; } });
  assert.equal(r.result, 'ok');
  assert.equal(naps, 20);
  let stop = false;
  const s = await b.run({ a: 'b' }, { manifest: (n) => { stop = n === 3; return { status: 202, raw: Buffer.from('{}') }; }, stopped: () => stop });
  assert.deepEqual([s.result, s.calls.manifest.length, s.calls.build], ['stop', 3, 0]);
});

test('each refusal before the build: the result, no onBuild and the folder as it was', async () => {
  const b = bench();
  await b.run({ a: 'old' });
  const before = read(b.home, '1.manifest.json');
  const json = (status, body) => ({ status, raw: Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)) });
  const throws = () => { throw new Error('too big'); };
  const blocked = path.join(b.home, 'stage-blocked');
  mkdirSync(path.join(blocked, shaOf('new')), { recursive: true });
  const cases = [
    ['list 410', { manifest: () => json(410, {}) }, 'stop'],
    ['list 404', { manifest: () => json(404, {}) }, 'stop'],
    ['list 413', { manifest: () => json(413, {}) }, 'snapTooBig'],
    ['list 422', { manifest: () => json(422, {}) }, 'snapFailed'],
    ['list throws', { manifest: throws }, 'snapFailed'],
    ['bad JSON', { manifest: () => json(200, '{"bytes":') }, 'snapFailed'],
    ['a path outside', { manifest: () => json(200, listOf({ '../x': 'x' }).list) }, 'snapFailed'],
    ['files 410', { files: () => json(410, {}) }, 'stop'],
    ['files 404', { files: () => json(404, {}) }, 'stop'],
    ['files 409', { files: () => json(409, {}) }, 'snapChanged'],
    ['files 500', { files: () => json(500, {}) }, 'snapFailed'],
    ['files throws', { files: throws }, 'snapFailed'],
    ['not gzip', { files: () => json(200, 'plain') }, 'snapFailed'],
    ['no records', { files: () => ({ status: 200, raw: gzipSync('') }) }, 'snapFailed'],
    ['other bytes', { files: (n, [sha256]) => ({ status: 200, raw: gzipSync(packRecords([{ sha256, bytes: Buffer.from('bad') }])) }) }, 'snapFailed'],
    ['not asked', { files: () => ({ status: 200, raw: gzipSync(packRecords([{ sha256: shaOf('zzz'), bytes: Buffer.from('zzz') }])) }) }, 'snapFailed'],
    ['stage write error', { stage: blocked }, 'snapFailed'],
  ];
  for (const [name, over, result] of cases) {
    const r = await b.run({ a: 'new' }, over);
    assert.equal(r.result, result, name);
    assert.equal(r.calls.build, 0, name);
    assert.equal(read(b.folder, 'a'), 'old', name);
    assert.equal(read(b.home, '1.manifest.json'), before, name);
  }
});

test('a refusal in the build: onBuild was called once and the old list is gone', async () => {
  const b = bench();
  await b.run({ a: 'old' });
  // a symlink that a test made, where the new list has a folder
  symlinkSync('nowhere', path.join(b.folder, 'dir'));
  const r = await b.run({ a: 'new', 'dir/x': 'x' });
  assert.equal(r.result, 'snapFailed');
  assert.equal(r.calls.build, 1);
  assert.ok(!existsSync(path.join(b.home, '1.manifest.json')));
});

test('the git environment of the worker does not reach the build', async () => {
  const b = bench();
  const other = mkdtempSync(path.join(f.tmp, 'other-'));
  const r = await b.run({ a: 'a' }, { env: { ...process.env, GIT_DIR: path.join(other, 'x.git'), GIT_INDEX_FILE: path.join(other, 'index') } });
  assert.equal(r.result, 'ok');
  assert.ok(lstatSync(path.join(b.folder, '.git')).isDirectory());
  assert.ok(!existsSync(path.join(other, 'x.git')));
  assert.equal(b.git('log', '--format=%an <%ae> %s'), 'test-worker <test-worker@example.invalid> snapshot');
});
