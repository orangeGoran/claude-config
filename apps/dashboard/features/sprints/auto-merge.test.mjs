// Unit tests of apps/dashboard/features/sprints/auto-merge.mjs, the pure rules of the merge setting of a sprint.
//
//   node --test apps/dashboard/features/sprints/auto-merge.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sprintOk, mergeCandidates, localHold, questionUrls, questionHold, parsePrView, prHold, newestChecks, needsYouHold, PR_VIEW_FIELDS } from './auto-merge.mjs';
import { taskLines } from '../pr/routes.mjs';
import { ownerQuestions, poQuestions } from '../conductor/conductor.mjs';
import { repoOf } from '../../core/groups.mjs';

const REPO = 'example/acme-api';
const prUrl = (n) => 'https://github.com/' + REPO + '/pull/' + n;
const issueUrl = (n) => 'https://github.com/' + REPO + '/issues/' + n;
const SHEET = ['<!-- decision-sheet:start v1 -->', '## Needs you', 'Status: ready', '', 'Needs you: none.', '<!-- decision-sheet:end -->', '', '## After merge', 'None'].join('\n');
const T1 = '2026-12-24T10:00:00Z', T2 = '2026-12-24T10:05:00Z';
const run = (conclusion, over = {}) => ({ __typename: 'CheckRun', name: 'test', workflowName: 'CI', status: 'COMPLETED', conclusion, startedAt: T1, ...over });
const status = (state, over = {}) => ({ __typename: 'StatusContext', context: 'lint', state, startedAt: T1, ...over });
const pr = (over = {}) => ({ number: 7, url: prUrl(7), title: 'Try out', body: SHEET, state: 'OPEN', isDraft: false, isCrossRepository: false,
  baseRefName: 'sprint/try-out', headRefName: 'auto/w1', headRefOid: 'a'.repeat(40), mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN',
  reviewDecision: '', statusCheckRollup: [run('SUCCESS')], ...over });
const hold = (over = {}, opts = {}) => {
  const p = pr(over);
  return prHold(p, { sprint: 'try-out', plan: 'w1', base: 'main', boxes: taskLines(p.body), reportAsks: false, ...opts });
};

const sprint = (over = {}, name = 'try-out') => ({ name, sprint: { status: 'active', errors: [], kind: 'long', ...over } });
const planRow = (over = {}) => ({ slug: 'w1', sprint: 'try-out', live: false, run: { status: 'PR OPEN — ' + prUrl(7), finishDone: true },
  pr: { number: 7, state: 'OPEN', url: prUrl(7) }, ...over });
const candidates = (p = planRow(), s = sprint(), base = 'main') =>
  mergeCandidates([{ name: 'acme-api', issuesUrl: 'https://github.com/' + REPO + '/issues/', plans: [p] }], [s], repoOf, () => base);

test('mergeCandidates: the PR of an active sprint with a branch', () => {
  assert.deepEqual(candidates(), [{ key: REPO + '#7', repo: REPO, number: 7, url: prUrl(7), sprint: 'try-out', project: 'acme-api', plan: 'w1', finishDone: true }]);
  // an unfinished run stays a candidate: localHold() gives its reason
  assert.equal(candidates(planRow({ run: { status: 'PR OPEN', finishDone: false } }))[0].finishDone, false);
});

test('mergeCandidates: no candidate for another sprint state, a live run or a PR that is not open', () => {
  for (const s of [{ status: 'paused' }, { status: 'ended' }, { status: 'proposed' }, { errors: ['bad line'] }, { kind: 'base' }])
    assert.deepEqual(candidates(planRow(), sprint(s)), [], JSON.stringify(s));
  assert.deepEqual(candidates(planRow(), sprint(), 'sprint/try-out'), []);
  assert.deepEqual(candidates(planRow(), sprint(), null), []);
  for (const p of [{ live: true }, { sprint: null }, { sprint: 'other' }, { run: null }, { run: { status: 'RUNNING' } }, { pr: null }, { pr: { number: 7, state: 'MERGED' } }])
    assert.deepEqual(candidates(planRow(p)), [], JSON.stringify(p));
  assert.equal(sprintOk(null, 'main'), false);
});

