// Unit tests of apps/dashboard/features/sprints/po-review-sync.mjs, the server part of the PO review handoff, with a
// stub ctx (gh records each call and answers from a table; fence() throws LOST_LOCK when a flag is set) and no server.
//
//   node --test apps/dashboard/features/sprints/po-review-sync.test.mjs
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { poReviewSync, BROKEN, ONLY_AUTHOR, FOREIGN_HEAD } from './po-review-sync.mjs';
import { NO_PO, RETRY_MS } from './po-review.mjs';

const G = 'acme';
const KEY = 'example/acme-api#7';
const api = { name: 'acme-api', root: '/tmp/acme-api', issuesUrl: 'https://github.com/example/acme-api/issues/', group: G };
const dirs = [];
const realNow = Date.now;
let clock = null;
Date.now = () => (clock == null ? realNow() : clock);
afterEach(() => { clock = null; while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }); });

const prUrl = (n) => 'https://github.com/example/acme-api/pull/' + n;
/** Gives a plan of the sprint `lang-demo` whose PR `n` is ready for PO review. */
const plan = (n = 7) => ({ slug: '20261212-10000' + n + '-lang-api', title: 'Language support API ' + n, sprint: 'lang-demo', live: false,
  run: { status: 'PR OPEN — ' + prUrl(n), finishDone: true }, pr: { number: n, state: 'OPEN', url: prUrl(n) } });
const SPRINTS = [{ name: 'lang-demo', sprint: { status: 'active', errors: [] } }];

/**
 * Makes a stub ctx and the step of a throwaway group folder. `answers` replaces the default gh answers by kind (read,
 * post); each gets `(args, input, ctx)` and gives `{ ok, out }` or `{ ok: false, output }`. `ctx.pr` is the default PR read.
 */
const setup = ({ trusted = ['ana-po'], plans = [plan()], answers = {}, prLists } = {}) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'po-review-'));
  dirs.push(dir);
  const calls = [], events = [];
  const kind = (a) => (a[1] === '-X' ? 'post' : 'read');
  const defaults = {
    read: (args, input, ctx) => ({ ok: true, out: JSON.stringify(ctx.pr) }),
    post: () => ({ ok: true, out: '{}' }),
  };
  const ctx = {
    lost: false, lostAfter: null, fences: 0, trusted, plans,
    pr: { author: 'owner-bot', state: 'open', head: 'example/acme-api', requested: [] },
    LOST_LOCK: new Error('the watcher lock is lost'),
    fence() { ctx.fences++; if (ctx.lost || (ctx.lostAfter != null && ctx.fences > ctx.lostAfter)) throw ctx.LOST_LOCK; },
    allProjects: () => [api],
    groupProjects: () => [{ ...api, plans: ctx.plans }],
    prLists: prLists || { [api.root]: { at: 1, error: '' } },
    ledgerNow: () => ({ loadQuestionSettings: () => ({ trustedLogins: ctx.trusted }) }),
    addEvents: (proj, evs) => events.push(...evs.map((e) => ({ proj, ...e }))),
    groupChatProj: (g) => 'chat-' + g,
    ghProblem: (s) => String(s).split('\n')[0],
    gh: async (proj, args, input) => {
      const k = kind(args);
      calls.push({ kind: k, project: proj && proj.name, args, input: input === undefined ? null : JSON.parse(input) });
      return (answers[k] || defaults[k])(args, input, ctx);
    },
  };
  const sync = poReviewSync(ctx, { dir: () => dir });
  const file = path.join(dir, 'po-review.json');
  const recs = () => JSON.parse(readFileSync(file, 'utf8'));
  const write = (data) => writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data));
  const step = () => sync.step(G, {}, SPRINTS);
  return { ctx, calls, events, sync, file, recs, write, step, of: (k) => calls.filter((c) => c.kind === k) };
};

/** Gives a stored record of PR #7. */
const stored = (over = {}) => ({ sprint: 'lang-demo', project: 'acme-api', plan: plan().slug, url: prUrl(7), title: 'Language support API 7',
  requested: [], unconfirmed: [], refused: {}, todo: [], done: false, error: null, at: '2026-12-12T10:00:00.000Z', ...over });
