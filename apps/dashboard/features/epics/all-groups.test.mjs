// Tests of the view of all groups (all-groups.mjs): the merge list, the slots and the blocked plans.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseWaitsFor } from '../../core/watch.mjs';
import { allGroupsView } from './all-groups.mjs';

const NOW = new Date(2026, 11, 23, 12, 0, 0).getTime();
const at = (d) => `2026-12-${d}T10:00:00Z`;
const url = (repo, n) => 'https://github.com/example/' + repo + '/pull/' + n;
const plan = (slug, o = {}) => ({ slug, title: 'Plan ' + slug, run: null, live: false, launch: null, waits: null, pr: null, chatWaits: 0, status: null, hold: null, ...o });
const prOf = (repo, number, o = {}) => ({ number, state: 'OPEN', url: url(repo, number), base: 'main', head: 'a'.repeat(40), createdAt: at(20), title: 'PR title ' + number, ...o });
const proj = (name, group, plans = [], o = {}) => ({ name, group, short: '', issuesUrl: 'https://github.com/example/' + name + '/issues/', hasPipeline: true, prError: '', plans, ...o });
const running = (age) => ({ run: { status: 'RUNNING', outcome: 'running' }, reportAt: NOW - age });

/** The view of the projects `state`; `o.files` are the `Waits for:` lines per slug, `o.branches` the PRs per branch. */
function view(state, o = {}) {
  const { files = {}, branches = {}, bullets = [], shares, ...rest } = o;
  const calls = { waits: [], bullets: [] };
  const out = allGroupsView({
    projects: state, state, epics: { epics: [] }, questions: [],
    shares: shares || { maxRuns: 3, groups: [...new Set(state.filter((p) => p.hasPipeline).map((p) => p.group))].map((group) => ({ group, weight: 1, slots: 2 })) },
    sprints: new Map(), brief: (s) => ({ name: s.name }), orders: new Map(),
    waitsOf: (project, slug) => { calls.waits.push(slug); return files[slug] ? parseWaitsFor('# Plan: A\n\n- **Waits for**: ' + files[slug] + '\n') : null; },
    prOfBranch: (project, branch) => branches[branch] || null,
    branchOf: (project, number) => Object.keys(branches).find((b) => branches[b].number === number) || null,
    poHold: (project, slug) => { calls.bullets.push(slug); return bullets.includes(slug); },
    now: NOW, staleMs: 3600000, ...rest,
  });
  return { ...out, calls };
}
const numbers = (v) => v.merge.map((m) => m.pr.number);

// --- the merge list ---

test('the merge list has only the open PRs that wait for the owner', () => {
  const v = view([proj('acme-web', 'acme', [
    plan('a', { pr: prOf('acme-web', 1) }),
    plan('b', { pr: prOf('acme-web', 2), live: true }),
    plan('c', { pr: prOf('acme-web', 3), archived: true }),
    plan('d', { pr: prOf('acme-web', 4, { state: 'CLOSED' }) }),
    plan('e', { pr: prOf('acme-web', 5), master: true }),
    plan('f', { run: { status: 'NEEDS DECISION', outcome: 'needs-you' } }),
  ])]);
  assert.deepEqual(v.merge, [{ kind: 'plan', project: 'acme-web', group: 'acme', slug: 'a', title: 'Plan a',
    pr: { number: 1, url: url('acme-web', 1), createdAt: at(20) }, waiting: [], before: null }]);
});

test('a merge-back PR is in the list until the PR list says that it is not open', () => {
  const sprint = (...repos) => new Map([['acme', [{ name: 'export', mergeBack: { repos } }, { name: 'live' }]]]);
  const back = (result, number) => ({ project: 'acme-web', base: 'main', result, number, url: url('acme-web', number) });
  const state = [proj('acme-web', 'acme')];
  const row = (o) => view(state, o).merge.map((m) => [m.kind, m.slug, m.title, m.pr.createdAt]);
  assert.deepEqual(row({ sprints: sprint(back('opened', 50)) }), [['sprint', null, 'Merge-back of sprint export', null]]);
  assert.deepEqual(row({ sprints: sprint(back('open', 50)), branches: { 'sprint/export': prOf('acme-web', 50) } }), [['sprint', null, 'PR title 50', at(20)]]);
  // an older PR of the same branch says nothing about this one
  assert.deepEqual(row({ sprints: sprint(back('open', 50)), branches: { 'sprint/export': prOf('acme-web', 40, { state: 'MERGED' }) } }), [['sprint', null, 'Merge-back of sprint export', null]]);
  assert.deepEqual(row({ sprints: sprint(back('open', 50)), branches: { 'sprint/export': prOf('acme-web', 50, { state: 'MERGED' }) } }), []);
  assert.deepEqual(row({ sprints: sprint(back('merged', 50), { project: 'acme-web', base: 'main', result: 'waits for', cause: 'acme-api' }) }), []);
});

