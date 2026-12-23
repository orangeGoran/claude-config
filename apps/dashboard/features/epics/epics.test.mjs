// Tests of the pure epic rules (epics.mjs) and of the text of `dash epics` (epics-text.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { TICKET_STATES, skipKind, issueRow, planState, ticketState, planTime, lastMove, epicsView } from './epics.mjs';
import { epicsText } from './epics-text.mjs';
import { poTitle } from '../conductor/ask-po.mjs';

const NOW = new Date(2026, 11, 23, 12, 0, 0).getTime();
const STALE = 3600000;
const MARK = '<!-- po-q id=20261222-100000-a-blocking-q1 plan=20261222-100000-a kind=blocking -->';
const SPRINT = 'Rows\n<!-- /shipyard-sprint -->';
const WEB = 'example/acme-web', API = 'example/acme-api', BETA = 'example/beta-app';
const local = (d, h, mi) => new Date(2026, 11, d, h, mi).toISOString();

// --- skipKind ---

test('skipKind: a PO question and a sprint issue give their kind', () => {
  assert.equal(skipKind('Which format?', 'Text\n\n' + MARK), 'po');
  assert.equal(skipKind('PO question 20261222-100000-a-blocking-q1: Which format?', ''), 'po');
  assert.equal(skipKind(poTitle('20261222-100000-a-run-q12', { what: 'Which tax rate?' }), null), 'po');
  assert.equal(skipKind('Sprint invoices', SPRINT), 'sprint');
  assert.equal(skipKind('Invoice export', 'As a user I want an export.'), null);
  assert.equal(skipKind('PO question about colours', ''), null);
});

test('skipKind: a marker in a code block or in inline code does not count', () => {
  for (const body of ['See:\n```html\n' + MARK + '\n```\nend', '~~~\r\n' + MARK + '\r\n~~~\r\n', 'It writes `' + MARK + '` at the end.',
    'It writes ``' + MARK + '`` at the end.', '```\n' + MARK, '```\n<!-- /shipyard-sprint -->\n```',
    'See:\n\n    ' + MARK + '\n\nend', 'See:\r\n\r\n    a\r\n\r\n    ' + MARK + '\r\n', '\t' + MARK, 'See:\n\n    <!-- /shipyard-sprint -->']) assert.equal(skipKind('Marker', body), null, body);
});

test('skipKind: a real marker after code still counts', () => {
  assert.equal(skipKind('Q', '```\nx\n```\n' + MARK), 'po');
  assert.equal(skipKind('Q', 'See:\n\n    x\n\n' + MARK), 'po');
  assert.equal(skipKind('Q', '```a``` is code\n\n' + MARK), 'po');
  assert.equal(skipKind('Q', 'one ` tick\n\n' + MARK + '\n\nand ` one more'), 'po');
});

// --- issueRow ---

test('issueRow: maps a sub-issue, an issue with no parent key, and a PR', () => {
  const raw = { number: 101, title: 'Export button', html_url: 'https://github.com/example/acme-web/issues/101', body: null,
    sub_issues_summary: { total: 0, completed: 0, percent_completed: 0 }, updated_at: '2026-12-20T10:00:00Z',
    parent_issue_url: 'https://api.github.com/repos/Example/Acme-Web/issues/100' };
  assert.deepEqual(issueRow(raw), { number: 101, title: 'Export button', url: raw.html_url, body: '', pr: false, total: 0, completed: 0,
    updatedAt: '2026-12-20T10:00:00Z', parent: 'example/acme-web#100' });
  const { parent_issue_url: _, ...alone } = raw;
  assert.equal(issueRow(alone).parent, null);
  const pr = issueRow({ number: 9, title: 'A PR', html_url: 'u', body: 'b', pull_request: { url: 'x' }, updated_at: null });
  assert.equal(pr.pr, true);
  assert.equal(pr.total, null);
});

// --- planState ---

const plan = (o = {}) => ({ slug: '20261220-100000-a', hasPipeline: true, run: null, live: false, launch: null, waits: null, pr: null, chatWaits: 0, status: null, hold: null, ...o });
const runOf = (o = {}) => { const { content, ...r } = { status: 'NEEDS DECISION — 1 questions', outcome: 'needs-you', content: '# Run\n', ...o };
  return Object.defineProperty(r, 'content', { value: content, enumerable: false }); };
