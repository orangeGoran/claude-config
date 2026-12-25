import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DECISION_CHECK, MERGE_STATUS, heldFiles, mergeQueues, ownStatus, sprintRanks } from './merge-queue.mjs';

const facts = (over = {}) => ({ state: 'OPEN', draft: false, fork: false, mergeable: 'MERGEABLE', changesRequested: false, files: [], checks: 2, failed: [], running: 0, ...over });
const row = (number, over = {}) => ({ project: 'web', slug: 's' + number, number, head: 'auto/s' + number, base: 'main', rank: 1e9, waits: [], prUpdate: null,
  chatWaits: 0, busy: false, line: null, facts: facts(), factsError: '', ...over });
const files = (n, from = 0) => Array.from({ length: n }, (_, i) => 'src/f' + (i + from) + '.ts');
const view = (qs) => qs.map((q) => q.project + '>' + q.base + ' next ' + q.next + ': ' + q.prs.map((x) => x.number + ' ' + x.label).join(', '));

test('ownStatus: each fact gives its status, and work in progress wins over a conflict', () => {
  const bad = { facts: facts({ mergeable: 'CONFLICTING' }) };
  const cases = [
    [{}, 'ready', /checks green$/],
    [{ facts: facts({ draft: true }) }, 'ready', /mark it ready first/],
    [bad, 'conflict', /conflicts with main/],
    [{ ...bad, line: 'wait' }, 'testing', /wait for a free slot · conflicts with main/],
    [{ line: 'run' }, 'testing', /tests run/],
    [{ ...bad, busy: true }, 'working', /conflicts with main/],
    [{ ...bad, prUpdate: { state: 'queued' } }, 'updating', /next check/],
    [{ ...bad, prUpdate: { state: 'stopped' } }, 'conflict', /merge-parent/],
    [{ busy: true, chatWaits: 1 }, 'answer', /chat asks/],
    [{ facts: facts({ failed: [DECISION_CHECK] }) }, 'answer', /open box/],
    [{ facts: facts({ changesRequested: true }) }, 'answer', /reviewer/],
    [{ facts: facts({ failed: [DECISION_CHECK, 'Lint'] }) }, 'failed', /red checks: Lint$/],
    [{ facts: facts({ running: 1 }) }, 'testing', /1 check runs/],
    [{ facts: facts({ mergeable: 'UNKNOWN' }) }, 'checking', /conflicts/],
    [{ facts: facts({ checks: 0 }), repoHasChecks: true }, 'checking', /no check has started/],
    [{ facts: facts({ checks: 0 }), repoHasChecks: false }, 'ready', /no checks/],
    [{ facts: null }, 'checking', /not answered/],
    [{ facts: null, factsError: 'gh is not installed' }, 'checking', /^gh is not installed$/],
    [{ facts: facts({ fork: true }) }, 'fork', /by hand/],
    [{ facts: facts({ state: 'MERGED' }) }, 'closed', /merged/],
  ];
  for (const [over, status, why] of cases) {
    const r = ownStatus(row(1, over));
    assert.equal(r.status, status, JSON.stringify(over));
    assert.match(r.why, why);
    assert.ok(MERGE_STATUS[r.status]);
  }
});

test('the decision check has the name of the job in the workflow file', () => {
  const y = readFileSync(new URL('../../../../.github/workflows/decision-sheet.yml', import.meta.url), 'utf8');
  assert.ok(y.includes('    name: ' + DECISION_CHECK + '\n'));
});

test('mergeQueues: a stuck PR never blocks another target branch or repo', () => {
  const q = mergeQueues([
    row(1544, { base: 'sprint/a', line: 'wait', facts: facts({ mergeable: 'CONFLICTING' }) }), row(1520),
    row(662, { project: 'api', base: 'sprint/a', facts: facts({ failed: [DECISION_CHECK] }) }),
  ], [{ project: 'web', pr: 1544 }, { project: 'api', pr: 662 }, { project: 'web', pr: 1520 }]);
  // the queue with a PR to merge comes first, then the one that waits for an answer
  assert.deepEqual(view(q), ['web>main next 1520: 1520 Ready', 'api>sprint/a next null: 662 Your answer', 'web>sprint/a next null: 1544 Testing']);
  assert.equal(q[1].answer, 662);
});

test('mergeQueues: the conductor order, then the sprint place, then the number; a ready PR passes a stuck one', () => {
  const stuck = facts({ mergeable: 'CONFLICTING' });
  const q = mergeQueues([row(1), row(2, { rank: 3 }), row(3, { rank: 1, facts: stuck }), row(4, { facts: stuck })], [{ project: 'web', pr: 4 }, { project: 'api', pr: 1 }]);
  assert.deepEqual(view(q), ['web>main next 2: 4 Conflict, 3 Conflict, 2 Ready, 1 Ready']);
});

test('mergeQueues: a PR waits for one that it is stacked on, that its plan waits for, or whose change it holds', () => {
  const open = facts({ failed: ['Lint'], files: files(10) });
  const q = mergeQueues([
    row(1, { facts: open }),
    row(2, { base: 'auto/s1' }),
    row(3, { waits: ['web plan s1 merged'] }),
    row(4, { waits: ['api PR #9 merged', 'web plan archived merged'] }),
    row(5, { facts: facts({ files: files(12) }) }),
    row(6, { facts: facts({ files: files(4) }) }),
    row(9, { project: 'api', facts: open }),
  ], []);
  assert.deepEqual(view(q), ['web>main next 6: 1 Red checks, 2 After #1, 3 After #1, 4 After api #9, 5 After #1, 6 Ready', 'api>main next null: 9 Red checks']);
  // a merged parent does not hold any more
  const done = mergeQueues([row(1, { facts: facts({ state: 'MERGED', files: files(10) }) }), row(5, { facts: facts({ files: files(12) }) }), row(3, { waits: ['web plan s1 merged'] })], []);
  assert.equal(done[0].next, 3);
  assert.deepEqual(done[0].prs.map((x) => x.label), ['Closed', 'Ready', 'Ready']);
  // an answer that cannot be used yet is not "answer next"
  const ans = mergeQueues([row(1, { facts: open }), row(2, { base: 'auto/s1', facts: facts({ failed: [DECISION_CHECK] }) })], []);
  assert.equal(ans[0].answer, null);
  assert.match(ans[0].prs[1].why, /after #1$/);
});

test('mergeQueues: two PRs stacked on each other end, and no PR is next', () => {
  const q = mergeQueues([row(1, { base: 'auto/s2' }), row(2, { base: 'auto/s1' })], []);
  assert.ok(q.every((x) => x.next === null));
});

test('heldFiles: half of the earlier files, at least three, and the common files do not count', () => {
  assert.equal(heldFiles(files(70), files(112, 2)), 68);
  assert.equal(heldFiles(files(70), files(18)), 0);
  assert.equal(heldFiles(files(2), files(9)), 0);
  const common = ['package.json', 'changelog.d/a.yaml', '.plans/done/a.md', 'package-lock.json'];
  assert.equal(heldFiles(common, common), 0);
  assert.equal(heldFiles(null, null), 0);
});

test('sprintRanks: the first place of a plan in the live sprints', () => {
  const s = (status, ...slugs) => ({ status, tickets: slugs.map((slug) => ({ plans: [{ project: 'web', slug }] })) });
  assert.deepEqual([...sprintRanks([s('ended', 'x'), s('active', 'a', 'b'), s('paused', 'b', 'c')])], [['web/a', 0], ['web/b', 1], ['web/c', 1001]]);
  assert.equal(sprintRanks(undefined).size, 0);
});
