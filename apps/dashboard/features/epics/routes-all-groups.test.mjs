// Tests of GET /api/all-groups: the route with a fake context, then a real server and the page at /groups.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { epicsRoutes, EPICS_NEEDS } from './routes.mjs';
import { MERGE_ORDER_FILE } from '../conductor/merge-order.mjs';
import { setup, cleanup, get, raw, server, port, home, tmp, ghDir } from '../../test/dashboard-helpers.mjs';
import { RM_RETRY } from '../../test/teardown.mjs';

const WEB = 'example/acme-web';
const A = '20261220-100000-a', B = '20261220-110000-b', C = '20261220-120000-c';
const prOf = (number, day) => ({ number, state: 'OPEN', url: 'https://github.com/' + WEB + '/pull/' + number, base: 'main', head: 'a'.repeat(40), title: 'PR ' + number, createdAt: `2026-12-${day}T10:00:00Z` });
const planOf = (slug, o = {}) => ({ slug, title: 'Plan ' + slug.slice(-1), tickets: [], run: null, live: false, launch: null, waits: null, pr: null, chatWaits: 0, status: null, hold: null, ...o });

/** The text of a merge order file with the PRs `numbers` of acme-web. */
const orderText = (numbers) => JSON.stringify({ at: '2026-12-23T10:00:00.000Z', prs: numbers.map((pr) => ({ project: 'acme-web', pr })) });

/** Makes the route on a fake context; `h.order` holds the PR reads and the state builds in their order. */
function harness(t, o = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'routes-all-groups-'));
  t.after(() => rmSync(dir, RM_RETRY));
  const web = { name: 'acme-web', group: 'acme', root: '/r/web', plansDir: dir, hasPipeline: true, issuesUrl: 'https://github.com/' + WEB + '/issues/' };
  const plans = [planOf(A, { pr: prOf(1, 20) }), planOf(B, { pr: prOf(2, 21) }), planOf(C, { live: true })];
  const h = { dir, order: [], answer: null };
  const ctx = {
    json: (res, code, body) => { h.answer = { code, body }; },
    CENTRAL: dir, loadJson: () => ({ v: 1, triedAt: 1, repos: {}, subs: {} }), writeJsonFile: () => {}, allProjects: () => [web],
    fullState: async () => { throw new Error('no fullState call'); },
    buildStateBody: async () => { h.order.push('state'); return { n: 1, body: JSON.stringify([{ ...web, prError: '', plans }]) }; },
    staleStateBody: async () => { h.order.push('old state'); return { n: 1, body: JSON.stringify([{ ...web, prError: '', plans }]) }; },
    needFreshState: () => { h.order.push('reset'); },
    pipelineRunInfo: () => null, prLists: { '/r/web': { at: 0, allByBranch: { ['auto/' + A]: prOf(1, 20), 'feat/b': prOf(2, 21) } } },
    refreshPrList: async (proj) => { await null; h.order.push('prs ' + proj.name); },
    gh: async () => { throw new Error('no gh call'); }, ghProblem: String, listSubIssues: async () => { throw new Error('no gh call'); },
    questionsState: () => ({ items: [] }), groupProjects: (g, st) => st.filter((p) => p.group === g), poQuestions: () => [],
    sprintsState: (group, st, opts) => { h.sprintOpts = opts; return [{ name: 'export', status: 'active' }]; }, sprintBrief: (s) => ({ name: s.name }),
    launchNow: () => ({ groupShares: () => ({ maxRuns: 3, groups: [{ group: 'acme', weight: 1, slots: 3 }] }) }),
    ledgerNow: () => ({ LEDGER_DIR: path.join(dir, 'groups'), CONDUCTOR_IO: { read: (f) => readFileSync(f, 'utf8') } }),
    holdsLock: () => true, redact: (s) => s.replace(/ghp_\w+/g, '***'), WATCH_MS: 0, TEST_TICK: true, STALE_RUN_MS: 1800000, ...o,
  };
  assert.deepEqual(EPICS_NEEDS.filter((k) => !(k in ctx)), []);
  const made = epicsRoutes(ctx);
  h.call = async (query = '') => { await made.routes.find((r) => r.method === 'GET' && r.path === '/api/all-groups').handler({ res: {}, url: new URL('http://test/api/all-groups' + query) }); return h.answer; };
  return h;
}

