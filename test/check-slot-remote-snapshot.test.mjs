// Tests of a snapshot reservation in the template check-slot.mjs and check-slot-remote.mjs: the worker gets the files of
// the run folder from the coordinator, so the wrapper sends no patch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { rmSync, writeFileSync } from 'node:fs';
import { offerPart } from '../skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs';
import { coordinator, dirty, hold, launch, MARK, remoteFile, repo, spillRun, withSubmodule, WROOT } from './check-slot-remote-helpers.mjs';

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

test('offerPart(): patch "snapshot" goes as it is, another value than true does not; a 200 none gives its reason only when it is a string', async () => {
  const answers = [{ state: 'none', reason: 'no snapshot worker' }, { state: 'none', reason: 7 }, { state: 'none' }];
  const c = await coordinator({ offer: (b, n) => [200, answers[n - 1]] });
  try {
    const remote = { url: c.url };
    assert.deepEqual(await offerPart(remote, { id: '1-1-1', patch: 'snapshot' }), { kind: 'none', reason: 'no snapshot worker' });
    assert.deepEqual(await offerPart(remote, { id: '1-1-1', patch: 'other' }), { kind: 'none' });
    assert.deepEqual(await offerPart(remote, { id: '1-1-1', patch: true }), { kind: 'none' });
    assert.deepEqual(c.calls.offer.map((o) => o.patch), ['snapshot', undefined, true]);
  } finally { await c.close(); }
});

/** Edits the tracked file of the submodule `contracts`. */
const editSub = (r) => writeFileSync(path.join(r.root, 'contracts', 'api.yaml'), 'version: 2\n');
/** A repo with an edited submodule. */
const subEdited = (r) => { withSubmodule(r); editSub(r); };
/** A repo with a clean submodule and changes outside it: a normal patch run. */
const subClean = (r) => { withSubmodule(r); dirty(r); };
const PLAIN = { state: 'reserved', worker: 'mini' };
const none = (reason) => [200, { state: 'none', reason }];

/**
 * Runs the full suite in a repo that `setup` changed. `h(free, r)` gives the handlers of the fake; `free` ends the
 * held ticket (with `held` false the line is free from the start). `ahead`: remote.json has ahead: true.
 * The 40 s timer only ends a run that a defect holds. The caller removes r.dir.
 */
async function subRun(h, { setup = subEdited, ahead = false, held = true } = {}) {
  const r = repo();
  const free = held ? hold(r) : () => {};
  const c = await coordinator(h(free, r));
  const timer = setTimeout(free, 40000);
  try {
    remoteFile(r, c, ahead ? { ahead: true } : {});
    setup(r);
    const w = launch(r, ['full']);
    const code = await w.exit;
    return { r, c, w, code, offers: c.calls.offer, cancels: c.calls.cancel.map((x) => x.id), confirms: c.calls.confirm.map((x) => x.id) };
  } finally { clearTimeout(timer); free(); await c.close(); }
}
const removeRun = (x) => rmSync(x.r.dir, { recursive: true, force: true });
/** How often the run printed the reason line of a run with submodule edits. */
const said = (x, reason) => x.w.err.split('\n')
  .filter((l) => l === `[check-slot] not offered to test workers (changes in a submodule, ${reason}); waits in the line here`).length;
/** The run went to the worker as a snapshot, and nothing ran here. */
const onWorker = (x, id, name) => {
  assert.equal(x.code, 3, name);
  assert.deepEqual(x.confirms, [id], name);
  assert.match(x.w.err, /\[check-slot\] part 1\/1 sent to worker mini \(snapshot\)/, name);
  assert.deepEqual(x.r.starts(), [], name);
};
/** The run went to no worker and ran here once. */
const ranHere = (x, name) => {
  assert.equal(x.code, 0, name);
  assert.equal(x.c.calls.patch.length, 0, name);
  assert.deepEqual(x.confirms, [], name);
  assert.deepEqual(x.r.starts(), ['start full'], name);
};

test('submodule edits and a snapshot reservation, from an offer, an ahead offer and a queued part → patch: "snapshot", no upload, the worker run', async () => {
  const queued = (b, n) => (n === 1 ? [200, { state: 'queued' }] : n === 2 ? [200, RESERVED] : done(3));
  const cases = {
    offer: [() => ({ offer: () => [200, RESERVED], job: () => done(3) }), {}],
    ahead: [() => ({ offer: () => [200, RESERVED], job: () => done(3) }), { ahead: true }],
    queued: [() => ({ offer: () => 202, job: queued }), {}],
  };
  for (const [name, [h, opts]] of Object.entries(cases)) {
    const x = await subRun(h, opts);
    try {
      assert.deepEqual(x.offers.map((o) => [o.patch, o.root, o.ahead]), [['snapshot', x.r.root, opts.ahead]], name);
      onWorker(x, x.offers[0].id, name);
      assert.equal(x.c.calls.patch.length, 0, name);
      assert.doesNotMatch(x.w.err, /not offered/, name);
    } finally { removeRun(x); }
  }
});

