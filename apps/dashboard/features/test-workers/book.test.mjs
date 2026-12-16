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
  f.book.offer({ ...spec('1-1-1'), os: 'any' });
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
  assert.equal(book.job('1-1-1').state, 'lost');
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
  assert.equal(book.job('1-1-1').state, 'lost');
  assert.equal(book.job('1-2-1').state, 'run');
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
  assert.equal(book.job('1-1-1').state, 'lost');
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

test('with patchStoreMax 100, a second patch of 60 bytes gives full', () => {
  const { book } = patchBook({ patchStoreMax: 100 });
  book.offer(patchSpec('1-1-1', 1));
  book.offer(patchSpec('1-2-1', 1));
  assert.equal(book.patch('1-1-1', { sha256: SHA_A, data: Buffer.alloc(60) }), 'ok');
  assert.equal(book.patch('1-2-1', { sha256: SHA_A, data: Buffer.alloc(60) }), 'full');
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
    if (how === 'done') book.done('mini', '1-1-1', { code: 0, output: '' });
    else if (how === 'lost') tick(30_000);
    else book.cancel('1-1-1');
    assert.equal(book.patchBytes('mini', '1-1-1'), 'gone');
    book.wait('mini');
    book.offer(patchSpec('1-2-1', 1));
    assert.equal(book.patch('1-2-1', { sha256: SHA_A, data: Buffer.alloc(60) }), 'ok');
  });
}
