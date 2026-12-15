import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeBook, lastBytes, OUTPUT_MAX } from './book.mjs';

/** Makes a book with a fake clock; `tick(ms)` moves the clock. */
function fake() {
  let t = 1_000_000;
  const book = makeBook({ now: () => t });
  return { book, tick: (ms) => { t += ms; } };
}

const spec = (id, need = 2) => ({ id, origin: 'https://github.com/example/claude-config.git', sha: 'a'.repeat(40),
  suite: 'full', part: 1, parts: 1, args: [], need });

/** Gives a settled marker when the promise does not settle at once. */
const settled = async (p) => Promise.race([p.then((v) => ({ v })), new Promise((r) => setImmediate(() => r('pending')))]);

test('an offer with no waiting worker gives null', () => {
  const { book } = fake();
  assert.equal(book.offer(spec('1-1-1')), null);
  book.seen('mini', { budget: 6, os: 'darwin' });
  assert.equal(book.offer(spec('1-1-1')), null, 'seen but not polling');
});

test('a worker with budget 6 takes need 10 (min rule); its poll gets the job only after confirm', async () => {
  const { book } = fake();
  book.seen('mini', { budget: 6, os: 'darwin' });
  const poll = book.wait('mini');
  assert.deepEqual(book.offer(spec('1-1-1', 10)), { state: 'reserved', worker: 'mini' });
  assert.equal(await settled(poll.promise), 'pending', 'no job before confirm');
  assert.equal(book.job('1-1-1').state, 'reserved');
  assert.equal(book.confirm('1-1-1'), 'given');
  const got = await poll.promise;
  assert.equal(got.id, '1-1-1');
  assert.equal(got.need, undefined, 'the worker gets no need field');
  assert.equal(book.job('1-1-1').state, 'run');
  assert.equal(book.confirm('1-1-1'), 'given', 'confirm is idempotent');
});

test('the same offer id twice gives one reservation; a second spec while the cores are reserved gives null', () => {
  const { book } = fake();
  book.seen('mini', { budget: 6, os: 'darwin' });
  book.wait('mini');
  assert.deepEqual(book.offer(spec('1-1-1', 6)), { state: 'reserved', worker: 'mini' });
  assert.deepEqual(book.offer(spec('1-1-1', 6)), { state: 'reserved', worker: 'mini' });
  assert.equal(book.workers()[0].held, 6);
  assert.equal(book.offer(spec('1-2-1', 1)), null);
});

test('no confirm for 10 s drops the reservation and frees the cores; the old id gives expired, the next try is reserved', () => {
  const { book, tick } = fake();
  book.seen('mini', { budget: 6, os: 'darwin' });
  book.wait('mini');
  book.offer(spec('1-1-1', 6));
  tick(10_000);
  book.expire();
  assert.equal(book.workers()[0].held, 0);
  assert.equal(book.confirm('1-1-1'), null);
  assert.deepEqual(book.offer(spec('1-1-1', 6)), { state: 'expired' });
  assert.deepEqual(book.offer(spec('1-1-2', 6)), { state: 'reserved', worker: 'mini' });
});

test('a confirm with no live poll keeps the job for the next poll, at most 60 s', async () => {
  const { book, tick } = fake();
  book.seen('mini', { budget: 6, os: 'darwin' });
  const poll = book.wait('mini');
  book.offer(spec('1-1-1'));
  poll.drop();
  assert.equal(await poll.promise, null, 'a dropped poll gets null');
  assert.equal(book.confirm('1-1-1'), 'waiting');
  assert.equal(book.confirm('1-1-1'), 'waiting');
  const next = book.wait('mini');
  assert.equal((await next.promise).id, '1-1-1', 'the job stays for the next poll');
  const third = book.wait('mini');
  assert.equal(book.offer(spec('1-2-1')).state, 'reserved');
  third.drop();
  assert.equal(book.confirm('1-2-1'), 'waiting');
  tick(60_000);
  assert.equal(book.job('1-2-1').state, 'lost');
});

test('a poll whose socket is gone (alive false) gets no job, and the job stays', async () => {
  const { book } = fake();
  book.seen('mini', { budget: 6, os: 'darwin' });
  const poll = book.wait('mini', () => false);
  book.offer(spec('1-1-1'));
  assert.equal(book.confirm('1-1-1'), 'waiting');
  assert.equal(await poll.promise, null);
  assert.equal((await book.wait('mini').promise).id, '1-1-1');
});

test('a second wait of the same name ends the first with null', async () => {
  const { book } = fake();
  const first = book.wait('mini');
  book.wait('mini');
  assert.equal(await first.promise, null);
  assert.equal(book.workers()[0].polling, true);
});

