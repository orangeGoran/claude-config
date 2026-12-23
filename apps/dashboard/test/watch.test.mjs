// Unit tests of apps/dashboard/core/watch.mjs, the pure helpers of the event watcher.
//
//   node --test apps/dashboard/test/watch.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseWaitsFor, prMap, prEvents, headMoves, outcomeEvents, runLimit, runLimitStop, turnLimitStop, runTicketEvents, runningCount, canAutoLaunch, capLines, redact, redactFull, sameConditions, upgradeStale, statMemo, RACY_MS } from '../core/watch.mjs';
import * as textM from '../page/js/text.js';
import { slotReason } from '../page/js/slot-wait.js';
import { fastLaneChip } from '../features/fast-lane/page.js';

test('watch.mjs has no imports: pure helpers, no npm dependency (AGENTS.md hard rule)', () => {
  const src = readFileSync(new URL('../core/watch.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /^\s*import\s/m);
  assert.doesNotMatch(src, /\brequire\(|\bimport\(/);
});

const head = (...lines) => ['# Plan: x', '', '- **Base**: main', ...lines, '', '## Goal', '', 'Body.'].join('\n');

test('parseWaitsFor: no line gives null', () => {
  assert.equal(parseWaitsFor(head()), null);
  assert.equal(parseWaitsFor(''), null);
});

test('parseWaitsFor: the three forms, with and without backticks', () => {
  assert.deepEqual(parseWaitsFor(head('- **Waits for**: api PR #7 merged')),
    [{ kind: 'pr', project: 'api', number: 7, text: 'api PR #7 merged' }]);
  assert.deepEqual(parseWaitsFor(head('- **Waits for**: `api PR #7 merged`')),
    [{ kind: 'pr', project: 'api', number: 7, text: 'api PR #7 merged' }]);
  assert.deepEqual(parseWaitsFor(head('* **Waits for**: web plan 20261123-100000-other merged')),
    [{ kind: 'plan', project: 'web', slug: '20261123-100000-other', text: 'web plan 20261123-100000-other merged' }]);
  assert.deepEqual(parseWaitsFor(head('- **Waits for**: `submodule contracts contains abc1234`')),
    [{ kind: 'submodule', path: 'contracts', sha: 'abc1234', text: 'submodule contracts contains abc1234' }]);
});

test('parseWaitsFor: a ## line inside a fence of the header does not end the header', () => {
  const t = '# Plan: x\n\n```\n## Example\n```\n- **Waits for**: api PR #7 merged\n\n## Goal\n';
  assert.deepEqual(parseWaitsFor(t), [{ kind: 'pr', project: 'api', number: 7, text: 'api PR #7 merged' }]);
});

test('parseWaitsFor: two lines give two conditions', () => {
  const c = parseWaitsFor(head('- **Waits for**: api PR #7 merged', '- **Waits for**: submodule libs/contracts contains abc1234def'));
  assert.equal(c.length, 2);
  assert.deepEqual(c.map((x) => x.kind), ['pr', 'submodule']);
  assert.equal(c[1].path, 'libs/contracts');
});

test('parseWaitsFor: a line in a fence of the header, or after the first ## heading, does not count', () => {
  assert.equal(parseWaitsFor(head('```', '- **Waits for**: api PR #7 merged', '```')), null);
  assert.equal(parseWaitsFor('# Plan: x\n\n## Goal\n\n- **Waits for**: api PR #7 merged\n'), null);
  assert.equal(parseWaitsFor('# Plan: x\n\n## Goal\n\n```\n- **Waits for**: api PR #7 merged\n```\n'), null);
});

test('parseWaitsFor: a ~~~ fence hides its lines, and only the same mark closes a fence', () => {
  const pr = [{ kind: 'pr', project: 'api', number: 7, text: 'api PR #7 merged' }];
  assert.equal(parseWaitsFor(head('~~~', '- **Waits for**: api PR #7 merged', '~~~')), null, 'inside a ~~~ fence');
  assert.equal(parseWaitsFor(head('  ~~~md', '- **Waits for**: api PR #7 merged', '  ~~~')), null, 'inside an indented ~~~ fence');
  assert.equal(parseWaitsFor(head('~~~', '```', '- **Waits for**: api PR #7 merged', '~~~')), null, '``` inside ~~~');
  assert.equal(parseWaitsFor(head('```', '~~~', '- **Waits for**: api PR #7 merged', '```')), null, '~~~ inside ```');
  assert.deepEqual(parseWaitsFor('# Plan: x\n\n~~~\n## Example\n~~~\n- **Waits for**: api PR #7 merged\n\n## Goal\n'), pr,
    'a ## line inside a ~~~ fence does not end the header');
});

test('parseWaitsFor: unsafe or unknown conditions are bad', () => {
  for (const t of ['submodule ../x contains abc1234', 'submodule -x contains abc1234', 'submodule /x contains abc1234',
    'api plan ../x merged', 'api plan a..b merged', 'api PR #x merged', 'api PR #12345678 merged', 'when it rains',
    'submodule x contains xyz1234'])
    assert.deepEqual(parseWaitsFor(head('- **Waits for**: ' + t)), [{ kind: 'bad', text: t }], t);
});

test('redact: removes query strings, bearer tokens, key=value secrets and known tokens, and cuts to 500', () => {
  assert.doesNotMatch(redact('HTTP 401 https://x.test/a?token=abc'), /abc/);
  assert.equal(redact("fatal: unable to access 'https://ana:hunter2@git.example.test/r.git/'"),
    "fatal: unable to access 'https://[redacted]@git.example.test/r.git/'");
  for (const s of ['Bearer abc', 'password=abc', 'ghp_abc123', 'github_pat_abc', 'sk-test-0000']) {
    const r = redact('see ' + s + ' here');
    assert.match(r, /\[redacted\]/, s);
    assert.doesNotMatch(r, /abc|0000/, s);
  }
  assert.equal(redact('plain text, nothing secret'), 'plain text, nothing secret');
  assert.equal(redact('x'.repeat(2000)).length, 500);
  assert.equal(redact(null), '');
});

test('redactFull: hides a secret after character 500 and cuts nothing; redact keeps its 500 cut', () => {
  const text = 'a'.repeat(1000) + ' token=abc ' + 'b'.repeat(1000);
  assert.equal(redactFull(text), 'a'.repeat(1000) + ' token=[redacted] ' + 'b'.repeat(1000));
  assert.equal(redact(text), 'a'.repeat(500));
});

const row = (number, state, extra = {}) => ({ number, state, isDraft: false, title: 'PR ' + number,
  url: 'https://example.test/pr/' + number, headRefName: 'auto/p' + number, baseRefName: 'main',
  mergedAt: state === 'MERGED' ? '2026-11-23T10:05:00Z' : null, createdAt: '2026-11-23T10:01:00Z',
  updatedAt: '2026-11-23T10:05:00Z', ...extra });
const SINCE = '2026-11-23T10:00:00.000Z';

test('prEvents: each event carries title, url, branch and base from its row', () => {
  const [e] = prEvents({ 7: { state: 'OPEN' } }, [row(7, 'MERGED')], SINCE);
  assert.deepEqual(e, { type: 'pr-merged', number: 7, title: 'PR 7', url: 'https://example.test/pr/7', branch: 'auto/p7', base: 'main' });
});

test('prEvents: first tick, new, changed and unchanged PRs', () => {
  assert.deepEqual(prEvents(null, [row(7, 'MERGED')], SINCE), []);
  assert.deepEqual(prEvents({}, [row(7, 'OPEN')], SINCE).map((e) => e.type), ['pr-opened']);
  assert.deepEqual(prEvents({}, [row(7, 'OPEN', { createdAt: '2026-11-22T10:00:00Z' })], SINCE), [], 'opened before the watcher saw the project');
  assert.deepEqual(prEvents({ 7: { state: 'OPEN' } }, [row(7, 'MERGED')], SINCE).map((e) => e.type), ['pr-merged']);
  assert.deepEqual(prEvents({ 7: { state: 'OPEN' } }, [row(7, 'CLOSED')], SINCE).map((e) => e.type), ['pr-closed']);
  assert.deepEqual(prEvents({ 7: { state: 'OPEN' } }, [row(7, 'OPEN')], SINCE), []);
  assert.deepEqual(prEvents({}, [row(7, 'MERGED')], SINCE).map((e) => e.type), ['pr-merged']);
});

test('prEvents: an old PR merged before the watcher saw the project makes no event, also on a second call', () => {
  const old = [row(3, 'MERGED', { mergedAt: '2026-11-20T10:00:00Z', createdAt: '2026-11-19T10:00:00Z' })];
  assert.deepEqual(prEvents({}, old, SINCE), []);
  assert.deepEqual(prEvents(prMap(old, {}), old, SINCE), []);
});

test('prEvents: an old PR the watcher never saw open makes pr-closed when it closes after since', () => {
  assert.deepEqual(prEvents({}, [row(4, 'CLOSED', { createdAt: '2026-11-19T10:00:00Z', closedAt: '2026-11-24T10:00:00Z' })], SINCE)
    .map((e) => [e.type, e.number]), [['pr-closed', 4]]);
  assert.deepEqual(prEvents({}, [row(4, 'CLOSED', { createdAt: '2026-11-19T10:00:00Z', closedAt: '2026-11-20T10:00:00Z' })], SINCE), [],
    'closed before the watcher saw the project');
});

test('prEvents: a number in prev that is missing from the rows makes no event', () => {
  assert.deepEqual(prEvents({ 7: { state: 'OPEN' }, 9: { state: 'OPEN' } }, [row(7, 'OPEN')], SINCE), []);
});

test('prEvents: GitHub and toISOString times compare by value', () => {
  assert.deepEqual(prEvents({}, [row(7, 'MERGED', { mergedAt: '2026-11-23T10:00:00Z' })], '2026-11-23T10:00:00.000Z'), [], 'equal is not after');
  assert.equal(prEvents({}, [row(7, 'MERGED', { mergedAt: '2026-11-23T10:00:01Z' })], '2026-11-23T10:00:00.000Z').length, 1);
});

test('prMap: writes the rows as { state, head } over prev and keeps the other numbers', () => {
  const prev = { 1: { state: 'MERGED' }, 7: { state: 'OPEN' } };
  assert.deepEqual(prMap([row(7, 'MERGED', { headRefOid: 'a1' }), row(8, 'OPEN', { headRefOid: 'b2' })], prev),
    { 1: { state: 'MERGED' }, 7: { state: 'MERGED', head: 'a1' }, 8: { state: 'OPEN', head: 'b2' } });
  assert.deepEqual(prev, { 1: { state: 'MERGED' }, 7: { state: 'OPEN' } }, 'prev is not changed');
  assert.deepEqual(prMap([row(2, 'OPEN')], null), { 2: { state: 'OPEN', head: null } }, 'a row with no headRefOid saves head null');
});

test('headMoves: only an open same-repo auto/ PR whose saved head differs moves', () => {
  const r = (n, extra = {}) => row(n, 'OPEN', { headRefName: 'auto/st-a', headRefOid: 'new', headRepo: 'example/demo', baseRepo: 'Example/Demo', ...extra });
  assert.deepEqual(headMoves({ 40: { state: 'OPEN', head: 'old' } }, [r(40)]),
    [{ number: 40, branch: 'auto/st-a', base: 'main', head: 'new' }]);
  assert.deepEqual(headMoves({ 40: { state: 'OPEN', head: 'new' } }, [r(40)]), [], 'the same head');
  assert.deepEqual(headMoves({ 40: { state: 'OPEN' } }, [r(40)]), [], 'old data with no saved head');
  assert.deepEqual(headMoves({ 40: { state: 'OPEN', head: 'old' } }, [r(40, { state: 'MERGED' })]), [], 'a merged row');
  assert.deepEqual(headMoves({ 40: { state: 'OPEN', head: 'old' } }, [r(40, { headRefName: 'feature/x' })]), [], 'not a plan branch');
  assert.deepEqual(headMoves({ 40: { state: 'OPEN', head: 'old' } }, [r(40, { headRepo: 'other/fork' })]), [], 'a fork');
  assert.deepEqual(headMoves({ 40: { state: 'OPEN', head: 'old' } }, [r(40, { headRepo: undefined })]), [], 'no head repo counts as a fork');
  assert.deepEqual(headMoves({}, [r(40)]), [], 'a new number');
  assert.deepEqual(headMoves(null, [r(40)]), [], 'the first tick');
});

test('prMap and prEvents: a later tick sees an old number merged after since once', () => {
  let prev = { 7: { state: 'OPEN' } };
  const rows = [row(2, 'MERGED')];
  assert.deepEqual(prEvents(prev, rows, SINCE).map((e) => [e.type, e.number]), [['pr-merged', 2]]);
  prev = prMap(rows, prev);
  assert.deepEqual(prEvents(prev, rows, SINCE), []);
});

test('runTicketEvents: the issues of a run go into its first event that leaves running, once', () => {
  const ev = (outcome, previous = 'running') => ({ type: 'run-outcome', slug: 'a', outcome, status: 'x', previous });
  // first tick: a baseline, old tickets are not sent
  let r = runTicketEvents([], { a: ['x/y#1'] }, null);
  assert.deepEqual(r, { events: [], seen: { a: ['x/y#1'] } });
  // a ticket opened while the run still runs waits for the event that leaves running
  r = runTicketEvents([ev('running', 'running')], { a: ['x/y#1', 'x/y#2'] }, r.seen);
  assert.equal(r.events[0].tickets, undefined);
  assert.deepEqual(r.seen, { a: ['x/y#1'] });
  r = runTicketEvents([ev('needs-you')], { a: ['x/y#1', 'x/y#2'] }, r.seen);
  assert.deepEqual(r.events[0].tickets, ['x/y#2']);
  // the same state again (a status change, a resume) does not send the ticket again
  r = runTicketEvents([ev('needs-you', 'needs-you')], { a: ['x/y#1', 'x/y#2'] }, r.seen);
  assert.equal(r.events[0].tickets, undefined);
  r = runTicketEvents([ev('failed', 'needs-you')], { a: ['x/y#1', 'x/y#2', 'x/y#3'] }, r.seen);
  assert.deepEqual(r.events[0].tickets, ['x/y#3'], 'a later finish opens one more');
  // a run with no tickets, other events, and a slug with no run any more
  r = runTicketEvents([ev('needs-you'), { type: 'pr-opened', number: 7 }], { a: [] }, { a: [], gone: ['x/y#9'] });
  assert.deepEqual(r.events, [ev('needs-you'), { type: 'pr-opened', number: 7 }]);
  assert.deepEqual(r.seen, { a: [] });
});

test('outcomeEvents: first tick, a change, and no change', () => {
  assert.deepEqual(outcomeEvents(null, { a: { outcome: 'running', status: 'RUNNING' } }), []);
  assert.deepEqual(outcomeEvents({ a: { outcome: 'running', status: 'RUNNING' } }, { a: { outcome: 'needs-you', status: 'PR OPEN — x' } }),
    [{ type: 'run-outcome', slug: 'a', outcome: 'needs-you', status: 'PR OPEN — x', previous: 'running' }]);
  assert.deepEqual(outcomeEvents({ a: { outcome: 'running', status: 'RUNNING' } }, { a: { outcome: 'running', status: 'RUNNING' } }), []);
  assert.deepEqual(outcomeEvents({ a: { outcome: 'running', status: 'RUNNING' } }, { a: { outcome: 'running', status: 'TESTED' } }).length, 1, 'a status change');
  assert.deepEqual(outcomeEvents({}, { b: { outcome: 'running', status: 'RUNNING' } })[0].previous, null, 'a new slug');
});

test('outcomeEvents: a limit note of the run goes into the event; no note gives no limit key', () => {
  const prev = { a: { outcome: 'running', status: 'RUNNING' } };
  assert.deepEqual(outcomeEvents(prev, { a: { outcome: 'failed', status: 'FAILED: implement', limit: 'stopped by the Claude weekly limit' } }),
    [{ type: 'run-outcome', slug: 'a', outcome: 'failed', status: 'FAILED: implement', previous: 'running', limit: 'stopped by the Claude weekly limit' }]);
  assert.equal('limit' in outcomeEvents(prev, { a: { outcome: 'failed', status: 'FAILED: implement', limit: null } })[0], false);
});

test('outcomeEvents: the blocked object of the run goes into the event; none gives no blocked key', () => {
  const prev = { a: { outcome: 'running', status: 'RUNNING' } };
  const blocked = { kind: 'lost', pid: 22, reason: 'the run process (pid 22) is gone; the report said RUNNING', next: 'Resume the run.' };
  const status = 'BLOCKED: lost session — the run process (pid 22) is gone; Resume';
  assert.deepEqual(outcomeEvents(prev, { a: { outcome: 'failed', status, blocked } }),
    [{ type: 'run-outcome', slug: 'a', outcome: 'failed', status, previous: 'running', blocked }]);
  assert.equal('blocked' in outcomeEvents(prev, { a: { outcome: 'failed', status: 'FAILED: test' } })[0], false);
  // previousBlocked names the kind of the saved block; a saved entry with no block gives no previousBlocked key
  assert.equal(outcomeEvents({ a: { outcome: 'failed', status, blocked } }, { a: { outcome: 'failed', status: 'FAILED: test' } })[0].previousBlocked, 'lost');
  assert.equal('previousBlocked' in outcomeEvents({ a: { outcome: 'failed', status: 'FAILED: test' } }, { a: { outcome: 'failed', status, blocked } })[0], false);
});

// ---------- runLimit: the usage limit notes of a run ----------
const CODEX_LINE = (phase) => `- 2026-12-12 21:40 — ${phase} engine: codex → claude (quota or rate limit)`;
const reportOf = (...lines) => ['# Run', '', '## Status: RUNNING', '', '## Timeline', '', ...lines, '', '## Implementation', '- x'].join('\n');
const INIT = '{"type":"system","subtype":"init","session_id":"s-1"}';
const INIT2 = '{"type":"system","subtype":"init","session_id":"s-2"}';
const rl = (status, rateLimitType = 'seven_day') => JSON.stringify({ type: 'rate_limit_event', rate_limit_info: { status, rateLimitType } });
const res = (isError, text = 'done') => JSON.stringify({ type: 'result', is_error: isError, result: text });
const logOf = (...lines) => lines.join('\n') + '\n';

test('runLimit: the Codex fallback lines of the Timeline give one note per phase, with any outcome', () => {
  assert.equal(runLimit({ report: reportOf(CODEX_LINE('implement')), logTail: '', outcome: 'done' }), 'Codex limit: implement moved to Claude');
  assert.equal(runLimit({ report: reportOf(CODEX_LINE('implement'), CODEX_LINE('implement'), CODEX_LINE('code-review')), outcome: 'needs-you' }),
    'Codex limit: implement moved to Claude; Codex limit: code-review moved to Claude');
  assert.equal(runLimit({ report: reportOf('- 2026-12-12 21:40 — implement engine: codex → claude (codex exit 1)'), outcome: 'failed' }), null);
  assert.equal(runLimit({ report: reportOf(CODEX_LINE('implement'), '- 2026-12-12 22:00 — resume requested'), outcome: 'done' }), null,
    'a line before the last resume is of an earlier launch');
  assert.equal(runLimit({ report: '# Run\n' + CODEX_LINE('implement'), outcome: 'done' }), null, 'only the Timeline section');
  assert.equal(runLimit({}), null);
});

test('runLimit: a failed last session with a rejected limit event names the Claude window', () => {
  const report = reportOf('- 21:00 — Implement starts');
  assert.equal(runLimit({ report, logTail: logOf(INIT, rl('rejected'), res(true, 'x')), outcome: 'failed' }), 'stopped by the Claude weekly limit');
  assert.equal(runLimit({ report, logTail: logOf(INIT, rl('rejected', 'five_hour'), res(true, 'x')), outcome: 'failed' }), 'stopped by the Claude 5-hour limit');
  assert.equal(runLimit({ report, logTail: logOf(INIT, rl('rejected', 'seven_day_opus'), res(true, 'x')), outcome: 'failed' }), 'stopped by a Claude limit');
  assert.equal(runLimit({ report, logTail: logOf(INIT, rl('allowed'), rl('allowed_warning'), res(true, 'boom')), outcome: 'failed' }), null);
  assert.equal(runLimit({ report, logTail: logOf(INIT, res(true, 'Claude AI usage limit reached|1765000000')), outcome: 'failed' }), 'stopped by a Claude limit');
  assert.equal(runLimit({ report, logTail: logOf(INIT, rl('rejected'), res(true, 'x')), outcome: 'needs-you' }), null, 'only a failed run');
  assert.equal(runLimit({ report, logTail: logOf('not json', INIT, 'still not json', rl('rejected'), res(true, 'x')), outcome: 'failed' }),
    'stopped by the Claude weekly limit', 'lines that are not JSON are skipped');
});

test('runLimit: a Codex note and a Claude stop are joined', () => {
  assert.equal(runLimit({ report: reportOf(CODEX_LINE('implement')), logTail: logOf(INIT, rl('rejected'), res(true, 'x')), outcome: 'failed' }),
    'Codex limit: implement moved to Claude; stopped by the Claude weekly limit');
});

test('runLimit: only the last Claude session counts, and only when it ended in an error', () => {
  const report = reportOf('- 21:00 — Implement starts');
  assert.equal(runLimit({ report, logTail: logOf(INIT, rl('rejected'), res(true, 'x'), INIT2, res(true, 'tests failed')), outcome: 'failed' }), null,
    'a rejected event of an earlier session');
  assert.equal(runLimit({ report, logTail: logOf(INIT, res(false, 'turn 1'), INIT2, rl('rejected'), res(true, 'x'), INIT2, res(true, 'x')), outcome: 'failed' }),
    'stopped by the Claude weekly limit', 'an earlier turn of the last session counts');
  assert.equal(runLimit({ report, logTail: logOf(INIT, rl('rejected'), res(false, 'ok')), outcome: 'failed' }), null, 'the session ended well');
  assert.equal(runLimit({ report, logTail: logOf(INIT, rl('rejected')), outcome: 'failed' }), 'stopped by the Claude weekly limit', 'the session died');
  assert.equal(runLimit({ report, logTail: logOf(INIT, rl('rejected'), rl('allowed'), res(true, 'tests failed')), outcome: 'failed' }), null,
    'a later allowed event');
  assert.equal(runLimit({ report, logTail: logOf(rl('rejected'), res(true, 'x')), outcome: 'failed' }), 'stopped by the Claude weekly limit',
    'no init line: the whole tail');
});

test('runLimit: the /compact session of the launcher after the last session does not count', () => {
  const report = reportOf('- 21:00 — Implement starts');
  const MARK = '-> compacting session s-1 (210000 tokens)';
  assert.equal(runLimit({ report, logTail: logOf(INIT, rl('rejected'), res(true, 'x'), MARK, INIT, res(false, 'compacted')), outcome: 'failed' }),
    'stopped by the Claude weekly limit', 'a compact that ended well hides no limit stop');
  assert.equal(runLimit({ report, logTail: logOf(INIT, res(true, 'tests failed'), MARK, INIT, rl('rejected'), res(true, 'x')), outcome: 'failed' }), null,
    'a compact that hit the limit is no limit stop of the run');
  assert.equal(runLimit({ report, logTail: logOf(INIT, rl('rejected'), res(true, 'x'), MARK, 'compact error'), outcome: 'failed' }),
    'stopped by the Claude weekly limit', 'a compact with no init line');
  assert.equal(runLimit({ report, logTail: logOf(INIT, res(true, 'tests failed'), MARK, INIT, res(false, 'turn'), INIT, rl('rejected'), res(true, 'x')), outcome: 'failed' }),
    null, 'a compact with several init lines');
  assert.equal(runLimit({ report, logTail: logOf(INIT, res(true, 'x'), MARK, 'compact error', INIT2, rl('rejected'), res(true, 'x')), outcome: 'failed' }),
    'stopped by the Claude weekly limit', 'a compact with no init line, then a session of a later launch');
  assert.equal(runLimit({ report, logTail: logOf(INIT, res(true, 'x'), MARK, INIT, res(false, 'compacted'), INIT2, rl('rejected'), res(true, 'x')), outcome: 'failed' }),
    'stopped by the Claude weekly limit', 'a session of a later launch after an old compact counts');
});

// ---------- runLimitStop: the window, reset time and session of a Claude limit stop ----------
const rlAt = (status, rateLimitType, resetsAt) => JSON.stringify({ type: 'rate_limit_event', rate_limit_info: { status, rateLimitType, resetsAt } });

test('runLimitStop: a rejected event of the last session gives the window, the reset time in ms and the session id', () => {
  assert.deepEqual(runLimitStop({ logTail: logOf(INIT, rlAt('rejected', 'five_hour', 1797392400), res(true, 'x')), outcome: 'failed' }),
    { window: 'five_hour', resetsAt: 1797392400000, sessionId: 's-1' });
  assert.deepEqual(runLimitStop({ logTail: logOf(INIT2, rlAt('rejected', 'seven_day', 1797392400), res(true, 'x')), outcome: 'failed' }),
    { window: 'seven_day', resetsAt: 1797392400000, sessionId: 's-2' });
  assert.deepEqual(runLimitStop({ logTail: logOf(INIT, rlAt('rejected', 'seven_day_opus', 1797392400)), outcome: 'failed' }),
    { window: 'seven_day_opus', resetsAt: 1797392400000, sessionId: 's-1' }, 'another limit type keeps its name; a dead session counts');
});

test('runLimitStop: an error text that names a limit gives no window and no reset time', () => {
  assert.deepEqual(runLimitStop({ logTail: logOf(INIT, res(true, 'Claude AI usage limit reached|1765000000')), outcome: 'failed' }),
    { window: null, resetsAt: null, sessionId: 's-1' });
  assert.deepEqual(runLimitStop({ logTail: logOf(res(true, 'usage limit reached')), outcome: 'failed' }),
    { window: null, resetsAt: null, sessionId: null }, 'no init line: no session id');
});

test('runLimitStop: no stop for another outcome, a good end, an earlier session or a later allowed event', () => {
  const stop = logOf(INIT, rlAt('rejected', 'five_hour', 1797392400), res(true, 'x'));
  assert.equal(runLimitStop({ logTail: stop, outcome: 'needs-you' }), null);
  assert.equal(runLimitStop({ logTail: logOf(INIT, rlAt('rejected', 'five_hour', 1797392400), res(false, 'ok')), outcome: 'failed' }), null);
  assert.equal(runLimitStop({ logTail: logOf(INIT, rlAt('rejected', 'five_hour', 1797392400), res(true, 'x'), INIT2, res(true, 'tests failed')), outcome: 'failed' }), null,
    'a rejected event of an earlier session');
  assert.equal(runLimitStop({ logTail: logOf(INIT, rl('rejected'), rl('allowed'), res(true, 'tests failed')), outcome: 'failed' }), null,
    'a later allowed event and an error that names no limit');
  assert.deepEqual(runLimitStop({ logTail: logOf(INIT, rl('rejected'), rl('allowed'), res(true, 'rate limit reached')), outcome: 'failed' }),
    { window: null, resetsAt: null, sessionId: 's-1' }, 'a later allowed event and an error that names a limit');
  assert.equal(runLimitStop({}), null);
});

test('runLimitStop: a reset time that is not a positive number gives null', () => {
  assert.equal(runLimitStop({ logTail: logOf(INIT, rlAt('rejected', 'five_hour', 'x'), res(true, 'x')), outcome: 'failed' }).resetsAt, null);
  assert.equal(runLimitStop({ logTail: logOf(INIT, rlAt('rejected', 'five_hour', 0), res(true, 'x')), outcome: 'failed' }).resetsAt, null);
  assert.equal(runLimitStop({ logTail: logOf(INIT, rl('rejected'), res(true, 'x')), outcome: 'failed' }).resetsAt, null, 'no reset time');
});

test('runLimitStop: the /compact session of the launcher gives the same answer as runLimit()', () => {
  const report = reportOf('- 21:00 — Implement starts');
  const MARK = '-> compacting session s-1 (210000 tokens)';
  const kept = logOf(INIT, rlAt('rejected', 'five_hour', 1797392400), res(true, 'x'), MARK, INIT, res(false, 'compacted'));
  assert.equal(runLimit({ report, logTail: kept, outcome: 'failed' }), 'stopped by the Claude 5-hour limit');
  assert.deepEqual(runLimitStop({ logTail: kept, outcome: 'failed' }), { window: 'five_hour', resetsAt: 1797392400000, sessionId: 's-1' });
  const hidden = logOf(INIT, res(true, 'tests failed'), MARK, INIT, rlAt('rejected', 'five_hour', 1797392400), res(true, 'x'));
  assert.equal(runLimit({ report, logTail: hidden, outcome: 'failed' }), null);
  assert.equal(runLimitStop({ logTail: hidden, outcome: 'failed' }), null);
});

test('runLimit and runLimitStop: a Codex step that started after the limit-stopped Claude session ends that stop', () => {
  const report = reportOf('- 21:00 — Implement starts');
  const CODEX = '2026-12-23 10:00:00 codex test: started (output: x)';
  const MARK = '-> compacting session s-1 (210000 tokens)';
  const stopped = [INIT, rlAt('rejected', 'five_hour', 1797392400), res(true, 'x')];
  const both = (...lines) => {
    const logTail = logOf(...lines);
    return [runLimit({ report, logTail, outcome: 'failed' }), runLimitStop({ logTail, outcome: 'failed' })];
  };
  const stopOf = (sessionId) => ['stopped by the Claude 5-hour limit', { window: 'five_hour', resetsAt: 1797392400000, sessionId }];
  assert.deepEqual(both(...stopped), stopOf('s-1'), 'with no Codex line the stop counts');
  assert.deepEqual(both(...stopped, CODEX), [null, null]);
  assert.deepEqual(both(...stopped, CODEX.replace('test', 'implement')), [null, null], 'an implement step');
  assert.deepEqual(both(...stopped, CODEX, INIT2, rlAt('rejected', 'five_hour', 1797392400), res(true, 'x')), stopOf('s-2'),
    'a new Claude session after the Codex step');
  assert.deepEqual(both(...stopped, MARK, INIT, res(false, 'compacted'), CODEX), [null, null], 'after a compaction with an init line');
  assert.deepEqual(both(...stopped, MARK, 'compact error', CODEX), [null, null], 'after a compaction with only an error text');
  assert.deepEqual(both(CODEX, ...stopped, MARK, 'compact error'), stopOf('s-1'), 'an old Codex line');
  assert.deepEqual(both(...stopped, JSON.stringify({ type: 'assistant', text: CODEX })), stopOf('s-1'), 'the text inside a JSON line');
});

test('runningCount: counts live, starting and fresh running reports only', () => {
  const now = 1_000_000_000, stale = 30 * 60 * 1000;
  const run = (outcome, status) => ({ outcome, status });
  const plans = [
    { live: true, run: run('running', 'RUNNING'), reportAt: now - 2 * stale },   // live, old report
    { live: false, launch: { state: 'starting' }, run: null },
    { live: false, run: run('running', 'RUNNING'), reportAt: now - 1000 },
    { live: false, run: run('needs-you', 'PR OPEN — x'), reportAt: now },
    { live: false, run: run('failed', 'FAILED: test'), reportAt: now },
    { live: false, run: run('running', 'CLEANED — worktree removed'), reportAt: now },
    { live: false, run: run('running', 'unknown'), reportAt: now },
    { live: false, run: run('running', 'RUNNING'), reportAt: now - 2 * stale },
    { live: false, launch: { state: 'failed' }, run: null },
  ];
  assert.equal(runningCount(plans, now, stale), 3);
  assert.equal(runningCount([], now, stale), 0);
});

test('canAutoLaunch: true only when all conditions hold', () => {
  const plan = { slug: 's', run: null, live: false, launch: null, worktree: false, chatting: false, chatWaits: 0, status: null };
  const met = [{ met: true }, { met: true }];
  assert.equal(canAutoLaunch(plan, met, {}, 0, 4), true);
  assert.equal(canAutoLaunch({ ...plan, status: 'next' }, met, {}, 3, 4), true);
  const no = {
    'one not met': [plan, [{ met: true }, { met: false }], {}, 0],
    'empty waits': [plan, [], {}, 0],
    'no waits': [plan, null, {}, 0],
    'already launched': [plan, met, { s: { state: 'started' } }, 0],
    'a run report': [{ ...plan, run: { outcome: 'running' } }, met, {}, 0],
    live: [{ ...plan, live: true }, met, {}, 0],
    launching: [{ ...plan, launch: { state: 'starting' } }, met, {}, 0],
    'a worktree': [{ ...plan, worktree: true }, met, {}, 0],
    chatting: [{ ...plan, chatting: true }, met, {}, 0],
    'a permission question': [{ ...plan, chatWaits: 1 }, met, {}, 0],
    parked: [{ ...plan, status: 'parked' }, met, {}, 0],
    proposed: [{ ...plan, status: 'proposed' }, met, {}, 0],
    held: [{ ...plan, hold: '2026-12-07T12:00:00Z' }, met, {}, 0],
    'at the limit': [plan, met, {}, 4],
  };
  for (const [why, [p, w, l, r]] of Object.entries(no)) assert.equal(canAutoLaunch(p, w, l, r, 4), false, why);
});

test('sameConditions: the same texts in the same order only', () => {
  assert.equal(sameConditions(['a', 'b'], ['a', 'b']), true);
  assert.equal(sameConditions([{ text: 'a', met: true }, 'b'], ['a', { text: 'b' }]), true);
  assert.equal(sameConditions([], []), true);
  assert.equal(sameConditions(['a', 'b'], ['b', 'a']), false, 'another order');
  assert.equal(sameConditions(['a'], ['a', 'b']), false, 'another count');
  assert.equal(sameConditions(['a', 'b'], ['a', 'c']), false, 'one other text');
  assert.equal(sameConditions(null, ['a']), false, 'not an array');
  assert.equal(sameConditions(['a'], { text: 'a' }), false, 'not an array');
});

const OLD_H = '0000000000000000', NEW_H = 'c17f8d6bae708870', NEWER_H = 'aaaaaaaaaaaaaaaa';
const upRun = (extra = {}) => ({ state: 'pr', hash: OLD_H, branch: 'auto/bootstrap-upgrade-' + OLD_H,
  pr: { number: 41, url: 'https://github.com/o/r/pull/41' }, prState: 'OPEN', ...extra });
const outdated = (hash = NEW_H) => ({ state: 'outdated', differ: 2, saved: true, hash });

test('upgradeStale: an open PR of older templates gives one event and the key', () => {
  assert.deepEqual(upgradeStale(null, upRun(), outdated()), { key: '41:' + NEW_H, event: {
    number: 41, url: 'https://github.com/o/r/pull/41', branch: 'auto/bootstrap-upgrade-' + OLD_H, prHash: OLD_H, hash: NEW_H } });
  assert.deepEqual(upgradeStale('41:' + NEW_H, upRun(), outdated()), { key: '41:' + NEW_H, event: null }, 'no repeat');
  const second = upgradeStale('41:' + NEW_H, upRun(), outdated(NEWER_H));
  assert.equal(second.key, '41:' + NEWER_H);
  assert.equal(second.event?.hash, NEWER_H, 'a second new templates hash gives a new event');
});

test('upgradeStale: A → B → A gives an event again (only the last key is kept)', () => {
  let key = null;
  const step = (h) => { const r = upgradeStale(key, upRun(), outdated(h)); key = r.key; return r.event; };
  assert.ok(step(NEW_H));
  assert.ok(step(NEWER_H));
  assert.ok(step(NEW_H));
  assert.equal(step(NEW_H), null);
});

test('upgradeStale: a fact that is not known keeps the saved key and gives no event', () => {
  // the saved key is of another hash than the one the stale rule would give, so a wrong "stale" shows as a new key
  const saved = '41:' + NEWER_H;
  const keep = {
    'no status': [upRun(), null],
    'status error': [upRun(), { state: 'error', error: 'x' }],
    'status missing': [upRun(), { state: 'missing' }],
    'outdated with no hash': [upRun(), { state: 'outdated', differ: 1, saved: true }],
    'no run': [null, outdated()],
    'unknown PR state': [upRun({ prState: undefined }), outdated()],
    'run with no hash': [upRun({ hash: undefined }), outdated()],
    'run with a bad hash': [upRun({ hash: 'xyz' }), outdated()],
    'PR with no number': [upRun({ pr: { url: 'https://github.com/o/r/pull/41' } }), outdated()],
  };
  for (const [why, [run, bs]] of Object.entries(keep))
    assert.deepEqual(upgradeStale(saved, run, bs), { key: saved, event: null }, why);
  assert.deepEqual(upgradeStale(undefined, null, null), { key: null, event: null }, 'no saved key gives null');
});

test('upgradeStale: a confirmed non-stale state clears the key', () => {
  const saved = '41:' + NEW_H;
  const clear = {
    'same hash': [upRun({ hash: NEW_H }), outdated()],
    merged: [upRun({ prState: 'MERGED' }), outdated()],
    closed: [upRun({ prState: 'CLOSED' }), outdated()],
    failed: [{ state: 'failed', hash: NEWER_H, error: 'x' }, outdated()],
    running: [{ state: 'running', hash: NEW_H, pid: 1 }, outdated()],
    'status ok': [upRun(), { state: 'ok', differ: 0, saved: true, hash: NEW_H }],
  };
  for (const [why, [run, bs]] of Object.entries(clear))
    assert.deepEqual(upgradeStale(saved, run, bs), { key: null, event: null }, why);
});

// the page's autoChips() from main.js, with its helpers: the sidebar rows and the board cards use it
const autoChips = (() => {
  const src = readFileSync(new URL('../page/js/main.js', import.meta.url), 'utf8');
  const rows = readFileSync(new URL('../page/js/ship/plan-rows.js', import.meta.url), 'utf8').replaceAll('export ', '').replaceAll('ctx.', '');
  const pick = (re) => { const m = (src + '\n' + rows).match(re); assert.ok(m, 'page has ' + re); return m[0]; };
  const body = [
    'const esc = ' + textM.esc + ';', pick(/^const outOf = .*$/m), pick(/^const OUT_CLASS = .*$/m),
    pick(/^const starting = .*$/m), pick(/^const notStarted = .*$/m), pick(/^const escA = .*$/m),
    pick(/^const inLine = .*$/m), pick(/^const lineWhy = .*$/m),
    pick(/^const goWaits = .*$/m), pick(/^const goWhy = .*$/m),
    pick(/^const runChip = \(p\) => \{[\s\S]*?\n\};$/m),
    pick(/^const autoChips = \(p\) => \{[\s\S]*?\n\};$/m),
  ].join('\n');
  // icon(): a stub that shows the icon name, so a check reads the chip as <i wait>waits
  return new Function('chatChip', 'prChip', 'slotReason', 'fastLaneChip', 'icon', body + '\nreturn autoChips;')(() => '', () => '', slotReason, fastLaneChip, (n) => '<i ' + n + '>');
})();
const chipPlan = (extra = {}) => ({ waits: [{ text: 'api PR #7 merged', met: false, error: null }], run: null, live: false, launch: null, ...extra });

test('the page: a waiting plan shows the waits chip (hourglass icon) with each condition and its error in the title', () => {
  const html = autoChips(chipPlan({ waits: [{ text: 'api PR #7 merged', met: true, error: null }, { text: 'nope PR #1 merged', met: false, error: 'unknown <project>' }] }));
  assert.match(html, /<i wait>waits/);
  assert.match(html, /title="Starts by itself when: api PR #7 merged ✓; nope PR #1 merged ✗ \(unknown &lt;project&gt;\)"/);
});

test('the page: no waits chip without waits, when all are met, or once the plan started', () => {
  for (const [why, p] of Object.entries({
    'no Waits for line': chipPlan({ waits: null }),
    'all met': chipPlan({ waits: [{ text: 'api PR #7 merged', met: true, error: null }] }),
    'a run': chipPlan({ run: { outcome: 'running', status: 'RUNNING' } }),
    live: chipPlan({ live: true }),
    starting: chipPlan({ launch: { state: 'starting' } }),
    'in the launch line': chipPlan({ launch: { state: 'queued', position: 2, reason: 'runs 6/6' } }),
  })) assert.doesNotMatch(autoChips(p), /<i wait>waits/, why);
});

test('the page: a fast plan of a project with a --fast launcher shows the fast chip (bolt icon) in its row', () => {
  const fast = { hasPipeline: true, fastLaunch: true, planLane: { value: 'fast', why: null, text: 'fast' } };
  assert.match(autoChips(chipPlan({ waits: null, ...fast })), /<\/svg>fast<\/span>/);
  assert.doesNotMatch(autoChips(chipPlan({ waits: null, ...fast, hasPipeline: false })), />fast<\/span>/, 'a generic launcher: no chip');
  assert.doesNotMatch(autoChips(chipPlan({ waits: null })), />fast<\/span>/, 'no lane line: no chip');
});

// the drawer's laneRowHtml() and laneCardHtml() from main.js, with the real esc and escA and stub helpers
const drawer = (() => {
  const src = readFileSync(new URL('../page/js/drawers/lanes.js', import.meta.url), 'utf8') + '\n' + readFileSync(new URL('../page/js/main.js', import.meta.url), 'utf8');
  const rows = readFileSync(new URL('../page/js/ship/plan-rows.js', import.meta.url), 'utf8').replaceAll('export ', '').replaceAll('ctx.', '');
  const pick = (re) => { const m = (src + '\n' + rows).match(re); assert.ok(m, 'page has ' + re); return m[0]; };
  const body = [
    'const esc = ' + textM.esc + ';', pick(/^const escA = .*$/m),
    pick(/^function laneRowHtml\([\s\S]*?\n\}$/m), pick(/^function laneCardHtml\([\s\S]*?\n\}$/m),
  ].join('\n');
  return new Function('find', 'inline', 'noLinks', 'projLook', body + '\nreturn { laneRowHtml, laneCardHtml };')(
    () => ({ key: 'acme-web/x', title: '', summary: '' }), (s) => s, (s) => s, () => ({ style: '' }));
})();

test('the drawer: a batch plan that shares files with a waiting plan shows one !! chip per entry', () => {
  const b = { slug: 'bea-plan', validation: {}, areas: [],
    sharesWithWaiting: [{ slug: 'ana-plan', conditions: ['acme-api PR #12 merged'], files: ['src/a"b.ts'] }] };
  const html = drawer.laneRowHtml('acme-web', b, { on: [] });
  assert.match(html, /!! shares 1 file\(s\) with waiting ana-plan/);
  assert.match(html, /title="src\/a&quot;b\.ts; starts by itself when: acme-api PR #12 merged"/);
  assert.doesNotMatch(drawer.laneRowHtml('acme-web', { ...b, sharesWithWaiting: [] }, { on: [] }), /!!/);
  assert.doesNotMatch(drawer.laneRowHtml('acme-web', { slug: 'bea-plan', validation: {}, areas: [] }, { on: [] }), /!!/, 'no field');
});

test('the drawer: the card counts the waiting plans and lists them with the conditions and the note, escaped', () => {
  const p = { name: 'acme-web', schedulableCount: 1, laneCount: 1, maxParallel: 1, recommendedBatch: [], lanes: [], inFlight: [],
    waitingCount: 1, waiting: [{ slug: 'ana-plan', conditions: ['<b>x</b>', 'acme-api PR #12 merged'], note: 'cannot check: "a" <i>' }] };
  const html = drawer.laneCardHtml(p, { on: [] });
  assert.match(html, /1 ready · 1 lanes · up to 1 in parallel · 1 waiting/);
  assert.match(html, /<summary>Waiting for a condition \(1\)<\/summary>/);
  assert.match(html, /data-open="acme-web\/ana-plan">ana-plan</);
  assert.match(html, /&lt;b&gt;x&lt;\/b&gt;; acme-api PR #12 merged/);
  assert.match(html, /<div class="dim">cannot check: "a" &lt;i&gt;<\/div>/);
  assert.doesNotMatch(html, /<b>x<\/b>|<i>/);
  const none = drawer.laneCardHtml({ ...p, waitingCount: 0, waiting: [] }, { on: [] });
  assert.doesNotMatch(none, /waiting|Waiting for a condition/);
});

test('the drawer: a project with only waiting plans is not idle in the all-projects view', () => {
  const src = readFileSync(new URL('../page/js/drawers/lanes.js', import.meta.url), 'utf8');
  const m = src.match(/^function renderLanes\(scope\) \{[\s\S]*?\n\}$/m);
  assert.ok(m, 'main.js has renderLanes');
  const box = { innerHTML: '' };
  const renderLanes = new Function('lanesRuns', 'laneCardHtml', 'byId', 'wireLanes', 'ago', 'esc', 'icon', m[0] + '\nreturn renderLanes;')(
    { '*': { at: 0, projects: [
      { name: 'acme-api', recommendedBatch: [], inFlight: [], lanes: [], waiting: [] },
      { name: 'acme-web', recommendedBatch: [], inFlight: [], lanes: [], waiting: [{ slug: 'ana-plan', conditions: ['acme-api PR #12 merged'] }] },
    ] } },
    (p) => '<div class="lcard">' + p.name + '</div>', () => box, () => {}, () => 'now', (x) => x, (n) => '<i ' + n + '>');
  renderLanes('*');
  assert.match(box.innerHTML, /<div class="lcard">acme-web<\/div>/, 'the project with a waiting plan gets its card');
  assert.match(box.innerHTML, /Nothing to start in acme-api\./);
  assert.doesNotMatch(box.innerHTML, /Nothing to start in [^<]*acme-web/);
});

test('the page: a plan in the launch line shows the queue icon and in line #n with the reason in the title', () => {
  const html = autoChips(chipPlan({ waits: null, launch: { state: 'queued', position: 2, reason: 'CPU load <15.2>/14' } }));
  assert.match(html, /<span class="chip warn" title="CPU load &lt;15\.2&gt;\/14"><i queue>in line #2<\/span>/);
  assert.match(autoChips(chipPlan({ waits: null, launch: { state: 'queued', position: 1, reason: null } })), /title="starts at the next check"><i queue>in line #1</);
  assert.doesNotMatch(autoChips(chipPlan({ waits: null, live: true, launch: { state: 'queued', position: 1 } })), /in line/, 'a live run wins');
});

test('the page: a plan in line uses the fresh gate text, else the fallback', () => {
  assert.match(autoChips(chipPlan({ waits: null, slotWhy: 'all run slots are in use (run slots 3/3)', launch: { state: 'queued', position: 1, reason: 'runs 3/3' } })),
    /title="last check: all run slots are in use \(run slots 3\/3\)"><i queue>in line #1</);
  assert.match(autoChips(chipPlan({ waits: null, go: { at: null, held: null } })), /title="Launched by the conductor: starts at the next watcher check"><i queue>queued</);
});

test('the page: a held plan shows the held chip; a plan that is not held does not', () => {
  const held = autoChips(chipPlan({ waits: null, hold: '2026-12-07T12:00:00Z', launch: { state: 'queued', position: 1, reason: null } }));
  assert.match(held, /<span class="chip warn" title="Held: nothing starts it until you click ▶ Release"><i pause>held<\/span>/);
  assert.match(held, /title="held by you"><i queue>in line #1</);
  assert.doesNotMatch(autoChips(chipPlan({ waits: null })), /<i pause>held/);
  assert.doesNotMatch(autoChips(chipPlan({ waits: null, hold: null })), /<i pause>held/);
});

test('capLines: keeps the last max lines', () => {
  assert.equal(capLines('a\nb\nc\n', 2), 'b\nc\n');
  assert.equal(capLines('a\nb\nc', 2), 'b\nc');
  assert.equal(capLines('a\nb\n', 5), 'a\nb\n');
  assert.equal(capLines('', 5), '');
});

test('statMemo: computes again only when a watched file changes; never caches a racy, missing or null answer', async () => {
  let now = 100000;
  const files = { a: { ino: 1, size: 10, mtimeMs: 1000, ctimeMs: 1000 }, b: null };
  const memo = statMemo({ stat: (f) => files[f] || null, now: () => now });
  let calls = 0;
  const get = (key = 'k', watch = ['a', 'b'], value = 'v') => memo(key, watch, async () => { calls += 1; return typeof value === 'function' ? value() : value; });
  assert.equal(await get(), 'v');
  assert.equal(await get(), 'v');
  assert.equal(calls, 1, 'the same stats: one computation');
  files.a = { ...files.a, mtimeMs: 2000, ctimeMs: 2000 };
  await get();
  assert.equal(calls, 2, 'a new modify time');
  files.a = { ...files.a, size: 11 };
  await get(); files.a = { ...files.a, ino: 2 }; await get();
  assert.equal(calls, 4, 'a new size, then a new inode (a rename over the file)');
  files.b = { ino: 3, size: 1, mtimeMs: 500, ctimeMs: 500 };
  await get();
  assert.equal(calls, 5, 'a second file that appears (a ref that was packed becomes loose)');
  await get('other');
  assert.equal(calls, 6, 'each key has its own value');
  // racy: a file changed less than RACY_MS ago is computed each time
  files.a = { ...files.a, mtimeMs: now - RACY_MS + 1, ctimeMs: now - RACY_MS + 1 };
  await get(); await get();
  assert.equal(calls, 8);
  now += RACY_MS;
  await get(); await get();
  assert.equal(calls, 9, 'once the change is old enough, it is cached');
  // nothing to watch, or a null answer: never cached
  await get('none', ['x', 'y']); await get('none', ['x', 'y']);
  assert.equal(calls, 11);
  await get('null', ['a'], null); await get('null', ['a'], null);
  assert.equal(calls, 13);
  // a change during the computation shows at the next call (the stats are read before compute)
  let n = 0;
  await get('during', ['a'], () => { n += 1; files.a = { ...files.a, size: 99 }; return 'old'; });
  assert.equal(await get('during', ['a'], () => { n += 1; return 'new'; }), 'new');
  assert.equal(n, 2);
});

test('statMemo: at max entries the cache starts again empty', async () => {
  const memo = statMemo({ stat: () => ({ ino: 1, size: 1, mtimeMs: 0, ctimeMs: 0 }), now: () => 1e9 }, { max: 2 });
  let calls = 0;
  const get = (k) => memo(k, ['f'], async () => { calls += 1; return k; });
  await get('a'); await get('b'); await get('a');
  assert.equal(calls, 2);
  await get('c'); await get('a');
  assert.equal(calls, 4, 'c cleared the cache, so a is computed again');
});

// ---------- turnLimitStop: a chat turn that a Claude usage limit stopped ----------

test('turnLimitStop: a rejected event, the limit text, and turns that did not stop on a limit', () => {
  const err = (result) => ({ type: 'result', subtype: 'success', is_error: true, result });
  const rejected = { status: 'rejected', resetsAt: 1797615600, rateLimitType: 'five_hour' };
  assert.deepEqual(turnLimitStop(rejected, err("You've hit your 5-hour limit")), { window: 'five_hour', resetsAt: 1797615600000 });
  assert.deepEqual(turnLimitStop({ status: 'rejected', resetsAt: 'x' }, err('x')), { window: null, resetsAt: null });
  // no event: Claude Code's limit text alone
  assert.deepEqual(turnLimitStop(null, err("You've hit your 5-hour limit · resets 6:40pm (Europe/Ljubljana)")), { window: null, resetsAt: null });
  assert.deepEqual(turnLimitStop(null, err('You have hit your weekly limit')), { window: null, resetsAt: null });
  // a turn that ended well, another error, or no result
  assert.equal(turnLimitStop(rejected, { type: 'result', subtype: 'success', is_error: false, result: 'ok' }), null);
  assert.equal(turnLimitStop(null, { type: 'result', subtype: 'error_during_execution', is_error: true, result: 'boom' }), null);
  assert.equal(turnLimitStop(rejected, null), null);
});

test('runLimit: the "hit your limit" text of a failed run is a limit stop', () => {
  const tail = [JSON.stringify({ type: 'system', subtype: 'init', session_id: 's1' }),
    JSON.stringify({ type: 'result', subtype: 'success', is_error: true, result: "You've hit your 5-hour limit" })].join('\n');
  assert.equal(runLimit({ logTail: tail, outcome: 'failed' }), 'stopped by a Claude limit');
});