test('prHold: the good PR passes, and one changed field gives exactly its reason', () => {
  assert.equal(hold(), null);
  assert.equal(hold({ mergeStateStatus: 'HAS_HOOKS' }), null);
  const cases = [
    [{ state: 'MERGED' }, 'the PR is not open'],
    [{ isCrossRepository: true }, 'the PR comes from a fork'],
    [{ baseRefName: 'main' }, 'its base is main, not sprint/try-out'],
    [{ baseRefName: 'sprint/other' }, 'its base is sprint/other, not sprint/try-out'],
    [{ headRefName: 'auto/w2' }, 'its branch is not auto/w1'],
    [{ headRefOid: 'abc' }, 'its last commit is not known'],
    [{ reviewDecision: 'CHANGES_REQUESTED' }, 'a reviewer asks for changes'],
    [{ body: SHEET + '\n- [ ] 4. An item' }, '1 box in the PR has no tick'],
    [{ statusCheckRollup: [run('SUCCESS'), run('FAILURE', { name: 'lint' }), run('TIMED_OUT', { name: 'e2e' })] }, 'failed checks: lint, e2e'],
    [{ statusCheckRollup: [run('SUCCESS'), run('', { name: 'lint', status: 'IN_PROGRESS' })] }, 'a check runs'],
    [{ mergeable: 'CONFLICTING' }, 'the PR has a conflict'],
    [{ mergeable: 'UNKNOWN' }, 'GitHub still checks for a conflict'],
    [{ mergeStateStatus: 'BLOCKED' }, 'GitHub does not allow the merge now (blocked)'],
  ];
  for (const [over, reason] of cases) assert.equal(hold(over), reason, JSON.stringify(over));
  assert.equal(hold({}, { base: 'sprint/try-out' }), 'the sprint branch is the base branch');
  // GitHub gives a draft its own merge state, so that state does not hold it
  assert.equal(hold({ isDraft: true, mergeStateStatus: 'DRAFT' }), null);
});

test('prHold: at least one passed check, and an unknown state holds', () => {
  assert.equal(hold({ statusCheckRollup: null }), 'the PR has no check');
  assert.equal(hold({ statusCheckRollup: [] }), 'the PR has no check');
  assert.equal(hold({ statusCheckRollup: [run('SKIPPED'), run('NEUTRAL', { name: 'lint' })] }), 'no check has passed');
  assert.equal(hold({ statusCheckRollup: [run('SKIPPED'), run('SUCCESS', { name: 'lint' })] }), null);
  assert.equal(hold({ statusCheckRollup: [status('SUCCESS')] }), null);
  assert.equal(hold({ statusCheckRollup: [run('SUCCESS'), status('PENDING')] }), 'a check runs');
  assert.equal(hold({ statusCheckRollup: [run('SUCCESS'), status('ERROR')] }), 'failed checks: lint');
  assert.equal(hold({ statusCheckRollup: [run('SUCCESS'), run('NEW_WORD', { name: 'lint' })] }), 'failed checks: lint');
  assert.equal(hold({ statusCheckRollup: [run('SUCCESS'), run('SUCCESS', { name: 'lint', status: 'NEW_WORD' })] }), 'failed checks: lint');
});

test('newestChecks: the newest run of a check counts, and the worse one when the time does not decide', () => {
  const one = (...list) => { const r = newestChecks(list); assert.equal(r.length, 1); return r[0].result; };
  const running = (over) => run('', { status: 'IN_PROGRESS', ...over });
  assert.equal(one(run('FAILURE'), run('SUCCESS', { startedAt: T2 })), 'success');
  assert.equal(one(run('SUCCESS', { startedAt: T2 }), run('CANCELLED')), 'success');
  assert.equal(one(run('SUCCESS'), run('FAILURE', { startedAt: T2 })), 'failed');
  assert.equal(one(run('SUCCESS'), running({ startedAt: T2 })), 'running');
  assert.equal(one(run('SUCCESS'), run('FAILURE')), 'failed');
  assert.equal(one(run('FAILURE'), run('SUCCESS')), 'failed');
  // a queued run has no start time (null, or year 1): a later timed success does not hide it
  for (const startedAt of [null, '0001-01-01T00:00:00Z'])
    assert.equal(one(run('FAILURE'), run('', { status: 'QUEUED', startedAt }), run('SUCCESS', { startedAt: T2 })), 'running');
  assert.equal(one(status('FAILURE'), status('SUCCESS', { startedAt: T2 })), 'success');
  // the same name in two workflows is two checks
  assert.equal(newestChecks([run('SUCCESS'), run('FAILURE', { workflowName: 'Nightly' })]).length, 2);
  // with no workflow name two apps can use the same check name: a later success does not hide a failed or running check
  for (const workflowName of ['', undefined]) {
    assert.equal(one(run('FAILURE', { workflowName }), run('SUCCESS', { workflowName, startedAt: T2 })), 'failed');
    assert.equal(one(running({ workflowName }), run('SUCCESS', { workflowName, startedAt: T2 })), 'running');
    assert.equal(one(run('SUCCESS', { workflowName }), run('SUCCESS', { workflowName, startedAt: T2 })), 'success');
  }
});

