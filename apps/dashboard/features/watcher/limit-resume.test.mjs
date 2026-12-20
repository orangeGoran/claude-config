// Unit tests of the pure auto-resume checks of a run that a Claude usage limit stopped (limit-resume.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { limitStopKey, knownLow, limitResumeDue, resumeHeldNext, pruneHolds, limitResumeRecords, HELD_KINDS, LIMIT_RESUME_SLACK_MS, LIMIT_RESUME_TRIES } from './limit-resume.mjs';

const NOW = 1797400000000;
const MIN = 60000;
const AGE = 10 * MIN;

test('the constants: 60 s slack, 3 tries', () => {
  assert.equal(LIMIT_RESUME_SLACK_MS, 60000);
  assert.equal(LIMIT_RESUME_TRIES, 3);
});

test('limitStopKey: the session id first, then the reset time, then the stop time', () => {
  assert.equal(limitStopKey({ sessionId: 's1', resetsAt: 1797392400000, stoppedAt: 5 }), 'session:s1');
  assert.equal(limitStopKey({ sessionId: null, resetsAt: 1797392400000, stoppedAt: 5 }), 'reset:1797392400000');
  assert.equal(limitStopKey({ sessionId: null, resetsAt: null, stoppedAt: 5 }), 'at:5');
  assert.equal(limitStopKey({ sessionId: null, resetsAt: null, stoppedAt: null }), null);
  assert.equal(limitStopKey(null), null);
  assert.notEqual(limitStopKey({ sessionId: 's1', resetsAt: 1797392400000 }), limitStopKey({ sessionId: 's2', resetsAt: 1797392400000 }),
    'two stops in one window are two keys');
});

const stop5 = (resetsAt, extra = {}) => ({ window: 'five_hour', resetsAt, sessionId: 's1', stoppedAt: NOW - 3 * 60 * MIN, ...extra });
const due = (o) => limitResumeDue({ now: NOW, windows: [], limitPct: 90, hold: null, maxAgeMs: AGE, othersRunning: 0, ...o });

test('limitResumeDue: due 61 s after the reset, not 59 s after it', () => {
  assert.equal(due({ stop: stop5(NOW - 59000) }), false);
  assert.equal(due({ stop: stop5(NOW - 61000) }), true);
});

test('limitResumeDue: a quota hold holds it', () => {
  assert.equal(due({ stop: stop5(NOW - 61000), hold: { window: 'seven_day', pct: 95 } }), false);
});

test('limitResumeDue: once per stop; a retry only while no other run runs; a new stop again', () => {
  const stop = stop5(NOW - 61000);
  for (const state of ['pending', 'started', 'failed'])
    assert.equal(due({ stop, saved: { key: 'session:s1', tries: 0, state, at: NOW } }), false, state);
  assert.equal(due({ stop, saved: { key: 'session:s1', tries: 1, state: 'retry', at: NOW }, othersRunning: 0 }), true);
  assert.equal(due({ stop, saved: { key: 'session:s1', tries: 1, state: 'retry', at: NOW }, othersRunning: 1 }), false);
  assert.equal(due({ stop: stop5(NOW - 61000, { sessionId: 's2' }), saved: { key: 'session:s1', tries: 0, state: 'started', at: NOW } }), true);
});

test('limitResumeDue: a stop with no key is never due', () => {
  assert.equal(due({ stop: { window: null, resetsAt: null, sessionId: null, stoppedAt: null } }), false);
  assert.equal(due({ stop: null }), false);
});

// a window of usageClaude().windows
const win = (name, pct, at, extra = {}) => ({ name, pct, resetsAt: NOW + 60 * MIN, at, ...extra });
const STOPPED = NOW - 30 * MIN;
const low = (windows) => knownLow({ windows, stoppedAt: STOPPED, now: NOW, limitPct: 90, maxAgeMs: AGE });