const refuse = { ok: false, output: 'HTTP 422: Reviews may only be requested from collaborators.' };

test('request once: one POST with the trusted login, then no gh call', async () => {
  const a = setup();
  await a.step();
  assert.equal(a.of('read').length, 1);
  assert.deepEqual(a.of('read')[0].args.slice(0, 2), ['api', 'repos/example/acme-api/pulls/7']);
  assert.equal(a.of('post').length, 1);
  assert.deepEqual(a.of('post')[0].args.slice(0, 4), ['api', '-X', 'POST', 'repos/example/acme-api/pulls/7/requested_reviewers']);
  assert.deepEqual(a.of('post')[0].input, { reviewers: ['ana-po'] });
  const r = a.recs()[KEY];
  assert.deepEqual(r.requested, ['ana-po']);
  assert.equal(r.posting, undefined);
  assert.equal(r.done, true);
  assert.equal(r.error, null);
  assert.equal(r.sprint, 'lang-demo');
  assert.deepEqual(a.sync.reviewsOf(G, 'lang-demo'), [{ pull: KEY, url: prUrl(7), requested: ['ana-po'], unconfirmed: [], error: null }]);
  assert.equal(a.sync.recordsOf(G, 'lang-demo')[0].pull, KEY);
  await a.step();
  assert.equal(a.calls.length, 2);
  assert.equal(a.events.length, 0);
});

test('a PR branch of another repo (a fork) or of a deleted fork: no POST, the record has an error, no read again', async () => {
  for (const head of ['ext-dev/acme-api', null]) {
    const a = setup();
    a.ctx.pr.head = head;
    await a.step();
    assert.equal(a.of('post').length, 0);
    const r = a.recs()[KEY];
    assert.equal(r.error, FOREIGN_HEAD);
    assert.deepEqual(r.requested, []);
    assert.equal(r.done, false);
    assert.equal(a.events.length, 1);
    await a.step();
    assert.equal(a.calls.length, 1);
  }
  // the repo name is compared in lower case
  const b = setup();
  b.ctx.pr.head = 'Example/Acme-API';
  await b.step();
  assert.equal(b.of('post').length, 1);
});

test('already listed: no POST, the login goes into requested', async () => {
  const a = setup();
  a.ctx.pr.requested = ['ana-po'];
  await a.step();
  assert.equal(a.of('post').length, 0);
  assert.deepEqual(a.recs()[KEY].requested, ['ana-po']);
  assert.equal(a.recs()[KEY].done, true);
});

test('lost POST answer, PO already reviewed: the pending mark becomes unconfirmed, no retry', async () => {
  const a = setup();
  a.write({ [KEY]: stored({ posting: { at: '2026-12-12T10:00:00.000Z', logins: ['ana-po'] } }) });
  await a.step();
  assert.equal(a.calls.length, 0);
  const r = a.recs()[KEY];
  assert.deepEqual(r.unconfirmed, ['ana-po']);
  assert.equal(r.done, true);
  assert.equal(r.posting, undefined);
  assert.equal(r.error, 'request not confirmed for ana-po: check the reviewers of the PR on GitHub');
  assert.equal(a.events.length, 1);
  assert.deepEqual(a.events[0], { proj: 'chat-acme', type: 'sprint-po-review', sprint: 'lang-demo', pull: KEY, error: r.error });
  assert.deepEqual(a.sync.reviewsOf(G, 'lang-demo')[0].unconfirmed, ['ana-po']);
});

test('a 5xx or network failure counts as sent', async () => {
  const a = setup({ answers: { post: () => ({ ok: false, output: 'HTTP 502: Bad Gateway' }) } });
  clock = Date.parse('2026-12-12T10:00:00Z');
  await a.step();
  const r = a.recs()[KEY];
  assert.deepEqual(r.unconfirmed, ['ana-po']);
  assert.equal(r.done, true);
  assert.equal(r.retryAfter, undefined);
  clock += 20 * 60000;
  await a.step();
  assert.equal(a.calls.length, 2);
});

