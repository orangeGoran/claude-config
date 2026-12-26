// Tests of the helpers that give other requests a turn (core/pace.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { limiter, timeSlices } from '../core/pace.mjs';

test('timeSlices: no wait inside the slice, one setImmediate after it, then a new slice', async () => {
  let clock = 0, immediates = 0;
  const turn = timeSlices(20, () => clock);
  const count = () => setImmediate(() => { immediates++; });
  count();
  await turn();
  clock = 19;
  await turn();
  assert.equal(immediates, 0, 'the caller did not wait');
  clock = 20;
  await turn();
  assert.equal(immediates, 1, 'the caller waited for a setImmediate');
  count();
  clock = 39;
  await turn();
  assert.equal(immediates, 1, 'the new slice started at 20');
  clock = 40;
  await turn();
  assert.equal(immediates, 2);
});

test('timeSlices: a loop of items longer than the slice frees the event loop between each two items', async () => {
  let clock = 0, on = true, ticks = 0;
  const tick = () => { ticks++; if (on) setImmediate(tick); };
  setImmediate(tick);
  const turn = timeSlices(20, () => clock), seen = [];
  for (let i = 0; i < 3; i++) { await turn(); seen.push(ticks); clock += 25; }
  on = false;
  assert.equal(seen[0], 0);
  assert.ok(seen[1] > seen[0] && seen[2] > seen[1], seen.join(','));
});

test('limiter: at most n at a time, in order, with the results', async () => {
  const run = limiter(2), started = [], ends = [];
  let now = 0, most = 0;
  const all = [0, 1, 2, 3, 4].map((i) => run(async () => {
    started.push(i);
    most = Math.max(most, ++now);
    await new Promise((resolve) => ends.push(resolve));
    now--;
    return i * 10;
  }));
  assert.deepEqual(started, [0, 1]);
  for (let i = 0; i < 5; i++) {
    ends[i]();
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(started, [0, 1, 2, 3, 4].slice(0, i + 3));
  }
  assert.deepEqual(await Promise.all(all), [0, 10, 20, 30, 40]);
  assert.equal(most, 2);
});

test('limiter: a task that throws gives its error and frees its place', async () => {
  const run = limiter(1);
  const bad = run(async () => { throw new Error('broken'); });
  const sync = run(() => { throw new Error('at once'); });
  const good = run(async () => 'ok');
  await assert.rejects(bad, /broken/);
  await assert.rejects(sync, /at once/);
  assert.equal(await good, 'ok');
  assert.equal(await run(async () => 'free'), 'free');
});
