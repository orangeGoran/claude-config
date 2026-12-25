// Unit tests of the merge-back state (merge-back-state.mjs), and of the page texts of a merging sprint
// (sprint-merging.js) and of the sprint errors (sprint-problems.js).
//
//   node --test apps/dashboard/features/sprints/merge-back-state.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { mergeBackState, LOOK_MS } from './merge-back-state.mjs';
import { mergeBack } from './merge-back.mjs';
import { sprintProblems } from './sprint-problems.js';
import { sprintItem, sprintPage } from '../../test/dashboard-page-helpers.mjs';

const DIRS = [];
after(() => { for (const d of DIRS) rmSync(d, { recursive: true, force: true }); });
const ended = (name, over = {}) => ({ name, sprint: { status: 'ended', kind: 'long', errors: [], ...over } });
const OPEN = { done: false, repos: [{ project: 'acme-api', base: 'develop', result: 'open', number: 31, url: 'https://example.test/pr/31' }] };
const DONE = { done: true, repos: [{ project: 'acme-api', base: 'develop', result: 'merged', number: 31, url: 'https://example.test/pr/31' }] };

/** A state in a temporary folder, with a clock and a fake look that gives `t.answer`. */
const make = ({ pipeline = true, lock = true } = {}) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'merge-back-state-'));
  DIRS.push(dir);
  const t = { clock: 1e9, answer: OPEN, looks: [], prLists: {} };
  const ctx = {
    allProjects: () => [{ name: 'acme-api', group: 'acme', hasPipeline: pipeline, root: '/r/acme-api' }], holdsLock: () => lock, prLists: t.prLists,
    loadJson: (f, d) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return d; } },
  };
  t.state = mergeBackState(ctx, { dir: () => dir, now: () => t.clock, look: async (g, n) => { t.looks.push(n); return t.answer; } });
  return t;
};

test('an ended sprint with a branch merges back until every repo is done', async () => {
  const t = make(), s = ended('demo');
  assert.equal(t.state.isMerging('acme', s), true, 'no look yet');
  await t.state.tick('acme', [s]);
  assert.equal(t.state.isMerging('acme', s), true, 'an open PR');
  t.clock += LOOK_MS; t.answer = DONE;
  await t.state.tick('acme', [s]);
  assert.equal(t.state.isMerging('acme', s), false, 'every PR is merged');
  t.clock += LOOK_MS;
  assert.equal(t.state.tick('acme', [s]), null, 'a done sprint gets no more looks');
});

test('a base sprint, a live sprint and a group with no pipeline repo never merge back', () => {
  const t = make();
  assert.equal(t.state.isMerging('acme', ended('demo', { kind: 'short' })), false);
  assert.equal(t.state.isMerging('acme', ended('demo', { status: 'active' })), false);
  assert.equal(make({ pipeline: false }).state.isMerging('acme', ended('demo')), false);
});

test('tick: waits LOOK_MS, but a merged PR in a newer PR list makes a look due at once; no lock, no look', async () => {
  const t = make(), s = ended('demo');
  await t.state.tick('acme', [s]);
  t.clock += 1000;
  t.prLists['/r/acme-api'] = { at: t.clock, allByBranch: { 'sprint/demo': { number: 31, state: 'OPEN' } } };
  assert.equal(t.state.tick('acme', [s]), null);
  t.prLists['/r/acme-api'].allByBranch['sprint/demo'].state = 'MERGED';
  t.answer = DONE;
  await t.state.tick('acme', [s]);
  assert.equal(t.state.isMerging('acme', s), false);
  assert.equal(make({ lock: false }).state.tick('acme', [s]), null);
});

test('a failed walk never replaces a done record; a sprint that is live again loses its record', () => {
  const t = make(), s = ended('demo');
  t.state.save('acme', 'demo', DONE);
  t.state.save('acme', 'demo', { done: false, repos: [{ project: 'acme-api', base: 'develop', result: 'failed', cause: 'x' }] });
  assert.equal(t.state.isMerging('acme', s), false);
  t.state.tick('acme', [ended('demo', { status: 'active' })]);
  assert.deepEqual(t.state.load('acme'), {});
});

