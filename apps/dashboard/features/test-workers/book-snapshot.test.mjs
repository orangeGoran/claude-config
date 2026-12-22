import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HERE_NAME, makeBook } from './book.mjs';

// The snapshot job of the book: a run with changes whose files the worker asks for (no patch upload).

const ROOT = '/runs/acme-web';
const PATCH = { sha256: 'c'.repeat(64), data: Buffer.from('diff') };

/** Makes a book with a fake clock; `tick(ms)` moves the clock. */
function fake() {
  let t = 1_000_000;
  const book = makeBook({ now: () => t });
  return { book, tick: (ms) => { t += ms; } };
}
/** A spec of a run with changes; `snapshot` true by default. */
const spec = (id, more = { snapshot: true }) => ({ id, origin: 'https://github.com/example/acme-web.git', sha: 'a'.repeat(40),
  suite: 'full', part: 1, parts: 1, args: [], need: 2, patch: true, root: ROOT, project: 'acme-web', ...more });
/** Notes the worker with its caps and opens its poll. */
const poll = (book, caps, name = 'mini') => {
  book.seen(name, { budget: 6, os: 'darwin', caps, speed: null });
  return book.wait(name);
};

test('a worker with patch and snapshot caps: a snapshot job with no upload', async () => {
  const { book } = fake();
  const p = poll(book, ['patch', 'snapshot']);
  const held = { state: 'reserved', worker: 'mini', snapshot: true };
  assert.deepEqual(book.offer(spec('1-1-1')), held);
  assert.deepEqual(book.offer(spec('1-1-1')), held, 'the same id again');
  assert.equal(book.patch('1-1-1', PATCH), 'bad');
  assert.equal(book.confirm('1-1-1'), 'given');
  const job = await p.promise;
  assert.equal(job.snapshot, true);
  assert.equal('patch' in job, false);
  assert.equal('root' in job, false, 'the worker gets no path of this computer');
  assert.deepEqual(book.job('1-1-1'), { state: 'handed', worker: 'mini', snapshot: true });
  assert.equal(book.liveJobs()[0].project, 'acme-web');
});

test('a worker with only patch caps: a patch job as before', async () => {
  const { book } = fake();
  const p = poll(book, ['patch']);
  assert.deepEqual(book.offer(spec('1-1-1')), { state: 'reserved', worker: 'mini' });
  assert.equal(book.confirm('1-1-1'), 'conflict');
  assert.equal(book.patch('1-1-1', PATCH), 'ok');
  assert.equal(book.confirm('1-1-1'), 'given');
  const job = await p.promise;
  assert.deepEqual(job.patch, { sha256: PATCH.sha256, bytes: 4 });
  assert.equal('snapshot' in job, false);
  assert.equal(book.snapshotOf('mini', '1-1-1'), 'gone', 'not a snapshot job');
});

test('a worker with only snapshot caps takes a snapshot spec, not a patch spec', () => {
  const { book } = fake();
  poll(book, ['snapshot']);
  assert.equal(book.offer(spec('1-1-1', {})), null);
  assert.deepEqual(book.offer(spec('1-2-1')), { state: 'reserved', worker: 'mini', snapshot: true });
});

/** Makes a book that keeps its `patch` events in `events`. */
function noted() {
  const events = [];
  const book = makeBook({ now: () => 1_000_000, note: (e, f) => { if (e === 'patch') events.push(f); } });
  return { book, events };
}

test('the patch event: a snapshot spec on a worker with only patch caps gives one; with snapshot caps none', () => {
  const old = noted();
  poll(old.book, ['patch']);
  old.book.offer(spec('1-1-1'));
  assert.deepEqual(old.events, [{ id: '1-1-1', worker: 'mini', reason: 'no snapshot caps' }]);
  const good = noted();
  poll(good.book, ['patch', 'snapshot']);
  assert.equal(good.book.offer(spec('1-1-1')).snapshot, true);
  assert.deepEqual(good.events, []);
});

