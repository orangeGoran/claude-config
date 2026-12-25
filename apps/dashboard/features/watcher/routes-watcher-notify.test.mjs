import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { contextProblems } from '../../core/router.mjs';
import { watcherNotifyRoutes, WATCHER_NOTIFY_NEEDS, LOST_LOCK } from './watcher-notify.mjs';

const src = readFileSync(new URL('./watcher-notify.mjs', import.meta.url), 'utf8');
const dirs = [];
after(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });
const temp = () => { const dir = mkdtempSync(path.join(os.tmpdir(), 'watcher-unit-')); dirs.push(dir); return dir; };
const never = (name) => () => { throw new Error('unexpected ' + name); };
const fill = (ctx) => { for (const key of WATCHER_NOTIFY_NEEDS) if (!(key in ctx)) ctx[key] = never(key); return ctx; };
test('context contract names every ctx read and exposes no routes', () => {
  const read = new Set([...src.matchAll(/\bctx\.(\w+)/g)].map((m) => m[1]));
  for (const match of src.matchAll(/const \{([^}]+)\} = ctx;/g))
    for (const key of match[1].split(',')) read.add(key.trim());
  assert.deepEqual([...read].sort(), [...WATCHER_NOTIFY_NEEDS].sort());
  const ctx = fill({});
  assert.deepEqual(contextProblems(ctx, WATCHER_NOTIFY_NEEDS, 'watcher'), []);
  const missing = { ...ctx }; delete missing[WATCHER_NOTIFY_NEEDS[0]];
  assert.deepEqual(contextProblems(missing, WATCHER_NOTIFY_NEEDS, 'watcher'), ['watcher needs ' + WATCHER_NOTIFY_NEEDS[0]]);
  assert.deepEqual(watcherNotifyRoutes(ctx).routes, []);
});

