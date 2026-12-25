// Tests of the rules of the merge list (merge-list.mjs): who waits for a PR, and the order of the PRs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseWaitsFor } from '../../core/watch.mjs';
import { waitTargets, waitersOf, mergeOrder } from './merge-list.mjs';

const PROJECTS = [{ name: 'acme-web', short: 'web' }, { name: 'acme-api', short: 'x' }, { name: 'beta-app', short: 'x' }];
const SHA = 'a'.repeat(40);
const waitsOf = (...lines) => parseWaitsFor('# Plan: A\n\n' + lines.map((l) => '- **Waits for**: ' + l).join('\n') + '\n\n## Goal\n');
const day = (d) => `2026-12-${String(d).padStart(2, '0')}T10:00:00Z`;
/** One PR of the list; its plan has the slug `p<number>`. */
const item = (project, number, o = {}) => ({ id: project + '/pull/' + number, refs: [project + '#' + number], branch: 'auto/p' + number,
  project, slug: 'p' + number, pr: { number, createdAt: day(1) }, ...o });
const plan = (project, slug, o = {}) => ({ project, slug, title: 'Plan ' + slug, pr: null, targets: [], ...o });
/** `n` plans that wait for the PR `ref`. */
const waiting = (n, ref) => Array.from({ length: n }, (_, i) => plan('acme-api', 'w' + i + '-' + ref, { targets: [ref] }));
const list = (items, plans, orders = []) => mergeOrder(items, waitersOf(items, plans), orders,
  (project, slug) => plans.find((p) => p.project === project && p.slug === slug)?.pr?.number || null);
const names = (rows) => rows.map((r) => r.project + '#' + r.pr.number);

// --- waitTargets ---

test('waitTargets: a PR line, a plan line and a short name each give the PR', () => {
  const prOf = (project, slug) => (project === 'acme-web' && slug === '20261220-100000-a' ? 9 : null);
  for (const line of ['acme-web PR #9 merged', 'acme-web plan 20261220-100000-a merged', 'web PR #9 merged'])
    assert.deepEqual(waitTargets(waitsOf(line), PROJECTS, prOf), ['acme-web#9'], line);
  assert.deepEqual(waitTargets(waitsOf('web PR #9 merged', 'acme-web plan 20261220-100000-a merged'), PROJECTS, prOf), ['acme-web#9']);
});

test('waitTargets: a line that names no known PR gives nothing', () => {
  assert.deepEqual(waitTargets(null, PROJECTS, () => 9), []);
  for (const line of ['other PR #9 merged', 'x PR #9 merged', 'x plan 20261220-100000-a merged', 'some day', 'submodule contracts contains abcdef1'])
    assert.deepEqual(waitTargets(waitsOf(line), PROJECTS, () => 9), [], line);
  assert.deepEqual(waitTargets(waitsOf('web plan 20261220-100000-b merged'), PROJECTS, () => null), []);
});

// --- waitersOf ---

test('waitersOf: a plan with two reasons counts one time, and a plan never waits for its own PR', () => {
  const nine = item('acme-web', 9, { branch: 'feat/export' });
  const both = plan('acme-web', 's', { targets: ['acme-web#9'], pr: { number: 12, state: 'OPEN', base: 'feat/export', head: SHA } });
  const self = plan('acme-web', 'p9', { targets: ['acme-web#9'], pr: { number: 9, state: 'OPEN', base: 'main', head: SHA } });
  assert.deepEqual(waitersOf([nine], [both, self]).get(nine.id), [{ project: 'acme-web', slug: 's', title: 'Plan s' }]);
});

test('waitersOf: the base branch counts only in the same repo and only for an open PR', () => {
  const nine = item('acme-web', 9);
  const on = (project, state) => plan(project, 's', { pr: { number: 12, state, base: 'auto/p9', head: SHA } });
  assert.equal(waitersOf([nine], [on('acme-web', 'OPEN')]).get(nine.id).length, 1);
  assert.equal(waitersOf([nine], [on('acme-api', 'OPEN')]).get(nine.id).length, 0);
  assert.equal(waitersOf([nine], [on('acme-web', 'CLOSED')]).get(nine.id).length, 0);
  // a second project of the same repo has the same branches
  const shared = item('acme-web', 9, { refs: ['acme-web#9', 'acme-copy#9'] });
  assert.equal(waitersOf([shared], [on('acme-copy', 'OPEN')]).get(shared.id).length, 1);
});

test('waitersOf: a PR into the sprint branch does not wait for the merge-back PR', () => {
  const back = item('acme-web', 50, { slug: null, branch: null });
  const into = plan('acme-web', 's', { pr: { number: 12, state: 'OPEN', base: 'sprint/export', head: SHA } });
  assert.deepEqual(waitersOf([back], [into]).get(back.id), []);
});

