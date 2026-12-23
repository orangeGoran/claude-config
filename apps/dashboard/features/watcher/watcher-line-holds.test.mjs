// Server tests of a hold that comes after ▶ Launch, while the plan is in the launch line (features/launch/line-holds.mjs,
// #441): a throwaway HOME, a local bare origin per project and a fake launcher that logs its arguments.
//
//   node --test apps/dashboard/features/watcher/watcher-line-holds.test.mjs
import { test } from 'node:test';
import { assert, renameSync, git, ticks, settle, quiet, unregister, argsOf, plan, post, setLoad, CALM, HIGH, resetGate, launchOf, inLineWith, queuePlans, launchIn, pushRepo, writeSprint, sprintPlanText } from './watcher-helpers.mjs';

const PAUSED = "the plan's sprint demo is paused";
const PO = 'waits for the PO';
const PULL = 'the plan on origin/main has a question for the PO: push or pull it';
const NO_FETCH = 'cannot fetch origin/main: tried again at the next check';
const CLEAN = '# Plan: orders\n\n- **Base**: main\n\n## Goal\n\nDo it.\n';
const ASKS = CLEAN + '\n## Questions for the PO\n\n- Which columns does the order list show?\n';
const SPRINT_PLAN = sprintPlanText([], ['- **Sprint**: demo']);

/** Waits until the plan is in line and its row shows the hold `why`. Each read asks for a tick first. */
const heldBy = (name, slug, why) => inLineWith(name, slug, (l) => l.held === why);
/** Waits until the launcher of `root` has `n` calls, then checks that no further call comes; gives the calls. */
const startsOf = async (root, n) => {
  await settle(() => argsOf(root).length >= n, n + ' launcher calls');
  await ticks(2);
  await quiet();
  return argsOf(root);
};
/** Checks after two more ticks that the launcher of `root` was not called. */
const noStart = async (root, what) => {
  await ticks(2);
  await quiet();
  assert.deepEqual(argsOf(root), [], what);
};
/** Runs `fn(r)` with a repo `name` of the group `group`, a closed gate and `plans` on disk; then cleans up. */
const withRepo = async (name, group, plans, fn) => {
  const r = pushRepo(name, group, plans);
  try {
    setLoad(HIGH);
    await fn(r);
  } finally {
    unregister([name]);
    await post('/api/start-order', { order: [] });
    await resetGate();
  }
};

test('a sprint that is paused while its plan is in line holds the plan, not the plan after it (#441)', async () => {
  await withRepo('lh-pause', 'lhg1', { first: SPRINT_PLAN, ...queuePlans('second') }, async (r) => {
    writeSprint('lhg1', 'demo', { ee: 'runs' });
    await launchIn('lh-pause', ['first', 'second']);
    await inLineWith('lh-pause', 'second', (l) => l.position === 2);
    writeSprint('lhg1', 'demo', { status: 'paused', ee: 'runs' });
    setLoad(CALM);
    assert.deepEqual(await startsOf(r.root, 1), ['--to-pr second.md']);
    await heldBy('lh-pause', 'first', PAUSED);
    writeSprint('lhg1', 'demo', { ee: 'runs' });
    assert.deepEqual(await startsOf(r.root, 2), ['--to-pr second.md', '--to-pr first.md'], 'started once');
  });
});

test('a plan launched by hand while its sprint is paused starts from the line (#441)', async () => {
  await withRepo('lh-hand', 'lhg2', { first: SPRINT_PLAN }, async (r) => {
    writeSprint('lhg2', 'demo', { status: 'paused', ee: 'runs' });
    await launchIn('lh-hand', ['first']);
    await inLineWith('lh-hand', 'first', (l) => l.position === 1);
    setLoad(CALM);
    assert.deepEqual(await startsOf(r.root, 1), ['--to-pr first.md']);
  });
});

test('a question for the PO that comes while the plan is in line holds it: in the local file, then only on origin (#441)', async () => {
  await withRepo('lh-po', 'lhg3', { orders: CLEAN }, async (r) => {
    r.push('orders');
    await launchIn('lh-po', ['orders']);
    await inLineWith('lh-po', 'orders', (l) => l.position === 1);
    r.edit('orders', ASKS);
    setLoad(CALM);
    await heldBy('lh-po', 'orders', PO);
    // another clone pushes the question, and the local file has the answer: only the origin copy asks
    r.otherCommit('.plans/orders.md', ASKS);
    r.edit('orders', CLEAN + '\nThe list shows the number and the date.\n');
    await heldBy('lh-po', 'orders', PULL);
    await noStart(r.root, 'no start while a copy has the question');
    r.otherCommit('.plans/orders.md', CLEAN + '\nThe list shows the number and the date.\n');
    assert.deepEqual(await startsOf(r.root, 1), ['--to-pr orders.md'], 'started once');
  });
});

