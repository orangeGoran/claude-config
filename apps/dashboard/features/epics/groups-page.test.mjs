// The Groups page (groups-page.js): its HTML from an answer of GET /api/all-groups, and its reload and paint rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupsHtml } from './groups-page.js';
import { routerState } from '../../page/js/shell/router.js';

const NOW = Date.parse('2026-12-24T12:00:00Z'), HOUR = 3600e3, DAY = 24 * HOUR;
const iso = (ms) => new Date(NOW - ms).toISOString();
const pr = (project, number, age) => ({ number, url: 'https://github.com/example/' + project + '/pull/' + number, createdAt: age == null ? null : iso(age) });
const ticket = (n, state, title, o = {}) => ({ key: 'example/acme-web#' + n, url: 'https://github.com/example/acme-web/issues/' + n, title, state, reason: '', note: '', plans: [], ...o });
const PROJECTS = [{ name: 'acme-web', group: 'acme' }, { name: 'acme-api', group: 'acme' }, { name: 'beta-app', group: 'beta' }, { name: 'notes', group: '' }];
const epic = (o = {}) => ({ key: 'example/acme-web#1', url: 'https://github.com/example/acme-web/issues/1', title: 'Invoice export', groups: ['acme'], at: NOW - 5 * 60e3, error: '', missing: 0,
  counts: { done: 2, running: 1, owner: 1, waits: 0, 'no-plan': 1, dropped: 0 }, moved: { at: iso(2 * HOUR), kind: 'pr-opened', ticket: 'example/acme-web#4', pr: 9 },
  tickets: [ticket(2, 'done', 'Export base'), ticket(4, 'owner', 'Export history', { reason: 'PR #9 waits for your merge', plans: [{ project: 'acme-web', slug: '20261223-101500-export-history', step: 'needs-you', pr: 9 }] })], ...o });
const answer = (o = {}) => ({ at: NOW, maxRuns: 10,
  epics: { at: NOW, everyMs: 900000, unread: [], prErrors: [], groups: ['acme', 'beta'], loose: [], repos: [{ repo: 'example/acme-web', at: NOW - 5 * 60e3, error: '' }], epics: [epic()] },
  groups: [
    { group: 'acme', owned: 8, used: 9, sprints: [{ name: 'export', status: 'active', deadlineText: null, ticketsDone: 2, ticketsTotal: 5, projects: ['acme-web'] }], sprintError: false,
      running: [{ project: 'acme-web', slug: 'export-pdf', title: 'Export as PDF' }, { project: 'acme-api', slug: 'export-api', title: 'Export API' }],
      blocked: [{ project: 'acme-api', slug: 'export-mail', title: 'Export by mail', reason: 'waits for acme-web PR #9 merged' }] },
    { group: 'beta', owned: 2, used: 0, sprints: [], sprintError: false, running: [], blocked: [] },
    { group: '', owned: null, used: 0, sprints: [], sprintError: false, running: [], blocked: [] }],
  merge: [
    { kind: 'plan', project: 'acme-web', group: 'acme', slug: 'export-history', title: 'Export history', pr: pr('acme-web', 9, DAY / 2), before: null,
      waiting: [{ project: 'acme-api', slug: 'export-mail', title: 'Export by mail' }, { project: 'acme-web', slug: 'old', title: 'Old report' }] },
    { kind: 'plan', project: 'beta-app', group: 'beta', slug: 'login', title: 'New login', pr: pr('beta-app', 40, 3 * DAY), waiting: [], before: { project: 'acme-api', number: 12 } }],
  prErrors: [], ...o });
const html = (d, o = {}) => groupsHtml(d, { projects: PROJECTS, now: NOW, projPill: (name) => '<i>' + name + '</i> ', ...o });
const text = (h) => h.replace(/<svg.*?<\/svg>/g, '').replace(/<\/(div|h2|h3|summary)>/g, '\n').replace(/<[^>]+>/g, '').replace(/ +/g, ' ');

