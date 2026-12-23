import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeBook, speedOf, slowWait, DEFAULT_LOCAL_MS, HERE_NAME, REPOLL_MS, RUN_KEYS } from './book.mjs';

// The placement by speed: the order of the free workers, the slow-worker wait and the run-time history.
// Keep-alive rule of the long cases: a queued or held job is read at least every 30 s of fake time, and a running
// job gets a beat at least every 20 s, so the expiry of book.mjs never ends it before the assertion.

/** Makes a book with a fake clock; `tick(ms)` moves the clock. `opts` go to makeBook(). */
function fake(opts = {}) {
  let t = 1_000_000;
  const book = makeBook({ now: () => t, ...opts });
  return { book, tick: (ms) => { t += ms; } };
}

const spec = (id, { need = 2, args = [], os } = {}) => ({ id, origin: 'https://github.com/example/claude-config.git',
  sha: 'a'.repeat(40), suite: 'full', part: 1, parts: 1, args, need, ...(os ? { os } : {}) });

/** A speed score of workload version `v`. */
const sc = (ms, v = 1) => ({ ms, at: 1, v });

/** Notes the worker and opens its poll. */
const poll = (book, name, budget, speed = null, os = 'darwin') => {
  book.seen(name, { budget, os, caps: [], speed });
  return book.wait(name);
};

/** Confirms the reserved job (handed to the live poll) and gives its receipt beat. */
const startOn = (book, name, id) => {
  assert.equal(book.confirm(id), 'given');
  assert.equal(book.beat(name, id), 'ok');
};

/** Runs the held job for `ms`: ticks of at most `step` (20 s; keep it ≤ stallMs), each with a beat and a read. */
const run = (book, tick, name, id, ms, step = 20_000) => {
  for (let left = ms; left > 0;) {
    const s = Math.min(step, left);
    tick(s);
    assert.equal(book.beat(name, id), 'ok');
    book.job(id);
    left -= s;
  }
};

/** Reads the job at each time (ms after now, rising); ticks of at most 30 s with a read between. Gives the states. */
const readAt = (book, tick, id, times) => {
  let at = 0;
  const out = [];
  for (const t of times) {
    while (at < t) {
      const s = Math.min(30_000, t - at);
      tick(s);
      at += s;
      if (at < t) book.job(id);
    }
    out.push(book.job(id).state);
  }
  return out;
};

test('speedOf() gives the ms of a score of the current version only', () => {
  assert.equal(speedOf({ speed: sc(40000) }, 1), 40000);
  assert.equal(speedOf({ speed: sc(40000, 2) }, 1), null, 'another version');
  assert.equal(speedOf({ speed: sc(40000) }, null), null, 'no benchV');
  assert.equal(speedOf({ speed: null }, 1), null, 'no speed');
  assert.equal(speedOf({}, 1), null, 'no speed field');
  assert.equal(speedOf({ speed: sc(0) }, 1), null, 'ms 0 (no division by 0 in the history)');
  assert.equal(speedOf({ speed: sc(-5) }, 1), null, 'ms below 0');
});

test('hereSpeed() is read only while a job is queued, at most once per match', () => {
  let reads = 0;
  const { book, tick } = fake({ benchV: 1, hereSpeed: () => { reads++; return sc(35000); } });
  poll(book, 'mini', 8, null);
  book.workers();
  book.expire();
  assert.equal(reads, 0, 'no queued job: no read');
  assert.deepEqual(book.offer(spec('1-1-1')), { state: 'reserved', worker: 'mini' });
  startOn(book, 'mini', '1-1-1');
  tick(1_000);
  reads = 0;
  // an unscored worker keeps no run time: done() reads no score of this computer
  assert.equal(book.done('mini', '1-1-1', { code: 0, output: '' }), 'ok');
  assert.equal(reads, 0, 'done of an unscored worker, no queued job: no read');

  // two queued jobs (only a slower worker is free): one read per match run, not one per job
  const b = fake({ benchV: 1, hereSpeed: () => { reads++; return sc(35000); } });
  poll(b.book, 'pc', 8, sc(70000));
  assert.deepEqual(b.book.offer(spec('2-1-1')), { state: 'queued' });
  assert.deepEqual(b.book.offer(spec('2-2-1')), { state: 'queued' });
  reads = 0;
  b.book.expire();
  assert.equal(reads, 1, 'two queued jobs: one read');
});