const waits = (reason) => ({ state: 'waits', reason });
const owner = (reason) => ({ state: 'owner', reason });

test('planState: an open PO question or a bullet in the file holds a plan with no run', () => {
  assert.deepEqual(planState(plan(), 'planned', { po: true }), waits('waits for the PO'));
  assert.deepEqual(planState(plan(), 'planned', { poHold: true }), waits('waits for the PO'));
  assert.deepEqual(planState(plan({ launch: { state: 'queued' } }), 'running', { po: true }), waits('waits for the PO'));
  assert.deepEqual(planState(plan({ hold: { at: 1 } }), 'planned', { po: true }), waits('held by you'));
  assert.deepEqual(planState(plan({ run: runOf({ status: 'CLEANED', outcome: '' }) }), 'planned', { po: true }), waits('waits for the PO'));
  assert.deepEqual(planState(plan({ live: true }), 'running', { po: true }), { state: 'running', reason: null });
});

test('planState: the launch line waits, a run runs', () => {
  assert.deepEqual(planState(plan({ launch: { state: 'queued', reason: 'run slots 3/3' } }), 'running'), waits('run slots 3/3'));
  assert.deepEqual(planState(plan({ launch: { state: 'starting' } }), 'running'), { state: 'running', reason: null });
});

test('planState: needs-you gives the owner with the reason', () => {
  assert.deepEqual(planState(plan({ chatWaits: 1, run: runOf() }), 'needs-you'), owner('its chat waits for your answer'));
  assert.deepEqual(planState(plan({ pr: { number: 9, state: 'OPEN' }, run: runOf({ status: 'PR OPEN' }) }), 'needs-you'), owner('PR #9 waits for your merge'));
  assert.deepEqual(planState(plan({ run: runOf() }), 'needs-you'), owner('the run waits for you: NEEDS DECISION — 1 questions'));
});

test('planState: a stopped run with only a PO question waits for the PO', () => {
  assert.deepEqual(planState(plan({ run: runOf() }), 'needs-you', { po: true }), waits('waits for the PO'));
  const asks = runOf({ content: '## Questions\n\n### Question 1: Which tax rate?\n' });
  assert.equal(planState(plan({ run: asks }), 'needs-you', { po: true }).state, 'owner');
  assert.deepEqual(planState(plan({ run: runOf(), pr: { number: 9, state: 'OPEN' } }), 'needs-you', { po: true }), owner('PR #9 waits for your merge'));
  assert.equal(planState(plan({ run: runOf(), chatWaits: 2 }), 'needs-you', { po: true }).state, 'owner');
  // after JSON the report text is gone: the plan can hide a question for the owner
  assert.equal(planState(plan({ run: JSON.parse(JSON.stringify(runOf())) }), 'needs-you', { po: true }).state, 'owner');
});

test('planState: failed, closed, waiting and planned give their reason', () => {
  const failed = { status: 'FAILED: verify', outcome: 'failed' };
  assert.deepEqual(planState(plan({ run: runOf({ ...failed, blocked: { reason: 'a denied command' } }) }), 'failed'), waits('the run failed: a denied command'));
  assert.deepEqual(planState(plan({ run: runOf(failed) }), 'failed'), waits('the run failed: FAILED: verify'));
  assert.deepEqual(planState(plan({ launch: { state: 'failed' } }), 'failed'), waits('the run failed: the start failed'));
  assert.deepEqual(planState(plan({ pr: { number: 9, state: 'CLOSED' } }), 'closed'), waits('PR #9 was closed without a merge'));
  assert.deepEqual(planState(plan({ waits: [{ text: 'PR #7 merged', met: true }, { text: 'plan b done', met: false }, { text: 'plan c done', met: false }] }), 'waiting'),
    waits('waits for plan b done, plan c done'));
  assert.deepEqual(planState(plan({ status: 'parked' }), 'planned'), waits('parked'));
  assert.deepEqual(planState(plan({ status: 'proposed' }), 'planned'), waits('proposed'));
  assert.deepEqual(planState(plan(), 'planned'), waits('not started'));
  assert.deepEqual(planState(plan({ hold: { at: 1 } }), 'planned'), waits('held by you'));
  assert.deepEqual(planState(plan({ waits: [{ text: 'PR #7 merged', met: true }], slotWhy: 'run slots 3/3' }), 'planned'), waits('last check: run slots 3/3'));
});