test('knownLow: both windows fresh, read after the stop and below the limit → true', () => {
  assert.equal(low([win('five_hour', 10, NOW - MIN), win('seven_day', 40, NOW - MIN)]), true);
});

test('knownLow: one window only, an early, old or future reading, or a window at the limit → false', () => {
  assert.equal(low([win('five_hour', 10, NOW - MIN)]), false, 'only one window');
  assert.equal(low([win('five_hour', 10, STOPPED + 30000), win('seven_day', 40, NOW - MIN)]), false, 'read before the stop + 60 s');
  assert.equal(low([win('five_hour', 10, NOW - 11 * MIN), win('seven_day', 40, NOW - MIN)]), false, 'older than maxAgeMs');
  assert.equal(low([win('five_hour', 10, NOW + 2 * MIN), win('seven_day', 40, NOW - MIN)]), false, '2 minutes in the future');
  assert.equal(low([win('five_hour', 10, NOW - MIN), win('seven_day', 90, NOW - MIN)]), false, 'one window at the limit');
});

test('knownLow: a window past its reset counts 61 s after the reset time, not 10 s after it', () => {
  const old = STOPPED - 60 * MIN;
  assert.equal(low([win('five_hour', 0, old, { reset: true, resetsAt: NOW - 61000 }), win('seven_day', 40, NOW - MIN)]), true);
  assert.equal(low([win('five_hour', 0, old, { reset: true, resetsAt: NOW - 10000 }), win('seven_day', 40, NOW - MIN)]), false);
  // a fresh high reading after the stop that reset 10 s ago gets pct 0 from usageWindows(): still not low before the slack
  assert.equal(low([win('five_hour', 0, NOW - MIN, { reset: true, resetsAt: NOW - 10000 }), win('seven_day', 40, NOW - MIN)]), false,
    'a fresh reading of a reset window does not skip the slack');
});

test('knownLow: a reset before the stop proves nothing (the reading is older than the stop)', () => {
  const old = STOPPED - 6 * 60 * MIN;
  const before = { reset: true, resetsAt: STOPPED - MIN };
  assert.equal(low([win('five_hour', 0, old, before), win('seven_day', 0, old, before)]), false, 'both windows reset before the stop');
  assert.equal(low([win('five_hour', 0, old, before), win('seven_day', 40, NOW - MIN)]), false, 'one window reset before the stop');
  assert.equal(knownLow({ windows: [win('five_hour', 0, old, { reset: true, resetsAt: NOW - 2 * MIN }), win('seven_day', 40, NOW - MIN)],
    stoppedAt: null, now: NOW, limitPct: 90, maxAgeMs: AGE }), false, 'no stop time');
});

test('limitResumeDue: a weekly stop with old readings whose windows reset before the stop is not due', () => {
  const old = STOPPED - 6 * 60 * MIN;
  const windows = [win('five_hour', 0, old, { reset: true, resetsAt: STOPPED - MIN }), win('seven_day', 0, old, { reset: true, resetsAt: STOPPED - MIN })];
  assert.equal(due({ stop: { window: 'seven_day', resetsAt: NOW + 3 * 24 * 60 * MIN, sessionId: 's1', stoppedAt: STOPPED }, windows }), false);
});

test('limitResumeDue: a weekly stop days ahead resumes on a fresh low proof; another limit type waits for its reset', () => {
  const windows = [win('five_hour', 10, NOW - MIN), win('seven_day', 40, NOW - MIN)];
  const weekly = { window: 'seven_day', resetsAt: NOW + 3 * 24 * 60 * MIN, sessionId: 's1', stoppedAt: STOPPED };
  assert.equal(due({ stop: weekly, windows }), true, 'subscription switch');
  assert.equal(due({ stop: { ...weekly, window: 'seven_day_opus' }, windows }), false);
  assert.equal(due({ stop: { window: null, resetsAt: null, sessionId: 's1', stoppedAt: STOPPED }, windows }), true, 'no reset time, low proof');
  assert.equal(due({ stop: { window: null, resetsAt: null, sessionId: 's1', stoppedAt: STOPPED }, windows: [] }), false, 'no reset time, no proof');
});