test('slowWait() gives the wait of a slower worker, with no rounding, else 0', () => {
  assert.equal(slowWait(70000, 35000, 122500), 122500);
  const w = slowWait(40000, 35000, 60000);
  assert.ok(Math.abs(w - 60000 / 7) < 1e-6, `8571.428… (got ${w})`);
  assert.notEqual(w, Math.round(w), 'no rounding');
  assert.equal(slowWait(30000, 35000, 60000), 0, 'faster');
  assert.equal(slowWait(35000, 35000, 60000), 0, 'same speed');
  assert.equal(slowWait(70000, 0, 60000), 0, 'hereMs 0');
  assert.equal(slowWait(null, 35000, 60000), 0, 'no worker score');
  assert.equal(slowWait(70000, null, 60000), 0, 'no here score');
  assert.equal(DEFAULT_LOCAL_MS, 60_000);
  assert.equal(RUN_KEYS, 200);
});

test('the fastest free worker gets the part, not the one with the most free cores', () => {
  const { book } = fake({ benchV: 1 });
  poll(book, 'mini', 8, sc(40000));
  poll(book, 'pc', 16, sc(70000));
  assert.deepEqual(book.offer(spec('1-1-1')), { state: 'reserved', worker: 'mini' });
});

test('a tie of scores goes to the worker with more free cores', () => {
  const { book } = fake({ benchV: 1 });
  poll(book, 'pc', 4, sc(40000));
  poll(book, 'mini', 8, sc(40000));
  assert.deepEqual(book.offer(spec('1-1-1')), { state: 'reserved', worker: 'mini' });
});

test('an unscored worker comes after a scored one; two unscored workers: the most free cores', () => {
  const a = fake({ benchV: 1 });
  poll(a.book, 'mini', 16, null);
  poll(a.book, 'pc', 8, sc(70000));
  assert.deepEqual(a.book.offer(spec('1-1-1')), { state: 'reserved', worker: 'pc' });

  const b = fake({ benchV: 1 });
  poll(b.book, 'pc', 8, null);
  poll(b.book, 'mini', 16, null);
  assert.deepEqual(b.book.offer(spec('1-1-1')), { state: 'reserved', worker: 'mini' });
});

test('a score of another workload version counts as no score', () => {
  const { book } = fake({ benchV: 1 });
  poll(book, 'mini', 16, sc(40000, 2));
  poll(book, 'pc', 8, sc(70000, 1));
  assert.deepEqual(book.offer(spec('1-1-1')), { state: 'reserved', worker: 'pc' });
});

test('a slower worker gets a queued part only after the slow-worker wait (60 s default)', () => {
  const { book, tick } = fake({ benchV: 1, hereSpeed: () => sc(35000) });
  poll(book, 'pc', 8, sc(70000));
  assert.deepEqual(book.offer(spec('1-1-1')), { state: 'queued' });
  tick(30_000);
  assert.deepEqual(book.job('1-1-1'), { state: 'queued' });
  tick(29_000);
  assert.deepEqual(book.job('1-1-1'), { state: 'queued' }, 'still queued at 59 s');
  tick(2_000);
  assert.deepEqual(book.job('1-1-1'), { state: 'reserved', worker: 'pc' }, 'reserved at 61 s');
});

test('the wait uses the kept run time of the same part (the Goal example); other args use the default', () => {
  const { book, tick } = fake({ benchV: 1, hereSpeed: () => sc(45000) });
  poll(book, 'mini', 8, sc(40000));
  assert.deepEqual(book.offer(spec('1-1-1')), { state: 'reserved', worker: 'mini' });
  startOn(book, 'mini', '1-1-1');
  run(book, tick, 'mini', '1-1-1', 140_000);
  assert.equal(book.done('mini', '1-1-1', { code: 0, output: '' }), 'ok');
  // kept 140000 × 45000 / 40000 = 157500; wait on pc (70000) = (70000 / 45000 − 1) × 157500 = 87500
  poll(book, 'pc', 16, sc(70000));
  assert.deepEqual(book.offer(spec('1-2-1')), { state: 'queued' });
  assert.deepEqual(book.offer(spec('1-3-1', { args: ['test/a.test.mjs'] })), { state: 'queued' });
  // another key: the default 60 s → wait 33333.3 ms
  tick(30_000);
  assert.equal(book.job('1-2-1').state, 'queued');
  assert.equal(book.job('1-3-1').state, 'queued');
  tick(4_000);
  assert.equal(book.job('1-3-1').state, 'reserved', 'other args reserved at 34 s');
  assert.equal(book.job('1-2-1').state, 'queued');
  assert.deepEqual(readAt(book, tick, '1-2-1', [26_000, 53_000, 54_000]), ['queued', 'queued', 'reserved'],
    'same part: queued at 60 s and 87 s, reserved at 88 s');
  assert.equal(book.job('1-2-1').worker, 'pc');
});

