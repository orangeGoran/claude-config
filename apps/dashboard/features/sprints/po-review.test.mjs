// Unit tests of apps/dashboard/features/sprints/po-review.mjs, the pure helpers of the PO review handoff.
//
//   node --test apps/dashboard/features/sprints/po-review.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  readyPrs, reviewersFor, reviewSection, parsePrRead, isRefusal, NO_PO, REVIEW_MAX, PR_READ_JQ,
} from './po-review.mjs';
import { repoOf } from '../../core/groups.mjs';

const ISSUES = 'https://github.com/example/acme-api/issues/';
const PR_URL = 'https://github.com/example/acme-api/pull/7';
/** Gives a ready plan; `over` changes one of its fields. */
const plan = (over = {}) => ({
  slug: '20261212-100000-lang-api', title: 'Language support API', sprint: 'lang-demo', live: false,
  run: { status: 'PR OPEN — ' + PR_URL, finishDone: true }, pr: { number: 7, state: 'OPEN', url: PR_URL }, ...over,
});
const sprint = (status, errors = []) => [{ name: 'lang-demo', sprint: { status, errors } }];
const project = (plans, issuesUrl = ISSUES) => [{ name: 'acme-api', issuesUrl, plans }];

test('readyPrs: only a finished to PR run of a live sprint with an open PR (D1)', () => {
  const one = readyPrs(project([plan()]), sprint('active'), repoOf);
  assert.deepEqual(one, [{ key: 'example/acme-api#7', repo: 'example/acme-api', number: 7, url: PR_URL, title: 'Language support API',
    sprint: 'lang-demo', project: 'acme-api', plan: '20261212-100000-lang-api' }]);
  const none = (plans, sprints = sprint('active'), issuesUrl) => assert.deepEqual(readyPrs(project(plans, issuesUrl), sprints, repoOf), []);
  none([plan({ run: { status: 'PR OPEN — ' + PR_URL, finishDone: false } })]);
  none([plan({ live: true })]);
  none([plan({ pr: { number: 7, state: 'MERGED', url: PR_URL } })]);
  none([plan({ run: { status: 'NEEDS DECISION — 1 questions', finishDone: true } })]);
  none([plan()], sprint('ended'));
  none([plan()], sprint('proposed'));
  none([plan()], sprint('active', ['bad line']));
  none([plan({ sprint: null })]);
  none([plan({ run: null })]);
  none([plan()], sprint('active'), '');
  assert.equal(readyPrs(project([plan()]), sprint('paused'), repoOf).length, 1);
});

test('reviewersFor: the trusted logins minus the author and the requested ones, at most 10 (D2, D4)', () => {
  assert.deepEqual(reviewersFor(['ana-po', 'owner-bot'], 'Owner-Bot', []), { send: ['ana-po'], have: [] });
  assert.deepEqual(reviewersFor(['ana-po'], 'owner-bot', ['Ana-Po']), { send: [], have: ['ana-po'] });
  assert.deepEqual(reviewersFor(['Ana-Po', 'ana-po'], 'owner-bot', []), { send: ['ana-po'], have: [] });
  const many = Array.from({ length: 12 }, (_, i) => 'po' + i);
  const r = reviewersFor(many, 'owner-bot', ['po0']);
  assert.equal(r.send.length + r.have.length, REVIEW_MAX);
  assert.deepEqual(r.have, ['po0']);
  assert.equal(reviewersFor(many, 'owner-bot', []).send.length, REVIEW_MAX);
});