test('GET /api/all-groups gives the shape of the contract from one state build, after the PR lists', async (t) => {
  const h = harness(t);
  writeFileSync(path.join(h.dir, C + '.md'), '# Plan: C\n\n- **Waits for**: acme-web PR #2 merged\n');
  const { code, body } = await h.call();
  assert.equal(code, 200);
  assert.deepEqual(h.order, ['prs acme-web', 'state']);
  assert.deepEqual(Object.keys(body).sort(), ['at', 'epics', 'groups', 'maxRuns', 'merge', 'prErrors']);
  assert.deepEqual(Object.keys(body.epics).sort(), ['at', 'epics', 'everyMs', 'groups', 'loose', 'prErrors', 'repos', 'unread']);
  assert.deepEqual(body.groups, [{ group: 'acme', owned: 3, used: 1, sprints: [{ name: 'export' }], sprintError: false,
    running: [{ project: 'acme-web', slug: C, title: 'Plan c' }], blocked: [] }]);
  assert.deepEqual(h.sprintOpts, { liveOnly: true });
  assert.deepEqual(Object.keys(body.merge[0]).sort(), ['before', 'group', 'kind', 'pr', 'project', 'slug', 'title', 'waiting']);
  assert.deepEqual(body.merge.map((m) => [m.pr.number, m.waiting.map((w) => w.slug)]), [[2, [C]], [1, []]]);
});

test('GET /api/all-groups finds the plans on the head branch of a PR and follows the saved order', async (t) => {
  const stacked = [planOf(A, { pr: prOf(1, 20) }), planOf(B, { pr: prOf(2, 21) }), planOf(C, { pr: { ...prOf(3, 22), base: 'feat/b' }, live: true })];
  const h = harness(t, { buildStateBody: async () => ({ n: 1, body: JSON.stringify([{ name: 'acme-web', group: 'acme', hasPipeline: true, issuesUrl: 'https://github.com/' + WEB + '/issues/', plans: stacked }]) }) });
  assert.deepEqual((await h.call()).body.merge.map((m) => [m.pr.number, m.waiting.length]), [[2, 1], [1, 0]]);
  mkdirSync(path.join(h.dir, 'groups', 'acme'), { recursive: true });
  writeFileSync(path.join(h.dir, 'groups', 'acme', MERGE_ORDER_FILE), orderText([1, 2]));
  assert.deepEqual((await h.call()).body.merge.map((m) => [m.pr.number, m.before]), [[1, { project: 'acme-web', number: 2 }], [2, null]]);
});

test('GET /api/all-groups does not use a state build that is older than the first PR list', async (t) => {
  // as buildStateBody(): one build until a reset; the first build began before the PR list was there
  for (const landed of [false, true]) {
    const prLists = { '/r/web': { at: landed ? 5 : 0, allByBranch: {} } };
    const build = (pr) => JSON.stringify([{ name: 'acme-web', group: 'acme', root: '/r/web', hasPipeline: true, issuesUrl: 'https://github.com/' + WEB + '/issues/', plans: [planOf(A, { pr })] }]);
    let body = build(null), resets = 0;
    const h = harness(t, { prLists, refreshPrList: async () => { await null; prLists['/r/web'].at = 5; },
      needFreshState: () => { resets++; body = build(prOf(1, 20)); }, buildStateBody: async () => ({ n: 1, body }) });
    assert.deepEqual((await h.call()).body.merge.map((m) => m.pr.number), [1], 'list there before the request: ' + landed);
    await h.call();
    assert.equal(resets, 1, 'a later request shares the build');
  }
});

test('GET /api/all-groups takes the last state build only with stale=1', async (t) => {
  const h = harness(t, { prLists: { '/r/web': { at: 5, allByBranch: {} } } });
  assert.equal((await h.call('?stale=1')).code, 200);
  assert.equal((await h.call()).code, 200);
  assert.deepEqual(h.order, ['reset', 'old state', 'state'], 'the first PR list ends the old answers one time');
});

test('GET /api/all-groups shows a stopped run with only a PO question as blocked by the PO', async (t) => {
  const run = { status: 'NEEDS DECISION — 1 questions', outcome: 'needs-you' };
  const reports = { [A]: '## Questions\n\n- None\n', [B]: '## Questions\n\n### Question 1: Which tax rate?\n' }, read = [];
  const h = harness(t, {
    // as the state JSON of the server: a run has no report text
    buildStateBody: async () => ({ n: 1, body: JSON.stringify([{ name: 'acme-web', group: 'acme', hasPipeline: true, issuesUrl: 'https://github.com/' + WEB + '/issues/', plans: [A, B, C].map((slug) => planOf(slug, { run })) }]) }),
    questionsState: () => ({ items: [A, B].map((plan) => ({ state: 'open', kind: 'blocking', project: 'acme-web', plan })) }),
    pipelineRunInfo: (proj, slug) => { read.push(slug); return { ...run, content: reports[slug] }; },
  });
  const { body } = await h.call();
  assert.deepEqual(body.groups[0].blocked, [{ project: 'acme-web', slug: A, title: 'Plan a', reason: 'waits for the PO' }]);
  assert.deepEqual(read, [A, B], 'a plan with no PO question is not read');
});

