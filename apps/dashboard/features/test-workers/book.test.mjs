import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeBook, lastBytes, refusalDetail, OUTPUT_MAX, RECEIPT_MS, WAITING_MS } from './book.mjs';
import { POLL_TIMEOUT_MS, BACKOFF_MS } from '../../../test-worker/worker.mjs';

/** Makes a book with a fake clock; `tick(ms)` moves the clock. `opts` go to makeBook(); `notes` gets each note. */
function fake(opts = {}) {
  let t = 1_000_000;
  const notes = [];
  const book = makeBook({ now: () => t, note: (e, f) => notes.push([e, f]), ...opts });
  return { book, notes, tick: (ms) => { t += ms; } };
}

const spec = (id, need = 2) => ({ id, origin: 'https://github.com/example/claude-config.git', sha: 'a'.repeat(40),
  suite: 'full', part: 1, parts: 1, args: [], need });

/** Gives a settled marker when the promise does not settle at once. */
const settled = async (p) => Promise.race([p.then((v) => ({ v })), new Promise((r) => setImmediate(() => r('pending')))]);

test('an offer with no known worker gives null; a seen worker that does not poll queues it', () => {
  const { book } = fake();
  assert.equal(book.offer(spec('1-1-1')), null);
  assert.equal(book.job('1-1-1'), null, 'nothing stored');
  book.seen('mini', { budget: 6, os: 'darwin' });
  assert.deepEqual(book.offer(spec('1-1-1')), { state: 'queued' }, 'seen but not polling');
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
  assert.equal(book.job('1-1-1').state, 'handed');
  assert.equal(book.confirm('1-1-1'), 'given', 'confirm is idempotent');
});

test('the same offer id twice gives one reservation; a second spec while the cores are reserved is queued', () => {
  const { book } = fake();
  book.seen('mini', { budget: 6, os: 'darwin' });
  book.wait('mini');
  assert.deepEqual(book.offer(spec('1-1-1', 6)), { state: 'reserved', worker: 'mini' });
  assert.deepEqual(book.offer(spec('1-1-1', 6)), { state: 'reserved', worker: 'mini' });
  assert.equal(book.workers()[0].held, 6);
  assert.deepEqual(book.offer(spec('1-2-1', 1)), { state: 'queued' });
  assert.equal(book.workers()[0].held, 6, 'a queued job holds no cores');
});

