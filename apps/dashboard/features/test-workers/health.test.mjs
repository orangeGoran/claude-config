import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { GAP_MS, GRACE_MS, HEALTH_FILE, healthStep, makeHealth, problemText } from './health.mjs';

const T = 1_800_000_000_000;
const row = (o = {}) => ({ name: 'mini', off: false, polling: true, held: 0, seenAt: T, rank: null, updating: false, refused: null, okAt: {}, ...o });
const refusal = (o = {}) => ({ reason: 'setup failed', project: 'acme-web', at: T, detail: { step: 'fetch', text: 'line one\nfatal: no login' }, ...o });

/** A health check with a made-up clock, book, Telegram and Mac notifier; `files` is the central folder. */
const build = (dir, rows) => {
  const h = { t: T, rows, lock: true, cards: [], notes: [] };
  const ctx = { CENTRAL: dir, holdsLock: () => h.lock,
    loadJson: (f, d) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return d; } },
    writeJsonFile: (f, o) => writeFileSync(f, JSON.stringify(o)),
    notifyMac: (p, parts) => h.notes.push(parts.title), telegramNow: () => ({ onWorker: (c) => h.cards.push(c) }) };
  const make = () => makeHealth(ctx, { workers: () => h.rows }, { now: () => h.t, log: () => {} });
  h.health = make();
  h.restart = () => { h.health = make(); };
  // checks every 5 s, as the timer of the routes
  h.run = (ms) => { for (const end = h.t + ms; h.t < end;) { h.t += 5000; h.health.tick(); } };
  return h;
};
const withDir = (fn) => { const dir = mkdtempSync(path.join(os.tmpdir(), 'health-')); try { fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); } };

test('a lost worker rings once after the grace time, stays a problem when the book forgets it, and says when it is back', () => withDir((dir) => {
  const h = build(dir, [row()]);
  h.health.tick();
  h.rows = [row({ polling: false })];
  h.run(60_000 + GRACE_MS - 5000);
  assert.deepEqual([h.cards, h.health.problems()], [[], []], 'it can still fix itself');
  h.run(10_000);
  assert.equal(h.cards.length, 1);
  assert.match(h.cards[0], /^Test worker mini is not running\nNo contact since /);
  assert.deepEqual(h.notes, ['Test worker mini is not running']);
  h.rows = [];
  h.run(20 * 60_000);
  assert.equal(h.cards.length, 1, 'no second message');
  assert.deepEqual(h.health.problems().map((p) => [p.name, p.kind, p.since]), [['mini', 'lost', T]]);
  assert.deepEqual(h.health.missing([]), ['mini']);
  h.restart();
  h.run(5 * 60_000);
  assert.equal(h.cards.length, 1, 'a restart rings nothing twice');
  h.rows = [row({ seenAt: h.t })];
  h.run(5000);
  assert.match(h.cards[1], /^Test worker mini is OK again/);
  assert.deepEqual(h.health.problems(), []);
}));

test('a worker that comes back in the grace time sends nothing', () => withDir((dir) => {
  const h = build(dir, [row()]);
  h.health.tick();
  h.rows = [row({ polling: false })];
  h.run(100_000);
  h.rows = [row({ seenAt: h.t })];
  h.run(5 * 60_000);
  assert.deepEqual([h.cards, h.notes], [[], []]);
}));

test('a switched off worker rings; a removed one is forgotten, also after a restart', () => withDir((dir) => {
  const h = build(dir, [row({ off: true })]);
  h.health.tick();
  h.run(GRACE_MS + 5000);
  assert.match(h.cards[0], /switched off/);
  h.rows = [];
  h.health.forget('mini');
  h.restart();
  h.run(10 * 60_000);
  assert.equal(h.cards.length, 1);
  assert.deepEqual(h.health.missing([]), []);
}));

test('only the dashboard with the watcher lock rings; the problem waits for it', () => withDir((dir) => {
  const h = build(dir, [row({ off: true })]);
  h.lock = false;
  h.run(GRACE_MS + 60_000);
  assert.equal(h.cards.length, 0);
  assert.equal(h.health.problems().length, 1, 'the page shows it');
  h.lock = true;
  h.run(5000);
  assert.equal(h.cards.length, 1);
  assert.equal(JSON.parse(readFileSync(path.join(dir, HEALTH_FILE), 'utf8')).workers.mini.rung, true);
}));

test('healthStep: the sleep of this computer is no grace time', () => {
  const lost = [row({ polling: false, seenAt: T - 100_000 })];
  const a = healthStep(new Map([['mini', null]]), lost, T);
  const sleep = GRACE_MS + GAP_MS;
  assert.deepEqual(healthStep(a.known, lost, T + sleep, { gap: sleep }).ring, []);
  assert.deepEqual(healthStep(a.known, lost, T + sleep, { gap: 5000 }).ring, ['mini']);
});