test('HELD_KINDS: the five kinds of a held auto-resume', () => {
  assert.deepEqual(HELD_KINDS, ['gate', 'hold', 'busy', 'live', 'refused']);
});

const held = (saved, kind, reason, now = NOW) => resumeHeldNext(saved, { key: 'session:s1', kind, reason, now });

test('resumeHeldNext: no saved record → an event and a new list', () => {
  assert.deepEqual(held(undefined, 'gate', 'all run slots are in use (run slots 1/1)'),
    { rec: { key: 'session:s1', kinds: ['gate'], kind: 'gate', reason: 'all run slots are in use (run slots 1/1)', at: NOW }, event: true });
});

test('resumeHeldNext: the same key and kind with another reason text → no event, the reason changes, at stays', () => {
  const first = held(undefined, 'gate', 'all run slots are in use (run slots 1/1)').rec;
  const r = held(first, 'gate', 'all run slots are in use (run slots 2/1)', NOW + MIN);
  assert.equal(r.event, false);
  assert.equal(r.rec.reason, 'all run slots are in use (run slots 2/1)');
  assert.equal(r.rec.at, NOW);
  assert.deepEqual(r.rec.kinds, ['gate']);
});

test('resumeHeldNext: gate → hold → gate gives two events, not three', () => {
  let rec, events = 0;
  for (const [kind, reason] of [['gate', 'run slots 1/1'], ['hold', 'held by you'], ['gate', 'run slots 1/1']]) {
    const r = held(rec, kind, reason, NOW + events * MIN);
    rec = r.rec;
    if (r.event) events++;
  }
  assert.equal(events, 2);
  assert.deepEqual(rec.kinds, ['gate', 'hold']);
  assert.equal(rec.kind, 'gate');
});

test('resumeHeldNext: another key (a new stop) or a bad saved shape → an event and a new list', () => {
  const other = { key: 'session:s0', kinds: ['gate', 'hold'], kind: 'hold', reason: 'held by you', at: 1 };
  assert.deepEqual(held(other, 'gate', 'x'), { rec: { key: 'session:s1', kinds: ['gate'], kind: 'gate', reason: 'x', at: NOW }, event: true });
  const bad = { key: 'session:s1', kinds: 'gate', kind: 'gate', reason: 'x', at: 1 };
  assert.equal(held(bad, 'gate', 'x').event, true);
  assert.equal(held('bad', 'gate', 'x').event, true);
});

test('pruneHolds: another stop key, a live plan and the resumed plan go; an untouched record keeps key and kinds', () => {
  const rec = (key) => ({ key, kinds: ['gate'], kind: 'gate', reason: 'run slots 1/1', at: NOW });
  const holds = { a: rec('session:s1'), b: rec('session:s1'), c: rec('session:s1'), d: rec('session:s1'), e: rec('session:s1') };
  const out = pruneHolds(holds, {
    stopKeyOf: (s) => (s === 'a' ? 'session:s9' : 'session:s1'),
    live: (s) => s === 'b',
    touched: new Set(['d']),
    resumed: 'c',
  });
  assert.deepEqual(Object.keys(out).sort(), ['d', 'e']);
  assert.deepEqual(out.d, rec('session:s1'));
  assert.deepEqual(out.e, { key: 'session:s1', kinds: ['gate'], kind: null, reason: null, at: NOW });
  // the same kind later gives no second event
  assert.equal(resumeHeldNext(out.e, { key: 'session:s1', kind: 'gate', reason: 'run slots 1/1', now: NOW + MIN }).event, false);
  assert.deepEqual(pruneHolds(null, { stopKeyOf: () => null, live: () => false, touched: new Set(), resumed: null }), {});
  assert.deepEqual(pruneHolds({ x: null, y: rec(null) }, { stopKeyOf: () => null, live: () => false, touched: new Set(['y']), resumed: null }),
    { y: rec(null) }, 'a null record goes');
});