test('submodule edits: "root check not ready" twice, then a reservation → the reason once, then the worker run', async () => {
  const x = await subRun(() => ({ offer: (b, n) => (n < 3 ? none('root check not ready') : [200, RESERVED]), job: () => done(3) }));
  try {
    assert.equal(x.offers.length, 3);
    assert.equal(said(x, 'root check not ready'), 1);
    onWorker(x, x.offers[2].id);
  } finally { removeRun(x); }
});

test('submodule edits: "none" several times → its reason once, a local run, no upload; a reason that is not a plain text → unknown', async () => {
  for (const [reason, shown] of [['snapshot switch off', 'snapshot switch off'], ['no snapshot worker', 'no snapshot worker'], ['/srv/x', 'unknown']]) {
    const x = await subRun((free) => ({ offer: (b, n) => { if (n === 3) free(); return none(reason); } }));
    try {
      assert.ok(x.offers.length >= 3, reason);
      assert.ok(x.offers.every((o) => o.patch === 'snapshot'), reason);
      assert.equal(said(x, shown), 1, reason);
      ranHere(x, reason);
    } finally { removeRun(x); }
  }
});

test('submodule edits: a 400 of an older dashboard → one offer, "no snapshot support", a local run', async () => {
  // the ticket ends later than two offer gaps, so a second offer would show
  const x = await subRun((free) => ({ offer: () => { setTimeout(free, 1200); return 400; } }));
  try {
    assert.equal(x.offers.length, 1);
    assert.equal(said(x, 'no snapshot support'), 1);
    ranHere(x);
  } finally { removeRun(x); }
});

test('submodule edits: a reservation with no snapshot, from an offer, an ahead offer and a job read → a cancel, no upload, no confirm, a local run', async () => {
  const cancel = (free) => () => { setTimeout(free, 1200); return 200; };
  const cases = {
    offer: [(free) => ({ offer: () => [200, PLAIN], cancel: cancel(free) }), {}],
    ahead: [(free) => ({ offer: () => [200, PLAIN], cancel: cancel(free) }), { ahead: true }],
    queued: [(free) => ({ offer: () => 202, job: (b, n) => [200, n === 1 ? { state: 'queued' } : PLAIN], cancel: cancel(free) }), {}],
  };
  for (const [name, [h, opts]] of Object.entries(cases)) {
    const x = await subRun(h, opts);
    try {
      assert.equal(x.offers.length, 1, name);
      assert.deepEqual(x.cancels, [x.offers[0].id], name);
      assert.equal(said(x, 'no snapshot support'), 1, name);
      ranHere(x, name);
    } finally { removeRun(x); }
  }
});

test('submodule edits: an ahead offer with a free line that gets "none" or 400 → one local run at once and the reason', async () => {
  for (const [answer, reason] of [[none('no snapshot worker free'), 'no snapshot worker free'], [400, 'no snapshot support']]) {
    const x = await subRun(() => ({ offer: () => answer }), { ahead: true, held: false });
    try {
      assert.deepEqual(x.offers.map((o) => [o.ahead, o.patch]), [[true, 'snapshot']], reason);
      assert.equal(said(x, reason), 1, reason);
      ranHere(x, reason);
    } finally { removeRun(x); }
  }
});

test('submodule edits: an ahead offer that gets "none" → the part joins the line and is offered from there as a snapshot', async () => {
  const x = await subRun(() => ({ offer: (b, n) => (n === 1 ? none('no snapshot worker free') : [200, RESERVED]), job: () => done(3) }), { ahead: true });
  try {
    assert.deepEqual(x.offers.map((o) => [o.ahead, o.patch]), [[true, 'snapshot'], [undefined, 'snapshot']]);
    onWorker(x, x.offers[1].id);
  } finally { removeRun(x); }
});

test('submodule edits: no answer and a 500 → "no answer" once, a second offer after the gap, then the worker run', async () => {
  for (const bad of ['drop', 500]) {
    const x = await subRun(() => ({ offer: (b, n) => (n === 1 ? bad : [200, RESERVED]), job: () => done(3) }));
    try {
      assert.equal(x.offers.length, 2, String(bad));
      assert.ok(x.offers[1].at - x.offers[0].at >= 290, `the offer gap after ${bad}`);
      assert.equal(said(x, 'no answer'), 1, String(bad));
      onWorker(x, x.offers[1].id, String(bad));
    } finally { removeRun(x); }
  }
});