test('look opens no PR and starts no suite; a merge-back during the look waits for it', async () => {
  const sha = (c) => c.repeat(40), ghCalls = [], suite = [];
  const git = async (root, a) => ({ ok: true, code: 0, err: '', out: a[0] === 'merge-tree' ? sha('e') + '\n' : a[0] === 'rev-parse' ? sha(String(a[1]).endsWith('^{tree}') ? 'b' : 'a') : '' });
  const ctx = {
    allProjects: () => [{ name: 'acme-api', group: 'acme', hasPipeline: true, root: '/nope/acme-api', issuesUrl: 'x' }], groupChatProj: () => ({}),
    conductorNow: () => ({ ownsConductors: () => true }), dashPushNow: () => ({ busyOf: () => ({ push: false, pulls: 0 }), busySet: () => {} }),
    pipelineBase: () => 'develop', gitIn: git, gitRaw: git, repoOf: () => 'example/acme-api', PR_JQ: '.', listOpenPrs: async () => ({ ok: true, prs: [] }),
    refreshPrList: () => {}, addEvents: () => {},
    gh: async (p, a) => { ghCalls.push(a); return { ok: true, out: a.includes('POST') ? '{"number":31,"url":"u"}' : '[]' }; },
    suiteNow: () => ({ mergeBackRun: (...a) => { suite.push(a[3].peek); return { pass: true }; }, holdText: () => '' }),
  };
  const back = mergeBack(ctx, { load: () => [ended('demo')] });
  const look = back.look('acme', 'demo'), run = back.run({ group: 'acme', name: 'demo' });
  assert.deepEqual((await look).repos.map((r) => r.result), ['no PR yet']);
  assert.equal(ghCalls.filter((a) => a.includes('POST')).length, 0, 'the look opened no PR');
  assert.equal((await run).body.repos[0].result, 'opened');
  assert.deepEqual(suite, [true, false]);
});

test('the page: a merging sprint keeps its pill and card, with its PR, and is not in the history', () => {
  const t = sprintPage(), s = sprintItem({ status: 'merging', kind: 'long', mergeBack: { repos: OPEN.repos } });
  const h = t.checklistHtml({ group: 'acme', projects: [], ledger: { text: '' }, chain: { tickets: [], untracked: [] }, sprints: [s] });
  assert.ok(h.includes('data-ckspr="lang-demo"') && h.includes('<span class="chip warn">merging</span>'));
  assert.ok(h.includes('Merge <a href="https://example.test/pr/31" target="_blank" rel="noopener">PR #31</a> of acme-api into develop.'));
  assert.ok(!h.includes('Sprint history') && !h.includes('data-sprint-act="ended"') && h.includes('data-sprint-force="lang-demo"'));
  const next = (r) => t.sprintNextHtml({ ...s, mergeBack: { repos: r ? [{ project: 'acme-api', base: 'develop', ...r }] : [] } }, Date.now(), null);
  assert.ok(next({ result: 'no PR yet' }).includes('data-sprint-back="lang-demo"'));
  assert.ok(next({ result: 'held', cause: '<b>' }).includes('acme-api held: &lt;b&gt;.'));
  assert.ok(next({ result: 'closed', number: 31 }).includes('was closed with no merge'));
  assert.ok(next(null).includes('checks the merge-back'));
});

test('the page: the pill names the branch that the plans of the sprint merge into', () => {
  const t = sprintPage();
  const branch = (over) => {
    const h = t.checklistHtml({ group: 'acme', projects: [], ledger: { text: '' }, chain: { tickets: [], untracked: [] }, sprints: [sprintItem(over)] });
    const pill = h.slice(h.indexOf('<button class="ck-spp'), h.indexOf('</button>', h.indexOf('<button class="ck-spp')));
    const m = pill.match(/<span class="ck-spp-b"[^>]*>.*?<span>(.*?)<\/span>/);
    return m && m[1];
  };
  assert.equal(branch({ kind: 'long' }), 'sprint/lang-demo');
  assert.equal(branch({ kind: 'short', bases: ['develop'] }), 'develop');
  assert.equal(branch({ kind: 'short', bases: ['develop', 'main'] }), 'develop / main', 'the repos have different base branches');
  assert.equal(branch({ kind: 'short', status: 'proposed' }), null, 'a proposed sprint with no branch yet');
});

test('the page: the pill shows one error by its name and more as a count, with the texts in the tooltip', () => {
  const t = sprintPage();
  const pill = (over) => { const h = t.checklistHtml({ group: 'acme', projects: [], ledger: { text: '' }, chain: { tickets: [], untracked: [] }, sprints: [sprintItem(over)] });
    return h.slice(h.indexOf('<button class="ck-spp'), h.indexOf('</button>', h.indexOf('<button class="ck-spp'))); };
  const bad = { project: 'acme-api', base: 'develop', behind: 2, running: false, result: 'conflicts', files: ['a"b.ts'] };
  const one = pill({ sync: [bad] });
  assert.ok(one.includes('<span class="ck-spp-tag bad">merge conflict</span>') && one.includes('acme-api: merge conflict in a&quot;b.ts"'));
  assert.ok(pill({ sync: [bad], errors: ['bad line'] }).includes('<span class="ck-spp-tag bad">2 errors</span>'));
  assert.deepEqual(sprintProblems(sprintItem({ sync: [{ ...bad, behind: 0 }, { ...bad, running: true }] })), [], 'solved, or a merge runs');
  assert.deepEqual(sprintProblems({ issue: { error: 'x' }, label: { error: 'y' }, reviews: [{ pull: 'a/b#7', error: 'z' }], mergeBack: { repos: [{ project: 'p', result: 'held', cause: 'c' }] } }).map((e) => e.short),
    ['merge-back held', 'issue error', 'label error', 'PO review error']);
});