test('an upgrade PR is in the list only for the templates of now', () => {
  const up = (o = {}, run = {}) => view([proj('acme-web', '', [], {
    bootstrapHash: 'h1', upgradeChat: null,
    bootstrapRun: { state: 'pr', hash: 'h1', branch: 'chore/up', pr: { number: 7, url: url('acme-web', 7) }, prState: 'OPEN', ...run }, ...o })],
  { branches: { 'chore/up': prOf('acme-web', 7) } }).merge.map((m) => [m.kind, m.group, m.slug, m.title, m.pr.createdAt]);
  assert.deepEqual(up(), [['upgrade', '', null, 'PR title 7', at(20)]]);
  assert.deepEqual(up({ upgradeChat: { slug: 'up-chat', hash: 'h1', archived: false } })[0][2], 'up-chat');
  assert.deepEqual(up({ upgradeChat: { slug: 'up-chat', hash: 'h1', archived: true } })[0][2], null);
  assert.deepEqual(up({ upgradeChat: { slug: 'up-chat', hash: 'h0', archived: false } })[0][2], null);
  assert.deepEqual(up({}, { branch: 'other' })[0].slice(3), ['Bootstrap upgrade', null]);
  assert.deepEqual(up({ bootstrapHash: 'h2' }), []);
  assert.deepEqual(up({ bootstrapHash: null }), []);
  assert.deepEqual(up({}, { hash: null }), []);
  assert.deepEqual(up({}, { prState: 'MERGED' }), []);
  assert.deepEqual(up({}, { state: 'running' }), []);
});

test('a plan that started counts by the lines of its file and by its base branch', () => {
  const v = view([proj('acme-web', 'acme', [
    plan('a', { pr: prOf('acme-web', 1) }),
    plan('b', { pr: prOf('acme-web', 2), waits: null }),
    plan('c', { live: true }),
    plan('d', { pr: prOf('acme-web', 4, { state: 'MERGED' }) }),
    plan('e', { archived: true }),
    plan('f', { pr: prOf('acme-web', 6, { base: 'feat/a' }), live: true }),
  ])], { files: { b: 'acme-web PR #1 merged', c: 'acme-web plan a merged', d: 'acme-web PR #1 merged', e: 'acme-web PR #1 merged' }, branches: { 'feat/a': prOf('acme-web', 1) } });
  assert.deepEqual(numbers(v), [1, 2]);
  assert.deepEqual(v.merge[0].waiting.map((w) => w.slug), ['b', 'c', 'f']);
  assert.deepEqual(v.calls.waits, ['a', 'b', 'c', 'f']);
});

test('one PR of two projects gives one row of the first project, and the saved order counts only for its own group', () => {
  const same = { issuesUrl: 'https://github.com/Example/acme-web/issues/' };
  const state = [proj('acme-web', 'acme', [plan('a', { pr: prOf('acme-web', 1) }), plan('z', { pr: prOf('acme-web', 9, { createdAt: at(22) }) })]),
    proj('acme-copy', 'acme', [plan('a', { pr: prOf('acme-web', 1) })], same), proj('beta-app', 'beta')];
  assert.deepEqual(view(state).merge.map((m) => [m.project, m.pr.number]), [['acme-web', 1], ['acme-web', 9]]);
  const order = [{ project: 'acme-web', pr: 9 }, { project: 'acme-copy', pr: 1 }];
  assert.deepEqual(numbers(view(state, { orders: new Map([['acme', order]]) })), [9, 1]);
  assert.deepEqual(numbers(view(state, { orders: new Map([['beta', order]]) })), [1, 9]);
});

test('the first project of the registry owns a PR also when its row is of another kind', () => {
  const same = { issuesUrl: 'https://github.com/example/acme-web/issues/' };
  const up = { bootstrapHash: 'h1', bootstrapRun: { state: 'pr', hash: 'h1', branch: 'chore/up', pr: { number: 7, url: url('acme-web', 7) }, prState: 'OPEN' } };
  const first = proj('acme-web', 'acme', [], up), second = proj('acme-copy', 'beta', [plan('a', { pr: prOf('acme-web', 7) })], same);
  const rows = (state) => view(state).merge.map((m) => [m.kind, m.project, m.group]);
  assert.deepEqual(rows([first, second]), [['upgrade', 'acme-web', 'acme']]);
  assert.deepEqual(rows([second, first]), [['plan', 'acme-copy', 'beta']]);
});