test('the run time counts from the first hand, not from a second hand', () => {
  const { book, tick } = fake({ benchV: 1, hereSpeed: () => sc(45000) });
  poll(book, 'mini', 8, sc(40000));
  book.offer(spec('1-1-1'));
  assert.equal(book.confirm('1-1-1'), 'given');
  tick(15_000);
  // no receipt for 15 s: the job goes back to waiting, and the new poll gets it again
  book.wait('mini');
  assert.equal(book.job('1-1-1').state, 'handed');
  assert.equal(book.beat('mini', '1-1-1'), 'ok');
  run(book, tick, 'mini', '1-1-1', 85_000);
  assert.equal(book.done('mini', '1-1-1', { code: 0, output: '' }), 'ok');
  // kept 100000 × 45000 / 40000 = 112500; wait (70000 / 45000 − 1) × 112500 = 62500
  poll(book, 'pc', 16, sc(70000));
  assert.deepEqual(book.offer(spec('1-2-1')), { state: 'queued' });
  assert.deepEqual(readAt(book, tick, '1-2-1', [30_000, 60_000, 62_000, 63_000]), ['queued', 'queued', 'queued', 'reserved']);
});

test('a kept run time of 0 counts: the next part goes to the slow worker at once', () => {
  const { book } = fake({ benchV: 1, hereSpeed: () => sc(45000) });
  poll(book, 'mini', 8, sc(40000));
  book.offer(spec('1-1-1'));
  assert.equal(book.confirm('1-1-1'), 'given');
  assert.equal(book.done('mini', '1-1-1', { code: 0, output: '' }), 'ok');
  poll(book, 'pc', 16, sc(70000));
  assert.deepEqual(book.offer(spec('1-2-1')), { state: 'reserved', worker: 'pc' });
});

test('the wait keeps its fraction of a ms; a faster worker has no wait', () => {
  const a = fake({ benchV: 1, hereSpeed: () => sc(35000) });
  poll(a.book, 'mini', 8, sc(40000));
  assert.deepEqual(a.book.offer(spec('1-1-1')), { state: 'queued' });
  a.tick(8_571);
  assert.equal(a.book.job('1-1-1').state, 'queued', 'queued at 8571 ms (wait 8571.43 ms)');
  a.tick(1);
  assert.deepEqual(a.book.job('1-1-1'), { state: 'reserved', worker: 'mini' });

  const b = fake({ benchV: 1, hereSpeed: () => sc(35000) });
  poll(b.book, 'mini', 8, sc(30000));
  assert.deepEqual(b.book.offer(spec('1-1-1')), { state: 'reserved', worker: 'mini' });
});

test('a part that waits for a slow worker does not block a younger part that another worker can take', () => {
  const { book } = fake({ benchV: 1, hereSpeed: () => sc(35000) });
  poll(book, 'pc', 8, sc(70000));
  book.seen('mini', { budget: 8, os: 'darwin', caps: [], speed: sc(40000) });
  assert.deepEqual(book.offer(spec('1-1-1')), { state: 'queued' });
  poll(book, 'lx', 8, null, 'linux');
  assert.deepEqual(book.offer(spec('1-2-1', { os: 'any' })), { state: 'reserved', worker: 'lx' });
  assert.deepEqual(book.job('1-1-1'), { state: 'queued' });
});

