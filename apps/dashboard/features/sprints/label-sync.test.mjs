// Unit tests of apps/dashboard/features/sprints/label-sync.mjs (the sprint label sync) and its pure helpers
// ./sprint-label.mjs, with a stub ctx (gh records each call and answers from a table) and no server.
//
//   node --test apps/dashboard/features/sprints/label-sync.test.mjs
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { sprintLabelSync, LABEL_CALLS_MAX } from './label-sync.mjs';
import { labelName, labelTargets, labelWork, keyRef } from './sprint-label.mjs';
import { parseSprint } from './sprints.mjs';

const G = 'acme';
const api = { name: 'acme-api', root: '/tmp/acme-api', issuesUrl: 'https://github.com/example/acme-api/issues/', group: G };
const web = { name: 'acme-web', root: '/tmp/acme-web', issuesUrl: 'https://github.com/example/acme-web/issues/', group: G };
const dirs = [];
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }); });

/** Gives one loadSprints() item `{ name, sprint }` with the status `status` and the ticket lines `tickets`. */
const sprintOf = (name, status, tickets = ['#41 Language @acme-api']) => ({
  name,
  sprint: parseSprint(['# Sprint', '', '- **Status**: ' + status, '- **Priority**: 1', '- **Deadline**: 2099-01-01 18:00', '',
    '## Goal', '', 'Demo', '', '## Tickets', '', ...tickets.map((t, i) => (i + 1) + '. ' + t), ''].join('\n')),
});

/** The kind of a gh call: get-label, make-label, add, remove. */
const kind = (a) => a[1] !== '-X' ? 'get-label' : a[2] === 'DELETE' ? 'remove' : /\/labels$/.test(a[3]) && /\/issues\//.test(a[3]) ? 'add' : 'make-label';

/** Makes a stub ctx and the sync of a throwaway group folder; `answers` replaces the default answer of a call kind. */
const setup = ({ projects = [api, web], answers = {} } = {}) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'label-sync-'));
  dirs.push(dir);
  const calls = [];
  const ctx = {
    lost: false,
    LOST_LOCK: new Error('the watcher lock is lost'),
    fence() { if (ctx.lost) throw ctx.LOST_LOCK; },
    allProjects: () => projects,
    ghProblem: (s) => String(s).split('\n')[0],
    gh: async (proj, args, input) => {
      const k = kind(args);
      calls.push({ kind: k, project: proj && proj.name, path: args[1] === '-X' ? args[3] : args[1], input: input === undefined ? null : JSON.parse(input) });
      return (answers[k] || (() => ({ ok: true, out: '{}' })))(args, ctx);
    },
  };
  const sync = sprintLabelSync(ctx, { dir: () => dir });
  const file = path.join(dir, 'sprint-labels.json');
  return { ctx, calls, sync, file, recs: () => JSON.parse(readFileSync(file, 'utf8')), of: (k) => calls.filter((c) => c.kind === k) };
};

test('labelTargets: full ref, @project repo, group fallback, each issue once', () => {
  const s = sprintOf('s', 'active', ['example/other#7 Outside', '#41 A @acme-web', '#42 B', 'example/acme-web#41 Same']).sprint;
  assert.deepEqual(labelTargets(s, [api, web]).map((t) => t.key), ['example/other#7', 'example/acme-web#41', 'example/acme-api#42']);
  assert.deepEqual(labelTargets(s, []).map((t) => t.key), ['example/other#7', 'example/acme-web#41'], 'a bare ticket in a group with no repo has no target');
});

test('labelWork and keyRef: open work from the record', () => {
  const repos = [{ repo: 'Example/Acme-Api' }, { repo: 'example/acme-web' }];
  const targets = [{ key: 'example/acme-api#41', repo: 'example/acme-api', number: 41 }];
  const w = labelWork({ repos: ['example/acme-api'], tickets: ['example/acme-api#41', 'example/acme-api#9'] }, repos, targets);
  assert.deepEqual(w.create.map((r) => r.repo), ['example/acme-web']);
  assert.deepEqual(w.add, []);
  assert.deepEqual(w.remove, ['example/acme-api#9']);
  assert.deepEqual(keyRef('example/acme-api#9'), { repo: 'example/acme-api', number: 9 });
  assert.equal(keyRef('bad'), null);
  assert.equal(labelName('lang-demo'), 'sprint:lang-demo');
});