test('the patch event of a queued spec with stay: one at the reservation, none at the offer, at the same id again or at a cancel', async () => {
  const { book, events } = noted();
  poll(book, ['patch', 'snapshot']).drop();
  const stay = { stay: 'other origin' };
  assert.deepEqual(book.offer(spec('1-1-1', stay)), { state: 'queued' });
  book.offer(spec('1-2-1', stay));
  book.cancel('1-2-1');
  assert.deepEqual(events, []);
  const p = poll(book, ['patch', 'snapshot']);
  assert.deepEqual(book.offer(spec('1-1-1', stay)), { state: 'reserved', worker: 'mini' });
  assert.deepEqual(events, [{ id: '1-1-1', worker: 'mini', reason: 'other origin' }]);
  assert.deepEqual(book.offer(spec('1-1-1', stay)), { state: 'reserved', worker: 'mini' });
  assert.equal(events.length, 1, 'the same reserved id gives no second event');
  book.patch('1-1-1', PATCH);
  assert.equal(book.confirm('1-1-1'), 'given');
  assert.equal('stay' in await p.promise, false, 'the worker does not get the reason');
  assert.equal(events.length, 1);
});

test('no patch event for a patch spec with no stay and no snapshot', () => {
  const { book, events } = noted();
  poll(book, ['patch', 'snapshot']);
  assert.deepEqual(book.offer(spec('1-1-1', {})), { state: 'reserved', worker: 'mini' });
  assert.deepEqual(events, []);
});

test('snapshotOf(): a receipt with the root; another worker → gone; an unknown id → unknown; an ended job → gone', () => {
  const { book } = fake();
  poll(book, ['patch', 'snapshot']);
  book.offer(spec('1-1-1'));
  assert.equal(book.snapshotOf('mini', '1-1-1'), 'gone', 'only reserved');
  book.confirm('1-1-1');
  assert.equal(book.snapshotOf('laptop', '1-1-1'), 'gone');
  assert.equal(book.job('1-1-1').state, 'handed');
  assert.deepEqual(book.snapshotOf('mini', '1-1-1'), { root: ROOT, only: false });
  assert.equal(book.job('1-1-1').state, 'run');
  assert.deepEqual(book.snapshotOf('mini', '1-1-1'), { root: ROOT, only: false });
  assert.equal(book.snapshotOf('mini', '9-9-9'), 'unknown');
  book.cancel('1-1-1');
  assert.equal(book.snapshotOf('mini', '1-1-1'), 'gone');
});

test('snapshotOf() keeps a running job alive only through its beat', () => {
  const { book, tick } = fake();
  poll(book, ['snapshot']);
  book.offer(spec('1-1-1'));
  book.confirm('1-1-1');
  book.snapshotOf('mini', '1-1-1');
  tick(20000);
  assert.equal(book.beat('mini', '1-1-1'), 'ok');
  tick(20000);
  assert.deepEqual(book.snapshotOf('mini', '1-1-1'), { root: ROOT, only: false });
  tick(10000);
  assert.equal(book.snapshotOf('mini', '1-1-1'), 'gone');
  assert.equal(book.job('1-1-1').reason, 'no beat');
});

test('the caps changed after the reservation: the job is lost with the reason of its kind', () => {
  const snap = fake().book;
  poll(snap, ['patch', 'snapshot']).drop();
  poll(snap, ['patch', 'snapshot']);
  snap.offer(spec('1-1-1'));
  poll(snap, ['patch']);
  assert.equal(snap.confirm('1-1-1'), null);
  assert.deepEqual(snap.job('1-1-1'), { state: 'lost', worker: 'mini', reason: 'no snapshot caps' });

  const patch = fake().book;
  poll(patch, ['patch']);
  patch.offer(spec('1-1-1'));
  assert.equal(patch.patch('1-1-1', PATCH), 'ok');
  poll(patch, ['snapshot']);
  assert.equal(patch.confirm('1-1-1'), null);
  assert.deepEqual(patch.job('1-1-1'), { state: 'lost', worker: 'mini', reason: 'no patch caps' });
});

const ONLY = { snapshot: true, snapshotOnly: true };