// --- ticketState ---

const item = (step, o = {}) => ({ row: { step, parent: !!o.parent }, plan: plan(o.plan), po: false, poHold: false });
const OPEN = { state: 'open', stateReason: null }, CLOSED = { state: 'closed', stateReason: 'completed' };

test('ticketState: closed tickets', () => {
  assert.deepEqual(ticketState(CLOSED, [], true), { state: 'done', reason: null, note: null });
  assert.equal(ticketState({ state: 'closed', stateReason: 'not_planned' }, [item('done')], true).state, 'dropped');
  assert.equal(ticketState({ state: 'closed', stateReason: 'duplicate' }, [], true).state, 'dropped');
  assert.deepEqual(ticketState(CLOSED, [item('running')], true), { state: 'done', reason: null, note: 'a plan is still open' });
});

test('ticketState: open tickets with plans', () => {
  const pr = { plan: { pr: { number: 9, state: 'OPEN' } } };
  assert.deepEqual(ticketState(OPEN, [item('done'), item('done')], true), { state: 'done', reason: null, note: 'still open on GitHub' });
  assert.equal(ticketState(OPEN, [item('done'), item('running')], true).state, 'running');
  assert.equal(ticketState(OPEN, [item('planned'), item('running')], true).state, 'running');
  assert.deepEqual(ticketState(OPEN, [item('running'), item('needs-you', pr)], true), { state: 'owner', reason: 'PR #9 waits for your merge', note: null });
  assert.deepEqual(ticketState(OPEN, [item('done'), item('planned')], true), { state: 'waits', reason: 'not started', note: null });
  assert.equal(ticketState(OPEN, [item('done'), item('planned', { parent: true })], true).state, 'done');
});

test('ticketState: no plan, and a repo that is not in the dashboard', () => {
  assert.deepEqual(ticketState(OPEN, [], true), { state: 'no-plan', reason: null, note: null });
  assert.deepEqual(ticketState(OPEN, [], false), { state: 'no-plan', reason: null, note: 'its repo is not in the dashboard' });
  assert.deepEqual(ticketState(CLOSED, [], false), { state: 'done', reason: null, note: null });
});

// --- the movement ---

test('planTime: reads a good stamp as local time', () => {
  assert.equal(planTime('20261220-101500-a'), local(20, 10, 15));
  assert.equal(planTime('invoice-export'), null);
  assert.equal(planTime('20261399-101500-a'), null);
});

test('lastMove: each kind wins when it is the newest', () => {
  const all = { plan: 10, run: 11, 'pr-opened': 12, 'pr-merged': 13, closed: 14 };
  for (const kind of Object.keys(all)) {
    const d = { ...all, [kind]: 20 };
    const got = lastMove([{ key: WEB + '#1', closedAt: null, plans: [] }, { key: WEB + '#2', closedAt: local(d.closed, 1, 0), plans: [
      { slug: '202612' + d.plan + '-010000-a', startedAt: local(d.run, 1, 0), pr: { number: 7, createdAt: local(d['pr-opened'], 1, 0), mergedAt: local(d['pr-merged'], 1, 0) } }] }]);
    assert.deepEqual(got, { at: local(20, 1, 0), kind, ticket: WEB + '#2', pr: kind.startsWith('pr-') ? 7 : null });
  }
});

test('lastMove: no data and a slug with no stamp give no time', () => {
  assert.equal(lastMove([]), null);
  assert.equal(lastMove([{ key: WEB + '#1', closedAt: null, plans: [{ slug: 'a', startedAt: null, pr: null }] }]), null);
});

// --- epicsView ---

