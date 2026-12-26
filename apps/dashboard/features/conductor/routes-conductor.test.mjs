import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { contextProblems, routeProblems } from '../../core/router.mjs';

const dirs = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });
const temp = () => { const dir = mkdtempSync(path.join(os.tmpdir(), 'route-unit-')); dirs.push(dir); return dir; };
const loadJson = (f, fallback) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return fallback; } };
import { conductorRoutes, CONDUCTOR_NEEDS } from './routes.mjs';
import { ledgerRoutes, LEDGER_NEEDS } from '../checklist/routes.mjs';
import { OFF_KEEP_MS } from './conductor.mjs';
const fakeCtx = (projects = []) => {
  const dir = temp();
  const lc = Object.fromEntries(LEDGER_NEEDS.map((k) => [k, () => {}]));
  Object.assign(lc, { CENTRAL: dir, loadJson, allProjects: () => projects });
  const ledger = ledgerRoutes(lc);
  const ctx = Object.fromEntries(CONDUCTOR_NEEDS.map((k) => [k, () => { throw new Error('unexpected ' + k); }]));
  return Object.assign(ctx, { dir, ledger, ledgerNow: () => ledger, sprintsNow: () => ({}), chats: new Map(), loadJson, allProjects: () => projects, safeName: (s) => /^[a-z0-9-]+$/.test(s), holdsLock: () => true, ownsWatcher: () => true, fence: () => {}, loadChat: () => ({}), saveChat: () => {} });
};

const SRC = readFileSync(new URL('./routes.mjs', import.meta.url), 'utf8');
test('CONDUCTOR_NEEDS covers every context read and reports a missing key', () => {
  const ctx = fakeCtx();
  assert.deepEqual(contextProblems(ctx, CONDUCTOR_NEEDS, 'conductor'), []);
  for (const key of CONDUCTOR_NEEDS) {
    const copy = { ...ctx }; delete copy[key];
    assert.deepEqual(contextProblems(copy, CONDUCTOR_NEEDS, 'conductor'), ['conductor needs ' + key]);
  }
  const destructured = SRC.match(/const \{([^}]+)\} = ctx;/)[1].split(',').map((s) => s.trim());
  const direct = [...SRC.matchAll(/\bctx\.(\w+)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set([...destructured, ...direct])].filter((k) => !CONDUCTOR_NEEDS.includes(k)), []);
});
test('route rows have the expected methods and paths', () => {
  const { routes } = conductorRoutes(fakeCtx());
  assert.deepEqual(routes.map((r) => r.method + ' ' + r.path), ['GET /api/lead', 'POST /api/conductor', 'POST /api/lead/send', 'POST /api/conductor/launch', 'POST /api/conductor/ask', 'GET /api/conductor/shadow', 'POST /api/conductor/shadow/pick']);
  assert.deepEqual(routeProblems(routes), []);
});

test('pending events keep the newest 100 and carry a timestamp', () => {
  const c = conductorRoutes(fakeCtx());
  const pending = Array.from({ length: 100 }, (_, n) => ({ n }));
  const result = c.leadPendingAdd({ pending }, { n: 100 });
  assert.equal(result.length, 100); assert.equal(result[0].n, 1);
  assert.equal(result[99].n, 100); assert.ok(Number.isFinite(Date.parse(result[99].at)));
  assert.equal(pending.length, 100);
});
test('go records round trip and invalid records are ignored', () => {
  const ctx = fakeCtx(), c = conductorRoutes(ctx), proj = { root: ctx.dir, stateDir: ctx.dir, name: 'demo' };
  c.saveGo(proj, 'plan-one', { blob: 'abc' });
  assert.deepEqual(c.loadGo(proj), { 'plan-one': { blob: 'abc' } });
  c.saveGo(proj, 'bad', { blob: 3 });
  assert.deepEqual(c.loadGo(proj), { 'plan-one': { blob: 'abc' } });
  c.dropGo(proj, 'plan-one'); assert.deepEqual(c.loadGo(proj), {});
  assert.equal(c.askFile('sample'), path.join(ctx.ledger.LEDGER_DIR, 'sample', 'owner-ask.json'));
});
test('ack clears a successful batch and returns a failed batch to the queue', () => {
  const ctx = fakeCtx(), c = conductorRoutes(ctx), group = 'sample';
  ctx.ledger.saveConductor(group, { on: true, gen: 1 });
  const io = ctx.ledger.CONDUCTOR_IO, q = ctx.ledger.conductorQueueFile(group), s = ctx.ledger.conductorSendingFile(group);
  const ch = { key: 'sample/conductor', proj: { group }, carrying: { kind: 'batch', gen: 1 } };
  ctx.chats.set(ch.key, ch); io.write(s, '{"event":"one"}\n');
  assert.equal(c.conductorAck(ch, true), false); assert.equal(io.read(s), '');
  io.write(q, '{"event":"two"}\n'); io.write(s, '{"event":"one"}\n');
  ch.carrying = { kind: 'batch', gen: 1 };
  assert.equal(c.conductorAck(ch, false, 'failed'), true);
  assert.equal(io.read(q), '{"event":"one"}\n{"event":"two"}\n');
});

