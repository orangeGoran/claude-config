// The CPU part of the speed workload (bench.mjs): SHA-256 of fixed buffers and a sort of made-up records.
// Fixed work only: no network, no time read, no random value. Not a test of the repo (npm test does not run it).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

/** Gives a fixed pseudo-random number list from a seed (a small LCG, so each run does the same work). */
function numbers(seed, n) {
  const out = new Array(n);
  let x = seed >>> 0;
  for (let i = 0; i < n; i++) {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    out[i] = x;
  }
  return out;
}

/** Hashes a fixed buffer `rounds` times; each round hashes the last digest with the buffer. Gives the last hex digest. */
function chain(size, rounds, fill) {
  const buf = Buffer.alloc(size, fill);
  let d = Buffer.alloc(32);
  for (let i = 0; i < rounds; i++) d = createHash('sha256').update(d).update(buf).digest();
  return d.toString('hex');
}

/** Sorts `n` made-up records by city, then by score, then by name. Gives the first and the last name. */
function sortRecords(seed, n) {
  const cities = ['Example City', 'Testville', 'Sampletown', 'Demo Bay', 'Mockford'];
  const nums = numbers(seed, n);
  const rows = nums.map((v, i) => ({ name: `Ana Example ${i}`, city: cities[v % cities.length], score: v % 100000 }));
  rows.sort((a, b) => (a.city < b.city ? -1 : a.city > b.city ? 1 : a.score - b.score || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)));
  return [rows[0].name, rows[rows.length - 1].name];
}

for (const [i, fill] of [0x61, 0x62, 0x63].entries()) {
  test(`sha-256 chain ${i + 1}`, () => {
    const a = chain(1024 * 1024, 6000, fill);
    assert.equal(a.length, 64);
    assert.equal(chain(1024, 10, fill), chain(1024, 10, fill));
  });
}

for (const seed of [7, 11, 13]) {
  test(`sort of made-up records (seed ${seed})`, () => {
    const [first, last] = sortRecords(seed, 400000);
    assert.equal(typeof first, 'string');
    assert.equal(typeof last, 'string');
    assert.deepEqual(sortRecords(seed, 1000), sortRecords(seed, 1000));
  });
}
