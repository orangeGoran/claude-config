// Tests of GET /api/epics: the route and its timer with a fake context, then a real server and `dash epics`.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { epicsRoutes, EPICS_NEEDS } from './routes.mjs';
import { setup, cleanup, get, raw, server, port, home, tmp } from '../../test/dashboard-helpers.mjs';

const WEB = 'example/acme-web', KEY = WEB + '#100';
const url = (n) => 'https://github.com/' + WEB + '/issues/' + n;
const SLUG = '20261220-100000-export';
/** A cache with the epic #100, its open ticket #101, and the ticket #120 with no epic. */
const cacheOf = (now) => ({ v: 1, triedAt: now,
  repos: { [WEB]: { at: now, error: '', issues: [
    { number: 100, title: 'Invoice export', url: url(100), total: 1, completed: 0, updatedAt: 'u', parent: null, skip: null },
    { number: 101, title: 'Export button', url: url(101), total: 0, completed: 0, updatedAt: 'u', parent: KEY, skip: null },
    { number: 120, title: 'Plain', url: url(120), total: 0, completed: 0, updatedAt: 'u', parent: null, skip: null }] } },
  subs: { [KEY]: { at: now, mark: 'm', error: '', rows: [
    { key: WEB + '#101', repo: WEB, title: 'Export button', url: url(101), state: 'open', stateReason: null, closedAt: null, skip: null }] } } });

/** Makes the route on a fake context; `h.order` holds the PR reads and the state reads in their order. */
function harness(t, o = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'routes-epics-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const web = { name: 'acme-web', group: 'acme', root: '/r/web', plansDir: dir, hasPipeline: true, issuesUrl: 'https://github.com/' + WEB + '/issues/' };
  const api = { ...web, name: 'acme-api', root: '/r/api', issuesUrl: 'https://github.com/example/acme-api/issues/' };
  const local = { ...web, name: 'local', root: '/r/local', issuesUrl: '' };
  const h = { dir, order: [], runInfo: [], answer: null };
  const plan = { slug: SLUG, tickets: [{ number: 101 }], run: null, live: false, launch: null, waits: null, pr: null, chatWaits: 0, status: null, hold: null, ...o.plan };
  const ctx = {
    json: (res, code, body) => { h.answer = { code, body }; },
    CENTRAL: dir, loadJson: () => cacheOf(Date.now()), writeJsonFile: () => {}, allProjects: () => [web, api, local],
    fullState: async () => { h.order.push('state'); return [web, api, local].map((p) => ({ ...p, prError: '', plans: p === web ? [plan] : [] })); },
    pipelineRunInfo: (proj, slug) => { h.runInfo.push(proj.name + '/' + slug); return { startedAt: '2026-12-22T10:00:00.000Z' }; },
    prLists: { '/r/api': { at: 5 }, '/r/web': { at: 0 } },
    refreshPrList: async (proj) => { await null; h.order.push('prs ' + proj.name); },
    gh: async () => { throw new Error('no gh call'); }, ghProblem: String, listSubIssues: async () => { throw new Error('no gh call'); },
    questionsState: () => ({ items: [] }), groupProjects: (g, st) => st.filter((p) => p.group === g),
    poQuestions: (text) => (text.includes('ASK') ? ['ASK'] : []),
    holdsLock: () => true, redact: (s) => s.replace(/ghp_\w+/g, '***'), WATCH_MS: 60000, TEST_TICK: true, STALE_RUN_MS: 1800000,
    // only GET /api/all-groups reads these (routes-all-groups.test.mjs)
    ...Object.fromEntries(['buildStateBody', 'staleStateBody', 'needFreshState', 'sprintsState', 'sprintBrief', 'launchNow', 'ledgerNow'].map((k) => [k, () => { throw new Error('no ' + k + ' call'); }])), ...o.ctx,
  };
  assert.deepEqual(EPICS_NEEDS.filter((k) => !(k in ctx)), []);
  h.made = epicsRoutes(ctx);
  h.call = async () => { await h.made.routes.find((r) => r.method === 'GET' && r.path === '/api/epics').handler({ res: {}, url: new URL('http://test/api/epics') }); return h.answer; };
  return h;
}

test('GET /api/epics gives the shape of the contract and waits only for a PR list that is missing', async (t) => {
  const h = harness(t);
  const { code, body } = await h.call();
  assert.equal(code, 200);
  assert.deepEqual(Object.keys(body).sort(), ['at', 'epics', 'everyMs', 'groups', 'loose', 'prErrors', 'repos', 'unread']);
  assert.equal(body.everyMs, 600000);
  assert.deepEqual(h.order, ['prs acme-web', 'state']);
  assert.deepEqual(Object.keys(body.epics[0]).sort(), ['at', 'counts', 'error', 'groups', 'key', 'missing', 'moved', 'tickets', 'title', 'url']);
  assert.deepEqual(body.epics[0].tickets, [{ key: WEB + '#101', url: url(101), title: 'Export button', state: 'waits', reason: 'not started', note: null,
    plans: [{ project: 'acme-web', slug: SLUG, step: 'planned', pr: null }] }]);
  assert.deepEqual(body.loose.map((x) => [x.key, x.groups]), [[WEB + '#120', ['acme']]]);
});

