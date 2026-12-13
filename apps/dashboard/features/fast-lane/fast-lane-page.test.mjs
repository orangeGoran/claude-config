// Unit tests of apps/dashboard/features/fast-lane/page.js, the lane chip and the Lane switch of a plan
// (a browser module that page/js/main.js imports), with made-up plan rows.
//
//   node --test apps/dashboard/features/fast-lane/fast-lane-page.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fastLaneOf, fastLaneChip, fastLaneSwitch, fastLaneSaves } from './page.js';

const FAST = { value: 'fast', why: null, text: 'fast' };
const FULL = { value: 'full', why: 'R6 risky path: src/auth/jwt.ts', text: 'full (R6 risky path: src/auth/jwt.ts)' };
const GUARD = { value: 'full', why: 'guard: R6 risky path: src/auth/token.ts', text: 'full (guard: R6 risky path: src/auth/token.ts)' };
// a fresh plan row of a pipeline project whose launcher has --fast: no run, no launch
const row = (o) => ({ key: 'demo-api/fast-plan', project: 'demo-api', slug: 'fast-plan', hasPipeline: true, fastLaunch: true,
  planLane: FAST, fastLanePick: null, archived: false, status: null, live: false, run: null, launch: null, ...o });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('fastLaneOf: the run lane wins, a run with no lane ran full, no lane anywhere is null', () => {
  assert.deepEqual(fastLaneOf(row({})), FAST);
  assert.equal(fastLaneOf(row({ run: { status: 'RUNNING' } })).value, 'full');
  assert.match(fastLaneOf(row({ run: { status: 'RUNNING' } })).why, /^This run has no Lane line/);
  assert.equal(fastLaneOf(row({ run: { lane: { value: 'full', why: null } } })).why,
    'Launched as full (your pick, or a launcher without --fast).');
  assert.deepEqual(fastLaneOf(row({ run: { lane: GUARD } })), GUARD);
  assert.equal(fastLaneOf(row({ planLane: null, run: { status: 'RUNNING' } })), null);
  assert.equal(fastLaneOf(row({ planLane: null })), null);
});

test('fastLaneChip: fast, full with its reason escaped, the launcher without --fast, the pick and the run lane', () => {
  const fast = fastLaneChip(row({}));
  assert.match(fast, /<svg class="ico"[^>]*>[\s\S]*?<\/svg>fast<\/span>/);
  assert.match(fast, /chip fl-fast/);

  const noFlag = fastLaneChip(row({ fastLaunch: false }));
  assert.match(noFlag, />full</);
  assert.match(noFlag, /title="[^"]*has no --fast/);

  const full = fastLaneChip(row({ planLane: FULL }));
  assert.match(full, />full</);
  assert.match(full, /title="Full pipeline: R6 risky path: src\/auth\/jwt\.ts"/);
  const odd = fastLaneChip(row({ planLane: { value: 'full', why: 'a "quote" <b>', text: 'x' } }));
  assert.match(odd, /a &quot;quote&quot; &lt;b&gt;/);
  assert.doesNotMatch(odd, /<b>/);

  const guard = fastLaneChip(row({ run: { lane: GUARD } }));
  assert.match(guard, />full</);
  assert.match(guard, /guard: R6/, 'the run wins over the fast plan');

  assert.match(fastLaneChip(row({ fastLanePick: 'full' })), />full \(your pick\)</);
  assert.equal(fastLaneChip(row({ planLane: null })), '');
  // a generic launcher ignores the lane: no chip from the plan line or from its run report
  assert.equal(fastLaneChip(row({ hasPipeline: false })), '');
  assert.equal(fastLaneChip(row({ hasPipeline: false, run: { lane: GUARD } })), '');
});