test('an active sprint: the label is made in each group repo where GitHub says 404, then put on the ticket; a second sync makes no call', async () => {
  const a = setup({ answers: { 'get-label': (args) => /acme-web/.test(args[1]) ? { ok: false, output: 'HTTP 404: Not Found' } : { ok: true, out: '{}' } } });
  await a.sync.sync(G, [sprintOf('lang-demo', 'active')]);
  assert.deepEqual(a.of('get-label').map((c) => c.path), ['repos/example/acme-api/labels/sprint%3Alang-demo', 'repos/example/acme-web/labels/sprint%3Alang-demo']);
  assert.deepEqual(a.of('make-label').map((c) => [c.path, c.input.name, c.project]), [['repos/example/acme-web/labels', 'sprint:lang-demo', 'acme-web']]);
  assert.deepEqual(a.of('add').map((c) => [c.path, c.input]), [['repos/example/acme-api/issues/41/labels', { labels: ['sprint:lang-demo'] }]]);
  const rec = a.recs()['lang-demo'];
  assert.deepEqual([rec.repos, rec.tickets, rec.error], [['example/acme-api', 'example/acme-web'], ['example/acme-api#41'], null]);
  const n = a.calls.length;
  await a.sync.sync(G, [sprintOf('lang-demo', 'active')]);
  assert.equal(a.calls.length, n, 'no change, no call');
});

test('a ticket taken out of the sprint loses the label; a new one gets it', async () => {
  const a = setup();
  await a.sync.sync(G, [sprintOf('s', 'active', ['#41 A @acme-api'])]);
  await a.sync.sync(G, [sprintOf('s', 'active', ['#42 B @acme-api'])]);
  assert.deepEqual(a.of('remove').map((c) => c.path), ['repos/example/acme-api/issues/41/labels/sprint%3As']);
  assert.deepEqual(a.of('add').map((c) => c.path), ['repos/example/acme-api/issues/41/labels', 'repos/example/acme-api/issues/42/labels']);
  assert.deepEqual(a.recs().s.tickets, ['example/acme-api#42']);
});

test('proposed, ended and broken sprints get no call', async () => {
  const a = setup();
  const bad = sprintOf('b', 'active', ['nope']);
  assert.ok(bad.sprint.errors.length);
  await a.sync.sync(G, [sprintOf('p', 'proposed'), sprintOf('e', 'ended'), bad]);
  assert.equal(a.calls.length, 0);
  assert.equal(existsSync(a.file), false);
});

test('a failed call saves the error, stops that sprint, and the next sync repeats only the failed work', async () => {
  let fail = true;
  const a = setup({ answers: { add: () => fail ? { ok: false, output: 'HTTP 403: Forbidden' } : { ok: true, out: '{}' } } });
  await a.sync.sync(G, [sprintOf('s', 'active', ['#41 A @acme-api', '#42 B @acme-api'])]);
  assert.equal(a.of('add').length, 1, 'the second ticket waits');
  assert.equal(a.recs().s.error, 'HTTP 403: Forbidden');
  fail = false;
  await a.sync.sync(G, [sprintOf('s', 'active', ['#41 A @acme-api', '#42 B @acme-api'])]);
  assert.equal(a.of('get-label').length, 2, 'the labels made before are not read again');
  assert.equal(a.of('add').length, 3);
  assert.equal(a.recs().s.error, null);
});

test('an issue that GitHub says is gone counts as labelled', async () => {
  const a = setup({ answers: { add: () => ({ ok: false, output: 'HTTP 404: Not Found' }) } });
  await a.sync.sync(G, [sprintOf('s', 'active')]);
  assert.deepEqual([a.recs().s.tickets, a.recs().s.error], [['example/acme-api#41'], null]);
});

test('a lost watcher lock before a write throws and writes nothing to GitHub', async () => {
  const a = setup({ answers: { 'get-label': (args, ctx) => { ctx.lost = true; return { ok: false, output: 'HTTP 404: Not Found' }; } } });
  await assert.rejects(a.sync.sync(G, [sprintOf('s', 'active')]), (e) => e === a.ctx.LOST_LOCK);
  assert.equal(a.of('make-label').length, 0);
});

test('a broken record file: no call', async () => {
  const a = setup();
  writeFileSync(a.file, 'not json');
  await a.sync.sync(G, [sprintOf('s', 'active')]);
  assert.equal(a.calls.length, 0);
});

test('at most LABEL_CALLS_MAX calls per sync; the rest follows in the next sync', async () => {
  const tickets = Array.from({ length: 40 }, (_, i) => '#' + (i + 1) + ' T @acme-api');
  const a = setup();
  await a.sync.sync(G, [sprintOf('s', 'active', tickets)]);
  assert.equal(a.calls.length, LABEL_CALLS_MAX);
  await a.sync.sync(G, [sprintOf('s', 'active', tickets)]);
  assert.equal(a.recs().s.tickets.length, 40);
});

test('labelOf: the GitHub search of the record repos, the ticket count and the error; no record or no repo gives null', async () => {
  const a = setup();
  await a.sync.sync(G, [sprintOf('lang-demo', 'active')]);
  assert.deepEqual(a.sync.labelOf(G, 'lang-demo'), {
    name: 'sprint:lang-demo',
    url: 'https://github.com/search?type=issues&q=' + encodeURIComponent('label:"sprint:lang-demo" repo:example/acme-api repo:example/acme-web'),
    count: 1, error: null });
  assert.equal(a.sync.labelOf(G, 'other'), null);
  writeFileSync(a.file, JSON.stringify({ s: { repos: [], tickets: [] } }));
  assert.equal(a.sync.labelOf(G, 's'), null);
});