test('parsePrRead and isRefusal', () => {
  assert.match(PR_READ_JQ, /requested_reviewers\[\]\.login/);
  assert.match(PR_READ_JQ, /head: \.head\.repo\.full_name/);
  assert.deepEqual(parsePrRead('{"author":"owner-bot","state":"open","head":"example/acme-api","requested":["ana-po"]}'),
    { author: 'owner-bot', state: 'open', head: 'example/acme-api', requested: ['ana-po'] });
  // a PR of a deleted fork has no head repo
  assert.deepEqual(parsePrRead('{"author":"ext-dev","state":"open","head":null,"requested":[]}'), { author: 'ext-dev', state: 'open', head: null, requested: [] });
  assert.equal(parsePrRead('{"author":"owner-bot","state":"open","requested":[]}'), null);
  assert.equal(parsePrRead('{"author":"owner-bot","state":"open","head":7,"requested":[]}'), null);
  assert.equal(parsePrRead('not json'), null);
  assert.equal(parsePrRead('{"author":null}'), null);
  assert.equal(parsePrRead('{"author":"","state":"open","head":"example/acme-api","requested":[]}'), null);
  assert.equal(parsePrRead('{"author":"a","state":"open","head":"example/acme-api","requested":[1]}'), null);
  assert.equal(parsePrRead('[]'), null);
  assert.equal(isRefusal('HTTP 422: Reviews may only be requested from collaborators.'), true);
  assert.equal(isRefusal('gh: HTTP 404: Not Found'), true);
  assert.equal(isRefusal('HTTP 502: Bad Gateway'), false);
  assert.equal(isRefusal('connection reset'), false);
});

const rec = (over = {}) => ({ pull: 'example/acme-api#7', sprint: 'lang-demo', project: 'acme-api', plan: '20261212-100000-lang-api',
  url: PR_URL, title: 'Language support API', requested: ['ana-po'], unconfirmed: [], refused: {}, todo: [], done: true, error: null, ...over });

test('reviewSection: the section of the sprint issue (D8)', () => {
  assert.equal(reviewSection([], []), '');
  const qs = [
    { project: 'acme-api', plan: '20261212-100000-lang-api', n: 1, state: 'answered', answer: { choice: 'B' }, url: 'https://example.test/c1', text: 'q one' },
    { project: 'acme-api', plan: '20261212-100000-lang-api', n: 2, state: 'open', answer: null, url: 'https://example.test/c2', text: 'q two' },
    { project: 'acme-api', plan: 'other-plan', n: 3, state: 'open', answer: null, url: 'https://example.test/c3', text: 'q three' },
  ];
  const text = reviewSection([rec()], qs);
  assert.equal(text, '### Ready for PO review\n\n- [#7 Language support API](' + PR_URL + '): review requested from ana-po. '
    + 'The decision sheet is in the PR body. PO questions: [q1](https://example.test/c1) answered 1B, [q2](https://example.test/c2) open.');
  assert.doesNotMatch(text, /@ana-po/);
  assert.doesNotMatch(text, /q3/);
  assert.equal(reviewSection([rec()], qs), text);
  assert.match(reviewSection([rec({ requested: [], done: false, error: NO_PO })], []), /review not requested: no PO is set: add a trusted PO login/);
  assert.match(reviewSection([rec({ requested: [], unconfirmed: ['ana-po'], error: 'request not confirmed for ana-po: check the reviewers of the PR on GitHub' })], []),
    /review request not confirmed for ana-po: check the reviewers of the PR on GitHub/);
  const closed = reviewSection([rec({ requested: [], done: false, error: NO_PO, prClosed: true })], []);
  assert.doesNotMatch(closed, /no PO is set/);
  assert.match(closed, /: the PR is closed\./);
  const closedUnclear = reviewSection([rec({ requested: [], unconfirmed: ['ana-po'], error: 'request not confirmed for ana-po: check the reviewers of the PR on GitHub', prClosed: true })], []);
  assert.doesNotMatch(closedUnclear, /not confirmed/);
  assert.match(closedUnclear, /: the PR is closed\./);
  assert.match(reviewSection([rec({ title: 'ping @ana-po' })], []), /ping @​ana-po/);
  assert.match(reviewSection([rec({ questions: [] })], [{ ...qs[0], state: 'unclear', answer: null, note: 'two letters' }]), /\[q1\]\(https:\/\/example\.test\/c1\) unclear: two letters/);
  const many = Array.from({ length: 35 }, (_, i) => rec({ pull: 'example/acme-api#' + (i + 1) }));
  const lines = reviewSection(many, []).split('\n');
  assert.equal(lines.filter((l) => l.startsWith('- [#')).length, 30);
  assert.equal(lines.at(-1), '- and 5 more');
});
