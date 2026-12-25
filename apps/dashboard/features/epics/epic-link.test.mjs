// Tests of the link between a ticket and an epic: the facts of the saved reads, the click with a fake gh, and the rows of
// /api/epic-link.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { redact } from '../../core/watch.mjs';
import { epicLink, linkFacts } from './epic-link.mjs';
import { epicsRoutes, EPICS_NEEDS } from './routes.mjs';

const WEB = 'example/acme-web', API = 'example/acme-api', APP = 'example/beta-app', LIB = 'other/lib';
const TICKET = API + '#61', EPIC = WEB + '#100', OTHER = APP + '#40';
const PROJECTS = [[WEB, 'acme'], [API, 'acme'], [APP, 'beta'], [LIB, 'beta']].map(([repo, group]) => (
  { name: repo.split('/')[1], group, root: '/r/' + repo, issuesUrl: 'https://github.com/' + repo + '/issues/' }));
const urlOf = (key) => 'https://github.com/' + key.replace('#', '/issues/');
const issue = (key, title, o = {}) => ({ number: +key.split('#')[1], title, url: urlOf(key), total: 0, completed: 0, updatedAt: 'u', parent: null, skip: null, ...o });
const sub = (key, o = {}) => ({ key, repo: key.split('#')[0], title: 'Saved ' + key, url: urlOf(key), state: 'open', stateReason: null, closedAt: null, skip: null, ...o });
const subsOf = (...rows) => ({ at: 1, mark: 'm', error: '', rows });

/** The saved reads: the epics web#100 and app#40, and the ticket api#61 with no epic. */
const cacheOf = () => ({ v: 1, triedAt: 1, repos: {
  [WEB]: { at: 1, error: '', issues: [issue(EPIC, 'Invoice export', { total: 1 }), issue(WEB + '#101', 'Export button', { parent: EPIC })] },
  [API]: { at: 1, error: '', issues: [issue(TICKET, 'Export the invoice list as CSV')] },
  [APP]: { at: 1, error: '', issues: [issue(OTHER, 'New login', { total: 1 })] },
  [LIB]: { at: 1, error: '', issues: [issue(LIB + '#7', 'Other owner')] },
}, subs: { [EPIC]: subsOf(sub(WEB + '#101')), [OTHER]: subsOf(sub(APP + '#41')) } });
const rowIn = (cache, key) => cache.repos[key.split('#')[0]].issues.find((i) => i.number === +key.split('#')[1]);
/** Gives linkFacts() of the saved reads after `change(cache)`. */
const factsOf = (change = () => {}, o = {}) => {
  const cache = cacheOf();
  change(cache);
  return linkFacts({ cache, projects: PROJECTS, ticket: TICKET, epic: EPIC, ...o });
};
const stateOf = (...a) => { const f = factsOf(...a); return [f.state, f.why]; };

test('linkFacts: open, with the titles of the last read', () => {
  assert.deepEqual(factsOf(), { ticket: { key: TICKET, title: 'Export the invoice list as CSV' }, epic: { key: EPIC, title: 'Invoice export' }, state: 'open', why: null });
});

test('linkFacts: linked by the parent of the open row, by the rows of the epic, and by a found parent', () => {
  assert.deepEqual(stateOf((c) => { rowIn(c, TICKET).parent = EPIC; }), ['linked', null]);
  const closed = factsOf((c) => { c.repos[API].issues = []; c.subs[EPIC].rows.push(sub(TICKET, { state: 'closed' })); });
  assert.deepEqual([closed.state, closed.ticket.title], ['linked', 'Saved ' + TICKET]);
  assert.deepEqual(stateOf(undefined, { found: EPIC }), ['linked', null]);
  // the old rows of the epic still have a ticket that moved
  assert.deepEqual(stateOf((c) => { rowIn(c, TICKET).parent = OTHER; c.subs[EPIC].rows.push(sub(TICKET)); }), ['no', TICKET + ' has the parent issue ' + OTHER + ' now']);
});

