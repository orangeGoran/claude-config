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
const fakeCtx = () => {
  const dir = temp();
  const lc = Object.fromEntries(LEDGER_NEEDS.map((k) => [k, () => {}]));
  Object.assign(lc, { CENTRAL: dir, loadJson, allProjects: () => [] });
  const ledger = ledgerRoutes(lc);
  const ctx = Object.fromEntries(CONDUCTOR_NEEDS.map((k) => [k, () => { throw new Error('unexpected ' + k); }]));
  return Object.assign(ctx, { dir, ledger, ledgerNow: () => ledger, sprintsNow: () => ({}), chats: new Map(), loadJson, safeName: (s) => /^[a-z0-9-]+$/.test(s), holdsLock: () => true, ownsWatcher: () => true, fence: () => {}, loadChat: () => ({}), saveChat: () => {} });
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