const proj = (name, repo, group) => ({ name, group, hasPipeline: true, issuesUrl: 'https://github.com/' + repo + '/issues/' });
const PROJECTS = [proj('acme-web', WEB, 'acme'), proj('acme-api', API, 'acme')];
const urlOf = (key) => 'https://github.com/' + key.replace('#', '/issues/');
const iss = (key, title, o = {}) => ({ number: +key.split('#')[1], title, url: urlOf(key), total: 0, completed: 0, updatedAt: 'u', parent: null, skip: null, ...o });
const sub = (key, title, o = {}) => ({ key, repo: key.split('#')[0], title, url: urlOf(key), state: 'open', stateReason: null, closedAt: null, skip: null, ...o });
const subs = (rows, o = {}) => ({ at: NOW - 240000, mark: 'm', error: '', rows, ...o });
const cacheOf = (lists, sub = {}) => ({ v: 1, triedAt: NOW, subs: sub,
  repos: Object.fromEntries(Object.entries(lists).map(([r, issues]) => [r, { at: NOW - 240000, error: '', issues }])) });
const view = (cache, o = {}) => {
  const projects = o.projects || PROJECTS, plans = o.plans || {};
  return epicsView({ cache, projects, questions: [], runStart: () => null, poHold: () => false, now: NOW, staleMs: STALE,
    state: projects.map((p) => ({ ...p, prError: '', plans: plans[p.name] || [] })), ...o.args });
};
const P = WEB + '#100';
const tk = (n, repo) => ({ tickets: [repo ? { number: n, repo } : { number: n }] });

/** The epic of the plan's example: five tickets in two repos, one PO question. */
const example = () => ({
  cache: cacheOf({
    [WEB]: [iss(P, 'Invoice export', { total: 6, completed: 1 }), iss(WEB + '#102', 'File format', { parent: P }),
      iss(WEB + '#103', 'Export history', { parent: P }), iss(WEB + '#105', 'Export by mail', { parent: P })],
    [API]: [iss(API + '#60', 'Export endpoint', { parent: P })],
  }, { [P]: subs([
    sub(WEB + '#101', 'Export button', { state: 'closed', stateReason: 'completed', closedAt: local(21, 9, 0) }),
    sub(WEB + '#102', 'File format'), sub(WEB + '#103', 'Export history'), sub(WEB + '#104', 'PO question', { skip: 'po' }),
    sub(WEB + '#105', 'Export by mail'), sub(API + '#60', 'Export endpoint')]) }),
  plans: {
    'acme-web': [
      { ...plan(), slug: '20261220-100000-format', ...tk(102), archived: true, pr: { number: 7, state: 'MERGED', url: 'pr7', createdAt: local(21, 8, 0), mergedAt: local(22, 14, 10) } },
      { ...plan(), slug: '20261220-110000-history', ...tk(103), pr: { number: 9, state: 'OPEN', url: 'pr9', createdAt: local(22, 11, 0), mergedAt: null } }],
    'acme-api': [{ ...plan(), slug: '20261220-120000-endpoint', ...tk(60), live: true }],
  },
});

test('epicsView: the example epic in two repos', () => {
  const { cache, plans } = example();
  const d = view(cache, { plans });
  assert.equal(d.epics.length, 1);
  const [e] = d.epics;
  assert.deepEqual(TICKET_STATES.map((s) => e.counts[s]), [2, 1, 1, 0, 1, 0]);
  assert.deepEqual(e.tickets.map((t) => t.key), [WEB + '#101', WEB + '#102', API + '#60', WEB + '#103', WEB + '#105']);
  assert.deepEqual(e.tickets.map((t) => t.state), ['done', 'done', 'running', 'owner', 'no-plan']);
  assert.equal(e.tickets[1].note, 'still open on GitHub');
  assert.deepEqual(e.tickets[3].plans, [{ project: 'acme-web', slug: '20261220-110000-history', step: 'needs-you', pr: { number: 9, state: 'OPEN', url: 'pr9' } }]);
  assert.deepEqual(e.moved, { at: local(22, 14, 10), kind: 'pr-merged', ticket: WEB + '#102', pr: 7 });
  assert.deepEqual([e.missing, e.error, e.groups], [0, '', ['acme']]);
  assert.deepEqual([d.loose, d.unread, d.prErrors, d.groups, d.at], [[], [], [], ['acme'], NOW - 240000]);
});

test('epicsView: an epic with a ticket of another group shows one time with both groups', () => {
  const { cache, plans } = example();
  const projects = [PROJECTS[0], proj('acme-api', API, 'beta')];
  const d = view(cache, { plans, projects });
  assert.equal(d.epics.length, 1);
  assert.deepEqual(d.epics[0].groups, ['acme', 'beta']);
  assert.deepEqual(TICKET_STATES.map((s) => d.epics[0].counts[s]), [2, 1, 1, 0, 1, 0]);
  assert.deepEqual(d.groups, ['acme', 'beta']);
});