test('lock loss after the pending save: no POST; the next step makes the mark unconfirmed', async () => {
  const a = setup();
  a.ctx.lostAfter = 1;
  await assert.rejects(a.step(), (e) => e === a.ctx.LOST_LOCK);
  assert.equal(a.of('post').length, 0);
  assert.deepEqual(a.recs()[KEY].posting.logins, ['ana-po']);
  a.ctx.lostAfter = null;
  const before = a.calls.length;
  await a.step();
  assert.equal(a.calls.length, before);
  assert.match(a.recs()[KEY].error, /not confirmed/);
  assert.deepEqual(a.recs()[KEY].unconfirmed, ['ana-po']);
});

test('the pending mark is saved before the POST', async () => {
  let seen = null;
  const a = setup({ answers: { post: () => { seen = JSON.parse(readFileSync(a.file, 'utf8'))[KEY]; return { ok: true, out: '{}' }; } } });
  await a.step();
  assert.deepEqual(seen.posting.logins, ['ana-po']);
  assert.equal(seen.done, false);
});

test('broken record file: no gh call and the card error; a missing file gives a POST', async () => {
  const a = setup();
  a.write('{not json');
  await a.step();
  assert.equal(a.calls.length, 0);
  assert.deepEqual(a.sync.reviewsOf(G, 'lang-demo'), [{ pull: null, url: null, requested: [], unconfirmed: [], error: BROKEN }]);
  assert.deepEqual(a.sync.recordsOf(G, 'lang-demo'), []);
  a.write('[1]');
  assert.equal(a.sync.load(G), null);
  const b = setup();
  await b.step();
  assert.equal(b.of('post').length, 1);
});

