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
  // 9 min and 50 s, with a beat each 10 s so the job stays running
  for (let i = 0; i < 59; i++) { tick(10_000); assert.equal(book.beat('busy', '1-1-1'), 'ok'); }
  assert.deepEqual(book.workers().map((w) => w.name), ['busy', 'gone', 'zed']);
  tick(10_000);
  assert.equal(book.beat('busy', '1-1-1'), 'ok');
  assert.deepEqual(book.workers().map((w) => w.name), ['busy', 'zed']);
});

test('an off name that never polled is listed with null os, budget and seenAt', () => {
  const { book } = fake();
  book.setOff(['mini']);
  assert.deepEqual(book.workers(), [{ name: 'mini', os: null, budget: null, held: 0, polling: false, seenAt: null, off: true, jobs: [] }]);
});

test('liveJobs(): pid from the id, the project and since of the offer; no done, lost or dropped job', async () => {
  const { book, tick } = fake();
  book.seen('mini', { budget: 6, os: 'darwin' });
  const poll = book.wait('mini');
  book.offer({ ...spec('4242-7-1'), project: 'acme-web', suite: 'full', part: 1, parts: 3 });
  tick(500);
  book.confirm('4242-7-1');
  await poll.promise;
  assert.deepEqual(book.liveJobs(), [{ id: '4242-7-1', pid: 4242, worker: 'mini', project: 'acme-web', suite: 'full', part: 1, parts: 3, state: 'run', since: 1_000_000 }]);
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
  tick(30_000);
  assert.deepEqual(book.liveJobs(), [], 'a lost job is not listed');
});