test('epicsView: a parent with only PO questions is no epic and is a ticket with no epic', () => {
  const d = view(cacheOf({ [WEB]: [iss(P, 'Colours', { total: 1 })] }, { [P]: subs([sub(WEB + '#104', 'Q', { skip: 'po' })]) }));
  assert.deepEqual([d.epics, d.unread, d.loose.map((t) => t.key)], [[], [], [P]]);
});

test('epicsView: a parent with only PO questions whose last read failed is not known, and the text says why', () => {
  const cache = cacheOf({ [WEB]: [iss(P, 'Colours', { total: 1 }), iss(WEB + '#105', 'New', { parent: P })] },
    { [P]: subs([sub(WEB + '#104', 'Q', { skip: 'po' })], { error: 'HTTP 502' }) });
  const d = view(cache);
  assert.deepEqual([d.epics, d.loose, d.unread.map((u) => [u.key, u.error, u.at])], [[], [], [[P, 'HTTP 502', NOW - 240000]]]);
  assert.ok(lines(cache).includes('  ' + P + ' Colours: HTTP 502, last read 4 min ago'));
});

test('epicsView: missing tickets', () => {
  const rows = [101, 102, 103].map((n) => sub(WEB + '#' + n, 'T' + n));
  const lists = (total) => ({ [WEB]: [iss(P, 'E', { total }), iss(WEB + '#104', 'T104', { parent: P })] });
  const d = view(cacheOf(lists(4), { [P]: subs(rows) }));
  assert.equal(d.epics[0].missing, 1);
  assert.deepEqual(d.loose, []);
  assert.equal(view(cacheOf(lists(2), { [P]: subs(rows) })).epics[0].missing, 0);
});

test('epicsView: the issue list wins over a saved row', () => {
  const d = view(cacheOf({ [WEB]: [iss(P, 'E', { total: 1 }), iss(WEB + '#101', 'New title', { parent: P })] },
    { [P]: subs([sub(WEB + '#101', 'Old title', { state: 'closed', stateReason: 'completed', closedAt: local(21, 9, 0) })]) }));
  assert.deepEqual([d.epics[0].tickets[0].title, d.epics[0].tickets[0].state, d.epics[0].moved], ['New title', 'no-plan', null]);
});

test('epicsView: tickets with no epic get a note for a parent that is no open epic', () => {
  const d = view(cacheOf({ [WEB]: [
    iss(P, 'E', { total: 1 }), iss(WEB + '#101', 'In the epic', { parent: P }), iss(WEB + '#110', 'Alone'), iss(WEB + '#9', 'Below a closed one', { parent: WEB + '#90' }),
    iss(WEB + '#111', 'Sprint', { skip: 'sprint', total: 1 }), iss(WEB + '#112', 'Of the sprint', { parent: WEB + '#111' }),
    iss(WEB + '#113', 'Outside', { parent: 'example/other#5' }), iss(WEB + '#114', 'Q', { skip: 'po' })] },
  { [P]: subs([sub(WEB + '#101', 'In the epic')]) }));
  const note = (k) => 'its parent ' + k + ' is not an open epic';
  assert.deepEqual(d.loose.map((t) => [t.key, t.note]), [[WEB + '#9', note(WEB + '#90')], [WEB + '#110', null],
    [WEB + '#112', note(WEB + '#111')], [WEB + '#113', note('example/other#5')]]);
  assert.deepEqual(d.loose[0].groups, ['acme']);
  assert.deepEqual(d.unread, []);
});

test('epicsView: parents that are not known', () => {
  const never = WEB + '#1', none = WEB + '#2', half = WEB + '#3';
  const d = view(cacheOf({ [WEB]: [iss(never, 'Never', { total: 2 }), iss(none, 'None', { total: 2 }), iss(half, 'Half', { total: 2 }),
    iss(WEB + '#11', 'a', { parent: never }), iss(WEB + '#12', 'b', { parent: none }), iss(WEB + '#13', 'c', { parent: half })] },
  { [never]: { at: null, mark: null, error: 'HTTP 502', rows: null }, [none]: subs([]), [half]: subs([sub(WEB + '#14', 'Q', { skip: 'po' })]) }));
  assert.deepEqual(d.unread.map((u) => [u.key, u.error, u.missing, u.at]), [[never, 'HTTP 502', 2, null], [none, '', 2, NOW - 240000], [half, '', 1, NOW - 240000]]);
  assert.deepEqual([d.epics, d.loose], [[], []]);
});

