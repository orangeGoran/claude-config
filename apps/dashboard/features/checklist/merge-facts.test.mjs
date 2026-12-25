import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FACTS_OLD, FACTS_TTL, factsOf, factsQuery, mergeFacts } from './merge-facts.mjs';

const run = (name, conclusion, startedAt, status = 'COMPLETED') => ({ __typename: 'CheckRun', name, status, conclusion, startedAt });
const node = (number, over = {}, checks = []) => ({ number, state: 'OPEN', isDraft: false, isCrossRepository: false, headRefOid: 'h' + number, baseRefName: 'main',
  mergeable: 'MERGEABLE', reviewDecision: null, files: { nodes: [{ path: 'a.js' }] }, commits: { nodes: [{ commit: { statusCheckRollup: checks.length ? { contexts: { nodes: checks } } : null } }] }, ...over });
const proj = { root: '/tmp/x' }, REPO = 'example/acme-web';

/** Builds a reader with a fake clock; `answers` gives the gh answer of each call. */
const reader = (answers) => {
  const s = { t: 1e6, calls: [] };
  const m = mergeFacts({ now: () => s.t, ghProblem: (x) => 'P: ' + x, gh: async (p, args) => { s.calls.push(args); return answers(s.calls.length); } });
  const ask = (prs) => m.factsFor(proj, REPO, prs);
  return { s, m, ask };
};
const good = (...nodes) => ({ ok: true, out: JSON.stringify({ data: { repository: Object.fromEntries(nodes.map((n) => ['p' + n.number, n])) } }) });

test('factsOf: the newest run of each check counts, and a run with no start time is the newest', () => {
  const f = factsOf(node(1, { reviewDecision: 'CHANGES_REQUESTED', isDraft: true }, [
    run('Lint', 'FAILURE', '2026-01-01T10:00:00Z'), run('Lint', 'SUCCESS', '2026-01-01T11:00:00Z'), run('Unit', 'CANCELLED', '2026-01-01T10:00:00Z'),
    run('Build', 'SUCCESS', '2026-01-01T10:00:00Z'), run('Build', null, null, 'QUEUED'), run('Docs', 'SKIPPED', '2026-01-01T10:00:00Z'),
    { __typename: 'StatusContext', context: 'ci/x', state: 'PENDING', createdAt: '2026-01-01T10:00:00Z' }, { __typename: 'StatusContext', context: 'ci/y', state: 'ERROR', createdAt: '2026-01-01T10:00:00Z' }]));
  assert.deepEqual({ failed: f.failed, running: f.running, checks: f.checks, draft: f.draft, cr: f.changesRequested, files: f.files },
    { failed: ['Unit', 'ci/y'], running: 2, checks: 6, draft: true, cr: true, files: ['a.js'] });
  assert.equal(factsOf(node(2)).checks, 0);
});

test('factsFor: answers at once, reads all PRs in one call, and reads again when due or when a head changes', async () => {
  const { s, m, ask } = reader((n) => good(node(1, { headRefOid: n > 2 ? 'new' : 'h1' }), node(2)));
  const prs = [{ number: 1, head: 'h1' }, { number: 2, head: null }];
  assert.equal(ask(prs).facts.size, 0);
  ask(prs);
  await m.settle();
  assert.equal(s.calls.length, 1);
  assert.deepEqual(s.calls[0].slice(0, 6), ['api', 'graphql', '-f', 'owner=example', '-f', 'name=acme-web']);
  assert.ok(s.calls[0][7].includes(factsQuery([1, 2])));
  assert.deepEqual([...ask(prs).facts.keys()], [1, 2]);
  s.t += FACTS_TTL - 1; ask(prs); await m.settle();
  assert.equal(s.calls.length, 1, 'not due yet');
  s.t += 1; ask(prs); await m.settle();
  assert.equal(s.calls.length, 2);
  // a push: the old facts do not count for the new head
  const pushed = [{ number: 1, head: 'new' }, prs[1]];
  assert.deepEqual([...ask(pushed).facts.keys()], [2]);
  await m.settle();
  assert.equal(s.calls.length, 3);
  assert.deepEqual([...ask(pushed).facts.keys()], [1, 2]);
});

test('factsFor: an unknown conflict is read again sooner', async () => {
  const { s, m, ask } = reader(() => good(node(1, { mergeable: 'UNKNOWN' })));
  ask([{ number: 1, head: 'h1' }]); await m.settle();
  s.t += 15000; ask([{ number: 1, head: 'h1' }]); await m.settle();
  assert.equal(s.calls.length, 2);
});

test('factsFor: a failed read keeps the facts for a short time, names the problem and does not try at each call', async () => {
  const { s, m, ask } = reader((n) => (n === 1 ? good(node(1)) : n === 2 ? { ok: false, output: 'rate limit' } : { ok: true, out: 'no json' }));
  const prs = [{ number: 1, head: 'h1' }];
  ask(prs); await m.settle();
  s.t += FACTS_TTL; ask(prs); await m.settle();
  assert.deepEqual([ask(prs).facts.size, ask(prs).error], [1, 'P: rate limit']);
  assert.equal(s.calls.length, 2);
  s.t += FACTS_OLD; assert.equal(ask(prs).facts.size, 0, 'old facts are not known any more');
  await m.settle();
  assert.equal(ask(prs).error, 'gh gave no PR data');
});

test('factsFor: no PR or no GitHub repo makes no call', () => {
  const { s, m, ask } = reader(() => good());
  assert.equal(ask([]).facts.size, 0);
  assert.equal(m.factsFor(proj, null, [{ number: 1, head: null }]).facts.size, 0);
  assert.equal(s.calls.length, 0);
});
