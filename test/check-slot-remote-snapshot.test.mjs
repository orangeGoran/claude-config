// Tests of a snapshot reservation in the template check-slot.mjs and check-slot-remote.mjs: the worker gets the files of
// the run folder from the coordinator, so the wrapper sends no patch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { offerPart } from '../skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs';
import { coordinator, dirty, launch, remoteFile, repo, spillRun, WROOT } from './check-slot-remote-helpers.mjs';

const RESERVED = { state: 'reserved', worker: 'mini', snapshot: true };
const done = (code) => [200, { state: 'done', worker: 'mini', code, output: `${WROOT}/x1.test.mjs ok\n`, root: WROOT }];

test('a tree with changes and a snapshot reservation: the offer has the root, no patch upload, a confirm, the (snapshot) message and the remote code', async () => {
  const { r, c, w, code } = await spillRun(dirty, { offer: () => [200, RESERVED], job: () => done(3) }, { freeAfter: 20000 });
  try {
    assert.equal(code, 3);
    assert.equal(c.calls.offer.length, 1);
    assert.equal(c.calls.offer[0].root, r.root);
    assert.equal(c.calls.offer[0].patch, true);
    assert.equal(c.calls.patch.length, 0, 'no upload');
    assert.deepEqual(c.calls.confirm.map((x) => x.id), [c.calls.offer[0].id]);
    assert.match(w.err, /\[check-slot\] part 1\/1 sent to worker mini \(snapshot\)/);
    assert.deepEqual(r.starts(), []);
  } finally { rmSync(r.dir, { recursive: true, force: true }); }
});

test('the same tree and a reservation with no snapshot key → the patch upload', async () => {
  const { r, c, w, code } = await spillRun(dirty, {}, { freeAfter: 20000 });
  try {
    assert.equal(code, 0);
    assert.equal(c.calls.offer[0].root, r.root);
    assert.equal(c.calls.patch.length, 1);
    assert.match(w.err, /sent to worker mini \(with changes\)/);
  } finally { rmSync(r.dir, { recursive: true, force: true }); }
});

test('a queued part whose read gives a snapshot reservation → no upload, a confirm', async () => {
  const job = (b, n) => (n === 1 ? [200, { state: 'queued' }] : n === 2 ? [200, RESERVED] : done(0));
  const { r, c, w, code } = await spillRun(dirty, { offer: () => 202, job }, { freeAfter: 30000 });
  try {
    assert.equal(code, 0);
    assert.equal(c.calls.offer.length, 1);
    assert.equal(c.calls.patch.length, 0);
    assert.equal(c.calls.confirm.length, 1);
    assert.match(w.err, /sent to worker mini \(snapshot\)/);
    assert.deepEqual(r.starts(), []);
  } finally { rmSync(r.dir, { recursive: true, force: true }); }
});

test('a worker that refuses with "snapshot changed" → the refused message and a local run', async () => {
  // the held ticket ends at the refusal, so the part runs here right after it
  const h = (free) => ({ offer: () => [200, RESERVED], job: () => { setTimeout(free, 200); return [200, { state: 'refused', worker: 'mini', reason: 'snapshot changed' }]; } });
  const { r, c, w, code } = await spillRun(dirty, h, { freeAfter: 20000 });
  try {
    assert.equal(code, 0);
    assert.match(w.err, /part 1\/1: worker mini refused \(snapshot changed\); in line again/);
    assert.deepEqual(r.starts(), ['start full']);
    assert.equal(c.calls.offer.length, 1, 'no more offers');
  } finally { rmSync(r.dir, { recursive: true, force: true }); }
});

test('offerPart(): only snapshot true of the answer counts', async () => {
  const answers = [RESERVED, { ...RESERVED, snapshot: 'true' }];
  const c = await coordinator({ offer: (b, n) => [200, answers[n - 1]] });
  try {
    assert.deepEqual(await offerPart({ url: c.url }, { id: '1-1-1' }), { kind: 'reserved', worker: 'mini', snapshot: true });
    assert.deepEqual(await offerPart({ url: c.url }, { id: '1-1-1' }), { kind: 'reserved', worker: 'mini' });
  } finally { await c.close(); }
});

test('an ahead offer of a tree with changes and a snapshot reservation: the root in the offer, no upload, the (snapshot) message, no ticket run here', async () => {
  const r = repo();
  const c = await coordinator({ offer: () => [200, RESERVED], job: () => done(3) });
  try {
    remoteFile(r, c, { ahead: true });
    dirty(r);
    const w = launch(r, ['full']);
    assert.equal(await w.exit, 3);
    assert.deepEqual(c.calls.offer.map((o) => [o.id, o.ahead, o.patch, o.root]), [[`${w.child.pid}-0-1`, true, true, r.root]]);
    assert.equal(c.calls.patch.length, 0, 'no upload');
    assert.deepEqual(c.calls.confirm.map((x) => x.id), [c.calls.offer[0].id]);
    assert.match(w.err, /\[check-slot\] part 1\/1 sent to worker mini \(snapshot\)/);
    assert.deepEqual(r.starts(), []);
  } finally { await c.close(); rmSync(r.dir, { recursive: true, force: true }); }
});