test('epicsView: a repo with upper-case letters finds its plans, and a plan of another group counts', () => {
  const projects = [proj('acme-web', 'Example/Acme-Web', 'acme'), proj('beta', BETA, '')];
  const d = view(cacheOf({ [WEB]: [iss(P, 'E', { total: 1 })] }, { [P]: subs([sub(WEB + '#101', 'T')]) }),
    { projects, plans: { 'acme-web': [{ ...plan({ live: true }), ...tk(101) }], beta: [{ ...plan(), slug: '20261221-100000-b', ...tk(101, 'Example/acme-web') }] } });
  assert.equal(d.epics[0].tickets[0].state, 'running');
  assert.deepEqual(d.epics[0].tickets[0].plans.map((p) => p.project), ['acme-web', 'beta']);
  assert.deepEqual(d.repos.map((r) => r.repo), [WEB]);
});

test('epicsView: a nested epic shows in both places, and only dropped tickets still make an epic', () => {
  const inner = WEB + '#200';
  const d = view(cacheOf({ [WEB]: [iss(P, 'Outer', { total: 1 }), iss(inner, 'Inner', { total: 1, parent: P })] },
    { [P]: subs([sub(inner, 'Inner')]), [inner]: subs([sub(WEB + '#201', 'T', { state: 'closed', stateReason: 'not_planned' })]) }));
  assert.deepEqual(d.epics.map((e) => e.key), [P, inner]);
  assert.deepEqual([d.epics[0].tickets[0].state, d.epics[0].tickets[0].note], ['no-plan', 'is an epic itself']);
  assert.equal(d.epics[1].counts.dropped, 1);
  assert.deepEqual(d.loose, []);
});

test('epicsView: epics come by the newest movement, those with none last', () => {
  const e = (n) => WEB + '#' + n, t = (n, day) => subs([sub(e(n), 'T', { state: 'closed', closedAt: day && local(day, 1, 0) })]);
  const d = view(cacheOf({ [WEB]: [2, 10, 3, 4].map((n) => iss(e(n), 'E', { total: 1 })) }, { [e(2)]: t(21), [e(10)]: t(22), [e(3)]: t(23, 5), [e(4)]: t(24, 6) }));
  assert.deepEqual(d.epics.map((x) => x.key), [e(4), e(3), e(2), e(10)]);
});

test('epicsView: the start of an archived run and the PO bullets are asked only for the plans that need them', () => {
  const starts = [], holds = [];
  const args = { runStart: (p, s) => { starts.push(p + '/' + s); return local(22, 18, 0); }, poHold: (p, s) => { holds.push(p + '/' + s); return true; } };
  const plans = { 'acme-web': [{ ...plan(), slug: '20261220-100000-old', ...tk(101), archived: true }, { ...plan(), slug: '20261221-100000-new', ...tk(101) },
    { ...plan({ run: runOf() }), slug: '20261221-110000-run', ...tk(102) }, { ...plan(), slug: '20261221-120000-free', tickets: [] }] };
  const d = view(cacheOf({ [WEB]: [iss(P, 'E', { total: 2 })] }, { [P]: subs([sub(WEB + '#101', 'A'), sub(WEB + '#102', 'B')]) }), { plans, args });
  assert.deepEqual(d.epics[0].moved, { at: local(22, 18, 0), kind: 'run', ticket: WEB + '#101', pr: null });
  assert.deepEqual([starts, holds], [['acme-web/20261220-100000-old'], ['acme-web/20261221-100000-new']]);
  assert.equal(d.epics[0].tickets.find((t) => t.key === WEB + '#101').reason, 'waits for the PO');
});

