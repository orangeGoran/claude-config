// Unit tests of apps/dashboard/features/sprints/issue-sync.mjs, the server part of the sprint issue, with a stub ctx
// (gh records each call and answers from a table; fence() throws LOST_LOCK when a flag is set) and no server.
//
//   node --test apps/dashboard/features/sprints/issue-sync.test.mjs
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { sprintIssueSync, NO_PROOF, GONE, BROKEN } from './issue-sync.mjs';
import { markerOf } from './sprint-issue.mjs';
import { parseSprint } from './sprints.mjs';

const G = 'acme';
const api = { name: 'acme-api', root: '/tmp/acme-api', issuesUrl: 'https://github.com/example/acme-api/issues/', group: G };
const web = { name: 'acme-web', root: '/tmp/acme-web', issuesUrl: 'https://github.com/example/acme-web/issues/', group: G };
const dirs = [];
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }); });

/** Gives one loadSprints() item `{ name, sprint }` of a sprint with the status `status`. */
const sprintOf = (name, status, { tickets = ['#41 Language'], checkpoints = [] } = {}) => ({
  name,
  sprint: parseSprint(['# Sprint', '', '- **Status**: ' + status, '- **Priority**: 1', '- **Deadline**: 2099-01-01 18:00', '',
    '## Goal', '', 'Demo', '', '## Tickets', '', ...tickets.map((t, i) => (i + 1) + '. ' + t), '',
    '## Checkpoints', '', ...checkpoints.map((c) => '- ' + c), ''].join('\n')),
});

const row = (n, body = 'unmarked', association = 'OWNER') => ({ number: n, url: 'https://github.com/example/x/issues/' + n, body, association });

/**
 * Makes a stub ctx and the sync of a throwaway group folder. `answers` replaces the default gh answers by kind
 * (search, post, get, patch); each gets `(args, input, ctx)` and gives `{ ok, out }` or `{ ok: false, output }`.
 */
const setup = ({ projects = [api], answers = {}, prLists, reads = [], questionLists = {}, questions = { items: [], full: false },
  times = new Map(), saved = {}, max = 20, recordsOf } = {}) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'issue-sync-'));
  dirs.push(dir);
  const calls = [];
  const kind = (a) => a[1] === '-X' ? (a[2] === 'POST' ? 'post' : 'patch') : /\?state=all/.test(a[1]) ? 'search' : 'get';
  const defaults = {
    search: () => ({ ok: true, out: '[]' }),
    post: () => ({ ok: true, out: JSON.stringify({ number: 5, url: 'https://github.com/example/acme-api/issues/5' }) }),
    get: () => ({ ok: true, out: JSON.stringify({ body: '', state: 'open' }) }),
    patch: () => ({ ok: true, out: '{}' }),
  };
  const ctx = {
    lost: false,
    LOST_LOCK: new Error('the watcher lock is lost'),
    fence() { if (ctx.lost) throw ctx.LOST_LOCK; },
    allProjects: () => projects,
    groupProjects: () => projects.map((p) => ({ ...p, plans: [] })),
    prLists: prLists || Object.fromEntries(projects.map((p) => [p.root, { at: 1, error: '' }])),
    questionLists,
    ticketsToRead: () => reads,
    QUESTION_KEEP_MS: 0,
    QUESTION_TICKETS_MAX: max,
    questionsState: () => questions,
    STALE_RUN_MS: 3600000,
    ghProblem: (s) => String(s).split('\n')[0],
    gh: async (proj, args, input) => {
      const k = kind(args);
      calls.push({ kind: k, project: proj && proj.name, args, input: input === undefined ? null : JSON.parse(input) });
      return (answers[k] || defaults[k])(args, input, ctx);
    },
  };
  const sync = sprintIssueSync(ctx, { dir: () => dir, savedOf: () => saved, marksOf: () => ({}), timesOf: () => times, ...(recordsOf ? { recordsOf } : {}) });
  const file = path.join(dir, 'sprint-issue.json');
  const recs = () => JSON.parse(readFileSync(file, 'utf8'));
  const write = (data) => writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data));
  return { ctx, calls, sync, file, recs, write, of: (k) => calls.filter((c) => c.kind === k) };
};