test('a worker with no score, no score of this computer, or a hereSpeed() that throws: no wait', () => {
  const a = fake({ benchV: 1, hereSpeed: () => sc(35000) });
  poll(a.book, 'pc', 8, null);
  assert.deepEqual(a.book.offer(spec('1-1-1')), { state: 'reserved', worker: 'pc' });

  const b = fake({ benchV: 1 });
  poll(b.book, 'pc', 8, sc(70000));
  assert.deepEqual(b.book.offer(spec('1-1-1')), { state: 'reserved', worker: 'pc' });

  const c = fake({ benchV: 1, hereSpeed: () => { throw new Error('no file'); } });
  poll(c.book, 'pc', 8, sc(70000));
  assert.deepEqual(c.book.offer(spec('1-1-1')), { state: 'reserved', worker: 'pc' });
});

test('the run-time history keeps at most RUN_KEYS parts; the oldest goes first', () => {
  const { book, tick } = fake({ benchV: 1, hereSpeed: () => sc(45000) });
  for (let i = 0; i <= RUN_KEYS; i++) {
    poll(book, 'mini', 8, sc(40000));
    const id = `9-${i}-1`;
    assert.deepEqual(book.offer(spec(id, { args: [`test/a${i}.test.mjs`] })), { state: 'reserved', worker: 'mini' });
    assert.equal(book.confirm(id), 'given');
    tick(1_000);
    assert.equal(book.done('mini', id, { code: 0, output: '' }), 'ok');
  }
  // kept 1125 each → wait 625 ms on pc; a key that is gone uses the default (wait 33333.3 ms)
  poll(book, 'pc', 16, sc(70000));
  assert.deepEqual(book.offer(spec('8-1-1', { args: ['test/a0.test.mjs'] })), { state: 'queued' });
  assert.deepEqual(book.offer(spec('8-2-1', { args: [`test/a${RUN_KEYS}.test.mjs`] })), { state: 'queued' });
  tick(1_000);
  assert.equal(book.job('8-1-1').state, 'queued', 'the first key is gone');
  assert.equal(book.job('8-2-1').state, 'reserved', 'the last key is kept');
});

test('a refused job keeps no run time', () => {
  const { book, tick } = fake({ benchV: 1, hereSpeed: () => sc(45000) });
  poll(book, 'mini', 8, sc(40000));
  book.offer(spec('1-1-1'));
  startOn(book, 'mini', '1-1-1');
  run(book, tick, 'mini', '1-1-1', 30_000);
  assert.equal(book.done('mini', '1-1-1', { refused: 'busy' }), 'ok');
  poll(book, 'pc', 16, sc(70000));
  assert.deepEqual(book.offer(spec('1-2-1')), { state: 'queued' });
  tick(20_000);
  assert.equal(book.job('1-2-1').state, 'queued', 'default wait 33333.3 ms (a kept 33750 would give 18750 ms)');
});

test('a dashboard stall does not count as wait time', () => {
  const { book, tick } = fake({ benchV: 1, hereSpeed: () => sc(35000), stallMs: 10_000 });
  poll(book, 'pc', 8, sc(70000));
  assert.deepEqual(book.offer(spec('1-1-1')), { state: 'queued' });
  tick(70_000);
  assert.deepEqual(book.job('1-1-1'), { state: 'queued' }, 'a stall longer than the wait');
  for (let i = 0; i < 5; i++) {
    tick(10_000);
    assert.equal(book.job('1-1-1').state, 'queued');
  }
  // each gap stays at or under stallMs, so no later step counts as a stall
  tick(9_000);
  assert.equal(book.job('1-1-1').state, 'queued', 'queued at 59 s after the stall');
  tick(2_000);
  assert.deepEqual(book.job('1-1-1'), { state: 'reserved', worker: 'pc' }, 'reserved at 61 s after the stall');
});

test('a dashboard stall does not count as run time', () => {
  const { book, tick } = fake({ benchV: 1, hereSpeed: () => sc(45000), stallMs: 10_000 });
  poll(book, 'mini', 8, sc(40000));
  book.offer(spec('1-1-1'));
  startOn(book, 'mini', '1-1-1');
  tick(40_000);
  assert.equal(book.beat('mini', '1-1-1'), 'ok', 'the stall is no missed beat');
  for (let i = 0; i < 5; i++) {
    tick(10_000);
    assert.equal(book.beat('mini', '1-1-1'), 'ok');
    book.job('1-1-1');
  }
  assert.equal(book.done('mini', '1-1-1', { code: 0, output: '' }), 'ok');
  // kept 50000 × 45000 / 40000 = 56250; wait 31250 ms (without the shift: 101250 and 56250 ms)
  poll(book, 'pc', 16, sc(70000));
  assert.deepEqual(book.offer(spec('1-2-1')), { state: 'queued' });
  assert.deepEqual(readAt(book, tick, '1-2-1', [10_000, 20_000, 30_000, 32_000]), ['queued', 'queued', 'queued', 'reserved']);
});

