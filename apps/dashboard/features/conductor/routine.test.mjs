import { test } from 'node:test';
import assert from 'node:assert/strict';
import { routineStep, handleRoutine } from './routine.mjs';
import { eventLine, batchText } from './conductor.mjs';

const opened = (n, extra = {}) => ({ at: '2026-11-29T13:00:00.000Z', project: 'acme-api', type: 'pr-opened', number: n, title: 'feat: change ' + n, branch: 'auto/x-' + n, ...extra });
const mergedEv = (n) => ({ at: '2026-11-29T13:00:00.000Z', project: 'acme-api', type: 'pr-merged', number: n, title: 'feat: change ' + n });
const launch = (extra = {}) => ({ at: '2026-11-29T13:00:00.000Z', project: 'acme-api', type: 'auto-launch', slug: 's1', mode: 'pr', by: 'conductor', ...extra });
const mem = (files = {}) => ({ files, read: (f) => files[f] ?? '', write: (f, t) => { files[f] = t; }, remove: (f) => { delete files[f]; } });
const jl = (...xs) => xs.map((x) => JSON.stringify(x) + '\n').join('');

test('routineStep: an opened PR goes to the end of the merge order once; a release or merge-back PR stays out', () => {
  const one = routineStep(opened(7), []);
  assert.deepEqual(one, { handled: 'added to the end of the merge order (1 PRs)', order: [{ project: 'acme-api', pr: 7 }], wakes: false });
  assert.equal(routineStep(opened(7), one.order).handled, 'already in the merge order');
  for (const e of [opened(8, { branch: 'sprint/s1' }), opened(9, { title: 'chore(release): promote develop to staging' }), opened(10, { title: 'chore(sprint): merge sprint/s1 into develop' })]) {
    const s = routineStep(e, one.order);
    assert.equal(s.handled, 'release or merge-back PR, not put in the merge order');
    assert.equal(s.order, one.order);
  }
});

test('routineStep: a merged PR leaves the merge order; the last one wakes the conductor; one not in the order is news', () => {
  const order = [{ project: 'acme-api', pr: 7 }, { project: 'acme-web', pr: 7 }];
  const s = routineStep(mergedEv(7), order);
  assert.deepEqual(s, { handled: 'taken off the merge order (1 PRs left)', order: [{ project: 'acme-web', pr: 7 }], wakes: false });
  assert.deepEqual(routineStep({ ...mergedEv(7), project: 'acme-web' }, s.order), { handled: 'taken off the merge order, no PR is left in it', order: [], wakes: true });
  assert.equal(routineStep(mergedEv(99), order), null);
});

test('routineStep: only the conductor\'s own, unstacked launch is handled; other events and handled lines are news', () => {
  assert.equal(routineStep(launch(), []).handled, 'your own launch, nothing to do');
  assert.equal(routineStep(launch({ by: 'auto' }), []), null);
  assert.equal(routineStep(launch({ stackedOn: 12, branch: 'auto/p' }), []), null);
  assert.equal(routineStep({ ...opened(7), handled: 'x' }, []), null);
  for (const type of ['pr-closed', 'run-outcome', 'lead-reply']) assert.equal(routineStep({ ...opened(7), type }, []), null);
  assert.equal(routineStep(opened(0), []), null);
});

test('handleRoutine: marks the queue lines, writes the merge order, and wakes only for news', () => {
  const io = mem({ '/g/q': jl(opened(7), launch()) });
  assert.equal(handleRoutine(io, '/g/q', '/g'), false);
  assert.deepEqual(JSON.parse(io.files['/g/merge-order.json']).prs, [{ project: 'acme-api', pr: 7 }]);
  const marked = io.files['/g/q'];
  assert.match(marked, /"handled":"added to the end of the merge order \(1 PRs\)"/);
  // a second pass changes nothing (no second copy of #7, the same queue text)
  assert.equal(handleRoutine(io, '/g/q', '/g'), false);
  assert.equal(io.files['/g/q'], marked);
  // a real event arrives: the conductor wakes, and the handled lines go with it
  io.files['/g/q'] += jl({ ...mergedEv(5) });
  assert.equal(handleRoutine(io, '/g/q', '/g'), true);
  // the last PR of the order merges: the order file goes and the conductor wakes
  const io2 = mem({ '/g/q': jl(mergedEv(7)), '/g/merge-order.json': JSON.stringify({ prs: [{ project: 'acme-api', pr: 7 }] }) });
  assert.equal(handleRoutine(io2, '/g/q', '/g'), true);
  assert.equal(io2.files['/g/merge-order.json'], undefined);
  assert.equal(handleRoutine(mem(), '/g/q', '/g'), false);
});

test('eventLine and batchText: a handled line carries the server mark', () => {
  const e = { ...opened(7), handled: 'added to the end of the merge order (1 PRs)' };
  assert.match(eventLine(e), / acme-api PR #7 opened: feat: change 7 \[done by the server: added to the end of the merge order \(1 PRs\)\]$/);
  assert.doesNotMatch(eventLine(opened(7)), /done by the server/);
  assert.match(batchText([e]).text, /\[done by the server: /);
});