const openRec = (over = {}) => ({ repo: 'example/acme-api', number: 3, url: 'https://github.com/example/acme-api/issues/3', hash: 'old', closed: false, gone: false, error: null, ...over });

test('lock loss before a write: no POST after the search, no PATCH after the body read', async () => {
  const a = setup({ answers: { search: (args, input, ctx) => { ctx.lost = true; return { ok: true, out: '[]' }; } } });
  await assert.rejects(a.sync.sync(G, {}, [sprintOf('s1', 'active')]), (e) => e === a.ctx.LOST_LOCK);
  assert.equal(a.of('search').length, 1);
  assert.equal(a.of('post').length, 0);

  const b = setup({ answers: { get: (args, input, ctx) => { ctx.lost = true; return { ok: true, out: '{"body":"","state":"open"}' }; } } });
  b.write({ s1: openRec() });
  await assert.rejects(b.sync.sync(G, {}, [sprintOf('s1', 'active')]), (e) => e === b.ctx.LOST_LOCK);
  assert.equal(b.of('get').length, 1);
  assert.equal(b.of('patch').length, 0);
});

test('a gh failure does not throw: the record keeps the old hash and gets the error', async () => {
  const a = setup({ answers: { patch: () => ({ ok: false, output: 'HTTP 502' }) } });
  a.write({ s1: openRec() });
  await a.sync.sync(G, {}, [sprintOf('s1', 'active')]);
  const r = a.recs().s1;
  assert.equal(r.error, 'HTTP 502');
  assert.equal(r.hash, 'old');
  assert.equal(r.number, 3);
});

test('a broken record file stops the sync; a missing file gives a create', async () => {
  const a = setup();
  a.write('{not json');
  await a.sync.sync(G, {}, [sprintOf('s1', 'active')]);
  assert.equal(a.calls.length, 0);
  assert.equal(a.sync.issueOf(G, 's1', 'active').error, BROKEN);
  assert.equal(a.sync.issueOf(G, 's1', 'proposed'), null);
  assert.equal(readFileSync(a.file, 'utf8'), '{not json');

  const b = setup();
  await b.sync.sync(G, {}, [sprintOf('s1', 'active')]);
  assert.equal(b.of('post').length, 1);
  assert.deepEqual(b.of('post')[0].args, ['api', '-X', 'POST', 'repos/example/acme-api/issues', '--jq', '{number, url: .html_url}', '--input', '-']);
  const r = b.recs().s1;
  assert.equal(r.number, 5);
  assert.equal(r.error, null);
  assert.equal(r.creating, undefined);
  assert.deepEqual(b.sync.issueOf(G, 's1', 'active'), { repo: 'example/acme-api', number: 5, url: 'https://github.com/example/acme-api/issues/5', closed: false, error: null });
});

