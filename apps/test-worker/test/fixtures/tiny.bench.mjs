// A tiny workload file for the runOnce() tests of bench.test.mjs: one test that passes at once. With BENCH_TEST_ENV_FILE
// set it writes the env keys that runOnce() must remove (`CHECK_SLOT_DIR`, `NODE_OPTIONS`, `NODE_TEST_CONTEXT`; the inner
// node --test runner sets its own `NODE_TEST_CONTEXT`), one that must stay, and the run folder `BENCH_TMP_DIR` of runOnce().
import { test } from 'node:test';
import { writeFileSync } from 'node:fs';

test('tiny', () => {
  const f = process.env.BENCH_TEST_ENV_FILE;
  if (f) {
    writeFileSync(f, JSON.stringify({ dir: process.env.CHECK_SLOT_DIR ?? 'none', opts: process.env.NODE_OPTIONS ?? 'none', keep: process.env.BENCH_KEEP ?? 'none',
      ctx: process.env.NODE_TEST_CONTEXT ?? 'none', tmp: process.env.BENCH_TMP_DIR ?? 'none' }));
  }
});