test('waitersOf and mergeOrder: a wait and a saved order that name the second project of a repo count', () => {
  const nine = item('acme-web', 9, { refs: ['acme-web#9', 'acme-copy#9'] }), ten = item('acme-web', 10);
  const rows = list([ten, nine], [plan('acme-api', 's', { targets: ['acme-copy#9'] })]);
  assert.deepEqual(names(rows), ['acme-web#9', 'acme-web#10']);
  assert.equal(rows[0].waiting.length, 1);
  assert.deepEqual(names(list([item('acme-web', 8), nine], [], [[{ project: 'acme-copy', pr: 9 }, { project: 'acme-web', pr: 8 }]])), ['acme-web#9', 'acme-web#8']);
});

// --- mergeOrder ---

test('mergeOrder: more waiting plans, then the older PR, then the project and the number; no time is last', () => {
  const items = [item('acme-web', 1, { pr: { number: 1, createdAt: null } }), item('acme-web', 3, { pr: { number: 3, createdAt: day(5) } }),
    item('beta-app', 2, { pr: { number: 2, createdAt: day(3) } }), item('acme-web', 4, { pr: { number: 4, createdAt: day(3) } }),
    item('acme-web', 9, { pr: { number: 9, createdAt: day(9) } })];
  const rows = list(items, waiting(2, 'acme-web#9'));
  assert.deepEqual(names(rows), ['acme-web#9', 'acme-web#4', 'beta-app#2', 'acme-web#3', 'acme-web#1']);
  assert.deepEqual(rows.map((r) => r.before), [null, null, null, null, null]);
  assert.equal(rows[0].waiting.length, 2);
});

test('mergeOrder: a PR before an important PR moves up with it and names it', () => {
  const items = [item('acme-web', 3), item('acme-web', 2), item('acme-web', 1)];
  const plans = [...waiting(3, 'acme-web#2'), ...waiting(2, 'acme-web#3')];
  const rows = list(items, plans, [[{ project: 'acme-web', pr: 1 }, { project: 'acme-web', pr: 2 }]]);
  assert.deepEqual(names(rows), ['acme-web#1', 'acme-web#2', 'acme-web#3']);
  assert.deepEqual(rows.map((r) => r.before), [{ project: 'acme-web', number: 2 }, null, null]);
});

test('mergeOrder: a PR whose plan waits for another PR comes after it, also with more waiting plans', () => {
  const items = [item('acme-web', 12), item('acme-web', 9)];
  const child = plan('acme-web', 'p12', { pr: { number: 12, state: 'OPEN', base: 'auto/p9', head: SHA } });
  const plans = [child, ...waiting(5, 'acme-web#12')];
  const rows = list(items, plans);
  assert.deepEqual(names(rows), ['acme-web#9', 'acme-web#12']);
  assert.deepEqual(rows.map((r) => [r.waiting.length, r.before]), [[1, { project: 'acme-web', number: 12 }], [5, null]]);
  // the saved order goes in first, so the wait rule against it is left out
  assert.deepEqual(names(list(items, plans, [[{ project: 'acme-web', pr: 12 }, { project: 'acme-web', pr: 9 }]])), ['acme-web#12', 'acme-web#9']);
});

test('mergeOrder: a wait of a plan in the second project of a repo orders the row of the first project', () => {
  const two = item('acme-web', 2, { refs: ['acme-web#2', 'acme-copy#2'] });
  const one = item('acme-web', 1, { refs: ['acme-web#1', 'acme-copy#1'] });
  const copy = plan('acme-copy', 'other', { targets: ['acme-copy#1'], pr: { number: 2, state: 'OPEN', base: 'main', head: SHA } });
  // PR 2 has the most waiting plans, so only the wait of its own plan puts PR 1 before it
  assert.deepEqual(names(list([two, one], [copy, ...waiting(3, 'acme-web#2')])), ['acme-web#1', 'acme-web#2']);
});

test('mergeOrder: circles, repeats and unknown PRs give each PR one time, and the input order does not matter', () => {
  const items = [item('acme-web', 1), item('acme-web', 2), item('beta-app', 3), item('beta-app', 4)];
  const ref = (s) => { const [project, pr] = s.split('#'); return { project, pr: +pr }; };
  const orders = [['acme-web#1', 'acme-web#77', 'beta-app#3', 'acme-web#1'].map(ref), ['beta-app#3', 'acme-web#1'].map(ref)];
  // 2 and 4 wait for each other
  const own = (number) => ({ pr: { number, state: 'OPEN', base: 'main', head: SHA } });
  const plans = [plan('acme-web', 'p2', { targets: ['beta-app#4'], ...own(2) }), plan('beta-app', 'p4', { targets: ['acme-web#2'], ...own(4) })];
  const rows = list(items, plans, orders);
  assert.deepEqual(names(rows), ['acme-web#2', 'beta-app#4', 'acme-web#1', 'beta-app#3']);
  assert.deepEqual(list([...items].reverse(), [...plans].reverse(), orders).map((r) => [r.id, r.before]), rows.map((r) => [r.id, r.before]));
});