test('epicsView: open and held PO questions make a plan wait, an answered one does not', () => {
  const slug = '20261220-100000-a';
  const reason = (q) => view(cacheOf({ [WEB]: [iss(P, 'E', { total: 1 })] }, { [P]: subs([sub(WEB + '#101', 'A')]) }),
    { plans: { 'acme-web': [{ ...plan(), ...tk(101) }] }, args: { questions: [{ project: 'acme-web', plan: slug, kind: 'blocking', state: 'open', ...q }] } }).epics[0].tickets[0].reason;
  assert.equal(reason({}), 'waits for the PO');
  assert.equal(reason({ state: 'unclear' }), 'waits for the PO');
  assert.equal(reason({ kind: null, plan: slug + '-blocking' }), 'waits for the PO');
  assert.equal(reason({ state: 'answered' }), 'not started');
  assert.equal(reason({ kind: 'for-information' }), 'not started');
  assert.equal(reason({ project: 'acme-api' }), 'not started');
});

test('epicsView: plans without hasPipeline use the project value for slot reasons', () => {
  const { hasPipeline: _, ...held } = plan({ hold: { at: 1 } });
  const { hasPipeline: ignored, ...ready } = plan({ slug: '20261220-110000-b', waits: [{ text: 'plan done', met: true }], slotWhy: 'run slots 3/3' });
  const cache = cacheOf({ [WEB]: [iss(P, 'E', { total: 2 })] }, { [P]: subs([sub(WEB + '#101', 'A'), sub(WEB + '#102', 'B')]) });
  const d = view(cache, { plans: { 'acme-web': [{ ...held, ...tk(101) }, { ...ready, ...tk(102) }] } });
  assert.deepEqual(d.epics[0].tickets.map((t) => [t.state, t.reason]), [
    ['waits', 'held by you'], ['waits', 'last check: run slots 3/3'],
  ]);
});

test('epicsView: a repo whose project left its group gives nothing, and a repo with no read has no time', () => {
  const { cache } = example();
  const gone = view(cache, { projects: PROJECTS.map((p) => ({ ...p, group: '' })) });
  assert.deepEqual([gone.epics, gone.loose, gone.unread, gone.repos, gone.at], [[], [], [], [], null]);
  const d = view(cacheOf({ [WEB]: [] }), { args: { state: [{ ...PROJECTS[0], prError: 'no gh login', plans: [] }] } });
  assert.equal(d.at, null);
  assert.deepEqual(d.repos[1], { repo: API, at: null, error: '' });
  assert.deepEqual(d.prErrors, [{ project: 'acme-web', error: 'no gh login' }]);
});

test('epicsView: a parent that is kept one more refresh is an epic, never a ticket with no epic', () => {
  const list = [iss(P, 'E', { total: 1, gone: true }), iss(WEB + '#120', 'Plain', { gone: true })];
  const d = view(cacheOf({ [WEB]: list }, { [P]: subs([sub(WEB + '#101', 'A')]) }));
  assert.deepEqual([d.epics.map((e) => e.key), d.loose], [[P], []]);
});

// --- epicsText ---

/** The text lines of the view of `cache`, as `dash epics` prints them. */
const lines = (cache, { o, everyMs = 600000, ...opts } = {}) => epicsText({ ...view(cache, o), everyMs }, { now: NOW, ...opts }).split('\n');
const NOT_READ = 'not read yet: the dashboard that runs the watcher reads GitHub in the first minutes after its start';

test('epicsText: the exact text of the example', () => {
  const { cache, plans } = example();
  for (let n = 201; n <= 212; n++) cache.repos[WEB].issues.push(iss(WEB + '#' + n, 'Plain'));
  assert.equal(lines(cache, { o: { plans } }).join('\n'), `1 epic, read 4 min ago
example/acme-web#100 Invoice export [acme]: 2 of 5 done, 1 running, 1 waits for you, 1 no plan yet
  last movement 2026-12-22 14:10: PR #7 merged (example/acme-web#102)
  done              example/acme-web#101 Export button
  done              example/acme-web#102 File format (still open on GitHub)
  running           example/acme-api#60 Export endpoint
  waits for you     example/acme-web#103 Export history: PR #9 waits for your merge
  no plan yet       example/acme-web#105 Export by mail
12 open tickets have no epic (--no-epic lists them)`);
});