// a conductor that is on, with one event in the sent batch (PR #1), one in the queue (PR #2) and an idle chat that
// carries the batch; `sent` gets each message, `post()` calls the switch route
const delivery = () => {
  const group = 'demo', ctx = fakeCtx([{ name: 'demo-api', group }]), sent = [];
  let state = { gen: 1 };
  const key = 'group:demo/conductor';
  const ch = { key, proj: { name: 'group:demo', group }, busy: false, closing: false, waits: new Map(), bg: new Map(), lastLineAt: 0, carrying: { kind: 'batch', gen: 1 }, stoppedByOwner: false };
  Object.assign(ctx, {
    json: (res, code, body) => { Object.assign(res, { code, body }); },
    loadChat: () => state, saveChat: (gp, slug, a) => { state = a; },
    chatContextRefresh: async () => {}, savedModeModel: () => ({ mode: 'default', model: '' }),
    chatMessage: async (gp, slug, m, o) => { sent.push(m.text); ch.carrying = { kind: o.carry, gen: o.gen }; return { ok: true }; },
  });
  ctx.chats.set(key, ch);
  const c = conductorRoutes(ctx), io = ctx.ledger.CONDUCTOR_IO;
  const qf = ctx.ledger.conductorQueueFile(group), sf = ctx.ledger.conductorSendingFile(group);
  const line = (number) => JSON.stringify({ at: '2026-12-25T14:00:00.000Z', type: 'pr-merged', project: 'demo-api', number, title: 'Change ' + number }) + '\n';
  ctx.ledger.saveConductor(group, { on: true, gen: 1 });
  io.write(sf, line(1)); io.write(qf, line(2));
  const route = c.routes.find((r) => r.path === '/api/conductor');
  const post = async (b) => { const res = {}; await route.handler({ res, b: { group, ...b } }); assert.equal(res.code, 200); return res.body; };
  return { c, ch, sent, post, files: () => [io.read(sf), io.read(qf)], waiting: [line(1), line(2)], state: () => state,
    saved: () => ctx.ledger.loadConductor(group), save: (s) => ctx.ledger.saveConductor(group, s), deliver: () => c.conductorDeliver(group) };
};

for (const stopped of [false, true]) {
  test('a short off and on keeps the queue and the sent batch, and one message brings both' + (stopped ? ' (the old turn was stopped by the owner)' : ''), async () => {
    const d = delivery();
    d.ch.stoppedByOwner = stopped;
    await d.post({ on: false });
    await d.deliver();
    assert.deepEqual(d.files(), d.waiting, 'the try during the off deletes nothing');
    assert.deepEqual(d.ch.carrying, { kind: 'batch', gen: 1 });
    await d.post({ on: true });
    await d.deliver();
    assert.deepEqual(d.sent, [], 'the old turn still carries its batch');
    // the result of the old turn acks nothing: its gen is old
    assert.equal(d.c.conductorAck(d.ch, true), false);
    assert.deepEqual(d.files(), d.waiting);
    await d.deliver();
    assert.equal(d.sent.length, 1);
    assert.match(d.sent[0], /PR #1 merged[^]*PR #2 merged/);
    assert.deepEqual(d.files(), [d.waiting.join(''), '']);
    assert.ok(!d.state().paused, 'the old Stop does not pause the new batch');
    assert.equal(d.c.conductorAck(d.ch, true), false);
    assert.deepEqual(d.files(), ['', '']);
    assert.ok(!d.state().paused);
  });
}

for (const [name, offAt] of [['an off of OFF_KEEP_MS', () => Date.now() - OFF_KEEP_MS], ['an off with no saved time (an old file)', () => undefined]]) {
  test(name + ' deletes the queue and the sent batch', async () => {
    const d = delivery();
    d.ch.stoppedByOwner = true;
    d.save({ on: false, gen: 2, offAt: offAt() });
    await d.deliver();
    assert.deepEqual(d.files(), ['', '']);
    assert.equal(d.ch.carrying, null);
    assert.equal(d.ch.stoppedByOwner, false);
    assert.deepEqual(d.sent, []);
  });
}

test('POST /api/conductor saves the time of the off, and only a change of the switch changes it', async () => {
  const d = delivery(), before = Date.now();
  const r = await d.post({ on: false });
  const { offAt } = d.saved();
  assert.ok(offAt >= before && offAt <= Date.now(), String(offAt));
  assert.ok(!('offAt' in r.conductor), 'the answer does not show it');
  // an older time, so a second write would show
  d.save({ ...d.saved(), offAt: offAt - 5000 });
  await d.post({ maxRounds: 2 });
  await d.post({ on: false });
  assert.equal(d.saved().offAt, offAt - 5000);
  assert.equal(d.saved().maxRounds, 2);
  await d.post({ on: true });
  assert.equal(d.saved().offAt, null);
});