const setup = (over = {}) => {
  const dir = temp();
  const ctx = fill({ CENTRAL: dir, PORT: 4321, WATCH_LOCK: path.join(dir, 'watcher.lock'),
    loadJson: (file, fallback) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; } },
    pidAlive: (pid) => pid === process.pid, mutedNow: () => true, ...over });
  return { dir, ctx, proj: { name: 'example', stateDir: path.join(dir, 'state') }, api: watcherNotifyRoutes(ctx) };
};
test('watch file defaults and round trip require the held lock', () => {
  const { api, proj } = setup();
  assert.equal(api.loadWatch(proj).prs, null);
  assert.throws(() => api.saveWatch(proj, {}), (e) => e === LOST_LOCK);
  assert.equal(api.takeLock(), true);
  api.saveWatch(proj, { launched: { demo: { by: 'Ana Example' } } });
  assert.equal(api.loadWatch(proj).launched.demo.by, 'Ana Example');
});
test('watch lock is taken, held, and fenced after loss', () => {
  const { api, ctx } = setup();
  assert.deepEqual(api.lockState(), { gone: true });
  assert.equal(api.takeLock(), true);
  assert.equal(api.holdsLock(), true);
  writeFileSync(ctx.WATCH_LOCK, JSON.stringify({ pid: -1 }));
  assert.equal(api.holdsLock(), false);
  assert.throws(() => api.fence(), (e) => e === LOST_LOCK);
  assert.equal(api.takeLock(), true);
});
test('events keep the last 5000 and empty input writes nothing', () => {
  const { api, proj } = setup();
  api.addEvents(proj, []);
  assert.equal(api.takeLock(), true);
  api.addEvents(proj, Array.from({ length: 5001 }, (_, n) => ({ type: 'demo', n })));
  const rows = readFileSync(api.eventsFile(proj), 'utf8').trim().split('\n').map(JSON.parse);
  assert.equal(rows.length, 5000); assert.equal(rows[0].n, 1); assert.equal(rows.at(-1).project, 'example');
});
test('events: a run that only says it is running and an in-between lead reply go to events.jsonl, not to the conductor queue', () => {
  const queue = (dir) => path.join(dir, 'acme-queue.jsonl');
  let qf = null;
  const { api, dir } = setup({ ledgerNow: () => ({ loadConductor: (g) => ({ on: g === 'acme' }), conductorQueueFile: () => qf }) });
  qf = queue(dir);
  const proj = { name: 'acme-web', group: 'acme', stateDir: path.join(dir, 'state') };
  assert.equal(api.takeLock(), true);
  api.addEvents(proj, [
    { type: 'run-outcome', slug: 'lang', outcome: 'running', previous: null },
    { type: 'lead-reply', lead: 'lead', ok: true, text: 'still working', between: true },
    { type: 'lead-reply', lead: 'lead', ok: true, text: 'done' },
  ]);
  const rows = readFileSync(api.eventsFile(proj), 'utf8').trim().split('\n').map(JSON.parse);
  assert.deepEqual(rows.map((r) => r.text || r.outcome), ['running', 'still working', 'done'], 'events.jsonl keeps every event');
  const q = readFileSync(qf, 'utf8').trim().split('\n').map(JSON.parse);
  assert.deepEqual(q.map((r) => r.text), ['done'], 'only the final lead reply goes to the queue');
  // a list of only skipped events writes no queue line
  api.addEvents(proj, [{ type: 'run-outcome', slug: 'lang', outcome: 'running', previous: 'running' }]);
  assert.equal(readFileSync(qf, 'utf8').trim().split('\n').length, 1);
});
test('addEvents calls onQueued one time, directly after the queue has the lines', () => {
  let qf = null, on = true, calls = 0;
  const { api, dir } = setup({ ledgerNow: () => ({ loadConductor: () => ({ on }), conductorQueueFile: () => qf }) });
  qf = path.join(dir, 'acme-queue.jsonl');
  const proj = { name: 'group:acme', group: 'acme', stateDir: path.join(dir, 'state') };
  const event = { type: 'owner-message', group: 'acme', text: 'demo first', by: 'owner' };
  const queued = () => readFileSync(qf, 'utf8').trim().split('\n').length;
  const onQueued = () => { calls++; assert.equal(queued(), calls, 'the queue has the line already'); };
  const add = (list) => api.addEvents(proj, list, { onQueued });
  assert.equal(api.takeLock(), true);
  add([event]);
  assert.equal(calls, 1);
  // the event log cannot be written: the call throws, but the queue has the line
  const log = api.eventsFile(proj);
  rmSync(log);
  mkdirSync(log);
  assert.throws(() => add([event]));
  assert.equal(calls, 2);
  rmSync(log, { recursive: true });
  // no line in the queue: no call
  add([]);
  add([{ type: 'run-outcome', slug: 'lang', outcome: 'running', previous: 'running' }]);
  on = false;
  add([event]);
  on = true;
  qf = path.join(dir, 'queue-folder');
  mkdirSync(qf);
  add([event]);
  assert.equal(calls, 2);
});
test('notification parts remove links and muted projects skip delivery', () => {
  let mutedReads = 0;
  const { api, proj } = setup({ mutedNow: () => { mutedReads++; return true; } });
  assert.deepEqual(api.notifyParts(proj, 'demo', { title: 'Ana Example', pr: { number: 12 } }, 'ready', 'See https://example.test/x'),
    { title: 'example · ready · PR #12', subtitle: 'Ana Example', message: 'See' });
  const previous = process.env.DASH_NOTIFIER, disabled = process.env.DASH_NO_NOTIFY;
  try { process.env.DASH_NOTIFIER = '/never-run'; delete process.env.DASH_NO_NOTIFY;
    api.notifyMac(proj, {}, ''); api.noteAsk({ proj, slug: 'demo' }, 'id', {}); assert.equal(mutedReads, 2);
  } finally { if (previous === undefined) delete process.env.DASH_NOTIFIER; else process.env.DASH_NOTIFIER = previous;
    if (disabled === undefined) delete process.env.DASH_NO_NOTIFY; else process.env.DASH_NO_NOTIFY = disabled; }
});
test('notifyMac passes its opts to the notifier: a group replaces plans-<query>', async () => {
  const { api, proj, dir } = setup({ mutedNow: () => false });
  assert.equal(api.takeLock(), true);
  const script = path.join(dir, 'notifier.sh'), log = path.join(dir, 'notifier.log');
  writeFileSync(script, '#!/bin/sh\necho "$@" >> "' + log + '"\n', { mode: 0o755 });
  const readLog = () => { try { return readFileSync(log, 'utf8'); } catch { return ''; } };
  const waitLines = async (n) => {
    for (let i = 0; i < 1000 && readLog().split('\n').filter(Boolean).length < n; i++) await new Promise((ok) => setTimeout(ok, 5));
    return readLog().split('\n').filter(Boolean);
  };
  const previous = process.env.DASH_NOTIFIER, disabled = process.env.DASH_NO_NOTIFY;
  try {
    process.env.DASH_NOTIFIER = script; delete process.env.DASH_NO_NOTIFY;
    api.notifyMac(proj, { title: 'Claude quota', subtitle: 'weekly', message: 'Claude weekly quota at 94%: switch subscription' }, '', { group: 'plans-quota' });
    const one = await waitLines(1);
    assert.match(one[0], /-group plans-quota( |$)/);
    api.notifyMac(proj, { title: 't', subtitle: 's', message: 'm' }, '');
    const two = await waitLines(2);
    assert.match(two[1], /-group plans-$/);
  } finally {
    if (previous === undefined) delete process.env.DASH_NOTIFIER; else process.env.DASH_NOTIFIER = previous;
    if (disabled === undefined) delete process.env.DASH_NO_NOTIFY; else process.env.DASH_NO_NOTIFY = disabled;
  }
});