test('epicsText: not read yet, off, and refresh off with facts', () => {
  assert.deepEqual(lines(cacheOf({})), [NOT_READ]);
  assert.deepEqual(lines(cacheOf({}), { everyMs: 0 }), ['off (DASH_EPICS_MS=0)']);
  const { cache } = example();
  const off = lines(cache, { everyMs: 0 });
  assert.equal(off[0], '1 epic, read 4 min ago, refresh off');
  assert.match(off[1], /^example\/acme-web#100 Invoice export/);
});

test('epicsText: failed reads name the repo, the epic and the parent with their last good read', () => {
  const { cache } = example();
  Object.assign(cache.repos[API], { error: 'HTTP 502', at: NOW - 2 * 3600000 });
  Object.assign(cache.subs[P], { error: 'HTTP 503', at: NOW - 3 * 86400000 });
  cache.repos[WEB].issues[0].total = 8;
  cache.repos[WEB].issues.push(iss(WEB + '#130', 'Not read', { total: 1 }), iss(WEB + '#131', 'Broken', { total: 1 }));
  cache.subs[WEB + '#131'] = { at: null, mark: null, rows: null, error: 'HTTP 404' };
  const state = PROJECTS.map((p, i) => ({ ...p, prError: i ? '' : 'no gh login', plans: [] }));
  const out = lines(cache, { o: { args: { state } } });
  assert.deepEqual(out.slice(0, 5), ['1 epic, read 2 h ago', 'example/acme-api: HTTP 502, last read 2 h ago',
    'the PRs of acme-web are not known: no gh login', '2 parent issues are not read yet or not readable',
    '  example/acme-web#131 Broken: HTTP 404, never read']);
  assert.ok(out.includes('  read failed: HTTP 503, last read 3 days ago'));
  assert.ok(out.includes('  2 tickets cannot be read'));
});

test('epicsText: one repo that was never read does not hide the epics of the other', () => {
  const { cache } = example();
  cache.repos[API] = { at: null, error: 'HTTP 502', issues: [] };
  const out = lines(cache);
  assert.deepEqual(out.slice(0, 2), ['1 epic, read 4 min ago', 'example/acme-api: HTTP 502, never read']);
  assert.match(out[2], /^example\/acme-web#100 Invoice export/);
});

test('epicsText: a group keeps the whole epic, and noEpic lists the tickets with no epic', () => {
  const { cache, plans } = example();
  cache.repos[WEB].issues.push(iss(WEB + '#120', 'Web ticket'));
  cache.repos[API].issues.push(iss(API + '#61', 'Api ticket', { parent: API + '#1' }));
  const o = { plans, projects: [PROJECTS[0], proj('acme-api', API, 'beta')] };
  const all = lines(cache, { o }), beta = lines(cache, { o, group: 'beta' });
  assert.deepEqual(beta.slice(0, -1), all.slice(0, -1));
  assert.equal(all.at(-1), '2 open tickets have no epic (--no-epic lists them)');
  assert.equal(beta.at(-1), '1 open ticket has no epic (--no-epic lists them)');
  assert.deepEqual(lines(cache, { o, group: 'beta', noEpic: true }), ['1 epic, read 4 min ago', '1 open ticket has no epic:',
    '  no plan yet       example/acme-api#61 Api ticket (its parent example/acme-api#1 is not an open epic)']);
  assert.deepEqual(lines(cache, { o, group: 'other' }), ['0 epics, read 4 min ago']);
});

test('epicsText: the words of a wait and of a dropped ticket, no movement, and no control characters', () => {
  const cache = cacheOf({ [WEB]: [iss(P, 'E\u001b[31m\nvil\u009b', { total: 2 })] }, { [P]: subs([
    sub(WEB + '#101', 'A'), sub(WEB + '#102', 'B', { state: 'closed', stateReason: 'not_planned' })]) });
  const plans = { 'acme-web': [{ ...plan({ status: 'parked' }), slug: 'no-stamp', ...tk(101) }] };
  assert.deepEqual(lines(cache, { o: { plans } }).slice(1), [
    'example/acme-web#100 E[31mvil [acme]: 0 of 1 done, 1 planned, waits, 1 closed, not done', '  no movement found',
    '  planned, waits    example/acme-web#101 A: parked', '  closed, not done  example/acme-web#102 B']);
});
