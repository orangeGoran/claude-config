// Unit tests of apps/dashboard/features/sprints/sprint-issue.mjs, the pure helpers of the sprint issue.
//
//   node --test apps/dashboard/features/sprints/sprint-issue.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  markerOf, END_MARK, RECENT_JQ, issueRepo, groupRepos, searchStart, searchRepos, isGone, findMarked, searchDone, prsKnown,
  questionsKnown, spliceBlock, safeText, sprintIssueTitle, sprintIssueBody, blockHash, BLOCK_MAX,
} from './sprint-issue.mjs';

const api = { name: 'acme-api', root: '/tmp/acme-api', issuesUrl: 'https://github.com/example/acme-api/issues/' };
const web = { name: 'acme-web', root: '/tmp/acme-web', issuesUrl: 'https://github.com/example/acme-web/issues/' };
const local = { name: 'acme-notes', root: '/tmp/acme-notes', issuesUrl: '' };
const ticket = (ref, projects = [], repo = null) => ({ ref, repo, number: +ref.split('#')[1], label: 'Label', projects });

test('issueRepo: the repo of the first ticket, its @project, the first group repo, or an error (D2)', () => {
  const full = issueRepo({ tickets: [ticket('example/acme-web#42', [], 'example/acme-web')] }, [local, api, web]);
  assert.deepEqual(full, { repo: 'example/acme-web', project: web });
  const at = issueRepo({ tickets: [ticket('#41', ['acme-web'])] }, [local, api, web]);
  assert.deepEqual(at, { repo: 'example/acme-web', project: web });
  const bare = issueRepo({ tickets: [ticket('#41')] }, [local, web, api]);
  assert.deepEqual(bare, { repo: 'example/acme-web', project: web });
  assert.deepEqual(issueRepo({ tickets: [ticket('#41')] }, [local]), { error: 'no GitHub repo in the group' });
  // a repo outside the group runs gh in the first group project with a repo
  const out = issueRepo({ tickets: [ticket('example/other-lib#7', [], 'example/other-lib')] }, [local, api]);
  assert.deepEqual(out, { repo: 'example/other-lib', project: api });
});

test('groupRepos: each GitHub repo once, with its first project', () => {
  const api2 = { ...api, name: 'acme-api-2', issuesUrl: 'https://github.com/Example/Acme-Api/issues/' };
  assert.deepEqual(groupRepos([local, api, api2, web]), [{ repo: 'example/acme-api', project: api }, { repo: 'example/acme-web', project: web }]);
});

test('findMarked: the first row with the marker; a longer sprint name does not match', () => {
  const m = markerOf('acme', 'lang-demo');
  assert.equal(m, '<!-- shipyard-sprint group=acme name=lang-demo -->');
  const own = 'OWNER';
  const rows = [{ number: 3, body: 'no marker', association: own }, { number: 2, body: 'x\n' + m + '\n', association: own }];
  assert.equal(findMarked(rows, m).number, 2);
  assert.equal(findMarked([{ number: 4, body: markerOf('acme', 'lang-demo-2'), association: own }], m), null);
  assert.equal(findMarked([{ number: 5, body: null, association: own }], m), null);
  // a pull request whose body quotes the marker is not the sprint issue
  assert.equal(findMarked([{ number: 6, body: m, pr: true, association: own }, { number: 7, body: m, pr: false, association: own }], m).number, 7);
  assert.equal(findMarked([{ number: 6, body: m, pr: true, association: own }], m), null);
});

test('findMarked: only an author with write access counts; an outsider with the marker is skipped', () => {
  const m = markerOf('acme', 'lang-demo');
  for (const association of ['OWNER', 'MEMBER', 'COLLABORATOR']) assert.equal(findMarked([{ number: 2, body: m, association }], m).number, 2, association);
  for (const association of ['NONE', 'CONTRIBUTOR', 'FIRST_TIME_CONTRIBUTOR', 'FIRST_TIMER', undefined]) assert.equal(findMarked([{ number: 2, body: m, association }], m), null, String(association));
  // the newest marked row of an outsider does not hide the older row of a member
  assert.equal(findMarked([{ number: 9, body: m, association: 'NONE' }, { number: 4, body: m, association: 'MEMBER' }], m).number, 4);
  assert.match(RECENT_JQ, /association: \.author_association/);
});