test('PR read fails or is bad: no POST, the error, a retry time', async () => {
  const a = setup({ answers: { read: () => ({ ok: false, output: 'HTTP 502' }) } });
  clock = Date.parse('2026-12-12T10:00:00Z');
  await a.step();
  assert.equal(a.of('post').length, 0);
  const r = a.recs()[KEY];
  assert.match(r.error, /^cannot read PR #7: HTTP 502/);
  assert.equal(r.retryAfter, new Date(clock + RETRY_MS).toISOString());
  assert.equal(a.events.length, 1);
  for (const out of ['not json', '{"author":null}']) {
    const b = setup({ answers: { read: () => ({ ok: true, out }) } });
    await b.step();
    assert.equal(b.of('post').length, 0);
    assert.equal(b.recs()[KEY].error, 'cannot read PR #7: bad answer');
    assert.ok(b.recs()[KEY].retryAfter);
  }
});

test('a failed PR read is tried again after 10 minutes', async () => {
  let fail = true;
  const a = setup({ answers: { read: (args, input, ctx) => (fail ? { ok: false, output: 'HTTP 502' } : { ok: true, out: JSON.stringify(ctx.pr) }) } });
  clock = Date.parse('2026-12-12T10:00:00Z');
  await a.step();
  assert.equal(a.calls.length, 1);
  clock += 5 * 60000;
  await a.step();
  assert.equal(a.calls.length, 1);
  fail = false;
  clock += 6 * 60000;
  await a.step();
  assert.equal(a.of('read').length, 2);
  assert.equal(a.of('post').length, 1);
  assert.equal(a.recs()[KEY].error, null);
  assert.equal(a.recs()[KEY].retryAfter, undefined);
});

test('PR closed meanwhile: no POST, prClosed, no event', async () => {
  const a = setup();
  a.ctx.pr.state = 'closed';
  await a.step();
  assert.equal(a.of('post').length, 0);
  assert.equal(a.recs()[KEY].prClosed, true);
  assert.equal(a.events.length, 0);
  assert.equal(a.sync.reviewsOf(G, 'lang-demo')[0].error, null);
});

test('the PR list says merged: the record gets prClosed and its error is not shown', async () => {
  const a = setup();
  a.write({ [KEY]: stored({ error: NO_PO, trusted: [] }) });
  a.ctx.plans = [{ ...plan(), pr: { number: 7, state: 'MERGED', url: prUrl(7) } }];
  await a.step();
  assert.equal(a.calls.length, 0);
  assert.equal(a.recs()[KEY].prClosed, true);
  assert.equal(a.sync.reviewsOf(G, 'lang-demo')[0].error, null);
});

test('no PO: no gh call, one event, no rewrite; a trusted login later gives the POST', async () => {
  const a = setup({ trusted: [] });
  await a.step();
  assert.equal(a.calls.length, 0);
  assert.equal(a.recs()[KEY].error, NO_PO);
  assert.equal(a.events.length, 1);
  assert.equal(a.events[0].type, 'sprint-po-review');
  const m = statSync(a.file).mtimeMs, text = readFileSync(a.file, 'utf8');
  await a.step();
  assert.equal(a.events.length, 1);
  assert.equal(statSync(a.file).mtimeMs, m);
  assert.equal(readFileSync(a.file, 'utf8'), text);
  a.ctx.trusted = ['ana-po'];
  await a.step();
  assert.equal(a.of('post').length, 1);
  assert.equal(a.recs()[KEY].error, null);
  assert.equal(a.recs()[KEY].done, true);
});

test('only the author is trusted: no POST, the author error; no second PR read', async () => {
  const a = setup({ trusted: ['Owner-Bot'] });
  await a.step();
  assert.equal(a.of('post').length, 0);
  assert.equal(a.recs()[KEY].error, ONLY_AUTHOR);
  assert.deepEqual(a.recs()[KEY].trusted, ['owner-bot']);
  await a.step();
  assert.equal(a.of('read').length, 1);
});

test('a closed PR opened again: prClosed is removed and the POST happens', async () => {
  const a = setup();
  a.write({ [KEY]: stored({ prClosed: true }) });
  await a.step();
  assert.equal(a.of('post').length, 1);
  assert.equal(a.recs()[KEY].prClosed, undefined);
});

/** A good PR list read made after the stored records (their `at` is 2026-12-12T10:00:00Z). */
const newList = () => ({ [api.root]: { at: Date.parse('2026-12-12T11:00:00Z'), error: '' } });

test('the PR list says a closed PR is open again: a final record loses prClosed and shows its error again', async () => {
  const err = 'request not confirmed for ana-po: check the reviewers of the PR on GitHub';
  const a = setup({ prLists: newList() });
  a.write({ [KEY]: stored({ unconfirmed: ['ana-po'], done: true, error: err, prClosed: true }) });
  assert.equal(a.sync.reviewsOf(G, 'lang-demo')[0].error, null);
  await a.step();
  assert.equal(a.calls.length, 0);
  assert.equal(a.recs()[KEY].prClosed, undefined);
  assert.equal(a.sync.reviewsOf(G, 'lang-demo')[0].error, err);
});

test('the PR list says a closed PR is open again: the logins left in todo are sent', async () => {
  const a = setup({ trusted: ['a1', 'a2', 'a3'], prLists: newList() });
  a.write({ [KEY]: stored({ requested: ['a1'], todo: ['a2', 'a3'], prClosed: true }) });
  await a.step();
  assert.deepEqual(a.of('post').map((c) => c.input.reviewers), [['a2'], ['a3']]);
  const r = a.recs()[KEY];
  assert.equal(r.prClosed, undefined);
  assert.deepEqual(r.todo, []);
  assert.equal(r.done, true);
});

test('logins left in todo are not sent while the PR is closed or the sprint is not live', async () => {
  const a = setup({ trusted: ['a1', 'a2'] });
  a.write({ [KEY]: stored({ requested: ['a1'], todo: ['a2'], prClosed: true }) });
  await a.step();
  assert.equal(a.of('post').length, 0);
  assert.deepEqual(a.recs()[KEY].todo, ['a2']);
  const b = setup({ trusted: ['a1', 'a2'] });
  b.write({ [KEY]: stored({ requested: ['a1'], todo: ['a2'] }) });
  await b.sync.step(G, {}, [{ name: 'lang-demo', sprint: { status: 'ended', errors: [] } }]);
  assert.equal(b.calls.length, 0);
  assert.deepEqual(b.recs()[KEY].todo, ['a2']);
});

test('an event comes only for a new error text, and never for a closed PR', async () => {
  const err = 'not requested from ext-po: HTTP 422: Reviews may only be requested from collaborators.';
  // the POST of a2 saves the record again with the same error: no event
  const a = setup({ trusted: ['a2', 'ext-po'] });
  a.write({ [KEY]: stored({ refused: { 'ext-po': 'HTTP 422: Reviews may only be requested from collaborators.' }, todo: ['a2'], error: err }) });
  await a.step();
  assert.deepEqual(a.of('post').map((c) => c.input.reviewers), [['a2']]);
  assert.equal(a.recs()[KEY].error, err);
  assert.equal(a.events.length, 0);
  // a pending mark of a closed PR becomes unconfirmed with an error, but gives no event
  const b = setup();
  b.write({ [KEY]: stored({ prClosed: true, posting: { at: '2026-12-12T10:00:00.000Z', logins: ['ana-po'] } }) });
  await b.step();
  assert.deepEqual(b.recs()[KEY].unconfirmed, ['ana-po']);
  assert.match(b.recs()[KEY].error, /^request not confirmed for ana-po/);
  assert.equal(b.events.length, 0);
});

test('a PR list read from before the record does not undo prClosed', async () => {
  const a = setup({ prLists: { [api.root]: { at: Date.parse('2026-12-12T09:00:00Z'), error: '' } } });
  a.write({ [KEY]: stored({ unconfirmed: ['ana-po'], done: true, error: 'request not confirmed for ana-po: check the reviewers of the PR on GitHub', prClosed: true }) });
  const text = readFileSync(a.file, 'utf8');
  await a.step();
  assert.equal(a.calls.length, 0);
  assert.equal(readFileSync(a.file, 'utf8'), text);
  assert.equal(a.sync.reviewsOf(G, 'lang-demo')[0].error, null);
});

test('GitHub refuses one login of two: one POST per login, the refused one shows', async () => {
  const a = setup({ trusted: ['ana-po', 'ext-po'], answers: { post: (args, input) => {
    const L = JSON.parse(input).reviewers;
    return L.length > 1 || L[0] === 'ext-po' ? refuse : { ok: true, out: '{}' };
  } } });
  await a.step();
  assert.deepEqual(a.of('post').map((c) => c.input.reviewers), [['ana-po', 'ext-po'], ['ana-po'], ['ext-po']]);
  const r = a.recs()[KEY];
  assert.deepEqual(r.requested, ['ana-po']);
  assert.deepEqual(Object.keys(r.refused), ['ext-po']);
  assert.deepEqual(r.todo, []);
  assert.equal(r.done, true);
  assert.equal(r.error, 'not requested from ext-po: HTTP 422: Reviews may only be requested from collaborators.');
  assert.equal(a.events.length, 1);
});

test('the split goes on at the next tick, and no login is posted twice', async () => {
  const many = Array.from({ length: 10 }, (_, i) => 'po' + i);
  const a = setup({ trusted: many, answers: { post: (args, input) => {
    const L = JSON.parse(input).reviewers;
    return L.length > 1 || L[0] === 'po9' ? refuse : { ok: true, out: '{}' };
  } } });
  await a.step();
  assert.equal(a.of('post').length, 5);
  assert.equal(a.recs()[KEY].todo.length, 6);
  assert.deepEqual(a.recs()[KEY].requested, ['po0', 'po1', 'po2', 'po3']);
  assert.equal(a.recs()[KEY].done, false);
  // 6 logins are left and the cap is 5 POSTs per step: two more steps end it
  await a.step();
  await a.step();
  const r = a.recs()[KEY];
  assert.equal(r.requested.length, 9);
  assert.deepEqual(Object.keys(r.refused), ['po9']);
  assert.equal(r.done, true);
  const alone = a.of('post').filter((c) => c.input.reviewers.length === 1).map((c) => c.input.reviewers[0]);
  assert.deepEqual(alone.sort(), [...many].sort());
  assert.equal(a.of('post').length, 11);
  assert.equal(a.of('read').length, 1);
});

test('a crash between one-by-one POSTs: the pending login is unconfirmed, the rest is sent', async () => {
  const a = setup({ trusted: ['a1', 'a2', 'a3', 'a4'] });
  a.write({ [KEY]: stored({ requested: ['a1', 'a2'], todo: ['a3', 'a4'], posting: { at: '2026-12-12T10:00:00.000Z', logins: ['a3'] } }) });
  await a.step();
  assert.deepEqual(a.of('post').map((c) => c.input.reviewers), [['a4']]);
  const r = a.recs()[KEY];
  assert.deepEqual(r.requested, ['a1', 'a2', 'a4']);
  assert.deepEqual(r.unconfirmed, ['a3']);
  assert.deepEqual(r.todo, []);
  assert.equal(r.done, true);
});

test('a login removed from the trusted logins during a split gets no POST', async () => {
  const a = setup({ trusted: ['a1', 'a2', 'a4'] });
  a.write({ [KEY]: stored({ requested: ['a1', 'a2'], todo: ['a3', 'a4'] }) });
  await a.step();
  assert.deepEqual(a.of('post').map((c) => c.input.reviewers), [['a4']]);
  const r = a.recs()[KEY];
  assert.deepEqual(r.requested, ['a1', 'a2', 'a4']);
  assert.deepEqual(r.todo, []);
  assert.equal(r.done, true);
});

test('all refused is not tried again by time, only after a change of the trusted logins', async () => {
  const a = setup({ answers: { post: (args, input) => (JSON.parse(input).reviewers.includes('ana-po') ? refuse : { ok: true, out: '{}' }) } });
  clock = Date.parse('2026-12-12T10:00:00Z');
  await a.step();
  let r = a.recs()[KEY];
  assert.match(r.error, /^not requested from ana-po: HTTP 422/);
  assert.deepEqual(r.trusted, ['ana-po']);
  assert.equal(r.retryAfter, undefined);
  assert.equal(r.done, false);
  clock += 11 * 60000;
  await a.step();
  assert.equal(a.calls.length, 2);
  a.ctx.trusted = ['ana-po', 'bo-po'];
  await a.step();
  assert.equal(a.of('read').length, 2);
  // the pair gets the 422 (ana-po), so one POST per login follows: ana-po is tried again, bo-po gets the request
  assert.deepEqual(a.of('post').slice(1).map((c) => c.input.reviewers), [['ana-po', 'bo-po'], ['ana-po'], ['bo-po']]);
  r = a.recs()[KEY];
  assert.deepEqual(r.requested, ['bo-po']);
  assert.equal(r.done, true);
});

test('lock loss before the pending save: no POST, no pending mark', async () => {
  const a = setup({ answers: { read: (args, input, ctx) => { ctx.lost = true; return { ok: true, out: JSON.stringify(ctx.pr) }; } } });
  await assert.rejects(a.step(), (e) => e === a.ctx.LOST_LOCK);
  assert.equal(a.of('post').length, 0);
  assert.ok(!existsSync(a.file) || !(a.recs()[KEY] || {}).posting);
});

test('unknown PR lists: no gh call', async () => {
  const a = setup({ prLists: { [api.root]: { at: 1, error: 'HTTP 502' } } });
  await a.step();
  assert.equal(a.calls.length, 0);
  assert.equal(existsSync(a.file), false);
});

test('cap: 7 ready PRs give 5 POSTs in one step, 2 in the next', async () => {
  const a = setup({ plans: [1, 2, 3, 4, 5, 6, 7].map(plan) });
  await a.step();
  assert.equal(a.of('post').length, 5);
  await a.step();
  assert.equal(a.of('post').length, 7);
  const posted = a.of('post').map((c) => c.args[3]);
  assert.equal(new Set(posted).size, 7);
});

test('an ended sprint gets no new request (D9)', async () => {
  const a = setup();
  await a.sync.step(G, {}, [{ name: 'lang-demo', sprint: { status: 'ended', errors: [] } }]);
  assert.equal(a.calls.length, 0);
});