test('healthStep: a refusal of the worker setup is a problem until a good run of the same project', () => {
  const at = (rows, known = new Map(), now = T) => healthStep(known, rows, now);
  const r = at([row({ refused: refusal() })]);
  assert.equal(r.known.get('mini').kind, 'refused');
  assert.match(problemText('mini', r.known.get('mini')).text, /^setup failed at fetch: fatal: no login\./);
  assert.equal(at([row({ refused: refusal({ reason: 'commit not on origin' }) })]).known.get('mini'), null, 'the run is wrong, not the worker');
  const other = [row({ refused: refusal(), okAt: { 'demo-api': T + 9 } })];
  assert.equal(at(other, r.known, T + 10).known.get('mini').kind, 'refused', 'a good run of another project proves nothing');
  assert.equal(at([row({ refused: null })], r.known, T + 10).known.get('mini').kind, 'refused', 'the book is empty after a restart');
  assert.equal(at([row({ refused: refusal(), okAt: { 'acme-web': T + 9 } })], r.known, T + 10).known.get('mini'), null);
});

test('healthStep: a job or an update counts as contact; an unknown silent name does not join', () => {
  const quiet = { polling: false, seenAt: T - 100_000 };
  assert.equal(healthStep(new Map([['mini', null]]), [row({ ...quiet, held: 2 })], T).known.get('mini'), null);
  assert.equal(healthStep(new Map([['mini', null]]), [row({ ...quiet, updating: true })], T).known.get('mini'), null);
  assert.equal(healthStep(new Map(), [row(quiet)], T).known.has('mini'), false);
  assert.equal(healthStep(new Map(), [row({ ...quiet, rank: 1 })], T).known.get('mini').kind, 'lost', 'a worker of the owner\'s order is expected');
});

test('a refusal that rang survives a restart, also while the worker is not connected yet', () => withDir((dir) => {
  const h = build(dir, [row({ refused: refusal() })]);
  h.run(GRACE_MS + 10_000);
  assert.equal(h.cards.length, 1);
  h.rows = [];
  h.restart();
  h.run(20_000);
  assert.deepEqual(h.health.problems().map((p) => p.kind), ['refused'], 'the card stays');
  h.rows = [row({ seenAt: h.t })];
  h.run(20_000);
  assert.deepEqual(h.health.problems().map((p) => p.kind), ['refused']);
  assert.equal(h.cards.length, 1, 'no second message');
  h.rows = [row({ seenAt: h.t, okAt: { 'acme-web': h.t } })];
  h.run(5000);
  assert.match(h.cards[1], /OK again/);
}));

test('dismiss: the refusal goes with no message and stays away; only a newer refusal is a new problem', () => withDir((dir) => {
  const h = build(dir, [row({ refused: refusal() })]);
  h.run(GRACE_MS + 10_000);
  assert.deepEqual(h.health.problems().map((p) => [p.since, p.at]), [[T, T]]);
  assert.equal(h.health.dismiss('mini'), true);
  assert.deepEqual(h.health.problems(), []);
  h.run(GRACE_MS + 10_000);
  assert.deepEqual([h.health.problems(), h.cards.length], [[], 1], 'the book still has the old refusal');
  assert.equal(h.health.dismiss('mini'), false, 'nothing to clear');
  h.rows = [row({ refused: refusal({ project: 'demo-api', at: T + 1 }) })];
  h.run(5000);
  assert.equal(JSON.parse(readFileSync(path.join(dir, HEALTH_FILE), 'utf8')).workers.mini.project, 'demo-api', 'another project is another problem');
  h.health.dismiss('mini');
  h.rows = [row({ refused: refusal({ at: h.t + 1000 }) })];
  h.run(GRACE_MS + 10_000);
  assert.deepEqual([h.health.problems().length, h.cards.length], [1, 2]);
}));

test('dismiss: a refusal under a lost problem goes, the lost problem stays', () => withDir((dir) => {
  const h = build(dir, [row({ refused: refusal() })]);
  h.run(GRACE_MS + 10_000);
  h.rows = [];
  h.restart();
  h.run(5000);
  assert.deepEqual(h.health.problems().map((p) => p.kind), ['refused']);
  assert.equal(h.health.dismiss('mini'), true);
  assert.deepEqual(h.health.problems(), []);
  h.run(GRACE_MS + 10_000);
  assert.deepEqual(h.health.problems().map((p) => p.kind), ['lost']);
}));