// step 3b of the watcher: the plans and the launch records of one tick
const plan = (outcome, extra = {}) => ({ run: { outcome, limitStop: { sessionId: 's1' } }, live: false, ...extra });
const records = (saved, plans, launches = new Map(), now = NOW) => limitResumeRecords({
  saved, bySlug: new Map(Object.entries(plans)), launches, projName: 'acme-web', now, pendingMs: 30000, redact: (t) => String(t).replace('sk-test-0000', '[redacted]'),
});

test('limitResumeRecords: a live or not failed run → started; no plan or no run → the record goes', () => {
  const pending = { key: 'session:s1', tries: 0, state: 'pending', at: NOW };
  const r = records({ a: pending, b: pending, c: pending, d: pending },
    { a: plan('running'), b: plan('failed', { live: true }), d: { run: null } });
  assert.deepEqual(r.records, { a: { ...pending, state: 'started' }, b: { ...pending, state: 'started' } });
  assert.deepEqual(r.events, []);
  assert.deepEqual(r.drop, []);
});

test('limitResumeRecords: a pending try whose launcher failed → retry and a drop of its launch record', () => {
  const pending = { key: 'session:s1', tries: 0, state: 'pending', at: NOW };
  const r = records({ a: pending }, { a: plan('failed') }, new Map([['acme-web/a', { state: 'failed', output: 'SKIP: x' }]]));
  assert.deepEqual(r.records.a, { ...pending, tries: 1, state: 'retry' });
  assert.deepEqual(r.drop, ['acme-web/a']);
  // no launch record and older than pendingMs counts too; younger waits
  assert.equal(records({ a: pending }, { a: plan('failed') }, new Map(), NOW + 31000).records.a.state, 'retry');
  assert.deepEqual(records({ a: pending }, { a: plan('failed') }, new Map(), NOW + 1000).records.a, pending);
});

test('limitResumeRecords: the third try → failed with one run-auto-resume-failed event; the launch record stays', () => {
  const pending = { key: 'session:s1', tries: 2, state: 'pending', at: NOW };
  const r = records({ a: pending }, { a: plan('failed') }, new Map([['acme-web/a', { state: 'failed', output: 'token sk-test-0000' }]]));
  assert.deepEqual(r.records.a, { ...pending, tries: 3, state: 'failed' });
  assert.deepEqual(r.events, [{ type: 'run-auto-resume-failed', slug: 'a', output: 'token [redacted]' }]);
  assert.deepEqual(r.drop, []);
  const none = records({ a: pending }, { a: plan('failed') }, new Map(), NOW + 31000);
  assert.deepEqual(none.events, [{ type: 'run-auto-resume-failed', slug: 'a', output: 'no run started' }]);
});

test('limitResumeRecords: a changed key counts only with a failed launch record', () => {
  const pending = { key: 'at:5', tries: 0, state: 'pending', at: NOW };
  const failedLr = new Map([['acme-web/a', { state: 'failed', output: 'refused' }]]);
  assert.deepEqual(records({ a: pending }, { a: plan('failed') }, failedLr).records.a, { ...pending, key: 'session:s1', tries: 1, state: 'retry' });
  assert.deepEqual(records({ a: pending }, { a: plan('failed') }, new Map(), NOW + 31000).records.a, pending, 'a new stop: no try counts');
  const done = { key: 'session:s1', tries: 1, state: 'retry', at: NOW };
  assert.deepEqual(records({ a: done }, { a: plan('failed') }, failedLr).records.a, done, 'only a pending record counts a try');
});

test('watcher.mjs stays at or below 800 lines (apps/dashboard/AGENTS.md)', () => {
  const lines = readFileSync(new URL('./watcher.mjs', import.meta.url), 'utf8').replace(/\n$/, '').split('\n').length;
  assert.ok(lines <= 800, 'watcher.mjs has ' + lines + ' lines');
});