test('a stall while a job is only reserved gives it no run-time start (no NaN)', () => {
  const { book, tick } = fake({ benchV: 1, hereSpeed: () => sc(45000), stallMs: 10_000 });
  poll(book, 'mini', 8, sc(40000));
  assert.deepEqual(book.offer(spec('1-1-1')), { state: 'reserved', worker: 'mini' });
  tick(20_000);
  startOn(book, 'mini', '1-1-1');
  run(book, tick, 'mini', '1-1-1', 20_000, 10_000);
  assert.equal(book.done('mini', '1-1-1', { code: 0, output: '' }), 'ok');
  // kept 20000 × 45000 / 40000 = 22500; wait 12500 ms
  poll(book, 'pc', 16, sc(70000));
  assert.deepEqual(book.offer(spec('1-2-1')), { state: 'queued' });
  assert.deepEqual(readAt(book, tick, '1-2-1', [10_000, 13_000]), ['queued', 'reserved']);
});

test('with no benchV no score is valid: the most free cores, and no wait', () => {
  const { book } = fake({ hereSpeed: () => sc(35000) });
  poll(book, 'mini', 4, sc(40000));
  poll(book, 'pc', 8, sc(70000));
  assert.deepEqual(book.offer(spec('1-1-1')), { state: 'reserved', worker: 'pc' });
});

test('the order of the owner:the first place gets the part before a faster worker, with no slow-worker wait', () => {
  // this Mac 35 s, mini 40 s (slower), pc 30 s (faster): the owner puts mini first
  const { book } = fake({ benchV: 1, hereSpeed: () => sc(35000) });
  poll(book, 'mini', 4, sc(40000));
  poll(book, 'pc', 8, sc(30000));
  book.setRank(new Map([['mini', 1]]));
  assert.deepEqual(book.offer(spec('1-1-1')), { state: 'reserved', worker: 'mini' }, 'no wait: mini at once');
  // mini is full now: the next part goes to pc, the fastest worker outside the order
  assert.deepEqual(book.offer(spec('1-2-1', { need: 4 })), { state: 'reserved', worker: 'pc' });
  assert.equal(book.workers().find((w) => w.name === 'mini').rank, 1);
  assert.equal(book.workers().find((w) => w.name === 'pc').rank, null);
});

test('workers(): a ranked worker stays in the list with its place after the book forgets it; This Mac is never in it', () => {
  const { book, tick } = fake({ benchV: 1 });
  // seen, with no open poll: the book forgets the worker after 10 min
  for (const name of ['mini', 'pc']) book.seen(name, { budget: 6, os: 'darwin', caps: [], speed: null });
  book.setRank(new Map([['pc', 1], [HERE_NAME, 2], ['box', 3]]));
  assert.deepEqual(book.workers().map((w) => w.name), ['box', 'mini', 'pc']);
  tick(11 * 60_000);
  const asleep = (name, rank) => ({ name, os: null, budget: null, held: 0, polling: false, seenAt: null, off: false, jobs: [], speed: null, rank, refused: null,
    version: null, canUpdate: false, updating: false, updateError: null });
  assert.deepEqual(book.workers(), [asleep('box', 3), asleep('pc', 1)], 'mini has no place: forgotten');
  // an off and ranked name is listed once
  book.setOff(['pc']);
  assert.deepEqual(book.workers(), [asleep('box', 3), { ...asleep('pc', 1), off: true }]);
  book.setOff([]);
  book.setRank(new Map());
  assert.deepEqual(book.workers(), [], 'no place any more: not listed');
});