test('fastLaneSwitch: only for a fast plan before its run, in a project whose launcher has --fast', () => {
  const sw = fastLaneSwitch(row({}));
  assert.equal((sw.match(/name="fl"/g) || []).length, 2);
  assert.match(sw, /value="fast" checked/);
  assert.doesNotMatch(sw, /value="full" checked/);
  // F3: the "Where to stop" radios can have a mode labelled "full", so the lane labels name the lane
  assert.match(sw, /> fast lane — /);
  assert.match(sw, /> full pipeline — /);
  assert.doesNotMatch(sw, /> (fast|full) —/);
  const picked = fastLaneSwitch(row({ fastLanePick: 'full' }));
  assert.match(picked, /value="full" checked/);
  assert.doesNotMatch(picked, /value="fast" checked/);

  assert.equal(fastLaneSwitch(row({ fastLaunch: false })), '');
  assert.equal(fastLaneSwitch(row({ planLane: FULL })), '');
  assert.equal(fastLaneSwitch(row({ live: true, run: { status: 'RUNNING' } })), '');
  assert.equal(fastLaneSwitch(row({ run: { status: 'FAILED: test', outcome: 'failed' } })), '', 'Resume ignores the pick');
  assert.match(fastLaneSwitch(row({ launch: { state: 'failed', output: 'SKIP' } })), /name="fl"/, 'a launch that did not start');
  assert.match(fastLaneSwitch(row({ launch: { state: 'queued' } })), /name="fl"/, 'a plan in line reads the pick when it starts');
  assert.equal(fastLaneSwitch(row({ launch: { state: 'starting' } })), '', 'the launcher of a starting plan has its arguments already');
  assert.equal(fastLaneSwitch(row({ archived: true })), '');
  assert.equal(fastLaneSwitch(row({ status: 'proposed' })), '');
  assert.equal(fastLaneSwitch(row({ hasPipeline: false })), '');
});

test('fastLaneSaves: the saves of one plan run in order, and ready gives the result of the last one', async () => {
  const seen = [];
  const answers = { fast: [50, { ok: true }], full: [0, { ok: true }] };
  const postFn = async (url, body) => {
    seen.push(url + ' ' + body.lane);
    const [ms, r] = answers[body.lane];
    await sleep(ms);
    return r;
  };
  const s = fastLaneSaves(postFn);
  s.set('k', { lane: 'fast' });
  s.set('k', { lane: 'full' });
  assert.deepEqual(seen, [], 'nothing is posted before the chain starts');
  await sleep(10);
  assert.deepEqual(seen, ['/api/fast-lane fast'], 'the second POST waits for the first answer');
  assert.equal(await s.ready('k'), true);
  assert.deepEqual(seen, ['/api/fast-lane fast', '/api/fast-lane full']);

  assert.equal(await fastLaneSaves(async () => ({ ok: false })).ready('none'), true, 'a key with no save is ready');

  const bad = fastLaneSaves(async () => ({ ok: false }));
  bad.set('k', { lane: 'full' });
  assert.equal(await bad.ready('k'), false);
  // the failure is told once: the next launch uses the stored pick (a 409 can hide the switch, so no new pick could clear it)
  assert.equal(await bad.ready('k'), true);

  const thrown = fastLaneSaves(async () => { throw new Error('network'); });
  thrown.set('k', { lane: 'full' });
  assert.equal(await thrown.ready('k'), false);

  // an earlier failed save, then a saved one: ready reads the last one
  let n = 0;
  const later = fastLaneSaves(async () => (++n === 1 ? Promise.reject(new Error('x')) : { ok: true }));
  later.set('k', { lane: 'full' });
  later.set('k', { lane: 'fast' });
  assert.equal(await later.ready('k'), true);
  // and the other way round: the last answer is not ok
  let m = 0;
  const older = fastLaneSaves(async () => { m++; if (m === 1) { await sleep(20); return { ok: true }; } return { ok: false }; });
  older.set('k', { lane: 'full' });
  older.set('k', { lane: 'fast' });
  assert.equal(await older.ready('k'), false, 'ready does not read an older result');

  // a pick made while ready already waits: ready waits for that newer save too
  let q = 0;
  const during = fastLaneSaves(async () => { q++; if (q === 1) { await sleep(20); return { ok: true }; } await sleep(20); return { ok: false }; });
  during.set('k', { lane: 'full' });
  const waiting = during.ready('k');
  await sleep(5);
  during.set('k', { lane: 'fast' });
  assert.equal(await waiting, false, 'ready reads the save added while it waited');
  assert.equal(q, 2, 'both saves ran before ready answered');
});
