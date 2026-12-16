// The file part of the speed workload (bench.mjs): write, read and delete small files in a temp folder.
// Fixed work only: no network, no time read, no random value. Not a test of the repo (npm test does not run it).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// inside the run folder of runOnce() (BENCH_TMP_DIR), which it removes also after a stopped run
const root = mkdtempSync(path.join(process.env.BENCH_TMP_DIR || os.tmpdir(), 'bench-files-'));
after(() => rmSync(root, { recursive: true, force: true }));

/** Writes `n` small files into `dir`, reads them back and deletes them. Gives the bytes read. */
function churn(dir, n, size) {
  mkdirSync(dir, { recursive: true });
  const text = 'example line of a made-up test file\n'.repeat(Math.ceil(size / 36)).slice(0, size);
  for (let i = 0; i < n; i++) writeFileSync(path.join(dir, `f${i}.txt`), text);
  let bytes = 0;
  for (const f of readdirSync(dir)) bytes += readFileSync(path.join(dir, f)).length;
  for (const f of readdirSync(dir)) rmSync(path.join(dir, f));
  return bytes;
}

for (const [i, [n, size, rounds]] of [[1000, 512, 8], [500, 4096, 8], [2000, 128, 8], [250, 16384, 8], [1000, 1024, 8]].entries()) {
  test(`small files ${i + 1}`, () => {
    for (let r = 0; r < rounds; r++) assert.equal(churn(path.join(root, `t${i}`), n, size), n * size);
    assert.deepEqual(readdirSync(path.join(root, `t${i}`)), []);
  });
}