test('recordsOf: a requested PO review shows in the created body; no recordsOf option gives no section', async () => {
  const asked = [];
  const rec = { pull: 'example/acme-api#7', sprint: 's1', repo: 'example/acme-api', number: 7, url: 'https://github.com/example/acme-api/pull/7',
    title: 'Language demo', project: 'acme-api', plan: 'p41', requested: ['ana-po'], unconfirmed: [], error: null };
  // the plan p41 is under no ticket of the sprint (its Sprint line names it): its question still shows in its review line
  const q = { project: 'acme-api', plan: 'p41', n: 1, state: 'open', answer: null, url: 'https://example.test/c1', text: 'q one' };
  const a = setup({ questions: { items: [q], full: false }, recordsOf: (g, n) => { asked.push([g, n]); return n === 's1' ? [rec] : []; } });
  await a.sync.sync(G, {}, [sprintOf('s1', 'active')]);
  const body = a.of('post')[0].input.body;
  assert.match(body, /### Ready for PO review/);
  assert.match(body, /\[#7 Language demo\]\(https:\/\/github.com\/example\/acme-api\/pull\/7\): review requested from ana-po\. The decision sheet is in the PR body\. PO questions: \[q1\]\(https:\/\/example\.test\/c1\) open\./);
  assert.deepEqual(asked[0], [G, 's1']);

  const b = setup();
  await b.sync.sync(G, {}, [sprintOf('s1', 'active')]);
  assert.doesNotMatch(b.of('post')[0].input.body, /Ready for PO review/);
});

test('an incomplete search makes no create, and the next sync waits', async () => {
  const full = Array.from({ length: 100 }, (_, i) => row(1000 + i));
  const a = setup({ answers: { search: () => ({ ok: true, out: JSON.stringify(full) }) } });
  await a.sync.sync(G, {}, [sprintOf('s1', 'active')]);
  assert.equal(a.of('search').length, 10);
  assert.equal(a.of('post').length, 0);
  const r = a.recs().s1;
  assert.equal(r.error, NO_PROOF);
  assert.ok(Date.parse(r.searchAfter) > Date.now());
  assert.ok(r.creating);
  const n = a.calls.length;
  await a.sync.sync(G, {}, [sprintOf('s1', 'active')]);
  assert.equal(a.calls.length, n);
});

test('a failed search read makes no create', async () => {
  const a = setup({ answers: { search: () => ({ ok: false, output: 'HTTP 502' }) } });
  await a.sync.sync(G, {}, [sprintOf('s1', 'active')]);
  assert.equal(a.of('post').length, 0);
  assert.equal(a.recs().s1.error, NO_PROOF);
});

test('a group with no GitHub repo: the record gets the error once, and no gh call runs', async (t) => {
  const local = { name: 'acme-local', root: '/tmp/acme-local', issuesUrl: '', group: G };
  const log = t.mock.method(console, 'log', () => {});
  const a = setup({ projects: [local] });
  await a.sync.sync(G, {}, [sprintOf('s1', 'active')]);
  assert.equal(a.calls.length, 0);
  assert.equal(a.recs().s1.error, 'no GitHub repo in the group');
  assert.equal(a.recs().s1.number, undefined);
  assert.equal(log.mock.callCount(), 1);
  const text = readFileSync(a.file, 'utf8');
  await a.sync.sync(G, {}, [sprintOf('s1', 'active')]);
  assert.equal(a.calls.length, 0);
  assert.equal(readFileSync(a.file, 'utf8'), text, 'the same error is not saved again');
  assert.equal(log.mock.callCount(), 1);
});

test('the start time is taken before the pending save: the confirm time minus 10 minutes', async () => {
  const confirmed = new Date(Date.now() - 3 * 3600000).toISOString();
  const a = setup({ times: new Map([['s1', { confirmed }]]) });
  await a.sync.sync(G, {}, [sprintOf('s1', 'active')]);
  const since = new Date(Date.parse(confirmed) - 10 * 60000).toISOString();
  assert.equal(a.of('search')[0].args[1], 'repos/example/acme-api/issues?state=all&since=' + since + '&per_page=100&page=1');

  // no confirm time and no record: the search has no since
  const b = setup();
  await b.sync.sync(G, {}, [sprintOf('s1', 'active')]);
  assert.equal(b.of('search')[0].args[1], 'repos/example/acme-api/issues?state=all&per_page=100&page=1');
});

test('the D2 repo outside the group is searched and reused', async () => {
  const marker = markerOf(G, 's1');
  const a = setup({
    answers: { search: (args) => ({ ok: true, out: JSON.stringify(args[1].startsWith('repos/example/other-lib/') ? [row(9, 'x\n' + marker + '\ny')] : []) }) },
  });
  await a.sync.sync(G, {}, [sprintOf('s1', 'active', { tickets: ['example/other-lib#7 Lib'] })]);
  assert.equal(a.of('post').length, 0);
  assert.ok(a.of('search')[0].args[1].startsWith('repos/example/other-lib/'));
  const r = a.recs().s1;
  assert.equal(r.repo, 'example/other-lib');
  assert.equal(r.number, 9);
});

test('a retry after a lost create answer and a ticket reorder searches the pending repo, with no second create', async () => {
  const marker = markerOf(G, 's1');
  let made = false;
  const a = setup({
    answers: {
      // the create in example/other-lib succeeds on GitHub, but its answer is lost
      post: () => { made = true; return { ok: false, output: 'HTTP 502' }; },
      search: (args) => ({ ok: true, out: JSON.stringify(made && args[1].startsWith('repos/example/other-lib/') ? [row(9, marker)] : []) }),
    },
  });
  await a.sync.sync(G, {}, [sprintOf('s1', 'active', { tickets: ['example/other-lib#7 Lib'] })]);
  assert.equal(a.of('post').length, 1);
  assert.equal(a.recs().s1.repo, 'example/other-lib');
  // the owner moves #41 (acme-api) to the top: issueRepo() now gives example/acme-api
  await a.sync.sync(G, {}, [sprintOf('s1', 'active', { tickets: ['#41 Language', 'example/other-lib#7 Lib'] })]);
  assert.equal(a.of('post').length, 1, 'no second create');
  const r = a.recs().s1;
  assert.deepEqual([r.repo, r.number], ['example/other-lib', 9]);
});

test('the search reads every repo of the group: the marked issue in the second repo is reused', async () => {
  const marker = markerOf(G, 's1');
  const a = setup({
    projects: [api, web],
    answers: { search: (args) => ({ ok: true, out: JSON.stringify(args[1].startsWith('repos/example/acme-web/') ? [row(2), row(12, marker)] : [row(1)]) }) },
  });
  await a.sync.sync(G, {}, [sprintOf('s1', 'active')]);
  assert.deepEqual(a.of('search').map((c) => [c.project, c.args[1].split('/issues')[0]]), [['acme-api', 'repos/example/acme-api'], ['acme-web', 'repos/example/acme-web']]);
  assert.equal(a.of('post').length, 0);
  const r = a.recs().s1;
  assert.equal(r.repo, 'example/acme-web');
  assert.equal(r.number, 12);
  // the edit path runs in the project of that repo
  assert.equal(a.of('patch')[0].project, 'acme-web');
  // F16: the bare ticket links into the repo of the found issue, so the next sync has the same block and sends no PATCH
  assert.match(a.of('patch')[0].input.body, /\(https:\/\/github\.com\/example\/acme-web\/issues\/41\)/);
  await a.sync.sync(G, {}, [sprintOf('s1', 'active')]);
  assert.equal(a.of('patch').length, 1, 'no second PATCH on the next sync');
});

test('a marked issue that an outsider wrote is not taken: the dashboard creates its own issue', async () => {
  const marker = markerOf(G, 's1');
  const a = setup({
    projects: [api, web],
    answers: { search: (args) => ({ ok: true, out: JSON.stringify(args[1].startsWith('repos/example/acme-web/') ? [row(12, marker, 'NONE')] : [row(1, marker, 'CONTRIBUTOR')]) }) },
  });
  await a.sync.sync(G, {}, [sprintOf('s1', 'active')]);
  assert.equal(a.of('post').length, 1);
  assert.equal(a.of('post')[0].args[3], 'repos/example/acme-api/issues');
  const r = a.recs().s1;
  assert.equal(r.repo, 'example/acme-api');
  assert.equal(r.number, 5);
  // no write goes to the planted issues
  assert.ok(!a.calls.some((c) => /issues\/(1|12)$/.test(c.args[3] || '')), JSON.stringify(a.calls.map((c) => c.args)));
});

test('the question cut: only the first QUESTION_TICKETS_MAX reads must be known, and the body says so', async () => {
  const reads = [{ key: 'k1' }, { key: 'k2' }, { key: 'k3' }];
  const good = { at: 1, error: '' };
  const a = setup({ max: 2, reads, questionLists: { k1: good, k2: good }, questions: { items: [], full: true } });
  await a.sync.sync(G, {}, [sprintOf('s1', 'active')]);
  assert.equal(a.of('post').length, 1);
  assert.match(a.of('post')[0].input.body, /Only the PO questions of the first 2 tickets of each repo are read\./);
});

test('unknown data writes nothing: a PR list error or a question read with no entry', async () => {
  const a = setup({ prLists: { [api.root]: { at: 1, error: 'gh failed' } } });
  await a.sync.sync(G, {}, [sprintOf('s1', 'active')]);
  assert.equal(a.calls.length, 0);
  assert.throws(() => readFileSync(a.file), /ENOENT/);

  const b = setup({ reads: [{ key: 'k1' }], questionLists: {} });
  await b.sync.sync(G, {}, [sprintOf('s1', 'active')]);
  assert.equal(b.calls.length, 0);
});

test('a proposed sprint gets no issue', async () => {
  const a = setup();
  await a.sync.sync(G, {}, [sprintOf('s1', 'proposed')]);
  assert.equal(a.calls.length, 0);
});

test('no edit when nothing changed, one PATCH with no state when the block changed', async () => {
  const a = setup();
  await a.sync.sync(G, {}, [sprintOf('s1', 'active')]);
  assert.equal(a.of('post').length, 1);
  await a.sync.sync(G, {}, [sprintOf('s1', 'active')]);
  assert.equal(a.of('patch').length, 0);
  await a.sync.sync(G, {}, [sprintOf('s1', 'active', { tickets: ['#41 Language', '#42 Docs'] })]);
  assert.equal(a.of('patch').length, 1);
  assert.deepEqual(a.of('patch')[0].args, ['api', '-X', 'PATCH', 'repos/example/acme-api/issues/5', '--input', '-']);
  assert.equal('state' in a.of('patch')[0].input, false);
});

test('the edit keeps the text outside the markers', async () => {
  const marker = markerOf(G, 's1');
  const old = 'Intro by a person\n' + marker + '\nold\n<!-- /shipyard-sprint -->\nNotes by a person';
  const a = setup({ answers: { get: () => ({ ok: true, out: JSON.stringify({ body: old, state: 'open' }) }) } });
  a.write({ s1: openRec() });
  await a.sync.sync(G, {}, [sprintOf('s1', 'active')]);
  const body = a.of('patch')[0].input.body;
  assert.ok(body.startsWith('Intro by a person\n' + marker));
  assert.ok(body.endsWith('<!-- /shipyard-sprint -->\nNotes by a person'));
  assert.equal(body.includes('\nold\n'), false);
});

test('the checkpoint state of an ended sprint stays until the close', async () => {
  const a = setup();
  a.write({ s1: openRec(), s2: openRec({ number: 4, gone: true, error: GONE }) });
  assert.equal(a.sync.keepState(G, 's1'), true);
  assert.equal(a.sync.keepState(G, 's2'), false);
  await a.sync.sync(G, {}, [sprintOf('s1', 'ended')]);
  assert.equal(a.sync.keepState(G, 's1'), false);
  // a broken record file keeps the state
  a.write('{not json');
  assert.equal(a.sync.keepState(G, 's1'), true);
});

test('a gone issue makes no more calls', async () => {
  const a = setup({ answers: { get: () => ({ ok: false, output: 'HTTP 404: Not Found' }) } });
  a.write({ s1: openRec() });
  await a.sync.sync(G, {}, [sprintOf('s1', 'active')]);
  const r = a.recs().s1;
  assert.equal(r.gone, true);
  assert.equal(r.error, GONE);
  assert.equal(r.number, 3);
  const n = a.calls.length;
  await a.sync.sync(G, {}, [sprintOf('s1', 'active', { tickets: ['#41 Language', '#42 Docs'] })]);
  assert.equal(a.calls.length, n);
});

test('the last body of an ended sprint: one PATCH that closes it, with the saved checkpoint times', async () => {
  const cp = '2098-12-31 10:00 #41';
  const a = setup({ saved: { s1: { reached: { [cp]: '2026-12-12T10:00:00.000Z' } } } });
  a.write({ s1: openRec() });
  const list = [sprintOf('s1', 'ended', { checkpoints: [cp] })];
  assert.equal(a.sync.anyOpen(G, list), true);
  await a.sync.sync(G, {}, list);
  const patches = a.of('patch');
  assert.equal(patches.length, 1);
  assert.equal(patches[0].input.state, 'closed');
  assert.equal(patches[0].input.state_reason, 'completed');
  assert.match(patches[0].input.body, /- \[x\] by 2098-12-31 10:00: #41 — reached/);
  assert.equal(a.recs().s1.closed, true);
  assert.equal(a.sync.anyOpen(G, list), false);
  await a.sync.sync(G, {}, list);
  assert.equal(a.of('patch').length, 1);
});

test('an ended sprint with a pending create: the search finds and closes the issue, or removes the record; no create', async () => {
  const marker = markerOf(G, 's1');
  const pending = { repo: 'example/acme-api', creating: new Date(Date.now() - 60000).toISOString(), error: 'HTTP 502' };
  const list = [sprintOf('s1', 'ended')];
  // the lost create answer made issue 9 on GitHub
  const a = setup({ answers: { search: () => ({ ok: true, out: JSON.stringify([row(9, marker)]) }) } });
  a.write({ s1: pending });
  assert.equal(a.sync.anyOpen(G, list), true);
  assert.equal(a.sync.keepState(G, 's1'), true);
  await a.sync.sync(G, {}, list);
  assert.equal(a.of('post').length, 0);
  assert.equal(a.of('patch').length, 1);
  assert.equal(a.of('patch')[0].args[3], 'repos/example/acme-api/issues/9');
  assert.equal(a.of('patch')[0].input.state, 'closed');
  assert.deepEqual([a.recs().s1.number, a.recs().s1.closed], [9, true]);
  assert.equal(a.sync.anyOpen(G, list), false);

  // the create made no issue: the record goes
  const b = setup();
  b.write({ s1: pending, s2: openRec() });
  await b.sync.sync(G, {}, list);
  assert.equal(b.of('post').length, 0);
  assert.deepEqual(Object.keys(b.recs()), ['s2']);
  assert.equal(b.sync.anyOpen(G, list), false);
});

test('an ended sprint with errors does not make the watcher build the state', async () => {
  const a = setup();
  a.write({ s1: openRec() });
  const bad = sprintOf('s1', 'ended');
  bad.sprint = { ...bad.sprint, errors: ['bad line'] };
  assert.equal(a.sync.anyOpen(G, [bad]), false);
  assert.equal(a.sync.anyOpen(G, [sprintOf('s1', 'ended')]), true);
});

test('a broken record file with only an ended sprint gets its one log line (D11)', async (t) => {
  const log = t.mock.method(console, 'log', () => {});
  const lines = () => log.mock.calls.map((c) => c.arguments.join(' ')).filter((l) => l.includes(BROKEN));
  const a = setup();
  a.write('{not json');
  const list = [sprintOf('s1', 'ended')];
  assert.equal(a.sync.anyOpen(G, list), false);
  assert.equal(a.sync.anyOpen(G, list), false);
  assert.equal(lines().length, 1);
  // a fixed file forgets the line, so the next break logs again
  a.write({});
  assert.equal(a.sync.anyOpen(G, list), false);
  a.write('{not json');
  assert.equal(a.sync.anyOpen(G, list), false);
  assert.equal(lines().length, 2);
  assert.equal(a.calls.length, 0);
});

test('the end of a sprint whose issue a person closed: the last body, no state (the close reason stays)', async () => {
  const a = setup({ answers: { get: () => ({ ok: true, out: JSON.stringify({ body: '', state: 'closed' }) }) } });
  a.write({ s1: openRec() });
  await a.sync.sync(G, {}, [sprintOf('s1', 'ended')]);
  const patches = a.of('patch');
  assert.equal(patches.length, 1);
  assert.equal('state' in patches[0].input, false);
  assert.equal('state_reason' in patches[0].input, false);
  assert.equal(a.recs().s1.closed, true);
});