test('no confirm for 10 s drops the reservation and frees the cores; the old id gives expired, the next try is reserved', () => {
  const { book, tick } = fake();
  book.seen('mini', { budget: 6, os: 'darwin' });
  book.wait('mini');
  book.offer(spec('1-1-1', 6));
  tick(10_000);
  book.expire();
  assert.equal(book.workers()[0].held, 0);
  assert.deepEqual(book.job('1-1-1'), { state: 'lost', worker: 'mini', reason: 'dropped' });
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

// --- one worker per name ---

const ID_A = '11111111-1111-4111-8111-111111111111';
const ID_B = '22222222-2222-4222-8222-222222222222';
/** A poll of `mini` with the id `id` (null: an old worker). */
const ask = (book, id, budget = 6) => book.seen('mini', { budget, os: 'darwin', caps: [], speed: null, ...(id ? { id } : {}) });

test('one worker per name: a second live worker gets false, and the poll, the budget and the job of the first stay', async () => {
  const { book } = fake();
  assert.equal(ask(book, ID_A), true);
  const poll = book.wait('mini');
  assert.equal(ask(book, ID_B, 2), false);
  assert.equal(await settled(poll.promise), 'pending', 'the poll of A is still open');
  assert.equal(book.workers()[0].budget, 6);
  assert.equal(book.workers()[0].polling, true);
  assert.equal(book.offer(spec('1-1-1')).state, 'reserved');
  assert.equal(book.confirm('1-1-1'), 'given');
  assert.equal((await poll.promise).id, '1-1-1');
});

test('one worker per name: the same id polls again (a reconnect) → true, and its old poll ends with null', async () => {
  const { book } = fake();
  ask(book, ID_A);
  const old = book.wait('mini');
  assert.equal(ask(book, ID_A), true);
  assert.equal(await old.promise, null);
});

test('one worker per name: the name is free 60 s after the last poll, and then the first worker is refused', () => {
  const { book, tick } = fake();
  ask(book, ID_A);
  book.wait('mini').drop();
  tick(59_000);
  assert.equal(ask(book, ID_B), false);
  tick(1_000);
  assert.equal(ask(book, ID_B), true, 'the refused poll at 59 s did not make the wait longer');
  assert.equal(ask(book, ID_A), false);
});

test('one worker per name: the 60 s count from the end of a 50 s poll, also of a poll that got a job', () => {
  for (const withJob of [false, true]) {
    const { book, tick } = fake();
    ask(book, ID_A);
    const poll = book.wait('mini');
    tick(50_000);
    if (withJob) {
      book.offer(spec('1-1-1'));
      assert.equal(book.confirm('1-1-1'), 'given');
    } else poll.drop();
    tick(59_000);
    assert.equal(ask(book, ID_B), false, '59 s after the end, 109 s after the start');
    tick(1_000);
    assert.equal(ask(book, ID_B), true);
  }
});

test('one worker per name: the update message at the end of a 50 s poll keeps the name for 60 s, and the same id comes back', async () => {
  const { book, tick } = fake();
  const w = { budget: 6, os: 'darwin', caps: ['update'], id: ID_A };
  book.seen('mini', w);
  const poll = book.wait('mini');
  tick(50_000);
  assert.equal(book.update('mini'), true);
  assert.deepEqual(await poll.promise, { update: true });
  tick(59_000);
  assert.equal(ask(book, ID_B), false, '59 s after the update message, 109 s after the start of the poll');
  assert.equal(book.workers()[0].updating, true, 'the refused worker does not end the update');
  assert.equal(book.seen('mini', { ...w, version: 'b'.repeat(40) }), true);
  assert.deepEqual([book.workers()[0].updating, book.workers()[0].version], [false, 'b'.repeat(40)]);
});

test('one worker per name: an open poll holds the name after 60 s; a poll with a closed socket does not', async () => {
  const live = fake();
  ask(live.book, ID_A);
  live.book.wait('mini');
  live.tick(60_000);
  assert.equal(ask(live.book, ID_B), false);

  const dead = fake();
  ask(dead.book, ID_A);
  const poll = dead.book.wait('mini', () => false);
  dead.tick(60_000);
  assert.equal(ask(dead.book, ID_B), true);
  assert.equal(await poll.promise, null);
});

test('one worker per name: a worker with no id does not hold the name, and cannot take it from a worker with an id', async () => {
  const { book } = fake();
  assert.equal(ask(book, null), true);
  const first = book.wait('mini');
  assert.equal(ask(book, null), true, 'two old workers: the rule of the old workers');
  assert.equal(await first.promise, null);
  book.wait('mini');
  assert.equal(ask(book, ID_B), true, 'a worker with an id takes the name');
  assert.equal(ask(book, null), false);
});

/** Gives a book with one running job `1-1-1` on `mini` (handed, then its first beat). `opts` go to makeBook(). */
async function running(opts) {
  const f = fake(opts);
  f.book.seen('mini', { budget: 6, os: 'linux' });
  const poll = f.book.wait('mini');
  f.book.offer({ ...spec('1-1-1'), os: 'any' });
  f.book.confirm('1-1-1');
  await poll.promise;
  f.book.beat('mini', '1-1-1');
  return f;
}

/** Gives a book with one handed job `1-1-1` on `mini` (no beat yet), and the payload that its poll got. */
async function handed(opts) {
  const f = fake(opts);
  f.book.seen('mini', { budget: 6, os: 'darwin' });
  const poll = f.book.wait('mini');
  f.book.offer(spec('1-1-1'));
  assert.equal(f.book.confirm('1-1-1'), 'given');
  f.got = await poll.promise;
  return f;
}

test('no beat for 30 s makes the job lost and frees the cores; beat and done of it give gone', async () => {
  const { book, tick } = await running();
  tick(20_000);
  assert.equal(book.beat('mini', '1-1-1'), 'ok');
  tick(20_000);
  assert.equal(book.job('1-1-1').state, 'run', 'the beat moved the limit');
  tick(10_000);
  assert.deepEqual(book.job('1-1-1'), { state: 'lost', worker: 'mini', reason: 'no beat' });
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

test('a refusal stays on the worker row (workers().refused) after the job ended', async () => {
  const { book } = await running();
  assert.equal(book.workers()[0].refused, null, 'no refusal yet');
  assert.equal(book.done('mini', '1-1-1', { refused: 'origin not allowed' }), 'ok');
  const r = book.workers()[0].refused;
  assert.equal(r.reason, 'origin not allowed');
  assert.equal(r.project, null, 'an offer with no project');
  assert.equal(typeof r.at, 'number');
  r.reason = 'changed';
  assert.equal(book.workers()[0].refused.reason, 'origin not allowed', 'workers() gives a copy');
});

test('the detail of a refusal: checked, with no secrets, on the worker row; an old worker gives null', async () => {
  const { book } = await running();
  book.done('mini', '1-1-1', { refused: 'setup failed', detail: { step: 'fetch', code: 128, text: '\x1b[31mfatal:\x1b[0m https://ana:sk-test-0000@git.example.test/x\n' } });
  const r = book.workers()[0].refused;
  assert.deepEqual(r.detail, { step: 'fetch', code: 128, timedOut: false, text: 'fatal: https://[redacted]@git.example.test/x' });
  assert.equal(typeof r.suite, 'string');
  assert.equal(typeof r.sha, 'string');
  assert.equal(refusalDetail(undefined), null);
  assert.deepEqual(refusalDetail({ step: 'x\ny', code: '1', timedOut: 1, text: 5 }), { step: null, code: null, timedOut: false, text: '' });
  assert.equal(refusalDetail({ text: 'a'.repeat(9000) + 'end' }).text.length, 2000);
  assert.match(refusalDetail({ text: 'a'.repeat(9000) + 'end' }).text, /end$/);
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

const osSpec = (id, os, need = 2) => ({ ...spec(id, need), ...(os === undefined ? {} : { os }) });

test('the OS filter: darwin only to a darwin poll, any to the most free cores, no os counts as darwin, the last poll OS counts', async () => {
  const { book } = fake();
  book.seen('pc', { budget: 6, os: 'linux' });
  book.wait('pc');
  assert.equal(book.offer(osSpec('1-1-1', 'darwin')), null, 'only a linux worker polls');
  assert.equal(book.offer(osSpec('1-1-2', undefined)), null, 'no os counts as darwin');
  book.seen('mini', { budget: 2, os: 'darwin' });
  book.wait('mini');
  assert.deepEqual(book.offer(osSpec('1-2-1', 'darwin')), { state: 'reserved', worker: 'mini' }, 'the darwin worker, also with fewer free cores');
  book.cancel('1-2-1');
  assert.deepEqual(book.offer(osSpec('1-3-1', 'any')), { state: 'reserved', worker: 'pc' }, 'any: the most free cores');
  book.cancel('1-3-1');
  // mini polls again as linux: it takes no darwin offer any more
  book.seen('mini', { budget: 2, os: 'linux' });
  book.wait('mini');
  assert.equal(book.offer(osSpec('1-4-1', 'darwin')), null);
});

test('the job handed to a poll has os (darwin for a spec with no os)', async () => {
  const { book } = fake();
  book.seen('mini', { budget: 6, os: 'darwin' });
  for (const [id, os, want] of [['1-1-1', 'any', 'any'], ['1-2-1', 'darwin', 'darwin'], ['1-3-1', undefined, 'darwin']]) {
    const poll = book.wait('mini');
    book.offer(osSpec(id, os));
    book.confirm(id);
    assert.equal((await poll.promise).os, want, id);
    book.done('mini', id, { code: 0, output: '' });
  }
});

test('a waiting darwin job whose worker polls again as linux ends lost; the poll stays open and the cores are free', async () => {
  const { book } = fake();
  book.seen('mini', { budget: 6, os: 'darwin' });
  const first = book.wait('mini');
  book.offer(osSpec('1-1-1', 'darwin'));
  first.drop();
  assert.equal(book.confirm('1-1-1'), 'waiting');
  book.seen('mini', { budget: 6, os: 'linux' });
  const poll = book.wait('mini');
  assert.equal(await settled(poll.promise), 'pending', 'the poll gets no job');
  assert.deepEqual(book.job('1-1-1'), { state: 'lost', worker: 'mini', reason: 'wrong os' });
  assert.equal(book.workers()[0].held, 0);
  assert.equal(book.workers()[0].polling, true);
  assert.deepEqual(book.offer(osSpec('1-2-1', 'any')), { state: 'reserved', worker: 'mini' });
  assert.equal(book.confirm('1-2-1'), 'given');
  assert.equal((await poll.promise).id, '1-2-1', 'the open poll takes a fitting job');
});

test('a reservation whose worker polls again as linux before the confirm: confirm gives null, the job stays lost, held 0', async () => {
  const { book } = fake();
  book.seen('mini', { budget: 6, os: 'darwin' });
  book.wait('mini');
  assert.equal(book.offer(osSpec('1-1-1', 'darwin')).state, 'reserved');
  book.seen('mini', { budget: 6, os: 'linux' });
  book.wait('mini');
  assert.equal(book.confirm('1-1-1'), null);
  assert.equal(book.job('1-1-1').state, 'lost');
  assert.equal(book.confirm('1-1-1'), null, 'a second confirm too');
  assert.equal(book.job('1-1-1').state, 'lost');
  assert.equal(book.workers()[0].held, 0);
});

test('two waiting jobs (the older darwin, the newer any) and a linux poll: the older ends lost, the poll gets the newer', async () => {
  const { book, tick } = fake();
  book.seen('mini', { budget: 6, os: 'darwin' });
  const first = book.wait('mini');
  book.offer(osSpec('1-1-1', 'darwin'));
  book.offer(osSpec('1-2-1', 'any'));
  first.drop();
  assert.equal(book.confirm('1-1-1'), 'waiting');
  tick(1000);
  assert.equal(book.confirm('1-2-1'), 'waiting');
  book.seen('mini', { budget: 6, os: 'linux' });
  const poll = book.wait('mini');
  assert.equal((await poll.promise).id, '1-2-1');
  assert.deepEqual(book.job('1-1-1'), { state: 'lost', worker: 'mini', reason: 'wrong os' });
  assert.equal(book.job('1-2-1').state, 'handed', 'handed until the worker sends its first beat');
});

/**
 * Gives a book where `mini` (budget 8) runs job `1-1-1` (need 6), so it has 2 free cores. With `open`
 * (default true) mini has an open poll again.
 */
async function busy({ open = true } = {}) {
  const f = fake();
  f.book.seen('mini', { budget: 8, os: 'darwin' });
  const poll = f.book.wait('mini');
  assert.equal(f.book.offer(spec('1-1-1', 6)).state, 'reserved');
  assert.equal(f.book.confirm('1-1-1'), 'given');
  await poll.promise;
  // the receipt: the job runs (a handed job with no beat would go back to the queue after RECEIPT_MS)
  assert.equal(f.book.beat('mini', '1-1-1'), 'ok');
  if (open) f.book.wait('mini');
  return f;
}

test('the queue: a full worker queues the part; done, refused, cancel and a later poll reserve the oldest queued part', async () => {
  for (const free of ['done', 'refused', 'cancel']) {
    const { book } = await busy();
    assert.deepEqual(book.offer(spec('2-1-1', 6)), { state: 'queued' }, free);
    assert.deepEqual(book.job('2-1-1'), { state: 'queued' }, `${free}: no other key`);
    if (free === 'done') assert.equal(book.done('mini', '1-1-1', { code: 0, output: '' }), 'ok');
    if (free === 'refused') assert.equal(book.done('mini', '1-1-1', { refused: 'commit not on origin' }), 'ok');
    if (free === 'cancel') assert.equal(book.cancel('1-1-1'), true);
    assert.deepEqual(book.job('2-1-1'), { state: 'reserved', worker: 'mini' }, free);
    assert.equal(book.workers()[0].held, 6, `${free}: the reservation holds the cores`);
  }
  // no open poll at the done: the part stays queued until the freed worker polls again
  const { book } = await busy({ open: false });
  assert.deepEqual(book.offer(spec('2-1-1', 6)), { state: 'queued' });
  book.done('mini', '1-1-1', { code: 0, output: '' });
  assert.equal(book.job('2-1-1').state, 'queued', 'no poll: no reservation');
  book.wait('mini');
  assert.deepEqual(book.job('2-1-1'), { state: 'reserved', worker: 'mini' });
});

test('the queue: two queued parts with the same clock time are reserved in offer order', async () => {
  const { book } = await busy();
  assert.equal(book.offer(spec('2-2-1', 6)).state, 'queued');
  assert.equal(book.offer(spec('2-1-1', 6)).state, 'queued');
  book.done('mini', '1-1-1', { code: 0, output: '' });
  assert.equal(book.job('2-2-1').state, 'reserved', 'the first offer first');
  assert.equal(book.job('2-1-1').state, 'queued');
  book.cancel('2-2-1');
  assert.equal(book.job('2-1-1').state, 'reserved', 'then the second');
});

test('the queue: a new offer that fits does not take the cores of an older queued part that fits', async () => {
  const { book, tick } = await busy();
  assert.equal(book.offer(spec('2-1-1', 6)).state, 'queued');
  // no beat for 30 s: the expire run of the next offer loses 1-1-1 and frees its 6 cores
  tick(30_000);
  assert.deepEqual(book.offer(spec('3-1-1', 6)), { state: 'queued' }, 'the new part waits');
  assert.deepEqual(book.job('2-1-1'), { state: 'reserved', worker: 'mini' }, 'the older part took the cores');
});

test('the queue: a part that does not fit does not block a later smaller part', async () => {
  const { book } = await busy();
  assert.equal(book.offer(spec('2-1-1', 6)).state, 'queued');
  assert.deepEqual(book.offer(spec('3-1-1', 2)), { state: 'reserved', worker: 'mini' });
  assert.equal(book.job('2-1-1').state, 'queued');
});

test('the queue: an entry with no offer or read for 60 s is dropped; a read at 59 s keeps it', async () => {
  const { book, tick } = fake();
  book.seen('mini', { budget: 6, os: 'darwin' });
  assert.equal(book.offer(spec('2-1-1')).state, 'queued');
  tick(59_000);
  assert.equal(book.job('2-1-1').state, 'queued', 'the read at 59 s keeps it');
  tick(59_000);
  assert.deepEqual(book.offer(spec('2-1-1')), { state: 'queued' }, 'an offer of the same id keeps it too');
  tick(60_000);
  book.expire();
  assert.deepEqual(book.job('2-1-1'), { state: 'lost', worker: undefined, reason: 'dropped' });
  book.wait('mini');
  assert.equal(book.job('2-1-1').state, 'lost', 'a later poll does not reserve it');
  assert.equal(book.workers()[0].held, 0);
  assert.deepEqual(book.offer(spec('2-1-1')), { state: 'expired' });
});

test('the queue: an offer of the same id with no read keeps the entry alive for 60 s more', () => {
  const { book, tick } = fake();
  book.seen('mini', { budget: 6, os: 'darwin' });
  assert.equal(book.offer(spec('2-1-1')).state, 'queued');
  tick(59_000);
  assert.deepEqual(book.offer(spec('2-1-1')), { state: 'queued' }, 'the offer at 59 s keeps it');
  tick(59_000);
  assert.deepEqual(book.offer(spec('2-1-1')), { state: 'queued' }, '118 s after the first offer, 59 s after the last one');
});

test('the queue: the expire run reserves a queued part when a dropped reservation frees the cores', () => {
  const { book, tick } = fake();
  book.seen('mini', { budget: 8, os: 'darwin' });
  book.wait('mini');
  assert.deepEqual(book.offer(spec('1-1-1', 6)), { state: 'reserved', worker: 'mini' });
  assert.deepEqual(book.offer(spec('2-1-1', 6)), { state: 'queued' }, 'only 2 cores are free');
  // no confirm of 1-1-1 for 10 s: the expire run drops it, then its match reserves the queued part
  tick(10_000);
  book.expire();
  assert.equal(book.job('1-1-1').state, 'lost');
  assert.deepEqual(book.job('2-1-1'), { state: 'reserved', worker: 'mini' });
});

test('the queue: cancel of a queued id gives true and the poll after it does not reserve it; confirm gives null', () => {
  const { book } = fake();
  book.seen('mini', { budget: 6, os: 'darwin' });
  assert.equal(book.offer(spec('2-1-1')).state, 'queued');
  assert.equal(book.offer(spec('2-2-1')).state, 'queued');
  assert.equal(book.confirm('2-2-1'), null, 'a queued id is not confirmed');
  assert.equal(book.job('2-2-1').state, 'queued', 'and stays queued');
  assert.equal(book.cancel('2-1-1'), true);
  assert.equal(book.job('2-1-1').state, 'lost');
  book.wait('mini');
  assert.equal(book.job('2-1-1').state, 'lost', 'a later poll does not reserve it');
  assert.equal(book.job('2-2-1').state, 'reserved');
});

test('the queue: the same id again gives queued, then reserved after the match', () => {
  const { book } = fake();
  book.seen('mini', { budget: 6, os: 'darwin' });
  assert.deepEqual(book.offer(spec('2-1-1')), { state: 'queued' });
  assert.deepEqual(book.offer(spec('2-1-1')), { state: 'queued' });
  book.wait('mini');
  assert.deepEqual(book.offer(spec('2-1-1')), { state: 'reserved', worker: 'mini' });
});

test('the queue: no worker with a poll and none seen for 60 s gives null; an open poll seen 61 s ago queues', async () => {
  const idle = fake();
  idle.book.seen('mini', { budget: 6, os: 'darwin' });
  idle.tick(60_000);
  assert.equal(idle.book.offer(spec('2-1-1')), null);
  assert.equal(idle.book.job('2-1-1'), null);

  const { book, tick } = await busy();
  // the beats keep 1-1-1 running and the wrapper reads keep its reader; mini's poll stays open
  for (const ms of [25_000, 25_000]) { tick(ms); assert.equal(book.beat('mini', '1-1-1'), 'ok'); book.job('1-1-1'); }
  tick(11_000);
  assert.equal(book.workers()[0].polling, true);
  assert.deepEqual(book.offer(spec('2-1-1', 6)), { state: 'queued' });
});

test('the queue: a darwin part with only a linux worker known gives null', () => {
  const { book } = fake();
  book.seen('pc', { budget: 6, os: 'linux' });
  assert.equal(book.offer(spec('2-1-1')), null, 'a spec with no os counts as darwin');
  assert.deepEqual(book.offer({ ...spec('2-2-1'), os: 'any' }), { state: 'queued' });
});

test('the queue: the 10 s confirm window counts from the reservation, not from the offer', () => {
  const { book, tick } = fake();
  book.seen('mini', { budget: 6, os: 'darwin' });
  assert.equal(book.offer(spec('2-1-1')).state, 'queued');
  assert.equal(book.offer(spec('2-2-1')).state, 'queued');
  tick(30_000);
  book.wait('mini');
  assert.equal(book.job('2-1-1').state, 'reserved');
  assert.equal(book.job('2-2-1').state, 'reserved');
  tick(9_000);
  assert.equal(book.confirm('2-1-1'), 'given', '39 s after the offer, 9 s after the reservation');
  tick(1_000);
  book.expire();
  assert.equal(book.job('2-2-1').state, 'lost', 'no confirm 10 s after the reservation: dropped');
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
  assert.deepEqual(w.jobs, ['1-1-1']);
});

test('setOff: an off worker gets no new offer, a second worker takes it, setOff([]) turns it on again', () => {
  const { book } = fake();
  book.seen('mini', { budget: 6, os: 'darwin' });
  book.wait('mini');
  book.setOff(['mini']);
  assert.equal(book.offer(spec('1-1-1')), null, 'mini alone is off');
  book.seen('pc', { budget: 2, os: 'darwin' });
  book.wait('pc');
  assert.deepEqual(book.offer(spec('1-2-1')), { state: 'reserved', worker: 'pc' }, 'pc has fewer free cores but is on');
  book.setOff([]);
  assert.deepEqual(book.offer(spec('1-3-1')), { state: 'reserved', worker: 'mini' });
});

test('a waiting job of a worker that turns off still reaches its next poll', async () => {
  const { book } = fake();
  book.seen('mini', { budget: 6, os: 'darwin' });
  const first = book.wait('mini');
  book.offer(spec('1-1-1'));
  first.drop();
  assert.equal(book.confirm('1-1-1'), 'waiting');
  book.setOff(['mini']);
  assert.equal((await book.wait('mini').promise).id, '1-1-1');
});

test('a reserved job of a worker that turns off still reaches it after confirm', async () => {
  const { book } = fake();
  book.seen('mini', { budget: 6, os: 'darwin' });
  const poll = book.wait('mini');
  book.offer(spec('1-1-1'));
  book.setOff(['mini']);
  assert.equal(book.confirm('1-1-1'), 'given');
  assert.equal((await poll.promise).id, '1-1-1');
});

test('a running job of an off worker keeps its beat and its done', async () => {
  const { book, tick } = await running();
  book.setOff(['mini']);
  tick(20_000);
  assert.equal(book.beat('mini', '1-1-1'), 'ok');
  tick(20_000);
  assert.equal(book.job('1-1-1').state, 'run');
  assert.equal(book.done('mini', '1-1-1', { code: 0, output: 'ok' }), 'ok');
  assert.equal(book.job('1-1-1').state, 'done');
});

test('workers(): seenAt, polling, held of a reserved and a running job, off; sorted by name', async () => {
  const { book } = await running(); // mini runs 1-1-1 (need 2), seen at 1_000_000
  book.seen('pc', { budget: 6, os: 'darwin' });
  book.wait('pc');
  book.offer({ ...spec('1-2-1', 3), os: 'any' }); // the most free cores: pc (6) over mini (4)
  book.setOff(['mini']);
  const list = book.workers();
  assert.deepEqual(list.map((w) => w.name), ['mini', 'pc']);
  const [mini, pc] = list;
  assert.equal(mini.seenAt, 1_000_000);
  assert.equal(mini.polling, false, 'its poll got the job');
  assert.equal(mini.held, 2);
  assert.equal(mini.off, true);
  assert.deepEqual(mini.jobs, ['1-1-1']);
  assert.equal(pc.polling, true);
  assert.equal(pc.held, 3);
  assert.equal(pc.off, false);
  assert.deepEqual(pc.jobs, ['1-2-1']);
});

test('the 10-min list rule: a worker with no poll and no job leaves, an off worker and a worker with a job stay', async () => {
  const { book, tick } = fake();
  for (const name of ['zed', 'gone', 'busy']) book.seen(name, { budget: 6, os: 'darwin' });
  book.wait('busy');
  book.offer(spec('1-1-1'));
  book.confirm('1-1-1');
  book.setOff(['zed']);
  // 9 min and 50 s, with a beat and a read of the wrapper each 10 s so the job stays running
  for (let i = 0; i < 59; i++) { tick(10_000); assert.equal(book.beat('busy', '1-1-1'), 'ok'); book.job('1-1-1'); }
  assert.deepEqual(book.workers().map((w) => w.name), ['busy', 'gone', 'zed']);
  tick(10_000);
  assert.equal(book.beat('busy', '1-1-1'), 'ok');
  assert.deepEqual(book.workers().map((w) => w.name), ['busy', 'zed']);
});

test('an off name that never polled is listed with null os, budget and seenAt', () => {
  const { book } = fake();
  book.setOff(['mini']);
  assert.deepEqual(book.workers(), [{ name: 'mini', os: null, budget: null, held: 0, polling: false, seenAt: null, off: true, jobs: [], speed: null, rank: null, refused: null,
    version: null, canUpdate: false, updating: false, updateError: null }]);
});

test('workers() gives the speed of the last poll: a score, then null after a poll with no score', () => {
  const { book } = fake();
  book.seen('mini', { budget: 6, os: 'darwin', caps: [], speed: { ms: 40000, at: 5, v: 1 } });
  assert.deepEqual(book.workers()[0].speed, { ms: 40000, at: 5, v: 1 });
  book.workers()[0].speed.ms = 1;
  assert.equal(book.workers()[0].speed.ms, 40000, 'the list gives a copy');
  book.seen('mini', { budget: 6, os: 'darwin', caps: [] });
  assert.equal(book.workers()[0].speed, null);
});

test('the speed does not change the match: the worker with 8 free cores gets the part, not the faster one with 4', () => {
  const { book } = fake();
  book.seen('fast', { budget: 4, os: 'darwin', caps: [], speed: { ms: 40000, at: 5, v: 1 } });
  book.wait('fast');
  book.seen('slow', { budget: 8, os: 'darwin', caps: [], speed: { ms: 70000, at: 5, v: 1 } });
  book.wait('slow');
  assert.deepEqual(book.offer(spec('1-1-1')), { state: 'reserved', worker: 'slow' });
});

test('liveJobs(): pid from the id, the project and since of the offer; no done, lost or dropped job', async () => {
  const { book, tick } = fake();
  book.seen('mini', { budget: 6, os: 'darwin' });
  const poll = book.wait('mini');
  book.offer({ ...spec('4242-7-1'), project: 'acme-web', suite: 'full', part: 1, parts: 3 });
  tick(500);
  book.confirm('4242-7-1');
  await poll.promise;
  assert.equal(book.liveJobs()[0].state, 'handed', 'handed until the first beat');
  assert.equal(book.beat('mini', '4242-7-1'), 'ok');
  assert.deepEqual(book.liveJobs(), [{ id: '4242-7-1', pid: 4242, worker: 'mini', project: 'acme-web', suite: 'full', part: 1, parts: 3, state: 'run', since: 1_000_000, status: null }]);
  book.wait('mini');
  book.offer(spec('5-1-1'));
  assert.equal(book.liveJobs().find((j) => j.id === '5-1-1').project, null, 'no project in the spec');
  tick(10_000); // 5-1-1 is dropped (no confirm for 10 s); 4242-7-1 still runs (its beat is 9.5 s old)
  assert.deepEqual(book.liveJobs().map((j) => j.id), ['4242-7-1']);
  book.done('mini', '4242-7-1', { code: 0, output: '' });
  assert.deepEqual(book.liveJobs(), []);
  book.wait('mini');
  book.offer(spec('6-1-1'));
  book.confirm('6-1-1');
  assert.equal(book.beat('mini', '6-1-1'), 'ok', 'the receipt: the job runs');
  tick(30_000);
  assert.deepEqual(book.liveJobs(), [], 'a lost job is not listed');
});

// --- patch offers (a run with uncommitted changes) ---

const patchSpec = (id, need = 2) => ({ ...spec(id, need), patch: true });
const SHA_A = 'a'.repeat(64);
const SHA_B = 'b'.repeat(64);

/** Makes a fake book with one polling worker `mini` that has the patch caps. */
function patchBook(opts = {}) {
  let t = 1_000_000;
  const book = makeBook({ now: () => t, ...opts });
  book.seen('mini', { budget: 6, os: 'darwin', caps: ['patch'] });
  const poll = book.wait('mini');
  return { book, poll, tick: (ms) => { t += ms; } };
}

test('a patch offer while only a worker without patch caps waits gives null; with caps it is reserved', () => {
  const { book } = fake();
  book.seen('mini', { budget: 6, os: 'darwin' });
  book.wait('mini');
  assert.equal(book.offer(patchSpec('1-1-1')), null);
  book.seen('mini', { budget: 6, os: 'darwin', caps: ['patch'] });
  book.wait('mini');
  assert.deepEqual(book.offer(patchSpec('1-1-2')), { state: 'reserved', worker: 'mini' });
});

test('a patch job: confirm before the upload is conflict; after patch() it is given with patch sha256 and bytes', async () => {
  const { book, poll } = patchBook();
  book.offer(patchSpec('1-1-1'));
  assert.equal(book.confirm('1-1-1'), 'conflict');
  const data = Buffer.from('diff --git a/x b/x\n');
  assert.equal(book.patch('1-1-1', { sha256: SHA_A, data }), 'ok');
  assert.equal(book.patch('1-1-1', { sha256: SHA_A, data }), 'ok', 'the same upload again');
  assert.equal(book.patch('1-1-1', { sha256: SHA_B, data }), 'conflict', 'another sha256');
  assert.equal(book.confirm('1-1-1'), 'given');
  const got = await poll.promise;
  assert.deepEqual(got.patch, { sha256: SHA_A, bytes: data.length });
});

test('a worker that polls again without patch caps after the reservation: the confirm gives null, the job is lost, no cores held', () => {
  const { book } = patchBook();
  book.offer(patchSpec('1-1-1'));
  assert.equal(book.patch('1-1-1', { sha256: SHA_A, data: Buffer.from('diff --git a/x b/x\n') }), 'ok');
  book.seen('mini', { budget: 6, os: 'darwin' });
  const again = book.wait('mini');
  assert.equal(book.confirm('1-1-1'), null);
  assert.deepEqual(book.job('1-1-1'), { state: 'lost', worker: 'mini', reason: 'no patch caps' });
  assert.equal(book.workers()[0].held, 0);
  assert.equal(book.patchBytes('mini', '1-1-1'), 'gone');
  again.drop();
});

test('patch() of a clean offer is bad, of an unknown id unknown, of a dropped reservation gone', () => {
  const { book, tick } = patchBook();
  book.offer(spec('1-1-1', 1));
  assert.equal(book.patch('1-1-1', { sha256: SHA_A, data: Buffer.alloc(1) }), 'bad');
  assert.equal(book.patch('9-9-9', { sha256: SHA_A, data: Buffer.alloc(1) }), 'unknown');
  book.offer(patchSpec('1-2-1', 1));
  tick(31_000);
  assert.equal(book.patch('1-2-1', { sha256: SHA_A, data: Buffer.alloc(1) }), 'gone');
});

test('the queue and a patch offer: only a seen worker with patch caps queues it; patch() before the reservation is gone; the 30 s upload wait counts from the reservation', () => {
  const { book, tick } = fake();
  // a seen worker with no patch caps: no queue entry for a patch offer, but a clean offer is queued
  book.seen('old', { budget: 6, os: 'darwin' });
  assert.equal(book.offer(patchSpec('1-1-1', 6)), null);
  assert.equal(book.job('1-1-1'), null, 'nothing stored');
  assert.deepEqual(book.offer(spec('1-2-1', 6)), { state: 'queued' });
  book.cancel('1-2-1');
  // a seen worker with patch caps and no poll: the patch offer is queued
  book.seen('mini', { budget: 6, os: 'darwin', caps: ['patch'] });
  assert.deepEqual(book.offer(patchSpec('1-3-1', 6)), { state: 'queued' });
  assert.equal(book.patch('1-3-1', { sha256: SHA_A, data: Buffer.alloc(1) }), 'gone', 'no upload while queued');
  assert.equal(book.confirm('1-3-1'), null);
  tick(40_000);
  book.wait('old');
  assert.equal(book.job('1-3-1').state, 'queued', 'a poll of the worker without caps does not reserve it');
  book.wait('mini');
  assert.deepEqual(book.job('1-3-1'), { state: 'reserved', worker: 'mini' }, 'reserved 40 s after the offer');
  assert.equal(book.confirm('1-3-1'), 'conflict', 'no upload yet');
  tick(25_000);
  assert.equal(book.patch('1-3-1', { sha256: SHA_A, data: Buffer.from('diff --git a/x b/x\n') }), 'ok', 'kept 25 s after the reservation, 65 s after the offer');
  assert.equal(book.confirm('1-3-1'), 'given');
});

test('a patch reservation with no upload is kept at 25 s and dropped at 31 s', () => {
  const { book, tick } = patchBook();
  book.offer(patchSpec('1-1-1'));
  tick(25_000);
  assert.equal(book.job('1-1-1').state, 'reserved');
  tick(6_000);
  assert.equal(book.job('1-1-1').state, 'lost', 'job() shows a dropped reservation as lost');
  assert.equal(book.workers()[0].held, 0);
});

test('a patch uploaded at 28 s is kept at 45 s and dropped at 49 s with no confirm', () => {
  const { book, tick } = patchBook();
  book.offer(patchSpec('1-1-1'));
  tick(28_000);
  assert.equal(book.patch('1-1-1', { sha256: SHA_A, data: Buffer.alloc(3) }), 'ok');
  tick(17_000);
  assert.equal(book.job('1-1-1').state, 'reserved');
  tick(4_000);
  assert.equal(book.job('1-1-1').state, 'lost', 'job() shows a dropped reservation as lost');
  assert.equal(book.workers()[0].held, 0);
});

test('a clean reservation is still dropped at 11 s', () => {
  const { book, tick } = patchBook();
  book.offer(spec('1-1-1'));
  tick(11_000);
  assert.equal(book.job('1-1-1').state, 'lost', 'job() shows a dropped reservation as lost');
  assert.equal(book.workers()[0].held, 0);
});

test('with patchStoreMax 100, a second patch of 60 bytes with another sha256 gives full', () => {
  const { book } = patchBook({ patchStoreMax: 100 });
  book.offer(patchSpec('1-1-1', 1));
  book.offer(patchSpec('1-2-1', 1));
  assert.equal(book.patch('1-1-1', { sha256: SHA_A, data: Buffer.alloc(60) }), 'ok');
  assert.equal(book.patch('1-2-1', { sha256: SHA_B, data: Buffer.alloc(60, 1) }), 'full');
});

test('with patchStoreMax 100, three parts of one run share one 60-byte patch: counted once, one Buffer; other data under the same sha256 is bad', async () => {
  const { book, poll } = patchBook({ patchStoreMax: 100 });
  for (const id of ['1-1-1', '1-2-1', '1-3-1', '1-4-1']) book.offer(patchSpec(id, 1));
  const data = Buffer.alloc(60, 7);
  assert.equal(book.patch('1-1-1', { sha256: SHA_A, data }), 'ok');
  assert.equal(book.patch('1-2-1', { sha256: SHA_A, data: Buffer.from(data) }), 'ok', 'the same patch of part 2 is not full');
  assert.equal(book.patch('1-3-1', { sha256: SHA_A, data: Buffer.from(data) }), 'ok', 'part 3 too');
  assert.equal(book.patch('1-4-1', { sha256: SHA_A, data: Buffer.alloc(60, 8) }), 'bad', 'other bytes under a kept sha256');
  assert.equal(book.confirm('1-1-1'), 'given');
  await poll.promise;
  assert.equal(book.confirm('1-2-1'), 'waiting');
  const got = book.patchBytes('mini', '1-1-1');
  assert.ok(got.equals(data));
  // the three parts keep one Buffer
  book.cancel('1-1-1');
  const next = book.wait('mini');
  assert.equal((await next.promise).id, '1-2-1');
  assert.equal(book.patchBytes('mini', '1-2-1'), got, 'part 2 has the same Buffer object');
});

test('with patchStoreMax 100, a shared 40-byte patch of two parts counts once: a 30-byte patch with another sha256 fits', () => {
  const { book } = patchBook({ patchStoreMax: 100 });
  for (const id of ['1-1-1', '1-2-1', '2-1-1']) book.offer(patchSpec(id, 1));
  const data = Buffer.alloc(40, 3);
  assert.equal(book.patch('1-1-1', { sha256: SHA_A, data }), 'ok');
  assert.equal(book.patch('1-2-1', { sha256: SHA_A, data: Buffer.from(data) }), 'ok');
  // counted once: 40 + 30 = 70; counted per part it would be 110
  assert.equal(book.patch('2-1-1', { sha256: SHA_B, data: Buffer.alloc(30, 4) }), 'ok');
});

test('patchBytes() gives the Buffer to the given worker, gone to another name, unknown for an unknown id', async () => {
  const { book, poll } = patchBook();
  book.offer(patchSpec('1-1-1'));
  const data = Buffer.from('patch bytes');
  book.patch('1-1-1', { sha256: SHA_A, data });
  book.confirm('1-1-1');
  await poll.promise;
  assert.deepEqual(book.patchBytes('mini', '1-1-1'), data);
  assert.equal(book.patchBytes('laptop', '1-1-1'), 'gone');
  assert.equal(book.patchBytes('mini', '9-9-9'), 'unknown');
});

for (const how of ['done', 'lost', 'cancel']) {
  test(`after ${how} the patch is dropped and the store has room again`, async () => {
    const { book, poll, tick } = patchBook({ patchStoreMax: 100 });
    book.offer(patchSpec('1-1-1', 1));
    book.patch('1-1-1', { sha256: SHA_A, data: Buffer.alloc(60) });
    book.confirm('1-1-1');
    await poll.promise;
    assert.equal(book.beat('mini', '1-1-1'), 'ok', 'the first beat is the receipt');
    if (how === 'done') book.done('mini', '1-1-1', { code: 0, output: '' });
    else if (how === 'lost') tick(30_000);
    else book.cancel('1-1-1');
    assert.equal(book.patchBytes('mini', '1-1-1'), 'gone');
    book.wait('mini');
    book.offer(patchSpec('1-2-1', 1));
    assert.equal(book.patch('1-2-1', { sha256: SHA_A, data: Buffer.alloc(60) }), 'ok');
  });
}

test('a patch download of a handed job is its receipt: the job runs and the bytes come back', async () => {
  const { book, poll } = patchBook();
  book.offer(patchSpec('1-1-1'));
  const data = Buffer.from('patch bytes');
  book.patch('1-1-1', { sha256: SHA_A, data });
  book.confirm('1-1-1');
  await poll.promise;
  assert.equal(book.job('1-1-1').state, 'handed');
  assert.deepEqual(book.patchBytes('mini', '1-1-1'), data);
  assert.equal(book.job('1-1-1').state, 'run');
});

// --- the receipt (#316) ---

test('a hand makes the job handed; the first beat makes it run', async () => {
  const { book } = await handed();
  assert.equal(book.job('1-1-1').state, 'handed');
  assert.equal(book.workers()[0].held, 2, 'a handed job holds its cores');
  assert.equal(book.beat('mini', '1-1-1'), 'ok');
  assert.equal(book.job('1-1-1').state, 'run');
});

test('a handed job with no beat for 15 s goes back to waiting; the next poll gets the same payload', async () => {
  const { book, tick, got } = await handed();
  tick(RECEIPT_MS);
  book.expire();
  assert.equal(book.job('1-1-1').state, 'waiting');
  const again = await book.wait('mini').promise;
  assert.deepEqual(again, got);
  assert.equal(book.job('1-1-1').state, 'handed');
  assert.equal(book.beat('mini', '1-1-1'), 'ok');
  assert.equal(book.job('1-1-1').state, 'run');
});

test('a handed job at its receipt timeout goes at once to a newer live poll of its worker (hand 2)', async () => {
  const { book, tick, notes } = await handed();
  const newer = book.wait('mini');
  assert.equal(await settled(newer.promise), 'pending', 'a handed job is not handed again before 15 s');
  tick(RECEIPT_MS);
  book.expire();
  assert.equal((await newer.promise).id, '1-1-1');
  assert.deepEqual(notes.filter(([e]) => e === 'handed').map(([, f]) => f.hands), [1, 2]);
});

test('a late receipt counts: a beat or a refused done of a waiting job that was handed before', async () => {
  const a = await handed();
  a.tick(RECEIPT_MS);
  a.book.expire();
  assert.equal(a.book.job('1-1-1').state, 'waiting');
  assert.equal(a.book.beat('laptop', '1-1-1'), 'gone', 'another worker name is no receipt');
  assert.equal(a.book.beat('mini', '1-1-1'), 'ok');
  assert.equal(a.book.job('1-1-1').state, 'run');

  const b = await handed();
  b.tick(RECEIPT_MS);
  b.book.expire();
  assert.equal(b.book.done('mini', '1-1-1', { refused: 'commit not on origin' }), 'ok');
  assert.deepEqual(b.book.job('1-1-1'), { state: 'refused', worker: 'mini', reason: 'commit not on origin' });
});

test('a waiting job that was never handed takes no beat', () => {
  const { book } = fake();
  book.seen('mini', { budget: 6, os: 'darwin' });
  const poll = book.wait('mini');
  book.offer(spec('1-1-1'));
  poll.drop();
  assert.equal(book.confirm('1-1-1'), 'waiting');
  assert.equal(book.beat('mini', '1-1-1'), 'gone');
});

test('a job handed twice with no receipt is lost (not received) and frees its cores', async () => {
  const { book, tick } = await handed();
  tick(RECEIPT_MS);
  book.expire();
  await book.wait('mini').promise;
  tick(RECEIPT_MS);
  assert.deepEqual(book.job('1-1-1'), { state: 'lost', worker: 'mini', reason: 'not received' });
  assert.equal(book.workers()[0].held, 0);
  assert.equal(book.beat('mini', '1-1-1'), 'gone');
});

test('a beat exactly at the second receipt timeout gives gone', async () => {
  const { book, tick } = await handed();
  tick(RECEIPT_MS);
  book.expire();
  await book.wait('mini').promise;
  tick(RECEIPT_MS);
  assert.equal(book.beat('mini', '1-1-1'), 'gone');
});

test('a done with refused of a handed job (no beat before it) gives ok and refused', async () => {
  const { book } = await handed();
  assert.equal(book.done('mini', '1-1-1', { refused: 'origin not allowed' }), 'ok');
  assert.equal(book.job('1-1-1').state, 'refused');
});

test('the timing rule: the worker poll timeout is over the 50 s port poll, and a job back in the queue meets the next poll inside WAITING_MS', () => {
  assert.ok(POLL_TIMEOUT_MS > 50000);
  assert.ok(POLL_TIMEOUT_MS + BACKOFF_MS[0] - RECEIPT_MS < WAITING_MS);
});

test('the lost reasons: no poll after 60 s waiting, cancelled after a cancel', async () => {
  const { book, tick } = fake();
  book.seen('mini', { budget: 6, os: 'darwin' });
  const poll = book.wait('mini');
  book.offer(spec('1-1-1'));
  poll.drop();
  book.confirm('1-1-1');
  tick(WAITING_MS);
  assert.deepEqual(book.job('1-1-1'), { state: 'lost', worker: 'mini', reason: 'no poll' });

  const r = await running();
  r.book.cancel('1-1-1');
  assert.deepEqual(r.book.job('1-1-1'), { state: 'lost', worker: 'mini', reason: 'cancelled' });
});

test('a cancel after the job ended lost keeps its reason; the lost note has the reason', async () => {
  const { book, tick, notes } = await running();
  tick(30_000);
  assert.equal(book.job('1-1-1').reason, 'no beat');
  assert.equal(book.cancel('1-1-1'), true);
  assert.equal(book.job('1-1-1').reason, 'no beat');
  assert.deepEqual(notes.filter(([e]) => e === 'lost' || e === 'cancelled').map(([e, f]) => [e, f.reason]), [['lost', 'no beat']]);
});

// --- the stall (stallMs) ---

test('stallMs 10000: a 40 s gap with no call does not lose a running job; with stallMs 0 the same steps give gone', async () => {
  const on = await running({ stallMs: 10_000 });
  on.tick(40_000);
  assert.equal(on.book.beat('mini', '1-1-1'), 'ok');
  assert.equal(on.book.job('1-1-1').state, 'run');

  const off = await running();
  off.tick(40_000);
  assert.equal(off.book.beat('mini', '1-1-1'), 'gone');
});

test('stallMs 10000: a 40 s gap does not send a handed job back to the queue; with stallMs 0 it goes back', async () => {
  const on = await handed({ stallMs: 10_000 });
  on.tick(40_000);
  assert.equal(on.book.job('1-1-1').state, 'handed');
  assert.equal(on.book.beat('mini', '1-1-1'), 'ok');
  assert.equal(on.book.job('1-1-1').state, 'run');

  const off = await handed();
  off.tick(40_000);
  assert.equal(off.book.job('1-1-1').state, 'waiting');
});

test('stallMs 10000: a 70 s gap does not end a waiting job (no poll); with stallMs 0 it is lost', () => {
  const waiting = (opts) => {
    const f = fake(opts);
    f.book.seen('mini', { budget: 6, os: 'darwin' });
    const poll = f.book.wait('mini');
    f.book.offer(spec('1-1-1'));
    poll.drop();
    assert.equal(f.book.confirm('1-1-1'), 'waiting');
    return f;
  };
  const on = waiting({ stallMs: 10_000 });
  on.tick(70_000);
  assert.equal(on.book.job('1-1-1').state, 'waiting');

  const off = waiting();
  off.tick(70_000);
  assert.deepEqual(off.book.job('1-1-1'), { state: 'lost', worker: 'mini', reason: 'no poll' });
});

test('stallMs 10000: a 70 s gap does not drop a queued entry; with stallMs 0 it is dropped', () => {
  const queued = (opts) => {
    const f = fake(opts);
    f.book.seen('mini', { budget: 6, os: 'darwin' });
    assert.deepEqual(f.book.offer(spec('2-1-1')), { state: 'queued' });
    return f;
  };
  const on = queued({ stallMs: 10_000 });
  on.tick(70_000);
  assert.deepEqual(on.book.job('2-1-1'), { state: 'queued' });

  const off = queued();
  off.tick(70_000);
  assert.deepEqual(off.book.job('2-1-1'), { state: 'lost', worker: undefined, reason: 'dropped' });
});

test('stallMs 10000: calls every 5 s and no beat for 30 s still lose the job (no beat)', async () => {
  const { book, tick } = await running({ stallMs: 10_000 });
  for (let i = 0; i < 6; i++) { tick(5_000); book.job('1-1-1'); }
  assert.deepEqual(book.job('1-1-1'), { state: 'lost', worker: 'mini', reason: 'no beat' });
});

// --- the notes ---

test('the notes of a job received on its second hand, then done', async () => {
  const { book, tick, notes } = await handed();
  tick(RECEIPT_MS);
  book.expire();
  await book.wait('mini').promise;
  book.beat('mini', '1-1-1');
  book.done('mini', '1-1-1', { code: 3, output: '' });
  assert.deepEqual(notes.map(([e]) => e), ['handed', 'again', 'handed', 'received', 'done']);
  assert.equal(notes.at(-1)[1].code, 3);
  assert.deepEqual(notes[0][1], { id: '1-1-1', worker: 'mini', hands: 1 });
});

test('the notes of a job that is never received', async () => {
  const { book, tick, notes } = await handed();
  tick(RECEIPT_MS);
  book.expire();
  await book.wait('mini').promise;
  tick(RECEIPT_MS);
  book.expire();
  assert.deepEqual(notes.map(([e]) => e), ['handed', 'again', 'handed', 'lost']);
  assert.equal(notes.at(-1)[1].reason, 'not received');
});

test('a note that throws does not change the job state', async () => {
  const { book } = await handed({ note: () => { throw new Error('log full'); } });
  assert.equal(book.job('1-1-1').state, 'handed');
  assert.equal(book.beat('mini', '1-1-1'), 'ok');
  assert.equal(book.job('1-1-1').state, 'run');
});

// --- the reader rule ---

test('the reader rule: a running job with beats but no read for 60 s is lost (no reader); a read job stays', async () => {
  const lone = await running();
  for (let i = 0; i < 5; i++) { lone.tick(10_000); assert.equal(lone.book.beat('mini', '1-1-1'), 'ok'); }
  lone.tick(10_000);
  assert.equal(lone.book.beat('mini', '1-1-1'), 'gone');
  assert.deepEqual(lone.book.job('1-1-1'), { state: 'lost', worker: 'mini', reason: 'no reader' });

  const read = await running();
  for (let i = 0; i < 16; i++) {
    read.tick(5_000);
    if (i % 2) read.book.beat('mini', '1-1-1');
    read.book.job('1-1-1');
  }
  assert.equal(read.book.job('1-1-1').state, 'run');
});

test('the reader rule with stallMs 10000: a 40 s gap with no calls does not count', async () => {
  const { book, tick } = await running({ stallMs: 10_000 });
  tick(40_000);
  assert.equal(book.beat('mini', '1-1-1'), 'ok');
  tick(10_000);
  book.beat('mini', '1-1-1');
  tick(10_000);
  assert.equal(book.beat('mini', '1-1-1'), 'ok', 'real time since the last read is 60 s, the stall is not counted');
  assert.equal(book.job('1-1-1').state, 'run');
});

// --- a new poll ends the old one first ---

test('wait() ends the old poll before a job at its receipt timeout is handed again: the new poll gets it', async () => {
  const { book, tick } = await handed();
  const old = book.wait('mini');
  tick(RECEIPT_MS);
  const fresh = book.wait('mini');
  assert.equal(await old.promise, null);
  assert.equal((await fresh.promise).id, '1-1-1');
});

test('seen() ends the old poll before a job at its receipt timeout is handed again', async () => {
  const { book, tick } = await handed();
  const old = book.wait('mini');
  tick(RECEIPT_MS);
  book.seen('mini', { budget: 6, os: 'darwin' });
  assert.equal(await old.promise, null);
  assert.equal(book.job('1-1-1').state, 'waiting');
  assert.equal((await book.wait('mini').promise).id, '1-1-1');
});

test('update(): a new job goes nowhere, the poll gets the update when each held job runs, and the next poll ends it', async () => {
  const { book } = fake();
  const w = { budget: 6, os: 'darwin', caps: ['update'], version: 'a'.repeat(40) };
  book.seen('mini', w);
  let poll = book.wait('mini');
  book.offer(spec('1-1-1'));
  assert.equal(book.update('mini'), true);
  assert.equal(await settled(poll.promise), 'pending', 'the reserved job goes first');
  assert.equal(book.workers()[0].updating, true);
  book.confirm('1-1-1');
  assert.equal((await poll.promise).id, '1-1-1');
  book.seen('mini', w);
  poll = book.wait('mini');
  assert.equal(book.workers()[0].updating, true, 'a poll before the update message does not end the update');
  assert.equal(await settled(poll.promise), 'pending', 'the handed job has no receipt yet');
  assert.deepEqual(book.offer(spec('1-2-1')), { state: 'queued' }, 'no new job for a worker that updates');
  book.beat('mini', '1-1-1');
  book.expire();
  assert.deepEqual(await poll.promise, { update: true });
  assert.equal(book.done('mini', '1-1-1', { code: 0, output: '' }), 'ok', 'the running job ends normally');
  book.seen('mini', { ...w, version: 'b'.repeat(40) });
  book.wait('mini');
  const now = book.workers()[0];
  assert.deepEqual([now.updating, now.version, now.updateError], [false, 'b'.repeat(40), null]);
  assert.equal(book.job('1-2-1').state, 'reserved', 'it takes work again');
});

test('update(): false for an unknown worker and for one with older code; a failed update keeps its step', async () => {
  const { book } = fake();
  book.seen('pc', { budget: 6, os: 'linux', caps: ['patch'] });
  assert.equal(book.update('pc'), false);
  assert.equal(book.update('nobody'), false);
  book.seen('mini', { budget: 6, os: 'darwin', caps: ['update'] });
  const poll = book.wait('mini');
  book.update('mini');
  assert.deepEqual(await poll.promise, { update: true }, 'an idle worker gets it at once');
  book.seen('mini', { budget: 6, os: 'darwin', caps: ['update'], updateError: 'merge' });
  const m = book.workers().find((x) => x.name === 'mini');
  assert.deepEqual([m.updating, m.updateError], [false, 'merge']);
});