test('a submodule edit during the patch upload of a normal run, also of an ahead offer → a cancel, no confirm of it, then a snapshot offer', async () => {
  for (const ahead of [false, true]) {
    const h = (free, r) => ({
      offer: (b) => [200, b.patch === 'snapshot' ? RESERVED : PLAIN], patch: () => { editSub(r); return [200, { ok: true }]; }, job: () => done(3),
    });
    const x = await subRun(h, { setup: subClean, ahead });
    const name = ahead ? 'ahead' : 'line';
    try {
      assert.deepEqual(x.offers.map((o) => o.patch), [true, 'snapshot'], name);
      assert.equal(x.c.calls.patch.length, 1, name);
      assert.deepEqual(x.cancels, [x.offers[0].id], name);
      onWorker(x, x.offers[1].id, name);
    } finally { removeRun(x); }
  }
});

test('a submodule edit while a normal patch offer is queued or an ahead offer is open → the reservation is cancelled, then a snapshot offer', async () => {
  const cases = {
    queued: [(free, r) => {
      let first = null;
      return {
        offer: (b, n) => { if (n > 1) return [200, RESERVED]; first = b.id; return 202; },
        job: (b, n) => { if (b.id !== first) return done(3); if (n === 1) return [200, { state: 'queued' }]; editSub(r); return [200, PLAIN]; },
      };
    }, {}],
    ahead: [(free, r) => ({ offer: (b, n) => { if (n > 1) return [200, RESERVED]; editSub(r); return [200, PLAIN]; }, job: () => done(3) }), { ahead: true }],
  };
  for (const [name, [h, opts]] of Object.entries(cases)) {
    const x = await subRun(h, { setup: subClean, ...opts });
    try {
      assert.deepEqual(x.offers.map((o) => [o.patch, o.ahead]), [[true, opts.ahead], ['snapshot', undefined]], name);
      if (name === 'queued') assert.equal(x.offers[1].id, x.offers[0].id.replace(/-1$/, '-2'), 'the next try id');
      assert.deepEqual(x.cancels, [x.offers[0].id], name);
      assert.equal(x.c.calls.patch.length, 0, name);
      assert.equal(said(x, 'run folder changed'), 1, name);
      onWorker(x, x.offers[1].id, name);
    } finally { removeRun(x); }
  }
});

test('a file gets the Mac-only mark after the offer of a tree with changes (queued, ahead, during the upload) → a cancel, no confirm of it, then an offer for macOS', async () => {
  const mark = (r) => writeFileSync(path.join(r.root, 'contracts', 'mac.test.mjs'), MARK);
  const markRoot = (r) => writeFileSync(path.join(r.root, 'mac.test.mjs'), MARK);
  const upload = (free, r) => ({ offer: (b, n) => [200, n === 1 ? PLAIN : RESERVED], patch: () => { markRoot(r); return [200, { ok: true }]; }, job: () => done(3) });
  const cases = {
    queued: [(free, r) => {
      let first = null;
      return {
        offer: (b, n) => { if (n > 1) return [200, RESERVED]; first = b.id; return 202; },
        job: (b, n) => { if (b.id !== first) return done(3); if (n === 1) return [200, { state: 'queued' }]; mark(r); return [200, RESERVED]; },
      };
    }, {}],
    ahead: [(free, r) => ({ offer: (b, n) => { if (n === 1) mark(r); return [200, RESERVED]; }, job: () => done(3) }), { ahead: true }],
    upload: [upload, { setup: subClean }],
    'ahead upload': [upload, { setup: subClean, ahead: true }],
  };
  for (const [name, [h, opts]] of Object.entries(cases)) {
    const x = await subRun(h, opts);
    try {
      assert.deepEqual(x.offers.map((o) => [o.os, o.ahead]), [['any', opts.ahead], ['darwin', undefined]], name);
      if (!opts.ahead) assert.equal(x.offers[1].id, x.offers[0].id.replace(/-1$/, '-2'), `${name}: the next try id`);
      assert.deepEqual(x.cancels, [x.offers[0].id], name);
      onWorker(x, x.offers[1].id, name);
    } finally { removeRun(x); }
  }
});

test('a normal patch offer gets no answer, then a submodule changes → a cancel of that id, then a snapshot offer with the next try id', async () => {
  const x = await subRun((free, r) => ({ offer: (b, n) => { if (n > 1) return [200, RESERVED]; editSub(r); return 'drop'; }, job: () => done(3) }), { setup: subClean });
  try {
    assert.deepEqual(x.offers.map((o) => o.patch), [true, 'snapshot']);
    assert.equal(x.offers[1].id, x.offers[0].id.replace(/-1$/, '-2'));
    assert.deepEqual(x.cancels, [x.offers[0].id]);
    assert.ok(x.c.calls.cancel[0].at <= x.offers[1].at, 'the cancel comes before the next offer');
    onWorker(x, x.offers[1].id);
  } finally { removeRun(x); }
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
