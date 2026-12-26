// Unit tests of apps/dashboard/core/groups.mjs, the pure helpers of the group ledger and the checklist.
//
//   node --test apps/dashboard/test/groups.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { safeGroup, parseTickets, ticketKey, planStep, buildChain, groupSummary, ledgerTemplate, repoOf, relatedRepos, triageEvents, planRows, workRows, leadPlanRequest, PLAN_REQUEST_MAX } from '../core/groups.mjs';

test('groups.mjs has no imports: pure helpers, no npm dependency (AGENTS.md hard rule)', () => {
  const src = readFileSync(new URL('../core/groups.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /^\s*import\s/m);
  assert.doesNotMatch(src, /\brequire\(|\bimport\(/);
});

test('safeGroup: good and bad names', () => {
  for (const s of ['acme-product', 'a.b_c', 'a'.repeat(40)]) assert.equal(safeGroup(s), true, s);
  for (const s of ['', '.', '..', 'a/b', 'a b', 'a'.repeat(41), null, 7]) assert.equal(safeGroup(s), false, String(s));
});

const head = (...lines) => ['# Plan: x', '', '- **Base**: main', ...lines, '', '## Goal', '', 'Body.'].join('\n');

test('parseTickets: reads the header line', () => {
  assert.deepEqual(parseTickets(head('- **Tickets**: #41, example/acme-api#7')),
    [{ repo: null, number: 41 }, { repo: 'example/acme-api', number: 7 }]);
  assert.deepEqual(parseTickets(head('* **Tickets**: #41 #41')), [{ repo: null, number: 41 }]);
  assert.deepEqual(parseTickets(head('- **Tickets**: none')), []);
  assert.deepEqual(parseTickets(head()), []);
  assert.deepEqual(parseTickets(''), []);
  // a Markdown link counts as its text
  assert.deepEqual(parseTickets(head('- **Tickets**: [#961](https://github.com/example/acme-web/issues/961) (D1 team), [example/acme-api#7](https://example.test/7)')),
    [{ repo: null, number: 961 }, { repo: 'example/acme-api', number: 7 }]);
});

test('parseTickets: skips fragments, removes backticks', () => {
  assert.deepEqual(parseTickets(head('- **Tickets**: abc#41, #12345678, acme-api#41, https://github.com/example/acme-api/issues/41, #7')),
    [{ repo: null, number: 7 }]);
  assert.deepEqual(parseTickets(head('- **Tickets**: `#41`')), [{ repo: null, number: 41 }]);
});

test('parseTickets: ignores the body and fences', () => {
  assert.deepEqual(parseTickets('# Plan: x\n\n## Goal\n\n- **Tickets**: #41\n'), []);
  assert.deepEqual(parseTickets('# Plan: x\n\n```\n- **Tickets**: #41\n```\n\n## Goal\n'), []);
  assert.deepEqual(parseTickets('# Plan: x\n\n```\n## Example\n```\n- **Tickets**: #41\n\n## Goal\n'), [{ repo: null, number: 41 }]);
});

test('ticketKey: repo, issues URL, neither, and case', () => {
  assert.deepEqual(ticketKey({ repo: 'example/acme-api', number: 41 }, '', 'acme-web'),
    { key: 'example/acme-api#41', url: 'https://github.com/example/acme-api/issues/41' });
  assert.deepEqual(ticketKey({ repo: null, number: 41 }, 'https://github.com/example/acme-api/issues/', 'acme-api'),
    { key: 'example/acme-api#41', url: 'https://github.com/example/acme-api/issues/41' });
  assert.deepEqual(ticketKey({ repo: null, number: 41 }, '', 'acme-api'), { key: 'acme-api#41', url: null });
  assert.equal(ticketKey({ repo: 'example/acme-api', number: 41 }, '', 'acme-web').key,
    ticketKey({ repo: null, number: 41 }, 'https://github.com/example/acme-api/issues/', 'acme-api').key);
  assert.deepEqual(ticketKey({ repo: 'Example/Acme-API', number: 41 }, '', 'x'),
    { key: 'example/acme-api#41', url: 'https://github.com/Example/Acme-API/issues/41' });
});

const NOW = Date.parse('2026-11-27T12:00:00Z');
const MIN = 60 * 1000;
const STALE = 30 * MIN;
const step = (p) => planStep(p, NOW, STALE);
const fresh = (status = 'RUNNING') => ({ run: { outcome: 'running', status }, reportAt: NOW - MIN });
const old = (status = 'RUNNING') => ({ run: { outcome: 'running', status }, reportAt: NOW - 31 * MIN });
const PR = (state) => ({ pr: { number: 7, state, url: 'https://example.test/pull/7' } });

test('planStep: one case per step and per rule order', () => {
  assert.equal(step({ archived: true }), 'done');
  assert.equal(step({ ...PR('MERGED'), run: { outcome: 'failed', status: 'FAILED: test' } }), 'done');
  assert.equal(step({ ...PR('CLOSED') }), 'closed');
  assert.equal(step({ ...PR('CLOSED'), live: true }), 'running');
  assert.equal(step({ ...PR('CLOSED'), launch: { state: 'starting' } }), 'running');
  assert.equal(step({ ...PR('CLOSED'), ...fresh() }), 'running');
  assert.equal(step(fresh()), 'running');
  assert.equal(step(old()), 'failed');
  assert.equal(step(fresh('CLEANED (worktree removed)')), 'planned');
  assert.equal(step(old('CLEANED (worktree removed)')), 'planned');
  assert.equal(step(old('unknown')), 'planned');
  assert.equal(step({ ...fresh('CLEANED'), ...PR('OPEN') }), 'needs-you');
  assert.equal(step({ ...old('CLEANED'), ...PR('OPEN') }), 'needs-you');
  assert.equal(step({ launch: { state: 'starting' } }), 'running');
  assert.equal(step({ run: { outcome: 'failed', status: 'FAILED: test' } }), 'failed');
  assert.equal(step({ launch: { state: 'failed' } }), 'failed');
  assert.equal(step({ run: { outcome: 'needs-you', status: 'VERIFIED' } }), 'needs-you');
  assert.equal(step({ chatWaits: 1 }), 'needs-you');
  assert.equal(step(PR('OPEN')), 'needs-you');
  assert.equal(step({ waits: [{ text: 'a PR #1 merged', met: true }, { text: 'b PR #2 merged', met: false }] }), 'waiting');
  assert.equal(step({ waits: [{ text: 'a PR #1 merged', met: true }] }), 'planned');
  assert.equal(step({}), 'planned');
});

test('planStep: a plan in the launch line counts as running', () => {
  assert.equal(step({ launch: { state: 'queued', at: '2026-11-27T11:59:00.000Z', position: 1, reason: 'runs 6/6' } }), 'running');
  assert.equal(step({ ...PR('CLOSED'), launch: { state: 'queued' } }), 'running');
});

const plan = (slug, extra = {}) => ({ slug, title: slug.slice(16), tickets: [], ...extra });

test('buildChain: groups one ticket across two repos (the Goal example)', () => {
  const projects = [
    { name: 'acme-api', issuesUrl: 'https://github.com/example/acme-api/issues/', plans: [
      plan('20261127-100000-invoice-export', { tickets: [{ repo: null, number: 41 }], ...PR('OPEN') }),
    ] },
    { name: 'acme-web', issuesUrl: '', plans: [
      plan('20261127-110000-invoice-screen', { tickets: [{ repo: 'example/acme-api', number: 41 }],
        waits: [{ text: 'acme-api PR #7 merged', met: false, kind: 'pr' }, { text: 'nope PR #1 merged', met: false, error: 'unknown project' }] }),
    ] },
  ];
  const c = buildChain(projects, NOW, STALE);
  assert.equal(c.tickets.length, 1);
  const t = c.tickets[0];
  assert.equal(t.key, 'example/acme-api#41');
  assert.equal(t.url, 'https://github.com/example/acme-api/issues/41');
  assert.equal(t.done, false);
  assert.deepEqual(t.plans.map((r) => [r.project, r.slug, r.step]), [
    ['acme-api', '20261127-100000-invoice-export', 'needs-you'],
    ['acme-web', '20261127-110000-invoice-screen', 'waiting'],
  ]);
  assert.deepEqual(t.plans[0].pr, { number: 7, state: 'OPEN', url: 'https://example.test/pull/7' });
  assert.equal(t.plans[0].waits, null);
  assert.deepEqual(t.plans[1].waits, [
    { text: 'acme-api PR #7 merged', met: false, error: null },
    { text: 'nope PR #1 merged', met: false, error: 'unknown project' },
  ]);
  assert.equal(t.plans[1].pr, null);
  assert.equal(t.plans[1].archived, false);
  assert.deepEqual(c.untracked, []);
});

test('groupSummary: open tickets, and each plan that needs you once', () => {
  const row = (slug, step, extra = {}) => ({ project: 'acme-api', slug, step, archived: false, ...extra });
  assert.deepEqual(groupSummary({ tickets: [], untracked: [] }), { tickets: 0, needsYou: 0 });
  assert.deepEqual(groupSummary({
    tickets: [
      { key: 'a#41', done: false, plans: [row('s1', 'needs-you'), row('s2', 'waiting')] },
      { key: 'a#52', done: false, plans: [row('s1', 'needs-you')] },          // the same plan in a second ticket
      { key: 'a#60', done: true, plans: [row('s3', 'done')] },                // a done ticket is not counted
      { key: 'a#61', done: false, plans: [row('s4', 'needs-you', { archived: true }), row('s5', 'planned')] },
    ],
    untracked: [row('s6', 'needs-you'), { ...row('s1', 'needs-you'), project: 'acme-web' }],
  }), { tickets: 3, needsYou: 3 });
});

test('buildChain: archived and untracked rules', () => {
  const T = (n) => ({ repo: null, number: n });
  const projects = [{ name: 'acme-api', issuesUrl: 'https://github.com/example/acme-api/issues/', plans: [
    plan('20261127-100000-active-41', { tickets: [T(41)] }),
    plan('20261120-100000-old-41', { tickets: [T(41)], archived: true }),
    plan('20261120-110000-old-50', { tickets: [T(50)], archived: true }),
    plan('20261127-120000-no-ticket'),
    plan('20261120-120000-old-no-ticket', { archived: true }),
    plan('20261127-130000-two-tickets', { tickets: [T(60), T(61)] }),
    plan('20261127-140000-same-twice', { tickets: [T(70), { repo: 'example/acme-api', number: 70 }] }),
    plan('20261127-150000-merged-80', { tickets: [T(80)], ...PR('MERGED') }),
    plan('20261120-150000-old-80', { tickets: [T(80)], archived: true }),
  ] }];
  const c = buildChain(projects, NOW, STALE);
  const by = Object.fromEntries(c.tickets.map((t) => [t.key, t]));
  const p = 'example/acme-api#';
  assert.deepEqual(by[p + 41].plans.map((r) => [r.slug, r.step, r.archived]),
    [['20261120-100000-old-41', 'done', true], ['20261127-100000-active-41', 'planned', false]]);
  assert.equal(by[p + 41].done, false);
  assert.equal(by[p + 50], undefined);
  assert.deepEqual(c.untracked.map((r) => r.slug), ['20261127-120000-no-ticket']);
  assert.ok(!JSON.stringify(c).includes('old-no-ticket'));
  assert.deepEqual(by[p + 60].plans.map((r) => r.slug), ['20261127-130000-two-tickets']);
  assert.deepEqual(by[p + 61].plans.map((r) => r.slug), ['20261127-130000-two-tickets']);
  assert.equal(by[p + 70].plans.length, 1);
  assert.equal(by[p + 80].done, true);
  // Tickets sort by their first row's slug: #41 and #80 start with an archived 20261120 row.
  assert.deepEqual(c.tickets.map((t) => t.key), [p + 41, p + 80, p + 60, p + 61, p + 70]);
});

test('buildChain: a row copies the sprint of its plan, else null', () => {
  const projects = [{ name: 'acme-api', issuesUrl: '', plans: [
    plan('20261201-100000-in-sprint', { tickets: [{ repo: null, number: 41 }], sprint: 'lang-demo' }),
    plan('20261201-110000-no-sprint'),
  ] }];
  const c = buildChain(projects, NOW, STALE);
  assert.equal(c.tickets[0].plans[0].sprint, 'lang-demo');
  assert.equal(c.untracked[0].sprint, null);
});

test('buildChain: a parent plan (one with child plans) does not keep its ticket open', () => {
  // the parent plan is never launched, so its step stays planned; its child plans are merged
  const t41 = { tickets: [{ repo: null, number: 41 }] };
  const projects = [{ name: 'acme-web', issuesUrl: '', plans: [
    plan('20261201-090000-parent', { ...t41, kids: { done: 1, total: 2 } }),
    plan('20261201-100000-child-a', { ...t41, ...PR('MERGED') }),
    plan('20261201-110000-child-b', { ...t41, ...PR('MERGED') }),
  ] }];
  const c = buildChain(projects, NOW, STALE);
  assert.equal(c.tickets[0].done, true, 'the merged child plans make the ticket done');
  assert.deepEqual(c.tickets[0].plans.map((r) => [r.slug.slice(16), r.step, r.parent]), [['parent', 'planned', true], ['child-a', 'done', false], ['child-b', 'done', false]]);
  assert.equal(groupSummary(c).tickets, 0);
  // a child plan that is not done keeps the ticket open
  const open = buildChain([{ ...projects[0], plans: [...projects[0].plans.slice(0, 2), plan('20261201-110000-child-b', t41)] }], NOW, STALE);
  assert.equal(open.tickets[0].done, false);
  // a ticket with only a parent plan follows that plan
  assert.equal(buildChain([{ ...projects[0], plans: [projects[0].plans[0]] }], NOW, STALE).tickets[0].done, false);
  assert.deepEqual(workRows([{ parent: true, step: 'planned' }]), [{ parent: true, step: 'planned' }]);
  assert.deepEqual(workRows([{ parent: true }, { parent: false, step: 'done' }]), [{ parent: false, step: 'done' }]);
  assert.deepEqual(workRows(undefined), []);
});

test('buildChain and planRows: a plan with the Master plan header is a parent plan, also with no child plan yet', () => {
  const t41 = { tickets: [{ repo: null, number: 41 }] };
  const projects = [{ name: 'acme-web', issuesUrl: '', plans: [plan('20261201-090000-parent', { ...t41, master: true }), plan('20261201-100000-child', t41)] }];
  assert.deepEqual(buildChain(projects, NOW, STALE).tickets[0].plans.map((r) => r.parent), [true, false]);
  assert.deepEqual(planRows(projects, NOW, STALE).map((r) => r.parent), [true, false]);
});

test('planRows: a plan that the owner holds gives hold true, each other plan false', () => {
  const held = { at: '2026-12-01T10:00:00.000Z' };
  const projects = [{ name: 'acme-web', issuesUrl: '', plans: [plan('20261201-090000-held', { hold: held }), plan('20261201-100000-free', { hold: null })] }];
  assert.deepEqual(planRows(projects, NOW, STALE).map((r) => r.hold), [true, false]);
});

test('planRows: archived rows always, one key per ticket, the same key for #41 and owner/repo#41', () => {
  const projects = [
    { name: 'acme-api', issuesUrl: 'https://github.com/example/acme-api/issues/', plans: [
      plan('20261120-100000-old-41', { tickets: [{ repo: null, number: 41 }], archived: true, sprint: 'lang-demo' }),
      plan('20261201-100000-two', { tickets: [{ repo: null, number: 42 }, { repo: null, number: 43 }, { repo: 'Example/acme-api', number: 42 }] }),
    ] },
    { name: 'acme-web', issuesUrl: '', plans: [
      plan('20261201-110000-web-41', { tickets: [{ repo: 'example/acme-api', number: 41 }], ...PR('OPEN') }),
    ] },
  ];
  const rows = planRows(projects, NOW, STALE);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0], { project: 'acme-api', slug: '20261120-100000-old-41', title: 'old-41', step: 'done', pr: null, sprint: 'lang-demo', archived: true, parent: false, hold: false, keys: ['example/acme-api#41'] });
  assert.deepEqual(rows[1].keys, ['example/acme-api#42', 'example/acme-api#43']);
  assert.equal(rows[1].sprint, null);
  assert.deepEqual(rows[2].keys, rows[0].keys);
  assert.deepEqual(rows[2].pr, { number: 7, state: 'OPEN', url: 'https://example.test/pull/7' });
  // unlike planRows, buildChain drops the archived plan of a ticket with no active plan
  assert.equal(buildChain([projects[0]], NOW, STALE).tickets.some((t) => t.key === 'example/acme-api#41'), false);
});

test('ledgerTemplate: title and three sections, no questions section', () => {
  const t = ledgerTemplate('acme-product');
  for (const s of ['# Ledger: acme-product', '## Goals', '## Holds', '## Notes']) assert.ok(t.includes(s), s);
  assert.ok(!t.includes('## PO questions'));
});

test('repoOf: the repo of a GitHub issues URL, else null', () => {
  assert.equal(repoOf('https://github.com/acme/api/issues/'), 'acme/api');
  for (const bad of ['', null, undefined, 'https://gitlab.example/acme/api/issues/', 'https://github.com/acme/api/issues/7'])
    assert.equal(repoOf(bad), null, String(bad));
});

test('relatedRepos: the other repos of the group, one per repo, without the own repo', () => {
  const gh = (r) => 'https://github.com/' + r + '/issues/';
  const web = { name: 'acme-web', group: 'acme-product', short: 'web', issuesUrl: gh('acme/web') };
  const all = [
    web,
    { name: 'acme-api', group: 'acme-product', short: 'api', issuesUrl: gh('acme/api') },
    { name: 'acme-e2e', group: 'acme-product', short: '', issuesUrl: '' },
    { name: 'beta-api', group: 'beta', short: '', issuesUrl: gh('acme/beta') },
    { name: 'acme-web-2', group: 'acme-product', short: '', issuesUrl: gh('Acme/Web') },
  ];
  assert.deepEqual(relatedRepos(web, all),
    { group: 'acme-product', self: 'acme/web', related: [{ repo: 'acme/api', project: 'acme-api', short: 'api' }] });
  // two projects on one repo: the first one only
  const two = [...all, { name: 'acme-api-2', group: 'acme-product', short: 'a2', issuesUrl: gh('acme/api') }];
  assert.deepEqual(relatedRepos(web, two).related, [{ repo: 'acme/api', project: 'acme-api', short: 'api' }]);
  // no group, no own repo, no other repo
  assert.equal(relatedRepos({ ...web, group: '' }, all), null);
  assert.equal(relatedRepos({ ...web, issuesUrl: '' }, all), null);
  assert.equal(relatedRepos(web, [web, all[2], all[3], all[4]]), null);
});

test('triageEvents: a baseline first, then one event per new number', () => {
  const i = (n) => ({ number: n, title: 'Total is null', url: 'https://example.test/issues/' + n, createdAt: '2026-11-28T09:00:00Z' });
  assert.deepEqual(triageEvents(null, [i(89)]), []);
  assert.deepEqual(triageEvents([89], [i(89), i(90)]),
    [{ type: 'triage-ticket', number: 90, title: 'Total is null', url: 'https://example.test/issues/90' }]);
  assert.deepEqual(triageEvents([89, 90], [i(90)]), []);
});

test('leadPlanRequest: a /skill-1-plan message gives the request, its tickets and the time', () => {
  const now = new Date('2026-12-07T10:00:00Z');
  const r = leadPlanRequest('Run /skill-1-plan for: ana-example/shop#62, #7.\n--max-rounds 2', null, false, now);
  assert.deepEqual(r, { text: 'for: ana-example/shop#62, #7. --max-rounds 2', at: '2026-12-07T10:00:00.000Z',
    tickets: [{ repo: 'ana-example/shop', number: 62 }, { repo: null, number: 7 }] });
  // the text is cut to PLAN_REQUEST_MAX characters
  assert.equal(leadPlanRequest('/skill-1-plan ' + 'x'.repeat(1000), null, false, now).text.length, PLAN_REQUEST_MAX);
  // a new plan request in the open session replaces the old one
  assert.equal(leadPlanRequest('/skill-1-plan #9', r, true, now).tickets[0].number, 9);
});

test('leadPlanRequest: an answer keeps the request; other work in a new session clears it', () => {
  const prev = { text: 'for: #62', tickets: [{ repo: null, number: 62 }], at: '2026-12-07T10:00:00.000Z' };
  assert.equal(leadPlanRequest('1A, 2B', prev, true), prev);
  assert.equal(leadPlanRequest('Fix the merge conflict of PR #70', prev, false), null);
  assert.equal(leadPlanRequest('1A', null, true), null);
  // a longer command name is not /skill-1-plan
  assert.equal(leadPlanRequest('/skill-1-planner #3', null, false), null);
});