test('linkFacts: each reason of a refusal', () => {
  const notOpen = (key) => ['no', key + ' is not an open issue of a project group in the last read of GitHub'];
  const notRead = ['no', 'the tickets of ' + EPIC + ' are not read yet'], noEpic = ['no', EPIC + ' is not an epic'], own = ['no', TICKET + ' has tickets of its own'];
  const unknown = factsOf(undefined, { epic: WEB + '#999' });
  assert.deepEqual([unknown.state, unknown.why, unknown.epic.title], [...notOpen(WEB + '#999'), null]);
  assert.deepEqual(stateOf(undefined, { epic: 'example/none#1' }), notOpen('example/none#1'));
  assert.deepEqual(stateOf((c) => { rowIn(c, EPIC).gone = true; }), notOpen(EPIC));
  assert.deepEqual(stateOf((c) => { delete c.subs[EPIC]; }), notRead);
  assert.deepEqual(stateOf((c) => { c.subs[EPIC].rows = null; }), notRead);
  assert.deepEqual(stateOf((c) => { rowIn(c, EPIC).skip = 'sprint'; delete c.subs[EPIC]; }), noEpic);
  assert.deepEqual(stateOf((c) => { rowIn(c, EPIC).total = 0; delete c.subs[EPIC]; }), noEpic);
  assert.deepEqual(stateOf((c) => { c.subs[EPIC].rows = [sub(WEB + '#900', { skip: 'po' })]; }), noEpic);
  assert.deepEqual(stateOf(undefined, { ticket: API + '#999' }), notOpen(API + '#999'));
  assert.deepEqual(stateOf((c) => { rowIn(c, TICKET).gone = true; }), notOpen(TICKET));
  assert.deepEqual(stateOf((c) => { rowIn(c, TICKET).skip = 'po'; }), ['no', TICKET + ' is not a ticket']);
  assert.deepEqual(stateOf((c) => { rowIn(c, TICKET).parent = OTHER; }), ['no', TICKET + ' has the parent issue ' + OTHER + ' now']);
  assert.deepEqual(stateOf(undefined, { found: OTHER }), ['no', TICKET + ' has the parent issue ' + OTHER + ' now']);
  assert.deepEqual(stateOf(undefined, { ticket: EPIC }), ['no', EPIC + ' has tickets of its own']);
  assert.deepEqual(stateOf((c) => { rowIn(c, TICKET).total = 1; }), own, 'its sub-issues are not known');
  assert.deepEqual(stateOf((c) => { rowIn(c, TICKET).total = 2; c.subs[TICKET] = subsOf(sub(API + '#62', { skip: 'po' })); }), own, 'one of them is not known');
  assert.deepEqual(stateOf((c) => { rowIn(c, TICKET).total = 1; c.subs[TICKET] = subsOf(sub(API + '#62')); }), own);
  assert.deepEqual(stateOf((c) => { rowIn(c, TICKET).total = 1; c.subs[TICKET] = subsOf(sub(API + '#62', { skip: 'po' })); }), ['open', null], 'only PO questions');
  assert.deepEqual(stateOf(undefined, { ticket: LIB + '#7' }), ['no', 'GitHub links only issues of the same owner']);
});

test('linkFacts: the checks run in the order of their table', () => {
  assert.equal(stateOf((c) => { rowIn(c, TICKET).parent = EPIC; rowIn(c, EPIC).gone = true; })[0], 'linked');
  assert.match(stateOf((c) => { delete c.subs[EPIC]; c.repos[API].issues = []; })[1], /are not read yet$/);
  assert.match(stateOf((c) => { rowIn(c, EPIC).total = 0; c.repos[API].issues = []; })[1], /is not an epic$/);
  assert.match(stateOf((c) => { Object.assign(rowIn(c, TICKET), { skip: 'po', parent: OTHER }); })[1], /is not a ticket$/);
  assert.match(stateOf((c) => { Object.assign(rowIn(c, TICKET), { total: 1, parent: OTHER }); })[1], /has the parent issue/);
});

const TOKEN = 'ghp_' + 'abcdEFGHijklMNOPqrstUVWXyz0123456789';
/** Gives the answer of GitHub for one issue; the id is not the number. An issue with no parent has no `parent_issue_url`. */
const rawIssue = (key, o = {}) => ({ id: 9000 + +key.split('#')[1], number: +key.split('#')[1], title: 'T', body: '', state: 'open', html_url: urlOf(key),
  sub_issues_summary: { total: 0, completed: 0 }, ...o });
const parentUrl = (key) => 'https://api.github.com/repos/' + key.replace('#', '/issues/');

/**
 * Makes the click functions on a fake GitHub: `h.raw` holds the answer of each issue (a text goes out as it is, an array
 * gives one answer per read), and `h.post` is the answer of the write.
 */