test('parsePrView: null for bad JSON, a missing or wrong field, and another repo', () => {
  assert.equal(parsePrView(JSON.stringify(pr()), 'Example/Acme-API').number, 7);
  assert.ok(parsePrView(JSON.stringify(pr({ reviewDecision: null, statusCheckRollup: null })), REPO));
  for (const t of ['', 'no json', 'null', '[]']) assert.equal(parsePrView(t, REPO), null);
  for (const k of PR_VIEW_FIELDS.split(',')) {
    const p = pr();
    delete p[k];
    assert.equal(parsePrView(JSON.stringify(p), REPO), null, k + ' missing');
    assert.equal(parsePrView(JSON.stringify(pr({ [k]: { a: 1 } })), REPO), null, k + ' wrong type');
  }
  assert.equal(parsePrView(JSON.stringify(pr()), 'example/other'), null);
  assert.equal(parsePrView(JSON.stringify(pr({ number: 8 })), REPO), null);
});

test('needsYouHold: what passes and what holds', () => {
  const h = (body, asks = false) => needsYouHold(body, taskLines(body), asks);
  const sheet = (...lines) => ['<!-- decision-sheet:start v1 -->', '## Needs you', ...lines, '<!-- decision-sheet:end -->', '## Findings', 'None'].join('\n');
  assert.equal(h(SHEET), null);
  assert.equal(h(SHEET.replaceAll('\n', '\r\n')), null);
  assert.equal(h('## Needs you\n\nNone\n\n## Findings\ntext'), null);
  assert.equal(h('## Needs you\nNeeds you: none.\n'), null);
  assert.equal(h(sheet('Status: answered', '- [x] 1. Keep the name?', '- [X] 2. Keep the color?')), null);
  assert.equal(h(sheet('- [x] 1. Keep the name?', '- [ ] 2. Keep the color?')), '1 box in the PR has no tick');
  assert.equal(h(SHEET + '\n- [ ] a\n- [ ] b'), '2 boxes in the PR have no tick');
  assert.equal(h(sheet('Status: ready', 'Your path to merge:', '1. Merge.')), 'the "Needs you" section of the PR is not complete');
  const none = 'the PR has no "Needs you" section', ask = 'questions with no decision sheet: merge it yourself';
  assert.equal(h(''), none);
  assert.equal(h('## Summary\ntext'), none);
  assert.equal(h('<!--\n## Needs you\nNone\n-->'), none);
  assert.equal(h('```\n## Needs you\nNone\n```'), none);
  assert.equal(h('## Needs you\nWhich name do we keep?'), ask);
  assert.equal(h('## Needs you\nNone\nWhich name do we keep?'), ask);
  assert.equal(h('## Needs you\nNone', true), ask);
  // only a whole marker pair around the section is a decision sheet
  const start = '<!-- decision-sheet:start v1 -->\n', end = '<!-- decision-sheet:end -->\n', needs = '## Needs you\nNeeds you: none.\n';
  assert.equal(h(start + needs + end, true), null);
  assert.equal(h(start + needs, true), ask, 'no end marker');
  assert.equal(h(needs + end, true), ask, 'no start marker');
  assert.equal(h(end + needs + start, true), ask, 'markers in the wrong order');
  assert.equal(h(needs + '## Other\n' + start + 'text\n' + end, true), ask, 'the pair is after the section');
  assert.equal(h(start + 'text\n' + end + needs, true), ask, 'the pair is before the section');
  assert.equal(h(start + '## Needs you\nWhich name do we keep?\n' + end + '- [x] a done task\n'), 'the "Needs you" section of the PR is not complete');
  // a marker in a code fence is no decision sheet
  assert.equal(h('```\n<!-- decision-sheet:start v1 -->\n```\n## Needs you\n- [x] Keep the name?'), ask);
});

const local = (over = {}) => localHold({ finishDone: true, fast: false, report: '# Run\n', planText: '# Plan\n', readers: { ownerQuestions, poQuestions }, ...over });
const finish = (...lines) => '# Run\n\n## Finish\n' + lines.join('\n') + '\n\n## Other\n- q9: not a question | open\n';