test('spliceBlock: keeps the text around the block byte for byte, or puts the block first', () => {
  const m = markerOf('acme', 's1');
  const block = m + '\nnew\n' + END_MARK;
  assert.equal(spliceBlock('intro\n' + m + '\nold\n' + END_MARK + '\noutro', block, m), 'intro\n' + block + '\noutro');
  assert.equal(spliceBlock('a person wrote this', block, m), block + '\n\na person wrote this');
  assert.equal(spliceBlock('', block, m), block);
  assert.equal(spliceBlock(m + '\nhalf', block, m), block + '\n\n' + m + '\nhalf');
});

test('safeText: no mention, no comment markers, one line, a cut with …', () => {
  assert.equal(safeText('ping @ana-po'), 'ping @​ana-po');
  const t = safeText('a <!-- x --> b');
  assert.ok(!t.includes('<!--') && !t.includes('-->'), t);
  assert.equal(safeText('one\ntwo'), 'one two');
  const long = safeText('x'.repeat(300), 100);
  assert.equal(long.length, 100);
  assert.ok(long.endsWith('…'));
  assert.equal(safeText('mail ana@example.test'), 'mail ana@​example.test');
});

test('sprintIssueTitle: the name and the goal, at most 200 characters', () => {
  assert.equal(sprintIssueTitle('s1', 'Demo'), 'Sprint s1: Demo');
  assert.equal(sprintIssueTitle('s1', ''), 'Sprint s1');
  assert.equal(sprintIssueTitle('s1', 'g'.repeat(400)).length, 200);
});

const plan = (slug, step, pr = null, project = 'acme-api') => ({ project, slug, title: 'Plan ' + slug, step, pr, archived: false, parent: false });
const view = () => ({
  name: 's1', goal: 'Language demo for @ana-po', deadlineText: '2026-12-18 18:00', holds: ['wait for the API key'],
  tickets: [
    { ...ticket('#41'), done: true, plans: [plan('p41', 'done', { number: 7, state: 'MERGED', url: 'https://github.com/example/acme-api/pull/7' })] },
    { ...ticket('#42'), done: false, plans: [plan('p42', 'failed')] },
    { ...ticket('#43'), done: false, plans: [] },
  ],
  checkpoints: [
    { id: 'a', text: 'by 2026-12-15 12:00: #42', reached: false, missed: true, reachedAt: null, missedAt: null },
    { id: 'deadline', text: 'deadline 2026-12-18 18:00: all tickets', reached: false, missed: false, reachedAt: null, missedAt: null },
  ],
});
const question = (n, state, extra = {}) => ({
  id: 'p41-q' + n, n, plan: 'p41', project: 'acme-api', text: 'Question ' + n + '?', url: 'https://github.com/example/acme-api/issues/41#c' + n,
  state, answer: null, note: '', ...extra,
});