function harness(o = {}) {
  const h = { cache: cacheOf(), reads: [], posts: [], relinks: [], subReads: [], lock: true, post: { ok: true, out: '{}' }, relink: async () => {},
    raw: { [TICKET]: rawIssue(TICKET), [EPIC]: rawIssue(EPIC, { sub_issues_summary: { total: 1, completed: 0 } }) }, subs: { ok: true, rows: [] }, onRead: () => {}, ...o };
  const ctx = {
    redact, ghProblem: (out) => out.split('\n')[0].slice(0, 160), holdsLock: () => h.lock, allProjects: () => PROJECTS,
    listSubIssues: async (proj, t) => { h.subReads.push(t.repo + '#' + t.number); return h.subs; },
    gh: async (proj, args, input) => {
      await null;
      if (args.includes('POST')) { h.posts.push({ root: proj.root, args, input: JSON.parse(input) }); return h.post; }
      const m = /^repos\/(.+)\/issues\/(\d+)$/.exec(args[1]), key = m[1] + '#' + m[2];
      h.reads.push(key);
      h.onRead(key);
      const now = Array.isArray(h.raw[key]) ? h.raw[key].shift() : h.raw[key];
      if (now.fail) return { ok: false, output: now.fail };
      return { ok: true, out: typeof now === 'string' ? now : JSON.stringify(now) };
    },
  };
  h.link = epicLink(ctx, { load: () => h.cache, relink: (ticket, parent) => { h.relinks.push([ticket, parent]); return h.relink(ticket, parent); } });
  h.click = (ticket = TICKET, epic = EPIC) => h.link.make(ticket, epic);
  return h;
}
const NO_LOCK = 'Links are made in the dashboard that runs the watcher.';

test('make: two reads and one write with the id of the ticket, then the saved reads follow', async () => {
  for (const o of [{}, { parent_issue_url: null }]) {
    const h = harness();
    h.raw[TICKET] = rawIssue(TICKET, o);
    const r = await h.click();
    assert.deepEqual(r, { ok: true, link: { ...factsOf(), state: 'linked' }, error: null });
    assert.deepEqual([...h.reads].sort(), [TICKET, EPIC].sort());
    assert.deepEqual(h.posts, [{ root: '/r/' + WEB, args: ['api', '-X', 'POST', 'repos/' + WEB + '/issues/100/sub_issues', '--input', '-'], input: { sub_issue_id: 9061, replace_parent: false } }]);
    assert.deepEqual(h.relinks, [[TICKET, EPIC]]);
  }
});

test('make: no call to GitHub without the watcher lock, or when the saved reads say no or linked', async () => {
  const h = harness({ lock: false });
  const r = await h.click();
  assert.deepEqual([r.ok, r.error, r.link.state], [false, NO_LOCK, 'open']);
  const no = harness();
  rowIn(no.cache, TICKET).parent = OTHER;
  const refused = await no.click();
  assert.deepEqual([refused.ok, refused.error, refused.link.state, refused.link.why], [false, null, 'no', TICKET + ' has the parent issue ' + OTHER + ' now']);
  const linked = harness();
  rowIn(linked.cache, TICKET).parent = EPIC;
  assert.equal((await linked.click()).ok, true);
  for (const x of [h, no, linked]) assert.deepEqual([x.reads, x.posts, x.relinks], [[], [], []]);
});