/** Gives a book with one running job `1-1-1` on `mini`. */
async function running() {
  const f = fake();
  f.book.seen('mini', { budget: 6, os: 'linux' });
  const poll = f.book.wait('mini');
  f.book.offer(spec('1-1-1'));
  f.book.confirm('1-1-1');
  await poll.promise;
  return f;
}

test('no beat for 30 s makes the job lost and frees the cores; beat and done of it give gone', async () => {
  const { book, tick } = await running();
  tick(20_000);
  assert.equal(book.beat('mini', '1-1-1'), 'ok');
  tick(20_000);
  assert.equal(book.job('1-1-1').state, 'run', 'the beat moved the limit');
  tick(10_000);
  assert.deepEqual(book.job('1-1-1'), { state: 'lost', worker: 'mini' });
  assert.equal(book.workers()[0].held, 0);
  assert.equal(book.beat('mini', '1-1-1'), 'gone');
  assert.equal(book.done('mini', '1-1-1', { code: 0, output: '' }), 'gone');
  assert.equal(book.beat('mini', '9-9-9'), 'unknown');
});

test('beat or done of a foreign job gives gone', async () => {
  const { book } = await running();
  assert.equal(book.beat('laptop', '1-1-1'), 'gone');
  assert.equal(book.done('laptop', '1-1-1', { code: 0, output: '' }), 'gone');
});

test('done keeps the code, the output, the root and the cut; a second done and a beat change nothing', async () => {
  const { book } = await running();
  assert.equal(book.done('mini', '1-1-1', { code: 1, output: 'not ok 1\n', root: '/tmp/job', cut: 5 }), 'ok');
  assert.equal(book.done('mini', '1-1-1', { code: 0, output: 'other' }), 'ok');
  assert.equal(book.beat('mini', '1-1-1'), 'ok');
  assert.deepEqual(book.job('1-1-1'), { state: 'done', worker: 'mini', code: 1, output: 'not ok 1\n', root: '/tmp/job', cut: 5 });
  assert.equal(book.workers()[0].held, 0);
});

test('done with refused gives refused with the reason', async () => {
  const { book } = await running();
  assert.equal(book.done('mini', '1-1-1', { refused: 'commit not on origin' }), 'ok');
  assert.deepEqual(book.job('1-1-1'), { state: 'refused', worker: 'mini', reason: 'commit not on origin' });
});

test('cancel makes the job gone for the worker; the job answer is lost', async () => {
  const { book } = await running();
  assert.equal(book.cancel('1-1-1'), true);
  assert.equal(book.beat('mini', '1-1-1'), 'gone');
  assert.equal(book.job('1-1-1').state, 'lost');
  assert.equal(book.cancel('9-9-9'), false);
  assert.deepEqual(book.offer(spec('1-1-1')), { state: 'expired' });
});

test('a done job is dropped after 10 min', async () => {
  const { book, tick } = await running();
  book.done('mini', '1-1-1', { code: 0, output: 'ok' });
  tick(9 * 60_000);
  assert.equal(book.job('1-1-1').state, 'done');
  tick(60_000);
  assert.equal(book.job('1-1-1'), null);
});

test('an output over 4 MB keeps its last 4 MB and sets cut', async () => {
  const { book } = await running();
  const output = 'x'.repeat(OUTPUT_MAX + 100);
  book.done('mini', '1-1-1', { code: 0, output, cut: 7 });
  const j = book.job('1-1-1');
  assert.equal(Buffer.byteLength(j.output), OUTPUT_MAX);
  assert.equal(j.cut, 107, 'the worker cut plus the book cut');
});

test('a cut inside a multibyte character moves to the next character start', () => {
  // 'é' is 2 bytes: 3 of them are 6 bytes; keep 3 bytes → the cut starts inside the second character
  const r = lastBytes('ééé', 3);
  assert.equal(r.text, 'é');
  assert.equal(r.cut, 4);
  assert.deepEqual(lastBytes('abc', 3), { text: 'abc', cut: 0 });
});

test('workers() lists a polling worker with its budget, OS and held cores', () => {
  const { book } = fake();
  book.seen('mini', { budget: 6, os: 'darwin' });
  book.wait('mini');
  book.offer(spec('1-1-1', 4));
  const [w] = book.workers();
  assert.equal(w.name, 'mini');
  assert.equal(w.budget, 6);
  assert.equal(w.os, 'darwin');
  assert.equal(w.polling, true);
  assert.equal(w.held, 4);
  assert.equal(w.jobs, 1);
});