test('GET /api/all-groups gives 500 with a fixed text and logs the error with no secret', async (t) => {
  const log = t.mock.method(console, 'log', () => {});
  const h = harness(t, { buildStateBody: async () => { throw new Error('broken ghp_abcdefgh'); } });
  assert.deepEqual(await h.call(), { code: 500, body: { error: 'all groups error' } });
  assert.deepEqual(log.mock.calls.map((c) => c.arguments[0]), ['all groups: broken ***']);
});

test('a sprint list that cannot be read gives 200, and the same error is logged one time', async (t) => {
  const log = t.mock.method(console, 'log', () => {});
  const errors = ['bad ghp_abcdefgh', 'bad ghp_abcdefgh', 'worse'];
  const h = harness(t, { sprintsState: () => { throw new Error(errors.shift()); } });
  for (let i = 0; i < 2; i++) {
    const { code, body } = await h.call();
    assert.deepEqual([code, body.groups[0].sprintError, body.groups[0].sprints], [200, true, []]);
  }
  assert.deepEqual(log.mock.calls.map((c) => c.arguments[0]), ['all groups: sprints acme: bad ***']);
  await h.call();
  assert.equal(log.mock.calls.at(-1).arguments[0], 'all groups: sprints acme: worse');
});

// --- a real server ---

before(setup);
after(() => cleanup(server));

test('a real server serves the view and the page, and refuses another site and another host', async () => {
  const registry = path.join(home, '.claude', 'pipeline-projects.json'), before = readFileSync(registry, 'utf8');
  const root = path.join(tmp, 'acme-web'), plansDir = path.join(root, '.plans');
  mkdirSync(plansDir, { recursive: true });
  execFileSync('git', ['init', '-q', root]);
  execFileSync('git', ['-C', root, 'remote', 'add', 'origin', 'https://github.com/' + WEB + '.git']);
  for (const slug of [A, B]) writeFileSync(path.join(plansDir, slug + '.md'), '# Plan: Export button\n\nDo it.\n');
  // the server reads the PR list of the new project at its first request
  const listFile = path.join(ghDir, 'list.json'), oldList = readFileSync(listFile, 'utf8');
  writeFileSync(listFile, JSON.stringify([[1, 20, A], [2, 21, B]].map(([n, day, slug]) => ({ ...prOf(n, day), headRefName: 'auto/' + slug, headRefOid: 'a'.repeat(40), baseRefName: 'main', isDraft: false }))));
  const orderFile = path.join(home, '.claude', 'pipeline-dashboard', 'groups', 'acme', MERGE_ORDER_FILE);
  try {
    const reg = JSON.parse(before);
    reg.projects.push({ name: 'acme-web', group: 'acme', root, plansDir, launchers: [] });
    writeFileSync(registry, JSON.stringify(reg));

    const res = await get('/api/all-groups');
    assert.equal(res.status, 200);
    const d = await res.json(), epics = await (await get('/api/epics')).json();
    assert.deepEqual(Object.keys(d.epics).sort(), Object.keys(epics).sort());
    assert.ok(d.groups.some((g) => g.group === 'acme' && g.sprintError === false));
    assert.deepEqual(d.merge.filter((m) => m.group === 'acme').map((m) => [m.pr.number, m.slug]), [[1, A], [2, B]]);
    mkdirSync(path.dirname(orderFile), { recursive: true });
    writeFileSync(orderFile, orderText([2, 1]));
    const after = await (await get('/api/all-groups')).json();
    assert.deepEqual(after.merge.filter((m) => m.group === 'acme').map((m) => m.pr.number), [2, 1]);

    assert.equal(await raw('GET', '/api/all-groups', { Host: `127.0.0.1:${port}`, 'Sec-Fetch-Site': 'cross-site' }), 403);
    assert.equal(await raw('GET', '/api/all-groups', { Host: 'evil.example' }), 403);
    const page = await get('/groups');
    assert.equal(page.status, 200);
    assert.match(await page.text(), /<section id="groups" hidden/);
  } finally {
    writeFileSync(registry, before);
    writeFileSync(listFile, oldList);
    rmSync(orderFile, { force: true });
  }
});