test('sprintIssueBody: markers, header, blockers, questions, PRs, and no clock time (D7)', () => {
  const qs = [question(1, 'open'), question(2, 'answered', { answer: { choice: 'B', by: 'ana-po', at: '2026-12-12T10:00:00Z', url: 'https://github.com/example/acme-api/issues/41#a2' } })];
  const opts = { group: 'acme', name: 's1', status: 'active' };
  const b = sprintIssueBody(view(), qs, opts);
  assert.ok(b.startsWith(markerOf('acme', 's1') + '\n'), b);
  assert.ok(b.endsWith('\n' + END_MARK), b);
  assert.match(b, /\*\*active\*\* · 1\/3 done · 1 in progress · deadline 2026-12-18 18:00/);
  const section = (title) => b.split('## ' + title + '\n')[1].split('\n## ')[0];
  assert.match(section('Blockers'), /plan acme-api\/p42 \(#42\) failed/);
  assert.match(section('Blockers'), /checkpoint missed: by 2026-12-15 12:00: #42/);
  assert.match(section('Blockers'), /hold: wait for the API key/);
  assert.match(section('Open questions'), /\| \[Question 1\?\]\(https:\/\/github.com\/example\/acme-api\/issues\/41#c1\) \| p41 \(#41\) \| open \|/);
  assert.match(section('Answered questions'), /\[2B by ana-po\]/);
  assert.doesNotMatch(b, /@ana-po/);
  assert.match(section('Pull requests'), /\| ~~\[#7\]\(https:\/\/github.com\/example\/acme-api\/pull\/7\)~~ \| ~~✅ merged~~ \| ~~Plan 20261201-090000-p41~~ \||\| ~~\[#7\]\(https:\/\/github.com\/example\/acme-api\/pull\/7\)~~ \| ~~✅ merged~~ \|/);
  assert.match(section('Tickets'), /#43.*\| needs plan \|/);
  assert.equal(sprintIssueBody(view(), qs, opts), b);
  assert.doesNotMatch(b, /\d{2}:\d{2}:\d{2}/);
  const many = Array.from({ length: 40 }, (_, i) => question(i + 10, 'open'));
  const open = sprintIssueBody(view(), many, opts).split('## Open questions\n')[1].split('\n## ')[0];
  assert.equal(open.split('\n').filter((l) => l.startsWith('| [Question')).length, 30);
  assert.match(open, /- and 10 more/);
});

test('sprintIssueBody: an unclear question shows with its note, an info question does not show; the cut line', () => {
  const qs = [question(1, 'unclear', { note: 'two answers' }), question(2, 'info')];
  const b = sprintIssueBody(view(), qs, { group: 'acme', name: 's1', status: 'active', full: true, ticketsMax: 20 });
  assert.match(b, /Question 1\?.*unclear: two answers/);
  assert.doesNotMatch(b, /Question 2\?/);
  assert.match(b, /Only the PO questions of the first 20 tickets of each repo are read\./);
});

test('sprintIssueBody: a bracket in a question text does not break its link', () => {
  const b = sprintIssueBody(view(), [question(1, 'open', { text: 'Use option [A] or (B)?' })], { group: 'acme', name: 's1', status: 'active' });
  assert.ok(b.includes('| [Use option \\[A\\] or (B)?](https://github.com/example/acme-api/issues/41#c1) |'), b);
});

test('sprintIssueBody: caps the plans of a ticket and the blockers, and cuts a block over BLOCK_MAX', () => {
  const plans = Array.from({ length: 8 }, (_, i) => plan('p' + i + '-' + 'x'.repeat(100), 'failed',
    { number: i + 1, state: 'OPEN', url: 'https://github.com/example/acme-api/pull/' + (i + 1) }));
  const small = { ...view(), tickets: [{ ...ticket('#41'), done: false, plans }] };
  const b = sprintIssueBody(small, [], { group: 'acme', name: 's1', status: 'active' });
  assert.match(b.split('## Tickets\n')[1].split('\n## ')[0], /, and 4 more \|/);
  const blockers = b.split('## Blockers\n')[1].split('\n## ')[0];
  assert.equal(blockers.split('\n').filter((l) => l.startsWith('- plan ')).length, 8);
  // 10 tickets with 8 failed plans each: 80 plan blockers + 1 checkpoint + 1 hold are cut to 30
  const mid = { ...view(), tickets: Array.from({ length: 10 }, (_, i) => ({ ...ticket('#' + (100 + i)), done: false, plans })) };
  const mb = sprintIssueBody(mid, [], { group: 'acme', name: 's1', status: 'active' }).split('## Blockers\n')[1].split('\n## ')[0];
  assert.equal(mb.split('\n').filter((l) => l.startsWith('- plan ')).length, 30);
  assert.match(mb, /- and 52 more/);
  // 50 tickets with 8 plans each and 60 long questions: the whole block is cut to BLOCK_MAX
  const big = { ...view(), tickets: Array.from({ length: 50 }, (_, i) => ({ ...ticket('#' + (100 + i)), label: 'L'.repeat(200), done: false, plans })) };
  const qs = Array.from({ length: 60 }, (_, i) => question(i + 1, i % 2 ? 'open' : 'answered',
    { text: 'Q'.repeat(300), answer: { choice: 'A', by: 'ana-po', url: 'https://github.com/example/acme-api/issues/41#a' } }));
  const g = sprintIssueBody(big, qs, { group: 'acme', name: 's1', status: 'active' });
  assert.ok(g.length <= BLOCK_MAX, 'length ' + g.length);
  assert.ok(g.startsWith(markerOf('acme', 's1') + '\n'));
  assert.ok(g.endsWith('\n' + END_MARK));
  assert.match(g, /- and more: the body is cut to stay under the GitHub size limit/);
});

test('sprintIssueBody: the Tickets table has the columns and texts of the sprint card; a done row is struck through', () => {
  const v = { ...view(), priority: 2, tickets: [
    { ...ticket('#41', ['acme-api']), label: 'Login | SSO', done: true, plans: [plan('20261201-090000-p41', 'done', { number: 7, state: 'MERGED', url: 'https://github.com/example/acme-api/pull/7' })] },
    { ...ticket('example/acme-web#42', ['acme-web'], 'example/acme-web'), done: false, plans: [plan('20261201-090000-p42', 'planned', null, 'acme-web')],
      note: { text: 'waits: the API key', at: '2026-12-12T23:22:02.643Z' } },
    { ...ticket('#43', ['acme-api']), done: false, plans: [] },
  ] };
  const b = sprintIssueBody(v, [], { group: 'acme', name: 's1', status: 'active', repo: 'example/acme-api',
    ticketUrl: (t) => 'https://github.com/' + (t.repo || 'example/acme-api') + '/issues/' + t.number, shipyardUrl: 'http://127.0.0.1:4899/?checklist=acme' });
  const rows = b.split('## Tickets\n')[1].split('\n## ')[0].trim().split('\n');
  assert.equal(rows[0], '| # | Item | Ticket | Plan | State |');
  // done: each cell struck through, ✅ done, the merged PR, and the | of the label escaped
  assert.equal(rows[2], '| ~~1~~ | ~~Login \\| SSO~~ | ~~[#41](https://github.com/example/acme-api/issues/41)~~ | ~~merged: [#7](https://github.com/example/acme-api/pull/7)~~ | ~~✅ done~~ |');
  // a ticket of another repo keeps its full ref; the plan shows by its short name; no Waits for column (no note)
  assert.equal(rows[3], '| 2 | Label | [example/acme-web#42](https://github.com/example/acme-web/issues/42) | p42 | planned |');
  assert.equal(rows[4], '| 3 | Label | [#43](https://github.com/example/acme-api/issues/43) | no plan: @​acme-api | needs plan |');
  assert.doesNotMatch(b, /waits: the API key|a plan from the acme-api lead/);
  assert.match(b, /\*\*active\*\* · 1\/3 done · 1 in progress · priority 2 · deadline 2026-12-18 18:00/);
  assert.match(b, /\*\*The sprint needs 2 more runs\. 1 plan is already written, and 1 still has to be written\.\*\*/);
  assert.ok(b.includes('[Open in Shipyard ↗](http://127.0.0.1:4899/?checklist=acme)'), b);
  assert.doesNotMatch(b, /23:22/);
  assert.doesNotMatch(sprintIssueBody(v, [], { group: 'acme', name: 's1', status: 'active' }), /Open in Shipyard/);
});

test('sprintIssueBody: the review text comes after Pull requests and changes the hash; no review text keeps the old body', () => {
  const opts = { group: 'acme', name: 's1', status: 'active' };
  const review = '### Ready for PO review\n\n- [#7 p41](https://github.com/example/acme-api/pull/7): review requested from ana-po.';
  const plain = sprintIssueBody(view(), [], opts);
  const withReview = sprintIssueBody(view(), [], { ...opts, reviewText: review });
  const prsAt = withReview.indexOf('## Pull requests\n');
  const reviewAt = withReview.indexOf('### Ready for PO review');
  const cpsAt = withReview.indexOf('## Checkpoints\n');
  assert.ok(prsAt >= 0 && prsAt < reviewAt && reviewAt < cpsAt, withReview);
  assert.equal(withReview.replace(review + '\n\n', ''), plain);
  assert.notEqual(blockHash(withReview), blockHash(plain));
  assert.equal(sprintIssueBody(view(), [], { ...opts, reviewText: '' }), plain);
  assert.doesNotMatch(plain, /Ready for PO review/);
});

test('blockHash: same text same hash, one character changed another hash', () => {
  assert.equal(blockHash('abc'), blockHash('abc'));
  assert.notEqual(blockHash('abc'), blockHash('abd'));
  assert.match(blockHash('abc'), /^[0-9a-f]{40}$/);
});

test('searchStart: the confirm time wins, else the creating time, both minus 10 minutes', () => {
  const confirmed = '2026-12-12T08:00:00.000Z';
  assert.equal(searchStart({ creating: '2026-12-12T11:00:00.000Z' }, confirmed), '2026-12-12T07:50:00.000Z');
  assert.equal(searchStart({ creating: '2026-12-12T11:00:00.000Z' }, null), '2026-12-12T10:50:00.000Z');
  assert.equal(searchStart(null, null), null);
  assert.equal(searchStart({}, 'not a time'), null);
});

test('searchRepos: the D2 repo first, then the other group repos, each once', () => {
  const d2 = { repo: 'example/other-lib', project: api };
  assert.deepEqual(searchRepos(d2, groupRepos([api, web])).map((r) => r.repo), ['example/other-lib', 'example/acme-api', 'example/acme-web']);
  assert.deepEqual(searchRepos({ repo: 'Example/Acme-Api', project: api }, groupRepos([api, web])).map((r) => r.repo), ['Example/Acme-Api', 'example/acme-web']);
});

test('isGone: 404 and 410 are gone, 502 is not', () => {
  assert.equal(isGone('gh: Not Found (HTTP 404)'), true);
  assert.equal(isGone('HTTP 410: Gone'), true);
  assert.equal(isGone('HTTP 502: Bad Gateway'), false);
});

test('searchDone: complete only when the last page is short and at most 10 pages were read', () => {
  assert.equal(searchDone([100, 37]), true);
  assert.equal(searchDone([0]), true);
  assert.equal(searchDone(Array(10).fill(100)), false);
  assert.equal(searchDone([100, 100, 100]), false);
  assert.equal(searchDone([]), false);
});

test('prsKnown and questionsKnown: a missing entry or an error is not known; a project with no repo does not count (D10)', () => {
  const good = { at: 1, error: '' };
  assert.equal(prsKnown([api, web], { [api.root]: good }), false);
  assert.equal(prsKnown([api, web], { [api.root]: good, [web.root]: { at: 1, error: 'gh failed' } }), false);
  assert.equal(prsKnown([api, web, local], { [api.root]: good, [web.root]: good }), true);
  assert.equal(prsKnown([api], { [api.root]: { at: 0, error: '' } }), false);
  const reads = [{ key: 'example/acme-api#41' }, { key: 'example/acme-api#42' }];
  assert.equal(questionsKnown(reads, { 'example/acme-api#41': good }), false);
  assert.equal(questionsKnown(reads, { 'example/acme-api#41': good, 'example/acme-api#42': { at: 1, error: 'gh failed' } }), false);
  assert.equal(questionsKnown(reads, { 'example/acme-api#41': good, 'example/acme-api#42': good }), true);
});