test('a snapshot-only spec: null with only a patch worker; queued behind a busy snapshot worker, and only that one takes it', async () => {
  const { book } = fake();
  poll(book, ['patch'], 'pc');
  assert.equal(book.offer(spec('1-1-1', ONLY)), null);
  assert.equal(book.job('1-1-1'), null, 'nothing is stored');
  poll(book, ['patch', 'snapshot']).drop();
  assert.deepEqual(book.offer(spec('1-1-1', ONLY)), { state: 'queued' });
  poll(book, ['patch'], 'pc');
  assert.deepEqual(book.job('1-1-1'), { state: 'queued' }, 'the free patch worker does not take it');
  const p = poll(book, ['patch', 'snapshot']);
  assert.deepEqual(book.job('1-1-1'), { state: 'reserved', worker: 'mini', snapshot: true });
  assert.equal(book.confirm('1-1-1'), 'given');
  const job = await p.promise;
  assert.equal(job.snapshot, true);
  assert.equal('snapshotOnly' in job, false);
  assert.deepEqual(book.snapshotOf('mini', '1-1-1'), { root: ROOT, only: true });
});

test('a spec with snapshotOnly and no snapshot: true fits no worker', () => {
  for (const more of [{ snapshotOnly: true }, { snapshotOnly: true, snapshot: false }]) {
    const { book } = fake();
    poll(book, ['patch', 'snapshot']);
    assert.equal(book.offer(spec('1-1-1', more)), null);
    assert.equal(book.job('1-1-1'), null);
    assert.deepEqual(book.liveJobs(), []);
  }
});

test('a reserved snapshot-only job whose worker polls again with no snapshot caps is lost, never a patch job', () => {
  const { book } = fake();
  poll(book, ['patch', 'snapshot']);
  assert.equal(book.offer(spec('1-1-1', ONLY)).snapshot, true);
  poll(book, ['patch']);
  assert.equal(book.patch('1-1-1', PATCH), 'bad');
  assert.equal(book.confirm('1-1-1'), null);
  assert.deepEqual(book.job('1-1-1'), { state: 'lost', worker: 'mini', reason: 'no snapshot caps' });
});

test('a queued snapshot spec that a later poll reserves: job() has snapshot true', () => {
  const { book } = fake();
  poll(book, ['patch', 'snapshot']).drop();
  assert.deepEqual(book.offer(spec('1-1-1')), { state: 'queued' });
  assert.deepEqual(book.job('1-1-1'), { state: 'queued' });
  poll(book, ['patch', 'snapshot']);
  assert.deepEqual(book.job('1-1-1'), { state: 'reserved', worker: 'mini', snapshot: true });
  assert.equal(book.confirm('1-1-1'), 'given');
});

test('a reserved snapshot job is dropped after 10 s with no confirm; a patch job waits 30 s', () => {
  const { book, tick } = fake();
  poll(book, ['patch', 'snapshot']);
  book.offer(spec('1-1-1'));
  book.offer(spec('1-2-1', {}));
  tick(9999);
  assert.equal(book.job('1-1-1').state, 'reserved');
  tick(1);
  assert.equal(book.job('1-1-1').reason, 'dropped');
  assert.equal(book.job('1-2-1').state, 'reserved');
});

test('an ahead offer with changes: a snapshot job for a worker with snapshot caps, a patch job for one with only patch caps', () => {
  for (const [caps, more] of [[['patch', 'snapshot'], { snapshot: true }], [['patch'], {}]]) {
    const { book } = fake();
    book.setRank(new Map([['mini', 1], [HERE_NAME, 2]]));
    poll(book, caps);
    const held = { state: 'reserved', worker: 'mini', ...more };
    assert.deepEqual(book.offer(spec('1-0-1', { snapshot: true, ahead: true })), held);
    assert.deepEqual(book.offer(spec('1-0-1', { snapshot: true, ahead: true })), held, 'the same id again');
    assert.equal(book.patch('1-0-1', PATCH), more.snapshot ? 'bad' : 'ok');
    assert.equal(book.confirm('1-0-1'), 'given');
  }
});