test('the order of the owner:the lower place first, a tie goes to more free cores; setRank(new Map()) gives the speed order back', () => {
  const { book } = fake({ benchV: 1, hereSpeed: () => sc(35000) });
  poll(book, 'mini', 4, sc(40000));
  poll(book, 'pc', 8, sc(30000));
  poll(book, 'box', 6, null);
  book.setRank(new Map([['box', 2], ['mini', 3]]));
  assert.deepEqual(book.offer(spec('1-1-1')), { state: 'reserved', worker: 'box' }, 'place 2 before place 3, unscored too');
  book.cancel('1-1-1');
  book.setRank(new Map([['box', 1], ['mini', 1]]));
  assert.deepEqual(book.offer(spec('2-1-1')), { state: 'reserved', worker: 'box' }, 'a tie: 6 free cores before 4');
  book.cancel('2-1-1');
  book.setRank(new Map());
  assert.deepEqual(book.offer(spec('3-1-1')), { state: 'reserved', worker: 'pc' }, 'no order: the fastest');
});

test('the order of the owner:a worker outside the order keeps the slow-worker wait', () => {
  const { book } = fake({ benchV: 1, hereSpeed: () => sc(35000) });
  poll(book, 'mini', 4, sc(40000));
  poll(book, 'pc', 8, sc(70000));
  book.setRank(new Map([['mini', 1]]));
  assert.deepEqual(book.offer(spec('1-1-1', { need: 4 })), { state: 'reserved', worker: 'mini' });
  assert.deepEqual(book.offer(spec('1-2-1')), { state: 'queued' }, 'only pc is free, slower than this Mac, not in the order');
});

/** The ahead spec of the part `id` (the wrapper sends it before the part joins the local line). */
const ahead = (id, opts) => ({ ...spec(id, opts), ahead: true });

test('an ahead offer goes only to a free worker above this Mac; a plain offer still reaches a worker below it', () => {
  const { book } = fake({ benchV: 1, hereSpeed: () => sc(35000) });
  poll(book, 'mini', 4, sc(40000));
  poll(book, 'pc', 8, sc(30000));
  book.setRank(new Map([['mini', 1], [HERE_NAME, 2], ['pc', 3]]));
  assert.deepEqual(book.offer(ahead('1-0-1', { need: 4 })), { state: 'reserved', worker: 'mini' });
  // mini is full: nothing is reserved or queued, and pc (below this Mac) gets nothing
  assert.equal(book.offer(ahead('2-0-1')), null);
  assert.equal(book.job('2-0-1'), null, 'the book keeps no entry');
  assert.deepEqual(book.workers().find((w) => w.name === 'pc').jobs, []);
  assert.deepEqual(book.offer(spec('2-1-1')), { state: 'reserved', worker: 'pc' }, 'the line spill');
});

test('ahead offers right after a hand: the worker that did not poll again yet gets the next part, up to its free cores', async () => {
  const { book, tick } = fake({ benchV: 1 });
  const first = poll(book, 'mini', 4, sc(40000));
  book.setRank(new Map([['mini', 1], [HERE_NAME, 2]]));
  assert.deepEqual(book.offer(ahead('1-0-3')), { state: 'reserved', worker: 'mini' });
  assert.equal(book.confirm('1-0-3'), 'given');
  assert.equal((await first.promise).id, '1-0-3');
  // no new poll of mini yet
  assert.deepEqual(book.offer(ahead('1-0-2')), { state: 'reserved', worker: 'mini' });
  assert.equal(book.confirm('1-0-2'), 'waiting');
  assert.equal(book.offer(ahead('1-0-1')), null, 'mini has no free cores');
  assert.equal((await poll(book, 'mini', 4, sc(40000)).promise).id, '1-0-2', 'the next poll gets the kept part');
  assert.equal(book.done('mini', '1-0-2', { code: 0, output: '', root: '/w', cut: 0 }), 'ok');
  tick(REPOLL_MS);
  assert.equal(book.offer(ahead('2-0-1')), null, 'no poll since the hand: the worker does not count any more');
});

test('an ahead offer with no place of this Mac, with this Mac first, or with a tie gives null', () => {
  const { book } = fake({ benchV: 1 });
  poll(book, 'mini', 8, sc(40000));
  for (const places of [[['mini', 1]], [[HERE_NAME, 1], ['mini', 2]], [[HERE_NAME, 2], ['mini', 2]], [[HERE_NAME, 2]]]) {
    book.setRank(new Map(places));
    assert.equal(book.offer(ahead('1-0-1')), null, JSON.stringify(places));
    assert.equal(book.job('1-0-1'), null, JSON.stringify(places));
  }
});

