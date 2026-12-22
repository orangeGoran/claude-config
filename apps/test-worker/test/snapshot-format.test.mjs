import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { entryOk, listOk, packRecords, readRecords, SNAP_BATCH_MAX, SNAP_FILE_MAX, SNAP_MODES, SNAP_WANT_MAX } from '../snapshot-format.mjs';

const HEX = 'a'.repeat(64);
const sha = (b) => createHash('sha256').update(b).digest('hex');
/** Gives a list entry of a path. */
const entry = (p, size = 1) => [p, '100644', size, HEX];
/** Gives a list of the paths, each with a 1-byte file. */
const list = (...paths) => ({ bytes: paths.length, subs: '', files: paths.map((p) => entry(p)) });

test('the limits: 128 MB for a file, 8 MB for a batch, 4096 values in a request, three modes', () => {
  assert.equal(SNAP_FILE_MAX, 128 * 1024 * 1024);
  assert.equal(SNAP_BATCH_MAX, 8 * 1024 * 1024);
  assert.equal(SNAP_WANT_MAX, 4096);
  assert.deepEqual(SNAP_MODES, ['100644', '100755', '120000']);
});

test('entryOk: a good entry passes; each bad path is refused', () => {
  assert.equal(entryOk(['src/a.mjs', '100644', 12, HEX]), true);
  for (const p of ['.gitignore', '.github/x.yml', 'a b/č.txt', 'a*b.txt', '..a/b', 'x'.repeat(4096)]) assert.equal(entryOk(entry(p)), true, p);
  for (const p of ['', '../a', 'a/../b', '/etc/x', 'a//b', 'a/', 'a/./b', 'a\\b', '.git', '.git/config', 'sub/.GIT/x', '.git./x', '.git /x',
    '.g\u200cit/x', '\ufeffa', 'a\u202eb', 'a\u206ab', 'a\ufffdb', 'a\0b', 'x'.repeat(4097), 5, null]) {
    assert.equal(entryOk(entry(p)), false, JSON.stringify(p));
  }
});

test('entryOk: a bad mode, size, SHA-256 or shape is refused', () => {
  assert.equal(entryOk(['a', '160000', 1, HEX]), false);
  assert.equal(entryOk(['a', 100644, 1, HEX]), false);
  assert.equal(entryOk(['a', '100644', SNAP_FILE_MAX, HEX]), true);
  assert.equal(entryOk(['a', '100644', SNAP_FILE_MAX + 1, HEX]), false);
  assert.equal(entryOk(['a', '100644', 11, HEX], { file: 10 }), false);
  for (const size of [-1, 1.5, '1', NaN]) assert.equal(entryOk(['a', '100644', size, HEX]), false, String(size));
  for (const s of ['A'.repeat(64), 'a'.repeat(63), HEX + '\n', null]) assert.equal(entryOk(['a', '100644', 1, s]), false, String(s));
  assert.equal(entryOk(['a', '100644', 1]), false);
  assert.equal(entryOk(null), false);
});

test('listOk: a good list comes back; a path twice, a file that is a folder, a wrong sum or a bad subs give null', () => {
  const good = list('a.txt', 'b/c', 'b/d/e', 'b.txt');
  assert.deepEqual(listOk({ ...good, other: 1 }), good);
  assert.deepEqual(listOk({ bytes: 0, subs: '', files: [] }), { bytes: 0, subs: '', files: [] });
  assert.equal(listOk(list('A.txt', 'a.txt')), null);
  assert.equal(listOk(list('\u00e9.txt', 'e\u0301.txt')), null, 'the same name in NFC and NFD');
  assert.equal(listOk(list('a', 'a/b')), null);
  assert.equal(listOk(list('a/b/c/d', 'a/x', 'A/b')), null, 'a parent folder two levels up, in another case');
  assert.equal(listOk({ ...good, bytes: 5 }), null);
  assert.equal(listOk({ ...good, subs: null }), null);
  assert.equal(listOk({ ...good, subs: 'x'.repeat(1024 * 1024 + 1) }), null);
  assert.equal(listOk({ ...good, files: {} }), null);
  assert.equal(listOk(list('a', '../b')), null);
  assert.equal(listOk(null), null);
});

test('listOk: 150,000 entries of 2 GB in total pass (no limit on the count or the sum)', () => {
  const n = 150000;
  const size = Math.ceil(2 * 1024 ** 3 / n);
  const files = Array.from({ length: n }, (_, i) => entry(`dir${i % 300}/sub${i % 7}/file${i}.txt`, size));
  assert.equal(listOk({ bytes: n * size, subs: '', files })?.files.length, n);
});

test('readRecords(packRecords(x)) gives x back, also with a 0-byte file and bytes that look like a header', () => {
  const items = [Buffer.from('hello\n'), Buffer.alloc(0), Buffer.from([0, 255, 10, 13]), Buffer.from(`${HEX}\n3\nabc`)]
    .map((bytes) => ({ sha256: sha(bytes), bytes }));
  const back = readRecords(packRecords(items));
  assert.deepEqual(back.map((r) => [r.sha256, r.bytes.toString('hex')]), items.map((r) => [r.sha256, r.bytes.toString('hex')]));
  assert.deepEqual(readRecords(Buffer.alloc(0)), []);
});

test('record bytes follow the wire format independently of the reader and writer', () => {
  const wire = Buffer.concat([Buffer.from(`${HEX}\n3\n`), Buffer.from([0, 10, 255]), Buffer.from(`${'b'.repeat(64)}\n0\n`)]);
  const items = [{ sha256: HEX, bytes: Buffer.from([0, 10, 255]) }, { sha256: 'b'.repeat(64), bytes: Buffer.alloc(0) }];
  assert.deepEqual(packRecords(items), wire);
  assert.deepEqual(readRecords(wire), items);
});

test('readRecords: a cut record, a size past the end or a bad header gives null', () => {
  const buf = packRecords([{ sha256: HEX, bytes: Buffer.from('hello') }]);
  for (const cut of [1, 5, 7, 40, buf.length - 1]) assert.equal(readRecords(buf.subarray(0, buf.length - cut)), null, String(cut));
  for (const text of [`${HEX}\n6\nhello`, `${HEX}\n-1\nhello`, `${HEX}\n\nhello`, `${HEX}\n05\nhello`, `${HEX} 5\nhello`,
    `${'A'.repeat(64)}\n5\nhello`, `${HEX}\n99999999999999999999\nhello`]) assert.equal(readRecords(Buffer.from(text)), null, text);
});