test('origin cannot be fetched: the plan stays in line, and a question on origin holds it after that (#441)', async () => {
  await withRepo('lh-fetch', 'lhg4', { orders: CLEAN }, async (r) => {
    r.push('orders');
    await launchIn('lh-fetch', ['orders']);
    await inLineWith('lh-fetch', 'orders', (l) => l.position === 1);
    r.otherCommit('.plans/orders.md', ASKS);
    renameSync(r.origin, r.origin + '-away');
    try {
      setLoad(CALM);
      await heldBy('lh-fetch', 'orders', NO_FETCH);
      await noStart(r.root, 'no start with no fetch');
    } finally { renameSync(r.origin + '-away', r.origin); }
    await heldBy('lh-fetch', 'orders', PULL);
    await noStart(r.root, 'no start with the question on origin');
  });
});

test('the ref of origin/main is missing: the fetch makes it again, and the question on origin holds the plan (#441)', async () => {
  await withRepo('lh-ref', 'lhg5', { orders: CLEAN }, async (r) => {
    r.push('orders');
    await launchIn('lh-ref', ['orders']);
    await inLineWith('lh-ref', 'orders', (l) => l.position === 1);
    r.otherCommit('.plans/orders.md', ASKS);
    git(r.root, 'update-ref', '-d', 'refs/remotes/origin/main');
    setLoad(CALM);
    await heldBy('lh-ref', 'orders', PULL);
    await noStart(r.root, 'no start with the question on origin');
  });
});

test('a plan of a sprint with a branch waits in line for the merge of the base into the sprint branch (#441)', async () => {
  const text = SPRINT_PLAN.replace('- **Base**: main', '- **Base**: sprint/demo');
  await withRepo('lh-merge', 'lhg6', { orders: text }, async (r) => {
    writeSprint('lhg6', 'demo', { ee: 'runs', kind: 'long' });
    await launchIn('lh-merge', ['orders']);
    setLoad(CALM);
    await heldBy('lh-merge', 'orders', 'waits for the merge of origin/main into sprint/demo');
    await noStart(r.root, 'no start before the merge');
  });
});

test('a held plan that is first in the start order does not hold the plan after it (#441)', async () => {
  await withRepo('lh-order', 'lhg7', { first: SPRINT_PLAN, ...queuePlans('second', 'third') }, async (r) => {
    writeSprint('lhg7', 'demo', { ee: 'runs' });
    await launchIn('lh-order', ['first', 'second']);
    await inLineWith('lh-order', 'second', (l) => l.position === 2);
    assert.equal((await post('/api/start-order', { order: ['lh-order/first', 'lh-order/second', 'lh-order/third'] })).ok, true);
    writeSprint('lhg7', 'demo', { status: 'paused', ee: 'runs' });
    setLoad(CALM);
    assert.deepEqual(await startsOf(r.root, 1), ['--to-pr second.md']);
    await heldBy('lh-order', 'first', PAUSED);
    await ticks(1);
    assert.equal((await plan('lh-order', 'third')).startAfter, null, 'the held plan holds no later plan');
    await launchIn('lh-order', ['third']);
    assert.deepEqual(await startsOf(r.root, 2), ['--to-pr second.md', '--to-pr third.md']);
  });
});

test('Start now starts a plan that a paused sprint holds in the line (#441)', async () => {
  await withRepo('lh-now', 'lhg8', { first: SPRINT_PLAN }, async (r) => {
    writeSprint('lhg8', 'demo', { ee: 'runs' });
    await launchIn('lh-now', ['first']);
    await inLineWith('lh-now', 'first', (l) => l.position === 1);
    writeSprint('lhg8', 'demo', { status: 'paused', ee: 'runs' });
    setLoad(CALM);
    await heldBy('lh-now', 'first', PAUSED);
    await post('/api/launch', { project: 'lh-now', items: [{ slug: 'first', mode: 'pr' }], force: true });
    assert.deepEqual(await startsOf(r.root, 1), ['--to-pr first.md']);
    assert.notEqual((await launchOf('lh-now', 'first'))?.state, 'queued');
  });
});
