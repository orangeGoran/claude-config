import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { settled, fileStamp, folderNames, rowMemory } from '../core/row-memory.mjs';

let dir;
beforeEach(() => { dir = mkdtempSync(path.join(os.tmpdir(), 'row-memory-')); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));
/** Sets the mtime of `file` to `s` seconds ago. */
const age = (file, s) => { const t = new Date(Math.floor(Date.now() / 1000 - s) * 1000); utimesSync(file, t, t); return t; };

test('settled and fileStamp: the 2 s rule, a missing file, and a key that follows mtime and size', () => {
  assert.equal(settled(Date.now() - 2000), true);
  assert.equal(settled(Date.now() - 1000), false);
  const file = path.join(dir, 'a.txt');
  assert.equal(fileStamp(file), null);
  writeFileSync(file, 'a');
  const at = age(file, 60), first = fileStamp(file);
  assert.equal(first.mtimeMs, at.getTime());
  writeFileSync(file, 'ab');
  utimesSync(file, at, at);
  const longer = fileStamp(file);
  assert.notEqual(longer.key, first.key, 'another size');
  age(file, 120);
  assert.notEqual(fileStamp(file).key, longer.key, 'another mtime');
});

test('fileStamp changes when a file is replaced with the same size and mtime', () => {
  const file = path.join(dir, 'a.txt'), replacement = path.join(dir, 'replacement.txt');
  writeFileSync(file, 'abc');
  const at = age(file, 60), first = fileStamp(file);
  writeFileSync(replacement, 'xyz');
  utimesSync(replacement, at, at);
  renameSync(replacement, file);
  const next = fileStamp(file);
  assert.equal(next.mtimeMs, first.mtimeMs);
  assert.notEqual(next.key, first.key);
});

test('folderNames: a missing folder and a file give an empty Set', () => {
  const names = folderNames()();
  assert.deepEqual(names(path.join(dir, 'absent')), new Set());
  writeFileSync(path.join(dir, 'file'), '');
  assert.deepEqual(names(path.join(dir, 'file')), new Set());
});

test('folderNames: a settled folder is read again only when its mtime changes', () => {
  const pass = folderNames(), sub = path.join(dir, 'sub');
  mkdirSync(sub);
  writeFileSync(path.join(sub, 'one'), '');
  const at = age(sub, 60);
  assert.deepEqual(pass()(sub), new Set(['one']));
  writeFileSync(path.join(sub, 'two'), '');
  utimesSync(sub, at, at);
  assert.deepEqual(pass()(sub), new Set(['one']), 'the same mtime: not read again');
  age(sub, 120);
  assert.deepEqual(pass()(sub), new Set(['one', 'two']));
  // a removed folder forgets its names
  rmSync(sub, { recursive: true });
  assert.deepEqual(pass()(sub), new Set());
});

test('folderNames: a folder that changed just now is read in each pass, and one pass keeps its first answer', () => {
  const pass = folderNames(), sub = path.join(dir, 'sub');
  mkdirSync(sub);
  const at = age(sub, 0), names = pass();
  assert.deepEqual(names(sub), new Set());
  writeFileSync(path.join(sub, 'one'), '');
  assert.deepEqual(names(sub), new Set(), 'the same pass');
  utimesSync(sub, at, at);
  assert.deepEqual(pass()(sub), new Set(['one']), 'the same mtime, but not settled at the last read');
});

test('rowMemory.get: the same sig gives the value; another sig, a changed and a removed transcript folder give null', () => {
  const mem = rowMemory(), transcriptDir = path.join(dir, 'sub');
  mkdirSync(transcriptDir);
  const value = { transcriptDir, n: 1 };
  const keep = () => { mkdirSync(transcriptDir, { recursive: true }); age(transcriptDir, 60); mem.set('demo', 'a', 's1', value, 60000); };
  keep();
  assert.equal(mem.get('demo', 'a', 's1'), value);
  assert.equal(mem.get('demo', 'b', 's1'), null);
  assert.equal(mem.get('other', 'a', 's1'), null);
  assert.equal(mem.get('demo', 'a', 's2'), null);
  assert.equal(mem.get('demo', 'a', 's1'), null, 'the entry is gone');
  keep();
  age(transcriptDir, 120);
  assert.equal(mem.get('demo', 'a', 's1'), null);
  keep();
  rmSync(transcriptDir, { recursive: true });
  assert.equal(mem.get('demo', 'a', 's1'), null);
  // a folder that is missing at set() and comes later
  mem.set('demo', 'a', 's1', value, 60000);
  assert.equal(mem.get('demo', 'a', 's1'), value);
  mkdirSync(transcriptDir);
  assert.equal(mem.get('demo', 'a', 's1'), null);
});

test('rowMemory: a value ends after ms, plus the random part', () => {
  let t = 0;
  for (const [random, last] of [[0, 59999], [0.5, 89999]]) {
    const mem = rowMemory({ now: () => t, random: () => random });
    t = 0;
    mem.set('demo', 'a', 's', { n: 1 }, 60000);
    t = last;
    assert.deepEqual(mem.get('demo', 'a', 's'), { n: 1 });
    t = last + 1;
    assert.equal(mem.get('demo', 'a', 's'), null);
  }
});

test('rowMemory.set keeps nothing when the transcript folder changed just now, and removes the old value', () => {
  const mem = rowMemory();
  age(dir, 60);
  mem.set('demo', 'a', 's', { transcriptDir: dir, n: 1 }, 60000);
  const now = new Date();
  utimesSync(dir, now, now);
  mem.set('demo', 'a', 's', { transcriptDir: dir, n: 2 }, 60000);
  assert.equal(mem.get('demo', 'a', 's'), null);
});

test('rowMemory: prune removes only the missing slugs of its own project, drop removes one', () => {
  const mem = rowMemory();
  for (const [p, s] of [['demo', 'a'], ['demo', 'b'], ['demo', 'c'], ['other', 'b']]) mem.set(p, s, 's', { n: p + s }, 60000);
  mem.prune('demo', new Set(['a', 'c']));
  mem.drop('demo', 'c');
  assert.deepEqual(mem.get('demo', 'a', 's'), { n: 'demoa' });
  assert.equal(mem.get('demo', 'b', 's'), null);
  assert.equal(mem.get('demo', 'c', 's'), null);
  assert.deepEqual(mem.get('other', 'b', 's'), { n: 'otherb' });
});
