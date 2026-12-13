// Unit tests of apps/dashboard/features/checklist/questions.mjs, the pure helpers of the PO question source.
//
//   node --test apps/dashboard/test/questions.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  parseMarker, parseQuestion, answerTokens, ticketQuestions, ticketsToRead, planQuestions, answerEvents, pickStale,
  sortQuestions, subIssueQuestions, mergeQuestions, questionSettings, checkLogins, tickPicks, QUESTION_KINDS, GITHUB_LOGIN_RE, TRUSTED_MAX,
} from './questions.mjs';

const SLUG = '20261201-090000-invoice-filter';
const ID = SLUG + '-q1';
const marker = (id = ID, plan = SLUG, kind = 'check-after-push') => `<!-- po-q id=${id} plan=${plan} kind=${kind} -->`;
const qBody = (id = ID, plan = SLUG, kind = 'check-after-push') => [
  '**What:** Default sort of the new list.',
  '**Why:** The plan did not say.',
  '**A (shipped):** by date',
  '**B:** by amount',
  'Reply with 1A or 1B (for example 1A). A QA ticket is the way to ask for B.',
  marker(id, plan, kind),
].join('\n');
const T = { key: 'example/acme-web#31', url: 'https://github.com/example/acme-web/issues/31' };
let seq = 0;
const row = (body, user = 'bea-dev', association = 'MEMBER', extra = {}) => {
  seq++;
  return { id: seq, body, user, association, createdAt: '2026-12-01T10:' + String(seq).padStart(2, '0') + ':00Z',
    url: 'https://github.com/example/acme-web/issues/31#issuecomment-' + seq, ...extra };
};

