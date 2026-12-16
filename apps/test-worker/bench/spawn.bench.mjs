// The process part of the speed workload (bench.mjs): start short `node -e` children, as the server tests do.
// Fixed work only: no network, no time read, no random value. Not a test of the repo (npm test does not run it).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

/** Starts one `node -e` child that prints `n * 2`. Gives its output. */
function child(n) {
  return new Promise((resolve, reject) => {
    const c = spawn(process.execPath, ['-e', `process.stdout.write(String(${n} * 2))`], { stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    c.stdout.on('data', (d) => { out += d; });
    c.on('error', reject);
    c.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`exit ${code}`))));
  });
}

for (const [i, [count, together]] of [[48, 1], [48, 2], [64, 4], [48, 1], [64, 4]].entries()) {
  test(`node children ${i + 1}`, async () => {
    for (let k = 0; k < count; k += together) {
      const batch = [];
      for (let j = k; j < Math.min(count, k + together); j++) batch.push(child(j));
      assert.deepEqual(await Promise.all(batch), batch.map((_, x) => String((k + x) * 2)));
    }
  });
}