test('make: what GitHub says now stops the write', async () => {
  const pull = (key) => ({ ...rawIssue(key), html_url: urlOf(key).replace('/issues/', '/pull/'), pull_request: { url: 'u' }, sub_issues_summary: undefined });
  const no = {
    'a closed ticket': [TICKET, { state: 'closed' }, TICKET + ' is closed'],
    'a ticket that is a PR': [TICKET, pull(TICKET), TICKET + ' is a pull request'],
    'a ticket that is a PO question now': [TICKET, { title: 'PO question acme-q1: x' }, TICKET + ' is not a ticket'],
    'a closed epic': [EPIC, { state: 'closed', sub_issues_summary: { total: 1, completed: 0 } }, EPIC + ' is closed'],
    'an epic with no sub-issues': [EPIC, {}, EPIC + ' is not an epic'],
    'an epic that is a PR': [EPIC, pull(EPIC), EPIC + ' is a pull request'],
  };
  for (const [name, [key, o, why]] of Object.entries(no)) {
    const h = harness();
    h.raw[key] = rawIssue(key, o);
    const r = await h.click();
    assert.deepEqual([r.ok, r.error, r.link.state, r.link.why, h.posts], [false, null, 'no', why, []], name);
  }
  const errors = {
    'a moved ticket': [TICKET, rawIssue(TICKET, { html_url: urlOf('example/new-api#61') })],
    'a parent that is no issue address': [TICKET, rawIssue(TICKET, { parent_issue_url: 'x' })],
    'no sub-issue count': [TICKET, rawIssue(TICKET, { sub_issues_summary: undefined })],
    'no id': [TICKET, rawIssue(TICKET, { id: undefined })],
    'a failed read': [TICKET, { fail: 'gh: HTTP 502' }],
    'a failed read of the epic': [EPIC, { fail: 'gh: HTTP 502' }],
    'an answer that is not JSON': [TICKET, '<html>'],
    'an answer that is a list': [EPIC, '[]'],
  };
  for (const [name, [key, answer]] of Object.entries(errors)) {
    const h = harness();
    h.raw[key] = answer;
    const r = await h.click();
    assert.deepEqual([r.ok, r.link.state, r.link.why, h.posts, h.relinks], [false, 'open', null, [], []], name);
    assert.ok(r.error, name);
  }
});

test('make: a parent that the ticket got on GitHub', async () => {
  const other = harness();
  other.raw[TICKET] = rawIssue(TICKET, { parent_issue_url: parentUrl(OTHER) });
  const r = await other.click();
  assert.deepEqual([r.ok, r.error, r.link.state, r.link.why], [false, null, 'no', TICKET + ' has the parent issue ' + OTHER + ' now']);
  assert.deepEqual([other.posts, other.relinks], [[], [[TICKET, OTHER]]]);
  const same = harness();
  same.raw[TICKET] = rawIssue(TICKET, { parent_issue_url: parentUrl(EPIC) });
  const done = await same.click();
  assert.deepEqual([done.ok, done.link.state, same.posts, same.relinks], [true, 'linked', [], [[TICKET, EPIC]]]);
});

test('make: a ticket that has sub-issues now', async () => {
  const click = async (subs, total = 1) => {
    const h = harness({ subs });
    h.raw[TICKET] = rawIssue(TICKET, { sub_issues_summary: { total, completed: 0 } });
    const r = await h.click();
    assert.deepEqual(h.subReads, [TICKET]);
    return [r.ok, r.link.state, r.link.why, r.error, h.posts.length];
  };
  assert.deepEqual(await click({ ok: true, rows: [{ title: 'Part', body: '' }] }), [false, 'no', TICKET + ' has tickets of its own', null, 0]);
  assert.deepEqual(await click({ ok: false, output: 'gh: HTTP 502' }), [false, 'open', null, 'gh: HTTP 502', 0]);
  const question = { ok: true, rows: [{ title: 'PO question acme-q1: x', body: '' }] };
  assert.deepEqual(await click(question), [true, 'linked', null, null, 1]);
  assert.deepEqual(await click(question, 2), [false, 'no', TICKET + ' has tickets of its own', null, 0], 'one of them is not readable');
});

test('make: after a failed write the parent on GitHub decides', async () => {
  const click = async (third) => {
    const h = harness({ post: { ok: false, output: 'gh: refused ' + TOKEN } });
    h.raw[TICKET] = [rawIssue(TICKET), third];
    return { h, r: await h.click() };
  };
  const lost = await click(rawIssue(TICKET, { parent_issue_url: parentUrl(EPIC) }));
  assert.deepEqual([lost.r.ok, lost.r.link.state, lost.h.relinks], [true, 'linked', [[TICKET, EPIC]]]);
  const other = await click(rawIssue(TICKET, { parent_issue_url: parentUrl(OTHER) }));
  assert.deepEqual([other.r.ok, other.r.link.state, other.r.error, other.h.relinks], [false, 'no', null, [[TICKET, OTHER]]]);
  for (const third of [rawIssue(TICKET), { fail: 'gh: HTTP 502' }]) {
    const { r, h } = await click(third);
    assert.deepEqual([r.ok, r.link.state, h.relinks, h.posts.length], [false, 'open', [], 1]);
    assert.match(r.error, /^GitHub did not add the link: gh: refused /);
    assert.equal(r.error.includes('ghp_'), false);
  }
});