test('questions.mjs imports only ./core/groups.mjs (AGENTS.md hard rule: no npm dependency)', () => {
  const src = readFileSync(new URL('./questions.mjs', import.meta.url), 'utf8');
  const imports = [...src.matchAll(/^\s*import\s.*from\s+'([^']+)'/gm)].map((m) => m[1]);
  assert.deepEqual(imports, ['../../core/groups.mjs']);
  assert.doesNotMatch(src, /\brequire\(|\bimport\(/);
  assert.deepEqual(QUESTION_KINDS, ['blocking', 'check-after-push', 'for-information']);
  assert.equal(TRUSTED_MAX, 50);
});

test('parseMarker: the finish-step marker and its kinds', () => {
  assert.deepEqual(parseMarker(marker()), { id: ID, plan: SLUG, kind: 'check-after-push', n: 1 });
  assert.equal(parseMarker(marker(ID, SLUG, 'blocking')).kind, 'blocking');
  assert.equal(parseMarker(marker(SLUG + '-q12', SLUG, 'for-information')).n, 12);
  assert.equal(parseMarker(marker(ID, SLUG, 'other')), null);
  assert.equal(parseMarker(marker(SLUG, SLUG)), null);
  assert.equal(parseMarker(marker('a/b-q1', SLUG)), null);
  assert.equal(parseMarker('no marker here'), null);
  assert.equal(parseMarker(null), null);
});

test('parseQuestion: the What line, the options and the shipped one', () => {
  assert.deepEqual(parseQuestion(qBody()), { text: 'Default sort of the new list.', options: ['A', 'B'], shipped: 'A' });
  assert.equal(parseQuestion(marker() + '\n\n  First line here  \nsecond').text, 'First line here');
  assert.equal(parseQuestion('**What:** ' + 'x'.repeat(500)).text.length, 300);
  assert.deepEqual(parseQuestion('hello').options, []);
  assert.equal(parseQuestion('hello').shipped, null);
});

test('answerTokens: answer lines, id lines, and what never counts', () => {
  assert.deepEqual(answerTokens('1B, the finance team sorts by amount'), [{ n: 1, id: null, choice: 'B' }]);
  assert.deepEqual(answerTokens('1B; ok'), [{ n: 1, id: null, choice: 'B' }]);
  assert.deepEqual(answerTokens(ID + ' B, because the team asked'), [{ n: null, id: ID, choice: 'B' }]);
  assert.deepEqual(answerTokens('1b, 2A'), [{ n: 1, id: null, choice: 'B' }, { n: 2, id: null, choice: 'A' }]);
  assert.deepEqual(answerTokens('- 1b; 2A'), [{ n: 1, id: null, choice: 'B' }, { n: 2, id: null, choice: 'A' }]);
  assert.deepEqual(answerTokens('- 2a: keep it'), [{ n: 2, id: null, choice: 'A' }]);
  assert.deepEqual(answerTokens('> Reply with 1A or 1B\n\n2B'), [{ n: 2, id: null, choice: 'B' }]);
  assert.deepEqual(answerTokens('> 1A\n2B'), [{ n: 2, id: null, choice: 'B' }]);
  for (const s of ['<!-- 1A -->', '<!-- 1A', '<!--\n1A\n-->', 'see step 2b', 'I think 1B is right', 'PR #12B', 'at 3pm', '1 A', 'A1', '12345B', '1Bx'])
    assert.deepEqual(answerTokens(s), [], s);
  assert.deepEqual(answerTokens(ID + ': b'), [{ n: null, id: ID, choice: 'B' }]);
  assert.deepEqual(answerTokens(ID + '=a'), [{ n: null, id: ID, choice: 'A' }]);
  assert.deepEqual(answerTokens('x'.repeat(70000) + '\n1B'), [{ n: 1, id: null, choice: 'B' }]);
  assert.deepEqual(answerTokens('1B\r\n'), [{ n: 1, id: null, choice: 'B' }]);
  assert.deepEqual(answerTokens('```\n1B\n```'), []);
  assert.deepEqual(answerTokens('```\n1A\n```\n2B'), [{ n: 2, id: null, choice: 'B' }]);
  // one bold label before the tokens (a signed PO reply) still counts; a sentence after the label does not
  assert.deepEqual(answerTokens('**PO, 13 Dec 2026.** 1A. #552 stays as it is'), [{ n: 1, id: null, choice: 'A' }]);
  assert.deepEqual(answerTokens('- **PO:** 1b, 2A'), [{ n: 1, id: null, choice: 'B' }, { n: 2, id: null, choice: 'A' }]);
  assert.deepEqual(answerTokens('**Answer** ' + ID + ' B'), [{ n: null, id: ID, choice: 'B' }]);
  for (const s of ['**PO** I think 1B', '**' + 'x'.repeat(61) + '** 1B', '**PO**1B', '**a** **b** 1B'])
    assert.deepEqual(answerTokens(s), [], s);
});

test('ticketQuestions: an answer by a member', () => {
  const q = row(qBody()), a = row('1B, the finance team sorts by amount', 'ana-po', 'MEMBER');
  const items = ticketQuestions([q, a], T);
  assert.equal(items.length, 1);
  assert.deepEqual(items[0], {
    id: ID, plan: SLUG, kind: 'check-after-push', n: 1, text: 'Default sort of the new list.', options: ['A', 'B'], shipped: 'A',
    ticket: T.key, ticketUrl: T.url, url: q.url, askedAt: q.createdAt, state: 'answered',
    answer: { choice: 'B', by: 'ana-po', at: a.createdAt, url: a.url }, note: null,
    via: 'comment', issue: null, closed: null,
  });
  for (const assoc of ['OWNER', 'COLLABORATOR'])
    assert.equal(ticketQuestions([q, row('1A', 'ana-po', assoc)], T)[0].state, 'answered');
});

test('ticketQuestions: untrusted authors', () => {
  const q = row(qBody());
  assert.equal(ticketQuestions([q, row('1B', 'eve-guest', 'NONE')], T)[0].state, 'open');
  assert.deepEqual(ticketQuestions([row(qBody(), 'eve-guest', 'CONTRIBUTOR')], T), []);
});

test('ticketQuestions: trusted logins count for answers only (D19)', () => {
  const q = row(qBody());
  const a = row('1B', 'ana-po', 'CONTRIBUTOR');
  assert.equal(ticketQuestions([q, a], T, ['ana-po'])[0].state, 'answered');
  const up = row('1B', 'Ana-PO', 'CONTRIBUTOR');
  const it = ticketQuestions([q, up], T, ['ana-po'])[0];
  assert.equal(it.state, 'answered');
  assert.equal(it.answer.by, 'Ana-PO');
  assert.equal(ticketQuestions([q, a], T, [])[0].state, 'open');
  assert.equal(ticketQuestions([q, a], T)[0].state, 'open');
  assert.deepEqual(ticketQuestions([row(qBody(), 'ana-po', 'NONE')], T, ['ana-po']), []);
  const nul = row('1B', null, 'CONTRIBUTOR');
  const r = ticketQuestions([q, nul], T, ['ana-po']);
  assert.equal(r[0].state, 'open');
  assert.equal(r[0].answer, null);
});

test('questionSettings: reads a hand-edited file safely', () => {
  assert.deepEqual(questionSettings({ trustedLogins: ['Ana-PO', 'ana-po', ' @bea-po ', 'bad login', 7] }), { trustedLogins: ['ana-po', 'bea-po'] });
  const many = Array.from({ length: 60 }, (_, i) => 'po-' + i);
  assert.deepEqual(questionSettings({ trustedLogins: many }).trustedLogins, many.slice(0, 50));
  for (const raw of [null, {}, { trustedLogins: 'ana-po' }, 'x', undefined])
    assert.deepEqual(questionSettings(raw), { trustedLogins: [] });
});

test('checkLogins: the GitHub login rule, lower case, no repeats', () => {
  assert.deepEqual(checkLogins([' @Ana-PO ', 'bea-po', 'ana-po']), { ok: true, logins: ['ana-po', 'bea-po'] });
  assert.deepEqual(checkLogins([]), { ok: true, logins: [] });
  for (const bad of ['ana-po', undefined, [7], Array.from({ length: 51 }, (_, i) => 'po-' + i)])
    assert.deepEqual(checkLogins(bad), { ok: false, error: 'bad trustedLogins' });
  for (const v of ['-ana', 'ana-', 'ana--po', 'ana_po', 'a'.repeat(40), '', '@'])
    assert.deepEqual(checkLogins([v]), { ok: false, error: 'bad login: ' + v });
  assert.equal(checkLogins(['a'.repeat(39)]).ok, true);
  assert.equal(checkLogins(['a1-b2']).ok, true);
  const long = '_'.repeat(100);
  assert.deepEqual(checkLogins([long]), { ok: false, error: 'bad login: ' + '_'.repeat(40) });
  assert.ok(GITHUB_LOGIN_RE.test('ana-po'));
});

test('ticketQuestions: rules', () => {
  // a reply before the question
  const before = row('1B', 'ana-po');
  assert.equal(ticketQuestions([before, row(qBody())], T)[0].state, 'open');
  const q = row(qBody());
  // not an option
  assert.equal(ticketQuestions([q, row('1C', 'ana-po')], T)[0].state, 'open');
  // a later reply replaces
  assert.equal(ticketQuestions([q, row('1B', 'ana-po'), row('1A', 'ana-po')], T)[0].answer.choice, 'A');
  // a reply with a marker does not answer
  assert.equal(ticketQuestions([q, row('1B\n<!-- skill-6-finish id=x-dup-D1 -->', 'ana-po')], T)[0].state, 'open');
  assert.equal(ticketQuestions([q, row('1B\n' + marker(SLUG + '-q2'), 'ana-po', 'NONE')], T)[0].state, 'open');
  // a duplicate question id
  assert.equal(ticketQuestions([q, row(qBody())], T).length, 1);
  // for-information
  const info = ticketQuestions([row(qBody(ID, SLUG, 'for-information')), row('1A', 'ana-po')], T)[0];
  assert.equal(info.state, 'info');
  assert.equal(info.answer, null);
});

test('ticketQuestions: unclear for a shared number, and the full id clears it', () => {
  const other = '20261202-090000-other-plan';
  const q1 = row(qBody()), q2 = row(qBody(other + '-q1', other));
  let items = ticketQuestions([q1, q2, row('1B', 'ana-po')], T);
  assert.deepEqual(items.map((i) => i.state), ['unclear', 'unclear']);
  for (const i of items) {
    assert.equal(i.answer, null);
    assert.equal(i.note, 'two questions on this ticket have number 1; answer with the full id, for example ' + ID + ' B');
  }
  items = ticketQuestions([q1, q2, row('1B', 'ana-po'), row(ID + ' B', 'ana-po')], T);
  assert.equal(items[0].state, 'answered');
  assert.equal(items[0].answer.choice, 'B');
  assert.equal(items[1].state, 'unclear');
  // an answered question with the same number does not make a new one unclear: the number goes to the open one
  items = ticketQuestions([q1, row('1B', 'ana-po'), q2, row('1A', 'ana-po')], T);
  assert.deepEqual(items.map((i) => [i.state, i.answer && i.answer.choice]), [['answered', 'B'], ['answered', 'A']]);
  // two open q1 with other options (A/B and A/C): the letter B does not pick one of them; both are unclear (D6)
  const q3 = row(qBody(other + '-q1', other).replace('**B:** by amount', '**C:** by customer'));
  items = ticketQuestions([q1, q3, row('1B', 'ana-po')], T);
  assert.deepEqual(items.map((i) => [i.state, i.answer]), [['unclear', null], ['unclear', null]]);
  // both letters in one comment
  const q = row(qBody());
  items = ticketQuestions([q, row('1A, 1B', 'ana-po')], T);
  assert.equal(items[0].state, 'unclear');
  assert.equal(items[0].note, 'the answer names both 1A and 1B');
  items = ticketQuestions([q, row('1A, 1B', 'ana-po'), row('1B', 'ana-po')], T);
  assert.equal(items[0].state, 'answered');
  assert.equal(items[0].note, null);
});

test('ticketQuestions: id lines are checked, CRLF, fences, deleted users', () => {
  const q = row(qBody());
  assert.equal(ticketQuestions([q, row(ID + ' Z', 'ana-po')], T)[0].state, 'open');
  const info = ticketQuestions([row(qBody(ID, SLUG, 'for-information')), row(ID + ' A', 'ana-po')], T)[0];
  assert.equal(info.state, 'info');
  assert.equal(info.answer, null);
  assert.equal(ticketQuestions([q, row('1B\r\n', 'ana-po')], T)[0].state, 'answered');
  assert.equal(ticketQuestions([q, row('```\n1B\n```', 'ana-po')], T)[0].state, 'open');
  assert.deepEqual(ticketQuestions([row(qBody(), null, 'MEMBER')], T), []);
  assert.equal(ticketQuestions([q, row('1B', null, 'MEMBER')], T)[0].answer, null);
});

test('ticketQuestions: a long body is not cut', () => {
  const items = ticketQuestions([row('x'.repeat(5000) + '\n' + qBody())], T);
  assert.equal(items.length, 1);
  assert.equal(items[0].id, ID);
});

// a sub-issue of T as the gh-lists.mjs reader gives it: the body as a comment row, the comments as replies
const SUB_URL = (n) => 'https://github.com/example/acme-web/issues/' + n;
const sub = (n, body, { state = 'open', replies = [], user = 'bea-dev', association = 'MEMBER' } = {}) => ({
  key: 'example/acme-web#' + n, url: SUB_URL(n), state,
  row: { id: 'sub-' + n, body, user, association, createdAt: '2026-12-01T09:00:00Z', url: SUB_URL(n) },
  replies,
});
const subRow = (n, body, user = 'ana-po', association = 'MEMBER') => row(body, user, association, { url: SUB_URL(n) + '#issuecomment-' + (++seq) });

test('subIssueQuestions: an open sub-issue, its answer, and a close', () => {
  let [it] = subIssueQuestions([sub(40, qBody())], T);
  assert.equal(it.state, 'open');
  assert.equal(it.via, 'sub-issue');
  assert.equal(it.issue, 'example/acme-web#40');
  assert.equal(it.url, SUB_URL(40));
  assert.equal(it.closed, false);
  assert.equal(it.ticket, T.key);
  const a = subRow(40, '1B, by amount');
  [it] = subIssueQuestions([sub(40, qBody(), { replies: [a] })], T);
  assert.equal(it.state, 'answered');
  assert.equal(it.answer.choice, 'B');
  assert.equal(it.answer.url, a.url);
  [it] = subIssueQuestions([sub(40, qBody(), { state: 'closed', replies: [a] })], T);
  assert.equal(it.state, 'answered');
  assert.equal(it.closed, true);
  [it] = subIssueQuestions([sub(40, qBody(), { state: 'closed' })], T);
  assert.equal(it.state, 'unclear');
  assert.equal(it.note, 'closed with no answer; reply 1A or 1B on the sub-issue');
  [it] = subIssueQuestions([sub(40, qBody(SLUG + '-q2'), { state: 'closed' })], T);
  assert.equal(it.note, 'closed with no answer; reply 2A or 2B on the sub-issue');
  // the note names the options of the question, also a third one
  [it] = subIssueQuestions([sub(40, qBody().replace('**B:** by amount', '**B:** by amount\n**C:** by name'), { state: 'closed' })], T);
  assert.equal(it.note, 'closed with no answer; reply 1A or 1B or 1C on the sub-issue');
});

test('subIssueQuestions: the answer rules of ticketQuestions (D7)', () => {
  const one = (replies, opts = {}, trusted = []) => subIssueQuestions([sub(40, qBody(), { replies, ...opts })], T, trusted)[0];
  assert.equal(one([subRow(40, 'B')]).state, 'open');
  assert.equal(one([subRow(40, '1A'), subRow(40, '1B')]).answer.choice, 'B');
  let it = one([subRow(40, '1A, 1B')]);
  assert.equal(it.state, 'unclear');
  assert.match(it.note, /the answer names both/);
  it = one([subRow(40, '1A, 1B')], { state: 'closed' });
  assert.equal(it.state, 'unclear');
  assert.match(it.note, /the answer names both/);
  assert.equal(one([subRow(40, '1B', 'ana-po', 'NONE')], {}, ['ana-po']).state, 'answered');
  assert.equal(one([subRow(40, '1B', 'eve-guest', 'NONE')], {}, ['ana-po']).state, 'open');
  // a pasted marker with the same number does not make a second question
  const other = '20261201-080000-other-plan';
  it = one([subRow(40, qBody(other + '-q1', other), 'bea-dev'), subRow(40, '1B')]);
  assert.equal(it.state, 'answered');
  assert.equal(it.answer.choice, 'B');
});

test('subIssueQuestions: only a member body with a marker gives the question (D7, D11)', () => {
  assert.deepEqual(subIssueQuestions([sub(40, 'no marker')], T), []);
  assert.deepEqual(subIssueQuestions([sub(40, qBody(), { association: 'CONTRIBUTOR' })], T), []);
  // a marker in a reply never makes the question
  assert.deepEqual(subIssueQuestions([sub(40, qBody(), { association: 'CONTRIBUTOR', replies: [subRow(40, qBody(), 'bea-dev')] })], T), []);
  assert.deepEqual(subIssueQuestions([sub(40, 'no marker', { replies: [subRow(40, qBody(), 'bea-dev')] })], T), []);
  // two sub-issues of one plan, q1 and q2: each reads only its own replies
  const items = subIssueQuestions([
    sub(40, qBody(ID), { replies: [subRow(40, '1B')] }),
    sub(41, qBody(SLUG + '-q2'), { replies: [subRow(41, '2A')] }),
  ], T);
  assert.deepEqual(items.map((q) => [q.id, q.state, q.answer.choice]), [[ID, 'answered', 'B'], [SLUG + '-q2', 'answered', 'A']]);
  // the same marker id in two sub-issues: the first one wins
  const dup = subIssueQuestions([sub(40, qBody()), sub(41, qBody(), { replies: [subRow(41, '1B')] })], T);
  assert.equal(dup.length, 1);
  assert.equal(dup[0].issue, 'example/acme-web#40');
  assert.equal(dup[0].state, 'open');
});

test('subIssueQuestions: a for-information body as the finish step writes it', () => {
  const body = '**What:** Needs example/acme-api PR #12 first.\nFor information: no answer needed.\n' + marker(SLUG + '-q2', SLUG, 'for-information');
  const [it] = subIssueQuestions([sub(42, body)], T);
  assert.equal(it.state, 'info');
  assert.equal(it.text, 'Needs example/acme-api PR #12 first.');
  const [c] = ticketQuestions([row(body)], T);
  assert.equal(c.state, 'info');
  assert.equal(c.text, 'Needs example/acme-api PR #12 first.');
});

test('mergeQuestions: a sub-issue item wins over a comment item with the same id', () => {
  const fromSubs = subIssueQuestions([sub(40, qBody())], T);
  const fromComments = ticketQuestions([row(qBody()), row(qBody(SLUG + '-q2'))], T);
  const m = mergeQuestions(fromSubs, fromComments);
  assert.deepEqual(m.map((q) => [q.id, q.via]), [[ID, 'sub-issue'], [SLUG + '-q2', 'comment']]);
  assert.deepEqual(mergeQuestions([], fromComments).map((q) => q.id), [ID, SLUG + '-q2']);
  assert.deepEqual(mergeQuestions(null, null), []);
});

test('ticketsToRead: active plans, archived plans with an open or a recent PR, one entry per ticket', () => {
  const now = Date.parse('2026-12-01T12:00:00Z'), day = 24 * 3600 * 1000, keep = 14 * day;
  const issues = 'https://github.com/example/acme-web/issues/';
  const plans = [
    { slug: '20261101-000000-a', tickets: [{ repo: null, number: 31 }, { repo: 'example/acme-api', number: 41 }] },
    { slug: '20261102-000000-b', archived: true, pr: { state: 'MERGED', mergedAt: new Date(now - 3 * day).toISOString() }, tickets: [{ repo: null, number: 32 }] },
    { slug: '20261103-000000-c', archived: true, pr: { state: 'MERGED', mergedAt: new Date(now - 20 * day).toISOString() }, tickets: [{ repo: null, number: 33 }] },
    { slug: '20261104-000000-d', archived: true, pr: { state: 'OPEN' }, tickets: [{ repo: null, number: 34 }] },
    { slug: '20261105-000000-e', archived: true, pr: null, tickets: [{ repo: null, number: 35 }] },
    { slug: '20261106-000000-f', tickets: [{ repo: null, number: 31 }] },
  ];
  const r = ticketsToRead('acme-web', issues, plans, now, keep);
  assert.deepEqual(r.map((t) => t.key), ['example/acme-web#31', 'example/acme-web#34', 'example/acme-web#32', 'example/acme-api#41']);
  assert.deepEqual(r[0], { key: 'example/acme-web#31', repo: 'example/acme-web', number: 31, url: issues + '31', slugs: ['20261101-000000-a', '20261106-000000-f'] });
  assert.equal(r[3].repo, 'example/acme-api');
  assert.equal(r[3].url, 'https://github.com/example/acme-api/issues/41');
  assert.deepEqual(ticketsToRead('local', '', [{ slug: 's', tickets: [{ repo: null, number: 36 }] }], now, keep), []);
});

test('planQuestions: keeps the items of the read plans, with the project', () => {
  const items = [{ id: 'a-q1', plan: 'a' }, { id: 'b-q1', plan: 'b' }];
  assert.deepEqual(planQuestions(items, { slugs: ['a'] }, 'acme-web'), [{ id: 'a-q1', plan: 'a', project: 'acme-web' }]);
});

test('answerEvents: baseline, new answers, changes, failed reads and the cap', () => {
  const K = 'example/acme-web#31', K2 = 'example/acme-web#32';
  const item = (state, choice, ticket = K, id = 's1-q1') => ({
    id, plan: 's1', kind: 'check-after-push', n: 1, shipped: 'A', ticket, state, text: 'Default sort.', url: 'qu',
    answer: choice ? { choice, by: 'ana-po', at: 't', url: 'u' } : null,
  });
  // first read: baseline
  let r = answerEvents(null, [K], [item('answered', 'B')]);
  assert.deepEqual(r.events, []);
  assert.deepEqual(r.next, { tickets: [K], states: { [K]: { 's1-q1': 'answered:B' } } });
  // a known ticket with a new answer
  r = answerEvents({ tickets: [K], states: { [K]: { 's1-q1': 'open' } } }, [K], [item('answered', 'B')]);
  assert.deepEqual(r.events, [{ type: 'po-answer', slug: 's1', id: 's1-q1', ticket: K, n: 1, choice: 'B', shipped: 'A', by: 'ana-po', url: 'u', kind: 'check-after-push', text: 'Default sort.', question: 'qu' }]);
  // an item with no text and no question link: '' and null
  const bare = { ...item('answered', 'B'), text: undefined, url: undefined };
  const rb = answerEvents({ tickets: [K], states: { [K]: { 's1-q1': 'open' } } }, [K], [bare]);
  assert.equal(rb.events[0].text, '');
  assert.equal(rb.events[0].question, null);
  // the same states again
  assert.deepEqual(answerEvents(r.next, [K], [item('answered', 'B')]).events, []);
  // a changed choice
  assert.equal(answerEvents(r.next, [K], [item('answered', 'A')]).events.length, 1);
  // a new ticket key that already has an answer: baseline
  const r2 = answerEvents(r.next, [K2], [item('answered', 'B', K2, 's2-q1')]);
  assert.deepEqual(r2.events, []);
  assert.deepEqual(r2.next.tickets, [K, K2]);
  // a ticket that is not read keeps its states
  assert.deepEqual(r2.next.states[K], { 's1-q1': 'answered:B' });
  // an answer that is gone: no event, state open; and it comes back: an event
  const gone = answerEvents(r.next, [K], [item('open')]);
  assert.deepEqual(gone.events, []);
  assert.equal(gone.next.states[K]['s1-q1'], 'open');
  assert.equal(answerEvents(gone.next, [K], [item('answered', 'B')]).events.length, 1);
  // the cap of 500 tickets
  const keys = Array.from({ length: 500 }, (_, i) => 'example/x#' + i);
  const states = Object.fromEntries(keys.map((k) => [k, { q: 'open' }]));
  const big = answerEvents({ tickets: keys, states }, ['example/x#new', 'example/x#5'], []);
  assert.equal(big.next.tickets.length, 500);
  assert.equal(big.next.tickets[0], 'example/x#1');
  assert.equal(big.next.states['example/x#0'], undefined);
  assert.deepEqual(big.next.tickets.slice(-2), ['example/x#new', 'example/x#5']);
  assert.deepEqual(big.next.states['example/x#5'], {});
  assert.deepEqual(big.next.states['example/x#7'], { q: 'open' });
});

test('answerEvents: a blocking answer gives an event also on the first read of its ticket (plan 4c-2 D7a)', () => {
  const K = 'example/acme-web#31', K2 = 'example/acme-web#32';
  const item = (kind, choice, ticket = K) => ({
    id: 's1-blocking-q1', plan: 's1', kind, n: 1, shipped: null, ticket, state: 'answered', text: 'Which columns.', url: 'qu',
    answer: { choice, by: 'ana-po', at: 't', url: 'u' },
  });
  // saved null: one event for blocking, none for check-after-push (the baseline stays)
  const r = answerEvents(null, [K], [item('blocking', 'B')]);
  assert.deepEqual(r.events, [{ type: 'po-answer', slug: 's1', id: 's1-blocking-q1', ticket: K, n: 1, choice: 'B', shipped: null, by: 'ana-po', url: 'u', kind: 'blocking', text: 'Which columns.', question: 'qu' }]);
  assert.deepEqual(answerEvents(null, [K], [item('check-after-push', 'B')]).events, []);
  // a saved value whose tickets lack the key: the same
  const saved = { tickets: [K2], states: { [K2]: {} } };
  assert.equal(answerEvents(saved, [K], [item('blocking', 'B')]).events.length, 1);
  assert.deepEqual(answerEvents(saved, [K], [item('check-after-push', 'B')]).events, []);
  // the same blocking state again on a known ticket: no event
  assert.deepEqual(answerEvents(r.next, [K], [item('blocking', 'B')]).events, []);
});

test('pickStale: missing first, then the oldest, within the budget', () => {
  const at = { a: 1000, b: null, c: 10, d: 1900 };
  const reads = Object.keys(at).map((key) => ({ key }));
  const atOf = (k) => at[k];
  assert.deepEqual(pickStale(reads, atOf, 2000, 500, 2).map((r) => r.key), ['b', 'c']);
  assert.deepEqual(pickStale(reads, atOf, 2000, 500, 10).map((r) => r.key), ['b', 'c', 'a']);
  assert.deepEqual(pickStale(reads, atOf, 2000, 500, 0), []);
  assert.deepEqual(pickStale(reads, atOf, 2000, 500, -1), []);
});

test('tickPicks: the oldest caches over all projects, not the first project in the list', () => {
  // project a comes first and has 3 stale tickets; project b comes later and has a ticket that was never read
  const at = { 'a#1': 100, 'a#2': 200, 'a#3': 300, 'b#1': null, 'b#2': 1900, shared: 50 };
  const atOf = (k) => at[k];
  const a = ['a#1', 'a#2', 'a#3', 'shared'].map((key) => ({ key }));
  const b = ['b#1', 'b#2', 'shared'].map((key) => ({ key }));
  assert.deepEqual([...tickPicks([a, b], atOf, 2000, 500, 2)], ['b#1', 'shared'], 'a missing cache first, then the oldest, over both projects');
  assert.deepEqual([...tickPicks([a, b], atOf, 2000, 500, 10)].sort(), ['a#1', 'a#2', 'a#3', 'b#1', 'shared'], 'a fresh cache (b#2) is never picked; a shared key once');
  assert.deepEqual([...tickPicks([a, b], atOf, 2000, 500, 0)], []);
  assert.deepEqual([...tickPicks([], atOf, 2000, 500, 5)], []);
});

test('sortQuestions: unclear, open blocking, open, answered newest first, info', () => {
  const items = [
    { id: 'info', state: 'info', askedAt: '5' },
    { id: 'ans-old', state: 'answered', askedAt: '9', answer: { at: '1' } },
    { id: 'open', state: 'open', kind: 'check-after-push', askedAt: '2' },
    { id: 'ans-new', state: 'answered', askedAt: '1', answer: { at: '8' } },
    { id: 'open-new', state: 'open', kind: 'check-after-push', askedAt: '3' },
    { id: 'block', state: 'open', kind: 'blocking', askedAt: '1' },
    { id: 'unclear', state: 'unclear', askedAt: '1' },
  ];
  const out = sortQuestions(items);
  assert.deepEqual(out.map((i) => i.id), ['unclear', 'block', 'open-new', 'open', 'ans-new', 'ans-old', 'info']);
  assert.notEqual(out, items);
});