test('an ahead offer reserves no off worker and no worker whose OS does not fit', () => {
  const { book } = fake({ benchV: 1 });
  poll(book, 'mini', 8, sc(40000));
  poll(book, 'lx', 8, null, 'linux');
  book.setRank(new Map([['mini', 1], ['lx', 2], [HERE_NAME, 3]]));
  book.setOff(['mini']);
  assert.equal(book.offer(ahead('1-0-1', { os: 'darwin' })), null, 'mini is off, lx is no Mac');
  assert.deepEqual(book.offer(ahead('2-0-1', { os: 'any' })), { state: 'reserved', worker: 'lx' });
});

test('the same ahead id again: reserved while it holds, expired after its reservation ended', () => {
  const { book, tick } = fake({ benchV: 1 });
  poll(book, 'mini', 8, sc(40000));
  book.setRank(new Map([['mini', 1], [HERE_NAME, 2]]));
  assert.deepEqual(book.offer(ahead('1-0-1')), { state: 'reserved', worker: 'mini' });
  assert.deepEqual(book.offer(ahead('1-0-1')), { state: 'reserved', worker: 'mini' });
  tick(10_000);
  assert.deepEqual(book.offer(ahead('1-0-1')), { state: 'expired' });
});

test('an ahead offer right after a hand leaves the cores of an older queued job', async () => {
  for (const [budget, want] of [[4, null], [6, { state: 'reserved', worker: 'mini' }]]) {
    const { book } = fake({ benchV: 1 });
    const first = poll(book, 'mini', budget, sc(40000));
    book.setRank(new Map([['mini', 1], [HERE_NAME, 2]]));
    assert.deepEqual(book.offer(spec('1-1-1')), { state: 'reserved', worker: 'mini' });
    assert.equal(book.confirm('1-1-1'), 'given');
    assert.equal((await first.promise).id, '1-1-1');
    // no new poll of mini yet: the plain job waits for it
    assert.deepEqual(book.offer(spec('2-1-1')), { state: 'queued' });
    assert.deepEqual(book.offer(ahead('3-0-1')), want, `budget ${budget}`);
    poll(book, 'mini', budget, sc(40000));
    assert.deepEqual(book.job('2-1-1'), { state: 'reserved', worker: 'mini' }, `budget ${budget}`);
  }
});

test('an ahead offer goes to the next worker above this Mac when an older queued job keeps the cores of the first one', async () => {
  const { book } = fake({ benchV: 1 });
  const first = poll(book, 'mini', 4, sc(40000));
  poll(book, 'pc', 4, sc(40000), 'linux');
  book.setRank(new Map([['mini', 1], ['pc', 2], [HERE_NAME, 3]]));
  assert.deepEqual(book.offer(spec('1-1-1')), { state: 'reserved', worker: 'mini' });
  assert.equal(book.confirm('1-1-1'), 'given');
  assert.equal((await first.promise).id, '1-1-1');
  // the Mac-only job waits for the next poll of mini; pc (Linux) cannot take it
  assert.deepEqual(book.offer(spec('2-1-1', { os: 'darwin' })), { state: 'queued' });
  assert.deepEqual(book.offer(ahead('3-0-1', { os: 'any' })), { state: 'reserved', worker: 'pc' });
  poll(book, 'mini', 4, sc(40000));
  assert.deepEqual(book.job('2-1-1'), { state: 'reserved', worker: 'mini' });
});

test('an older queued job gets the free worker before a new ahead offer', () => {
  // mini is slower than this Mac and not in the order yet, so the plain job waits
  const { book } = fake({ benchV: 1, hereSpeed: () => sc(35000) });
  poll(book, 'mini', 2, sc(70000));
  assert.deepEqual(book.offer(spec('1-1-1')), { state: 'queued' });
  // the owner puts mini first: the queued job has no slow-worker wait any more
  book.setRank(new Map([['mini', 1], [HERE_NAME, 2]]));
  assert.equal(book.offer(ahead('2-0-1')), null);
  assert.deepEqual(book.job('1-1-1'), { state: 'reserved', worker: 'mini' });
});