test('a plan of the second project of a repo that waits for a PR puts its own PR after it', () => {
  const same = { issuesUrl: 'https://github.com/example/acme-web/issues/' };
  const state = [proj('acme-web', 'acme', [plan('a', { pr: prOf('acme-web', 1, { createdAt: at(22) }) }), plan('b', { pr: prOf('acme-web', 2) }),
    plan('c', { live: true }), plan('d', { live: true })]), proj('acme-copy', 'acme', [plan('x', { pr: prOf('acme-web', 2) })], same)];
  const files = { x: 'acme-web PR #1 merged', c: 'acme-web PR #2 merged', d: 'acme-web PR #2 merged' };
  assert.deepEqual(numbers(view(state, { files })), [1, 2]);
});

// --- the groups ---

test('the used slots are the plans that run now by the rule of the launch gate', () => {
  const v = view([
    proj('acme-web', 'acme', [plan('a', { live: true }), plan('b', running(30000)), plan('c', running(90000)), plan('d', { launch: { state: 'queued' } }),
      plan('e', { live: true, archived: true })]),
    proj('odd', 'constructor', [plan('x', { live: true })]),
  ]);
  assert.deepEqual(v.groups.map((g) => [g.group, g.owned, g.used, g.running.map((p) => p.slug)]), [['acme', 2, 2, ['a', 'b']], ['constructor', 2, 1, ['x']]]);
  assert.deepEqual([v.at, v.maxRuns], [NOW, 3]);
});

test('the blocked plans have the reason of the epics, and a plan that only did not start is not blocked', () => {
  const met = [{ met: true, text: 'acme-web PR #1 merged' }];
  const v = view([proj('acme-web', 'acme', [
    plan('failed', { run: { status: 'FAILED: verify', outcome: 'failed' } }),
    plan('closed', { pr: prOf('acme-web', 2, { state: 'CLOSED' }) }),
    plan('waiting', { waits: [{ met: false, text: 'acme-web PR #1 merged' }] }),
    plan('line', { launch: { state: 'queued', reason: 'all run slots are in use' } }),
    plan('ready', { waits: met }),
    plan('asked'), plan('bullet'), plan('new'), plan('parked', { status: 'parked' }),
    plan('merged', { pr: prOf('acme-web', 3, { state: 'MERGED' }) }),
    plan('live', { live: true }), plan('owner', { pr: prOf('acme-web', 4) }), plan('parent', { kids: 2, waits: [{ met: false, text: 'x' }] }),
  ])], { bullets: ['bullet', 'failed'], questions: [{ state: 'open', kind: 'blocking', project: 'acme-web', plan: 'asked' }] });
  assert.deepEqual(v.groups[0].blocked.map((b) => [b.slug, b.reason]), [
    ['failed', 'the run failed: FAILED: verify'], ['closed', 'PR #2 was closed without a merge'], ['waiting', 'waits for acme-web PR #1 merged'],
    ['line', 'all run slots are in use'], ['ready', 'starts at the next watcher check'], ['asked', 'waits for the PO'], ['bullet', 'waits for the PO']]);
  // the file of a plan with a run is not read for its bullets
  assert.equal(v.calls.bullets.includes('failed'), false);
});

test('a group with no pipeline project is last, and a sprint list that cannot be read is marked', () => {
  const v = view([proj('docs', 'aaa', [], { hasPipeline: false }), proj('notes', '', [], { hasPipeline: false, prError: 'no login' }), proj('beta-app', 'beta'), proj('acme-web', 'acme')], {
    shares: { maxRuns: 3, groups: [{ group: 'beta', weight: 2, slots: 2 }, { group: 'acme', weight: 1, slots: 1 }] },
    sprints: new Map([['beta', null], ['acme', [{ name: 'export' }]], ['aaa', []]]),
  });
  assert.deepEqual(v.groups.map((g) => [g.group, g.owned, g.sprintError, g.sprints]),
    [['beta', 2, true, []], ['acme', 1, false, [{ name: 'export' }]], ['aaa', null, false, []], ['', null, false, []]]);
  assert.deepEqual(v.prErrors, [{ project: 'notes', error: 'no login' }]);
});
