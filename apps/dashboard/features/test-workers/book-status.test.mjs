// The job status of the beat in the book: the check, the keep, the order, the age and liveJobs() (#344).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkStatus, makeBook, STATUS_MAX_MS, STATUS_PHASES } from './book.mjs';
import { PHASES } from '../../../test-worker/job-status.mjs';

/** Makes a book with a fake clock; `tick(ms)` moves the clock. */
function fake() {
  let t = 1_000_000;
  const book = makeBook({ now: () => t });
  return { book, tick: (ms) => { t += ms; } };
}

const spec = (id) => ({ id, origin: 'https://github.com/example/claude-config.git', sha: 'a'.repeat(40),
  suite: 'full', part: 1, parts: 3, args: [], need: 2, project: 'demo-web' });

/** A good status as the worker sends it (the example of the plan). */
const good = (over = {}) => ({
  seq: 13, phase: 'test', elapsedMs: 125000, cpu: 412, rssKb: 1887436, procs: 14, pass: 233, fail: 1, skip: 0,
  files: ['apps/dashboard/test/x.test.mjs'], fileCount: 1, silentMs: 4000, warn: false, ...over,
});

/** Gives a book whose worker `mini` holds the handed job `4242-7-1` (no beat yet). */
async function handed() {
  const f = fake();
  f.book.seen('mini', { budget: 6, os: 'darwin' });
  const poll = f.book.wait('mini');
  f.book.offer(spec('4242-7-1'));
  f.book.confirm('4242-7-1');
  await poll.promise;
  return f;
}

const statusNow = (book) => book.liveJobs()[0].status;

test('STATUS_PHASES of the book equals PHASES of the worker; STATUS_MAX_MS is 30 s', () => {
  assert.deepEqual([...STATUS_PHASES], [...PHASES]);
  assert.equal(STATUS_MAX_MS, 30000);
});

test('the receipt beat keeps a good status; liveJobs() gives it with ageMs and no at; the age goes up', async () => {
  const { book, tick } = await handed();
  assert.equal(statusNow(book), null, 'no status before the first beat');
  assert.equal(book.beat('mini', '4242-7-1', good()), 'ok');
  assert.deepEqual(statusNow(book), { ...good(), ageMs: 0 });
  assert.equal('at' in statusNow(book), false);
  tick(5000);
  assert.equal(statusNow(book).ageMs, 5000);
});

test('no status key keeps the old status; status null clears it', async () => {
  const { book, tick } = await handed();
  book.beat('mini', '4242-7-1', good());
  tick(1000);
  assert.equal(book.beat('mini', '4242-7-1'), 'ok');
  assert.equal(statusNow(book).seq, 13, 'an older worker (no status key) keeps it');
  assert.equal(statusNow(book).ageMs, 1000);
  assert.equal(book.beat('mini', '4242-7-1', null), 'ok');
  assert.equal(statusNow(book), null);
});

test('a status with a lower or equal seq is not kept; after a clear a late seq is not kept, a higher one is', async () => {
  const { book } = await handed();
  book.beat('mini', '4242-7-1', good({ seq: 5, pass: 50 }));
  book.beat('mini', '4242-7-1', good({ seq: 4, pass: 40 }));
  assert.equal(statusNow(book).pass, 50, 'a late beat does not replace a newer status');
  book.beat('mini', '4242-7-1', good({ seq: 5, pass: 55 }));
  assert.equal(statusNow(book).pass, 50, 'the same seq is not kept again');
  book.beat('mini', '4242-7-1', null);
  book.beat('mini', '4242-7-1', good({ seq: 4, pass: 40 }));
  assert.equal(statusNow(book), null, 'a clear does not lower the seen seq');
  book.beat('mini', '4242-7-1', good({ seq: 6, pass: 60 }));
  assert.equal(statusNow(book).pass, 60);
});

