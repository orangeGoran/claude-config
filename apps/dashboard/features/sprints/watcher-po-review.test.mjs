// PO review handoff (docs/plans-dashboard.md, "PO review handoff"): the watcher's sprint step asks the trusted PO logins
// for a review of each finished sprint PR, through the fake gh (features/watcher/fake-gh.mjs). Each test has its own repo
// and group, asks for ticks, and unregisters its project in a finally.
//
//   node --test apps/dashboard/features/sprints/watcher-po-review.test.mjs
import { test } from 'node:test';
import { assert, writeFileSync, readFileSync, rmSync, path, makeRepo, gitRemote, register, unregister, ghData, ghCalls, prRow, setPrs,
  report, ticks, settle, quiet, getLedger, trustPost, writeSprint, sprintPlanText, issueData, port } from '../watcher/watcher-helpers.mjs';

const FINISHED = '\n- **Mode**: pr\n\n## Timeline\n\n- 2026-12-12 10:00:00 — finish part 4: done (pushed abc1234, 0 needs you)\n';
const BEFORE_FINISH = '\n- **Mode**: pr\n\n## Timeline\n\n- 2026-12-12 10:00:00 — finish part 3: done\n';
const REFUSED = 'HTTP 422: Reviews may only be requested from collaborators.';

/** The review request lines of repo `name` in the calls.log of the fake gh. */
const reviewPosts = (name) => ghCalls(name).split('\n').filter((l) => l.includes('/requested_reviewers'));
/** The pr-7.json of repo `name` in the fake gh. */
const pr7 = (name) => JSON.parse(readFileSync(path.join(ghData(name), 'pr-7.json'), 'utf8'));
/** The sprint s1 item of GET /api/ledger of `group`. */
const sprintItem = async (group) => (await getLedger(group)).body.sprints.find((s) => s.name === 's1');
/** The events of the group chat of `group`. */
const groupEvents = async (group) => (await (await fetch(`http://127.0.0.1:${port}/api/events?group=${group}&limit=1000`)).json()).events;

/**
 * Makes the pipeline repo `name` (GitHub remote example/<name>) in group `<name>-g` with the active sprint s1, the plan w1
 * of the sprint, its open PR #7 (head auto/w1) and the run report of w1 with the Status `PR OPEN` and the Timeline `extra`.
 * pr-7.json also gets the PR read keys (author owner-bot, state open, no reviewers). `trusted` is saved as the trusted
 * logins of the group (null: none). Registers the repo.
 */
const world = async (name, { extra = FINISHED, trusted = ['ana-po'] } = {}) => {
  const group = name + '-g';
  const root = makeRepo(name, { plans: { w1: sprintPlanText([], ['- **Sprint**: s1', '- **Tickets**: #41']) } });
  gitRemote(root, name);
  const url = 'https://github.com/example/' + name + '/pull/7';
  setPrs(name, [prRow(7, 'OPEN', { headRefName: 'auto/w1', url })]);
  writeFileSync(path.join(ghData(name), 'pr-7.json'), JSON.stringify({ ...pr7(name), author: 'owner-bot', state: 'open', head: 'example/' + name, requested: [] }));
  report(root, 'w1', 'PR OPEN — ' + url, extra);
  writeSprint(group, 's1');
  register([{ name, root, group }]);
  if (trusted) assert.equal((await trustPost({ group, trustedLogins: trusted })).status, 200);
  return { root, group, url };
};

test('po review: a finished sprint PR gets one review request, the ledger shows it, and later ticks send no second one', async () => {
  const name = 'pr-req';
  const { group } = await world(name);
  try {
    await settle(() => reviewPosts(name).length === 1, 'the review request of ' + name);
    assert.deepEqual(reviewPosts(name), ['api -X POST repos/example/' + name + '/pulls/7/requested_reviewers --input -']);
    assert.deepEqual(pr7(name).requested, ['ana-po']);
    const rv = await settle(async () => { const s = await sprintItem(group); return s && s.reviews.length && s.reviews; }, 'the reviews of ' + name);
    assert.equal(rv[0].pull, 'example/' + name + '#7');
    assert.deepEqual(rv[0].requested, ['ana-po']);
    assert.equal(rv[0].error, null);
    await ticks(2);
    await quiet();
    assert.equal(reviewPosts(name).length, 1);
  } finally { unregister([name]); }
});

test('po review: a PR before the end of the finish step gets no review request', async () => {
  const name = 'pr-early';
  const { group } = await world(name, { extra: BEFORE_FINISH });
  try {
    await settle(async () => !!(await sprintItem(group)), 'the sprint of ' + name);
    await ticks(3);
    await quiet();
    assert.deepEqual(reviewPosts(name), []);
    assert.deepEqual((await sprintItem(group)).reviews, []);
  } finally { unregister([name]); }
});

test('po review: the sprint issue shows the Ready for PO review section after the request', async () => {
  const name = 'pr-issue';
  await world(name);
  try {
    const body = await settle(() => { const b = issueData(name, 1)?.body || ''; return b.includes('### Ready for PO review') && b; }, 'the review section in the issue of ' + name);
    assert.ok(body.includes('review requested from ana-po'), body);
    assert.ok(!body.includes('@ana-po'), body);
  } finally { unregister([name]); }
});

test('po review: with no PO the ledger shows the error and the group gets one event; a trusted login then gets the request', async () => {
  const name = 'pr-nopo';
  const { group } = await world(name, { trusted: null });
  try {
    const rv = await settle(async () => { const s = await sprintItem(group); return s && s.reviews.length && s.reviews[0].error && s.reviews; }, 'the no PO error of ' + name);
    assert.match(rv[0].error, /^no PO is set/);
    await ticks(2);
    await quiet();
    assert.deepEqual(reviewPosts(name), []);
    assert.equal((await groupEvents(group)).filter((e) => e.type === 'sprint-po-review').length, 1);
    assert.equal((await trustPost({ group, trustedLogins: ['ana-po'] })).status, 200);
    await settle(() => reviewPosts(name).length === 1, 'the review request after the trusted login');
    await settle(async () => (await sprintItem(group)).reviews[0].error === null, 'the error is gone');
  } finally { unregister([name]); }
});

test('po review: a refused review request shows the error in the ledger and gives one event', async () => {
  const name = 'pr-refused';
  writeFileSync(path.join(ghData(name), 'fail-review-7'), REFUSED);
  const { group } = await world(name);
  try {
    const rv = await settle(async () => { const s = await sprintItem(group); return s && s.reviews.length && s.reviews[0].error && s.reviews; }, 'the refused error of ' + name);
    assert.ok(rv[0].error.startsWith('not requested from ana-po: '), rv[0].error);
    assert.ok(rv[0].error.includes('collaborators'), rv[0].error);
    await ticks(2);
    await quiet();
    assert.equal(reviewPosts(name).length, 1);
    assert.equal((await groupEvents(group)).filter((e) => e.type === 'sprint-po-review').length, 1);
  } finally {
    unregister([name]);
    rmSync(path.join(ghData(name), 'fail-review-7'), { force: true });
  }
});