test('make: the watcher lock is lost during the reads', async () => {
  const h = harness();
  h.onRead = () => { h.lock = false; };
  const r = await h.click();
  assert.deepEqual([r.ok, r.error, r.link.state, h.posts], [false, NO_LOCK, 'open', []]);
});

test('make: the found parent stays in memory until relink() ends, also when it fails', async (t) => {
  const log = t.mock.method(console, 'log', () => {});
  for (const end of ['good', 'bad']) {
    const h = harness();
    let finish;
    h.relink = () => new Promise((resolve, reject) => { finish = end === 'good' ? resolve : () => reject(new Error('disk full ' + TOKEN)); });
    assert.equal((await h.click()).ok, true);
    assert.equal(h.link.view(TICKET, EPIC).state, 'linked');
    assert.equal((await h.click()).ok, true);
    assert.equal(h.posts.length, 1);
    finish();
    await new Promise((resolve) => setImmediate(resolve));
    // this fake never writes the cache, so only the entry in memory said `linked`
    assert.equal(h.link.view(TICKET, EPIC).state, 'open', end);
  }
  assert.equal(log.mock.callCount(), 1);
  assert.match(log.mock.calls[0].arguments[0], /^epic link: disk full /);
  assert.equal(log.mock.calls[0].arguments[0].includes('ghp_'), false);
});

test('make: one click at a time per ticket, and the next one works after an error', async () => {
  const h = harness();
  const [first, second] = await Promise.all([h.click(), h.click(TICKET, OTHER)]);
  assert.deepEqual([first.ok, second.ok, second.error, h.posts.length], [true, false, 'Another click for this ticket runs now.', 1]);
  const again = harness();
  again.raw[TICKET] = [{ fail: 'gh: HTTP 502' }, rawIssue(TICKET)];
  assert.equal((await again.click()).ok, false);
  assert.equal((await again.click()).ok, true);
});

test('/api/epic-link: lower-case keys, 400 for a bad key, and 500 with a fixed text', async (t) => {
  const log = t.mock.method(console, 'log', () => {});
  let answer = null, load = () => cacheOf();
  const ctx = { ...Object.fromEntries(EPICS_NEEDS.map((k) => [k, () => { throw new Error('no ' + k + ' call'); }])), CENTRAL: '/none', prLists: {}, WATCH_MS: 0, TEST_TICK: true,
    json: (res, code, body) => { answer = { code, body }; }, loadJson: () => load(), allProjects: () => PROJECTS, holdsLock: () => false, redact };
  const { routes } = epicsRoutes(ctx);
  const call = async (method, keys) => {
    const url = new URL('http://127.0.0.1/api/epic-link');
    if (method === 'GET') for (const [k, v] of Object.entries(keys)) url.searchParams.set(k, v);
    await routes.find((r) => r.method === method && r.path === '/api/epic-link').handler({ res: {}, url, b: method === 'POST' ? keys : undefined });
    return answer;
  };
  const good = { ticket: 'Example/Acme-API#61', epic: 'Example/acme-web#100' };
  assert.deepEqual(await call('GET', good), { code: 200, body: factsOf() });
  assert.deepEqual(await call('POST', good), { code: 200, body: { ok: false, link: factsOf(), error: NO_LOCK } });
  for (const method of ['GET', 'POST']) {
    for (const bad of ['', '61', 'acme-api#61', TICKET + '\n', API + '#0', 'a/b/c#1', '../x#1#2']) {
      assert.deepEqual(await call(method, { ...good, ticket: bad }), { code: 400, body: { error: 'bad ticket' } }, method + JSON.stringify(bad));
      assert.deepEqual(await call(method, { ...good, epic: bad }), { code: 400, body: { error: 'bad epic' } }, method + JSON.stringify(bad));
    }
    assert.equal((await call(method, {})).code, 400);
  }
  for (const b of [{ ...good, ticket: [TICKET] }, null]) assert.deepEqual(await call('POST', b), { code: 400, body: { error: 'bad ticket' } });
  load = () => { throw new Error('broken ' + TOKEN); };
  assert.deepEqual(await call('GET', good), { code: 500, body: { error: 'epic link error' } });
  assert.equal(log.mock.calls[0].arguments[0].includes('ghp_'), false);
});