test('the page shows the epics, the groups and the merge list of the example', () => {
  const h = html(answer()), t = text(h);
  assert.match(t, /Epics read 5 min ago/);
  assert.match(t, /Invoice export acme · 2 of 5 done, 1 running, 1 waits for you, 1 no plan yet · last movement 2 h ago: PR #9 opened/);
  assert.match(t, /waits for youExport history · PR #9 waits for your merge · plan export-history/);
  assert.match(t, /Groups 9 of 10 slots/);
  assert.match(t, /acme 9 of 8 slots in use/);
  assert.match(t, /No group 0 runs/);
  assert.match(t, /Sprintexport · 2 of 5 tickets done · active/);
  assert.match(t, /Blocked:acme-api Export by mail · waits for acme-web PR #9 merged/);
  assert.match(t, /1\.acme-web PR #9 Export history · 2 plans wait for it: Export by mail, Old report · open since 12 h\n/);
  assert.match(t, /2\.beta-app PR #40 New login · before PR #12 of acme-api · open since 3 days\n/);
  assert.ok(t.indexOf('PR #9 Export history') < t.indexOf('PR #40 New login'));
  assert.match(h, /data-open="acme-web\/export-history" data-k="merge /);
  assert.doesNotMatch(t, /NaN|undefined|null/);
});

test('a text of GitHub is no tag, and only an https URL is a link', () => {
  const bad = '<img src=x>';
  const d = answer({ merge: [{ kind: 'sprint', project: 'acme-web', group: 'acme', slug: null, title: bad, pr: { number: 3, url: 'javascript:alert(1)', createdAt: null }, waiting: [], before: null },
    { kind: 'upgrade', project: 'acme-web', group: 'acme', slug: null, title: 'Bootstrap upgrade', pr: pr('acme-web', 5), waiting: [], before: null }] });
  d.epics.epics = [epic({ title: bad, tickets: [ticket(4, 'waits', bad, { url: 'javascript:alert(2)', reason: bad, note: '"' + bad })] })];
  const h = html(d);
  assert.doesNotMatch(h, /<img|javascript:/);
  assert.match(h, /&lt;img src=x&gt;/);
  assert.match(h, /<a href="https:\/\/github\.com\/example\/acme-web\/pull\/5" target="_blank"/);
});

test('a project pick hides the other groups, PRs and runs, and keeps the row numbers and the slots', () => {
  const d = answer({ prErrors: [{ project: 'acme-web', error: 'no login' }] });
  d.epics.epics.push(epic({ key: 'example/beta-app#1', title: 'Beta login', groups: ['beta'] }));
  const beta = text(html(d, { scope: 'group:beta' }));
  assert.match(beta, /Beta login/);
  assert.match(beta, /2\.beta-app PR #40/);
  assert.doesNotMatch(beta, /Invoice export|acme-web PR #9|9 of 8|No group|no login|of 10 slots/);
  const web = text(html(d, { scope: 'acme-web' }));
  assert.match(web, /acme 9 of 8 slots in use · 1 run in acme-web/);
  assert.match(web, /Invoice export/);
  assert.match(web, /Export as PDF/);
  assert.match(web, /2 plans wait for it/);
  assert.match(web, /the PRs of acme-web are not known: no login/);
  assert.doesNotMatch(web, /Export API|Blocked:|Beta login|PR #40|of 10 slots/);
});

test('a pick of each project of a shared repo shows the PR, with the project that has its plan', () => {
  const issues = (repo) => 'https://github.com/' + repo + '/issues/';
  const projects = [{ name: 'acme-copy', group: 'acme', issuesUrl: issues('Example/Acme-Web') }, { name: 'acme-web', group: 'acme', issuesUrl: issues('example/acme-web') },
    { name: 'beta-app', group: 'beta', issuesUrl: issues('example/beta-app') }, { name: 'notes', group: '', issuesUrl: '' },
    { name: 'gamma-web', group: 'gamma', issuesUrl: issues('example/acme-web') }];
  const list = (scope, d = answer()) => { const t = text(html(d, { projects, scope })); return t.slice(t.indexOf('Merge list')); };
  for (const scope of ['acme-copy', 'acme-web']) {
    assert.match(list(scope), /1\.acme-web PR #9/, scope);
    assert.doesNotMatch(list(scope), /PR #40/, scope);
  }
  assert.doesNotMatch(list('beta-app'), /PR #9 /);
  assert.match(list('group:gamma'), /1\.acme-web PR #9/, 'the pick of a group with a project of the repo');
  assert.match(list('notes'), /No PR waits for you\./, 'a project with no repo has no PR');
  const d = answer();
  d.merge[0].pr.url = '';
  assert.match(list('notes', d), /No PR waits for you\./, 'a PR with no URL is not a PR of a project with no repo');
});

test('with no epics the page says why, and an empty merge list has its own text', () => {
  const none = (everyMs) => { const d = answer({ merge: [] }); d.epics = { ...d.epics, everyMs, epics: [], repos: [{ repo: 'example/acme-web', at: null, error: '' }] }; return text(html(d)); };
  assert.match(none(900000), /Epics not read yet/);
  assert.match(none(0), /Epics off \(DASH_EPICS_MS=0\)/);
  assert.match(none(0), /No PR waits for you\./);
});

test('read errors show: in the summary of an epic, above the epics, in a group and at the merge list', () => {
  const d = answer({ prErrors: [{ project: 'notes', error: 'no login' }] });
  d.epics.epics = [epic({ error: 'HTTP 502', missing: 1 })];
  d.epics.repos.push({ repo: 'example/beta-app', at: null, error: 'HTTP 404' });
  d.epics.unread = [{ key: 'example/acme-web#8', title: 'Old epic', at: null, error: 'HTTP 500' }];
  d.epics.loose = [{ ...ticket(30, 'no-plan', 'Loose one'), groups: ['acme'] }];
  d.groups[0].sprintError = true; d.groups[0].sprints = [];
  const h = html(d), summary = /<summary[^>]*>(.*?)<\/summary>/.exec(h)[1], t = text(h);
  assert.match(text(summary), /read failed: HTTP 502, last read 5 min ago\n1 ticket cannot be read/);
  assert.match(t, /example\/beta-app: HTTP 404, never read/);
  assert.match(t, /1 parent issue is not read yet or not readable\nexample\/acme-web#8 Old epic: HTTP 500, never read/);
  assert.match(t, /1 open ticket has no epic/);
  assert.match(t, /The sprints cannot be read\./);
  assert.match(t.slice(t.indexOf('Merge list')), /the PRs of notes are not known: no login/);
});

test('an epic is open while it has open work, and the click of the owner wins', () => {
  const d = answer(), open = (o) => /data-fold="epic [^"]+" open>/.test(html(d, o));
  assert.equal(open(), true);
  assert.equal(open({ openFolds: new Map([['epic example/acme-web#1', false]]) }), false);
  d.epics.epics = [epic({ tickets: [ticket(2, 'done', 'a'), ticket(3, 'dropped', 'b')] })];
  assert.equal(open(), false);
});

// --- the reload and the paint, on a small fake page ---
let nth = 0;
/** Opens the page in a fresh copy of the module. `asked` has one `{ ok(body), fail(error) }` for each request. */
async function openPage(t, o = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: NOW });
  const saved = { fetch: globalThis.fetch, document: globalThis.document };
  const asked = [], on = {}, opened = [];
  const flush = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); };
  const el = { paints: 0, text: '', scrollTop: 0, get innerHTML() { return this.text; }, set innerHTML(v) { this.text = v; this.paints++; this.scrollTop = 0; },
    addEventListener: (k, f) => { on[k] = f; }, contains: (x) => x === globalThis.document.activeElement, querySelectorAll: () => el.items, items: [] };
  globalThis.document = { hidden: false, activeElement: null, addEventListener: (k, f) => { on[k] = f; } };
  globalThis.fetch = (url) => new Promise((resolve, reject) => asked.push({ url,
    ok: (body) => { resolve({ ok: true, status: 200, json: async () => body }); return flush(); }, fail: (e) => { reject(new Error(e)); return flush(); } }));
  routerState.pageNow = 'groups';
  t.after(() => { Object.assign(globalThis, saved); routerState.pageNow = 'dashboard'; });
  const page = await import('./groups-page.js?copy=' + ++nth);
  const ctx = { byId: () => el, projPill: (n) => n + ' ', selectionIn: () => false, openSession: (k) => opened.push(k), firstPaint: true, state: PROJECTS, projScope: '', ...o };
  page.initGroupsPage(ctx);
  return { page, el, asked, on, opened, ctx, flush, tick: async (ms) => { t.mock.timers.tick(ms); await flush(); } };
}

test('one request at a time: an answer after 20 s paints, and the next question comes 15 s after it', async (t) => {
  const p = await openPage(t);
  p.page.loadGroups();
  assert.match(p.el.text, /Loading the groups/);
  await p.tick(20000);
  p.page.loadGroups(); p.on.visibilitychange();
  assert.equal(p.asked.length, 1);
  await p.asked[0].ok(answer());
  assert.match(p.el.text, /Invoice export/);
  await p.tick(14999);
  assert.equal(p.asked.length, 1);
  await p.tick(1);
  assert.deepEqual(p.asked.map((a) => a.url), ['/api/all-groups?stale=1', '/api/all-groups?stale=1']);
});

test('a hidden tab and another page send nothing, and only one timer is left', async (t) => {
  const p = await openPage(t);
  p.page.loadGroups(); await p.asked[0].ok(answer());
  globalThis.document.hidden = true;
  await p.tick(15000); await p.tick(15000);
  assert.equal(p.asked.length, 1);
  globalThis.document.hidden = false;
  p.on.visibilitychange();
  assert.equal(p.asked.length, 2);
  await p.asked[1].ok(answer());
  routerState.pageNow = 'dashboard';
  await p.tick(5000);
  routerState.pageNow = 'groups'; p.page.loadGroups();
  await p.asked[2].ok(answer());
  await p.tick(10000);   // the time of the old timer
  assert.equal(p.asked.length, 3);
  await p.tick(5000);
  assert.equal(p.asked.length, 4);
});

test('a failed load keeps the rows, shows the error and asks again', async (t) => {
  const p = await openPage(t);
  p.page.loadGroups(); await p.asked[0].ok(answer());
  await p.tick(15000); await p.asked[1].fail('no answer');
  assert.match(p.el.text, /^<div class="bad">Cannot load the groups: no answer<\/div>.*Invoice export/s);
  await p.tick(15000); await p.asked[2].ok(answer());
  assert.doesNotMatch(p.el.text, /Cannot load/);
});

test('an answer whose body does not end shows the time-out, and an answer that is no JSON shows its status', async (t) => {
  const p = await openPage(t);
  const bodies = [Object.assign(new Error('The operation timed out'), { name: 'TimeoutError' }), new SyntaxError('Unexpected token')];
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => { throw bodies.shift(); } });
  p.page.loadGroups(); await p.flush();
  assert.match(p.el.text, /Cannot load the groups: no answer in 60 s</);
  await p.tick(15000);
  assert.match(p.el.text, /Cannot load the groups: HTTP 200</);
});

test('the same HTML and a text selection do not paint; a paint keeps the folds, the scroll place and the focus', async (t) => {
  const p = await openPage(t);
  p.page.loadGroups(); await p.asked[0].ok(answer());
  const paints = p.el.paints;
  p.page.renderGroups();
  assert.equal(p.el.paints, paints);
  const box = { dataset: { fold: 'epic example/acme-web#1' }, open: true };
  p.on.click({ target: { closest: (s) => (s === 'summary' ? { closest: () => box } : null) } });
  let focus = null;
  globalThis.document.activeElement = { dataset: { k: 'merge x' } };
  p.el.items = [{ dataset: { k: 'other' } }, { dataset: { k: 'merge x' }, focus: (o) => { focus = o; } }];
  p.el.scrollTop = 300;
  p.ctx.selectionIn = () => true;
  p.ctx.projScope = 'group:acme'; p.page.renderGroups();
  assert.equal(p.el.paints, paints);
  p.ctx.selectionIn = () => false;
  p.page.renderGroups();
  assert.equal(p.el.paints, paints + 1);
  assert.match(p.el.text, /data-fold="epic example\/acme-web#1">/);
  assert.equal(p.el.scrollTop, 300);
  assert.deepEqual(focus, { preventScroll: true });
});

test('a click on an item opens it in the dashboard; a click for a new tab stays with the browser', async (t) => {
  const p = await openPage(t);
  let stopped = 0;
  const click = (o) => p.on.click({ target: { closest: (s) => (s === '[data-open]' ? { dataset: { open: 'acme-web/export-history' } } : null) }, preventDefault: () => { stopped++; }, ...o });
  click({ metaKey: true });
  assert.deepEqual([p.opened, stopped], [[], 0]);
  click({});
  assert.deepEqual([p.opened, stopped], [['acme-web/export-history'], 1]);
});

test('before the first paint of the dashboard the answer waits for the project list', async (t) => {
  const p = await openPage(t, { firstPaint: false, state: [] });
  p.page.loadGroups(); await p.asked[0].ok(answer());
  assert.match(p.el.text, /Loading the groups/);
  p.ctx.firstPaint = true; p.ctx.state = PROJECTS;
  await p.tick(200);
  assert.match(p.el.text, /Invoice export/);
});