test('localHold: one case per reason', () => {
  assert.equal(local(), null);
  assert.equal(local({ report: null }), 'the run report cannot be read');
  assert.equal(local({ planText: null }), 'the plan cannot be read');
  assert.equal(local({ finishDone: false }), 'the finish step of the run is not done');
  assert.equal(local({ finishDone: false, fast: true }), null);
  assert.equal(local({ planText: '## Questions for the owner\n\n- Which name?\n' }), 'the plan has an open question for the owner');
  assert.equal(local({ planText: '## Questions for the PO\n\n- **Q1:** Which name | A: x | B: y\n' }), 'the plan has an open question for the PO');
  assert.equal(local({ report: finish('- q1: Which name? | ' + issueUrl(50)) }), null);
  assert.equal(local({ report: finish('- q1: Which name? | ' + issueUrl(41) + '#issuecomment-1') }), null);
  assert.equal(local({ report: finish('- q1: Which name? | in the PR body (no ticket)') }), 'a PO question is only in the PR: merge it yourself');
  for (const r of ['open', 'needs you (no login)', '(comment: old gh)', 'failed (see ' + issueUrl(5) + ')'])
    assert.equal(local({ report: finish('- q1: Which name? | ' + r) }), 'the PO question q1 is not on GitHub', r);
  // a URL in the question text does not hide the result
  assert.equal(local({ report: finish('- q2: Is | ' + issueUrl(5) + ' right? | failed (HTTP 500)') }), 'the PO question q2 is not on GitHub');
  assert.equal(local({ report: finish('- q3: no result ' + issueUrl(5)) }), 'the PO question q3 is not on GitHub');
});

test('questionUrls: only the results of the Finish section', () => {
  assert.deepEqual(questionUrls(finish('- q1: See ' + issueUrl(5) + ' | ' + issueUrl(50), '- q2: b | open')), [issueUrl(50)]);
  assert.deepEqual(questionUrls(null), []);
});

const KEY = REPO + '#41';
const question = (over = {}) => ({ id: 'q1', project: 'acme-api', plan: 'w1', state: 'answered', url: issueUrl(50), ...over });
const asks = (over = {}) => questionHold({ project: 'acme-api', plan: 'w1', state: { items: [question()] }, reads: [{ key: KEY, slugs: ['w1'] }], limit: 2,
  lists: { [KEY]: { at: 100, error: '', noSubs: false, held: null } }, urls: [issueUrl(50)], since: 100, ...over });
const list = (over) => ({ lists: { [KEY]: { at: 100, error: '', noSubs: false, held: null, ...over } } });

test('questionHold: open, unclear and answered questions', () => {
  assert.equal(asks(), null);
  assert.equal(asks({ state: { items: [question({ state: 'open' })] } }), 'a PO question is open');
  assert.equal(asks({ state: { items: [question({ state: 'unclear' }), question({ id: 'q2', state: 'open' })] } }), '2 PO questions are open');
  // a question of another plan does not hold
  assert.equal(asks({ state: { items: [question(), question({ plan: 'w2', state: 'open', url: issueUrl(51) })] } }), null);
  assert.equal(asks({ state: { items: [] } }), 'a PO question of the run report is not known: ' + issueUrl(50));
});

test('questionHold: a ticket that is not known holds', () => {
  assert.equal(asks({ lists: {} }), 'cannot read the questions of ticket ' + KEY);
  assert.equal(asks(list({ at: 0 })), 'cannot read the questions of ticket ' + KEY);
  assert.equal(asks(list({ error: 'HTTP 500' })), 'cannot read the questions of ticket ' + KEY);
  assert.equal(asks(list({ at: 99 })), 'waits for a new read of the questions of ticket ' + KEY);
  assert.equal(asks(list({ noSubs: true })), 'the questions of ticket ' + KEY + ' are not known');
  assert.equal(asks(list({ held: { 'acme-api': [] } })), 'the questions of ticket ' + KEY + ' are not known');
});

test('questionHold: the ticket limit counts only for the tickets of the plan', () => {
  const others = [{ key: 'a#1', slugs: ['x'] }, { key: 'a#2', slugs: ['y'] }];
  assert.match(asks({ reads: [...others, { key: KEY, slugs: ['w1'] }] }), /too many tickets/);
  // a full group with the ticket of this plan inside the limit does not hold
  assert.equal(asks({ state: { items: [question()], full: true }, reads: [{ key: KEY, slugs: ['w1'] }, ...others] }), null);
  assert.equal(asks({ reads: others, lists: {}, urls: [], state: { items: [] } }), null);
});