test('a bad status: a wrong phase, not an object or a bad seq is dropped; the beat still counts', async () => {
  const { book } = await handed();
  book.beat('mini', '4242-7-1', good({ seq: 1 }));
  assert.equal(book.beat('mini', '4242-7-1', good({ seq: 2, phase: 'rm -rf' })), 'ok');
  assert.equal(statusNow(book), null);
  assert.equal(book.liveJobs()[0].state, 'run');
  for (const bad of ['x', 7, [good()], good({ seq: -1 }), good({ seq: 1.5 }), good({ seq: 2e9 }), good({ seq: '3' })]) {
    assert.equal(checkStatus(bad, 0), null, JSON.stringify(bad));
  }
});

test('checkStatus(): a number out of range or not whole is null; warn that is not a boolean is false; files are checked', () => {
  const c = checkStatus(good({
    cpu: 1.5, rssKb: -1, procs: 100001, pass: '3', fail: undefined, skip: 1e7, elapsedMs: 7 * 24 * 3600 * 1000 + 1,
    silentMs: Infinity, fileCount: 100000, warn: 'yes',
    files: ['a\nb.test.mjs', 'evil\u202esjm.tset.test.mjs', 'a\u2066b.test.mjs', '', 'x'.repeat(201), 7, '1.test.mjs', '2.test.mjs', '3.test.mjs', '4.test.mjs', '5.test.mjs', '6.test.mjs', '7.test.mjs'],
  }), 42);
  assert.equal(c.cpu, null);
  assert.equal(c.rssKb, null);
  assert.equal(c.procs, null);
  assert.equal(c.pass, null);
  assert.equal(c.fail, null, 'a missing field is null');
  assert.equal(c.skip, 1e7);
  assert.equal(c.elapsedMs, null);
  assert.equal(c.silentMs, null);
  assert.equal(c.fileCount, 100000);
  assert.equal(c.warn, false);
  assert.deepEqual(c.files, ['1.test.mjs', '2.test.mjs', '3.test.mjs', '4.test.mjs', '5.test.mjs'], 'bad names dropped, at most 5');
  assert.equal(c.at, 42);
  assert.equal(checkStatus(good({ warn: true }), 0).warn, true);
  assert.deepEqual(checkStatus(good({ files: 'x' }), 0).files, []);
});

test('a status older than 30 s is not shown while the job still runs', async () => {
  const { book, tick } = await handed();
  book.beat('mini', '4242-7-1', good());
  tick(25_000);
  book.beat('mini', '4242-7-1');
  assert.equal(statusNow(book).ageMs, 25_000);
  tick(6_000);
  assert.equal(book.liveJobs()[0].state, 'run', 'the beat at 25 s keeps the job');
  assert.equal(statusNow(book), null, 'the status is 31 s old');
});

test('a beat of a foreign worker gives gone and keeps no status; a done job is not in liveJobs()', async () => {
  const { book } = await handed();
  book.beat('mini', '4242-7-1');
  assert.equal(book.beat('other', '4242-7-1', good()), 'gone');
  assert.equal(statusNow(book), null);
  book.beat('mini', '4242-7-1', good());
  assert.equal(book.done('mini', '4242-7-1', { code: 0, output: '' }), 'ok');
  assert.equal(book.beat('mini', '4242-7-1', good({ seq: 99 })), 'ok');
  assert.deepEqual(book.liveJobs(), []);
});

test('testRuns(): the time from the first test beat to the end; a job with no test beat is not in it', async () => {
  const { book, tick } = await handed();
  book.beat('mini', '4242-7-1', good({ seq: 1, phase: 'install' }));
  assert.deepEqual(book.testRuns(), []);
  tick(5000);
  book.beat('mini', '4242-7-1', good({ seq: 2 }));
  tick(8000);
  book.beat('mini', '4242-7-1', good({ seq: 3 }));
  const run = { id: '4242-7-1', worker: 'mini', project: 'demo-web', suite: 'full', part: 1, parts: 3, args: [], ms: 8000, code: null, output: null };
  assert.deepEqual(book.testRuns(), [run]);
  book.done('mini', '4242-7-1', { code: 1, output: 'x', root: '', cut: 0 });
  tick(9000);
  assert.deepEqual(book.testRuns(), [{ ...run, code: 1, output: 'x' }]);
});