test('GET /api/epics reads the PO bullets of the plan file and the run start of an archived plan', async (t) => {
  const h = harness(t);
  writeFileSync(path.join(h.dir, SLUG + '.md'), 'ASK');
  assert.equal((await h.call()).body.epics[0].tickets[0].reason, 'waits for the PO');
  const done = harness(t, { plan: { archived: true, pr: { number: 7, state: 'MERGED', url: 'u', createdAt: null, mergedAt: null } } });
  assert.deepEqual((await done.call()).body.epics[0].moved, { at: '2026-12-22T10:00:00.000Z', kind: 'run', ticket: WEB + '#101', pr: null });
  assert.deepEqual(done.runInfo, ['acme-web/' + SLUG]);
});

test('GET /api/epics gives 500 with a fixed text and logs the error with no secret', async (t) => {
  const log = t.mock.method(console, 'log', () => {});
  const h = harness(t, { ctx: { fullState: async () => { throw new Error('broken ghp_abcdefgh'); } } });
  assert.deepEqual(await h.call(), { code: 500, body: { error: 'epics error' } });
  assert.deepEqual(log.mock.calls.map((c) => c.arguments[0]), ['epics: broken ***']);
});

test('the timer runs only with the watcher on, no test tick and the refresh on', (t) => {
  const made = [];
  for (const name of ['setInterval', 'setTimeout']) t.mock.method(globalThis, name, (fn, ms) => { made.push([name, ms]); return { unref() {} }; });
  const old = process.env.DASH_EPICS_MS;
  t.after(() => { if (old === undefined) delete process.env.DASH_EPICS_MS; else process.env.DASH_EPICS_MS = old; });
  harness(t);
  harness(t, { ctx: { TEST_TICK: false, WATCH_MS: 0 } });
  process.env.DASH_EPICS_MS = '0';
  harness(t, { ctx: { TEST_TICK: false } });
  assert.deepEqual(made, []);
  delete process.env.DASH_EPICS_MS;
  harness(t, { ctx: { TEST_TICK: false } });
  assert.deepEqual(made, [['setInterval', 60000], ['setTimeout', 10000]]);
});

// --- a real server ---

before(setup);
after(() => cleanup(server));

const DASH = path.join(import.meta.dirname, '..', '..', 'bin', 'dash.mjs');
/** Runs `dash epics <args>` against the test server. */
const dash = (...args) => new Promise((resolve) => execFile(process.execPath, [DASH, '--port', String(port), 'epics', ...args],
  (e, stdout, stderr) => resolve({ code: e ? e.code : 0, stdout, stderr })));

test('a real server serves the epics, refuses another site, and dash epics prints them', async () => {
  const registry = path.join(home, '.claude', 'pipeline-projects.json'), before = readFileSync(registry, 'utf8');
  const root = path.join(tmp, 'acme-web'), plansDir = path.join(root, '.plans');
  mkdirSync(plansDir, { recursive: true });
  execFileSync('git', ['init', '-q', root]);
  execFileSync('git', ['-C', root, 'remote', 'add', 'origin', 'https://github.com/' + WEB + '.git']);
  writeFileSync(path.join(plansDir, SLUG + '.md'), '# Plan: Export button\n\n- **Tickets**: #101\n\nDo it.\n');
  const central = path.join(home, '.claude', 'pipeline-dashboard');
  mkdirSync(central, { recursive: true });
  writeFileSync(path.join(central, 'epics.json'), JSON.stringify(cacheOf(Date.now())));
  try {
    const reg = JSON.parse(before);
    reg.projects.push({ name: 'acme-web', group: 'acme', root, plansDir, launchers: [] });
    writeFileSync(registry, JSON.stringify(reg));

    const res = await get('/api/epics');
    assert.equal(res.status, 200);
    const d = await res.json();
    assert.deepEqual(d.epics.map((e) => [e.key, e.groups]), [[KEY, ['acme']]]);
    const [ticket] = d.epics[0].tickets;
    assert.deepEqual([ticket.key, ticket.state, ticket.plans.map((p) => p.slug)], [WEB + '#101', 'waits', [SLUG]]);
    assert.equal(await raw('GET', '/api/epics', { Host: `127.0.0.1:${port}`, 'Sec-Fetch-Site': 'cross-site' }), 403);

    const text = await dash();
    assert.equal(text.code, 0, text.stderr);
    assert.match(text.stdout, /^1 epic, read 0 min ago\n/);
    assert.match(text.stdout, /example\/acme-web#100 Invoice export \[acme\]: 0 of 1 done, 1 planned, waits\n/);
    assert.match((await dash('acme', '--no-epic')).stdout, /no plan yet {7}example\/acme-web#120 Plain\n/);
    assert.deepEqual(JSON.parse((await dash('--json')).stdout).epics, d.epics);
    const none = await dash('nogroup');
    assert.deepEqual([none.code, none.stderr], [1, 'dash: no such group\n']);
    for (const args of [['--bad'], ['-x'], ['acme', 'more']]) {
      const bad = await dash(...args);
      assert.equal(bad.code, 2);
      assert.match(bad.stderr, /epics \[<group>\] \[--no-epic\] \[--json\]/);
    }
  } finally { writeFileSync(registry, before); }
});
