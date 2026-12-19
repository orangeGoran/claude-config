import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { quotaCheck, QUOTA_MARGIN, QUOTA_TRIES, QUOTA_WAITS_MS } from '../quota.mjs';
import { usageServer } from './ab-helpers.mjs';

const now = Date.now();
const win = (name, pct, extra = {}) => ({ name, pct, resetsAt: now + 3600000, at: now, ...extra });
const body = (claude, { codex = [], quotaPct = 90 } = {}) => ({ claude: { windows: claude }, codex: { windows: codex }, ...(quotaPct === undefined ? {} : { quotaPct }) });
const noWait = async () => {};

const check = async (t, b) => {
  const s = await usageServer(t, b);
  return quotaCheck({ port: s.port, now, sleep: noWait });
};

/** A fetchImpl that runs `steps[i]` on call i (the last step for later calls); a step throws or gives an answer. Counts the calls. */
const fakeFetch = (steps) => {
  const f = async () => {
    const step = steps[Math.min(f.calls, steps.length - 1)];
    f.calls += 1;
    return step();
  };
  f.calls = 0;
  return f;
};
const answer = (b, status = 200) => () => ({ status, text: async () => JSON.stringify(b) });
const fail = (code) => () => { const e = new Error('fetch failed'); e.cause = { code }; throw e; };
/** A sleep fake that records its waits. */
const recSleep = () => { const s = async (ms) => { s.waits.push(ms); }; s.waits = []; return s; };

test('QUOTA_MARGIN is 10 points', () => assert.equal(QUOTA_MARGIN, 10));

test('a Claude weekly window at 85 % with quotaPct 90 holds (limit 80)', async (t) => {
  const r = await check(t, body([win('seven_day', 85)]));
  assert.equal(r.go, false);
  assert.match(r.reason, /^weekly quota 85%/);
});

test('a Claude weekly window at 79 % goes with limit 80', async (t) => {
  assert.deepEqual(await check(t, body([win('seven_day', 79)])), { go: true, limit: 80 });
});

test('a Codex five_hour window at 81 % with a reset time holds', async (t) => {
  const r = await check(t, body([win('seven_day', 10)], { codex: [win('five_hour', 81)] }));
  assert.deepEqual(r, { go: false, reason: 'Codex five_hour 81%' });
});

test('no quotaPct gives the limit from CODEX_NEAR_PCT', async (t) => {
  assert.deepEqual(await check(t, body([win('seven_day', 20)], { quotaPct: undefined })), { go: true, limit: 80 });
});

test('no Claude window gives no fresh Claude reading', async (t) => {
  assert.deepEqual(await check(t, body([])), { go: false, reason: 'no fresh Claude reading' });
});

test('a window read 3 h ago is not fresh', async (t) => {
  const r = await check(t, body([win('seven_day', 10, { at: now - 3 * 3600000 })]));
  assert.deepEqual(r, { go: false, reason: 'no fresh Claude reading' });
});

test('a window with no pct is not fresh', async (t) => {
  const r = await check(t, body([{ name: 'seven_day', at: now }]));
  assert.deepEqual(r, { go: false, reason: 'no fresh Claude reading' });
});

test('a reset window counts as fresh at 0 %', async (t) => {
  assert.deepEqual(await check(t, body([{ name: 'seven_day', reset: true, at: now }])), { go: true, limit: 80 });
});

test('a body that is not JSON gives no quota reading', async (t) => {
  const r = await check(t, 'not json');
  assert.equal(r.go, false);
  assert.match(r.reason, /^no quota reading/);
});

test('a closed port gives no quota reading', async () => {
  const s = http.createServer();
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const port = s.address().port;
  await new Promise((r) => s.close(r));
  const r = await quotaCheck({ port, now, sleep: noWait });
  assert.equal(r.go, false);
  assert.match(r.reason, /^no quota reading/);
});

test('a 500 answer holds', async (t) => {
  const r = await check(t, { status: 500 });
  assert.equal(r.go, false);
  assert.match(r.reason, /^no quota reading: status 500/);
});

test('an empty port uses 4899', async () => {
  let url = null;
  const r = await quotaCheck({ port: '', now, fetchImpl: async (u) => { url = u; return { status: 200, text: async () => JSON.stringify(body([win('seven_day', 1)])) }; } });
  assert.equal(url, 'http://127.0.0.1:4899/api/usage');
  assert.equal(r.go, true);
});

test('QUOTA_TRIES is 4 with waits of 5, 10 and 20 s', () => {
  assert.equal(QUOTA_TRIES, 4);
  assert.deepEqual([...QUOTA_WAITS_MS], [5000, 10000, 20000]);
});

test('two ECONNRESET errors and then a fresh reading go after 3 calls, with waits of 5 and 10 s', async () => {
  const f = fakeFetch([fail('ECONNRESET'), fail('ECONNRESET'), answer(body([win('seven_day', 41)]))]);
  const sleep = recSleep();
  assert.deepEqual(await quotaCheck({ port: 4911, now, fetchImpl: f, sleep }), { go: true, limit: 80 });
  assert.equal(f.calls, 3);
  assert.deepEqual(sleep.waits, [5000, 10000]);
});

test('a fetch that always fails gives no quota reading after QUOTA_TRIES calls', async () => {
  const f = fakeFetch([fail('ECONNREFUSED')]);
  const sleep = recSleep();
  const r = await quotaCheck({ port: 4911, now, fetchImpl: f, sleep });
  assert.deepEqual(r, { go: false, reason: 'no quota reading: ECONNREFUSED' });
  assert.equal(f.calls, QUOTA_TRIES);
  assert.deepEqual(sleep.waits, [5000, 10000, 20000]);
});

test('a 500 answer and then a good answer go (a status error is read again)', async () => {
  const f = fakeFetch([answer({}, 500), answer(body([win('seven_day', 41)]))]);
  assert.deepEqual(await quotaCheck({ port: 4911, now, fetchImpl: f, sleep: noWait }), { go: true, limit: 80 });
  assert.equal(f.calls, 2);
});

test('an answer with no fresh Claude window is not read again', async () => {
  const f = fakeFetch([answer(body([]))]);
  const sleep = recSleep();
  assert.deepEqual(await quotaCheck({ port: 4911, now, fetchImpl: f, sleep }), { go: false, reason: 'no fresh Claude reading' });
  assert.equal(f.calls, 1);
  assert.deepEqual(sleep.waits, []);
});

test('a window over the limit is not read again', async () => {
  const f = fakeFetch([answer(body([win('seven_day', 85)]))]);
  const r = await quotaCheck({ port: 4911, now, fetchImpl: f, sleep: noWait });
  assert.equal(r.go, false);
  assert.match(r.reason, /^weekly quota 85%/);
  assert.equal(f.calls, 1);
});

test('a timeout is read again like a fetch error', async () => {
  const f = fakeFetch([() => { throw new DOMException('The operation was aborted due to timeout', 'TimeoutError'); }]);
  const r = await quotaCheck({ port: 4911, now, fetchImpl: f, sleep: noWait });
  assert.equal(r.go, false);
  assert.match(r.reason, /^no quota reading: /);
  assert.equal(f.calls, QUOTA_TRIES);
});

test('the freshness uses the clock at the time of the answer, not at the call start', async () => {
  const T = Date.now();
  let t = T;
  const f = fakeFetch([fail('ECONNRESET'), () => {
    t = T + 30000;
    return answer(body([win('seven_day', 10, { at: T - 2 * 3600000 + 10000 })]))();
  }]);
  const r = await quotaCheck({ port: 4911, fetchImpl: f, sleep: noWait, clock: () => t });
  assert.deepEqual(r, { go: false, reason: 'no fresh Claude reading' });
  assert.equal(f.calls, 2);
});

test('tries 1 with a failing fetch makes 1 call and no wait', async () => {
  const f = fakeFetch([fail('ECONNRESET')]);
  const sleep = recSleep();
  const r = await quotaCheck({ port: 4911, now, fetchImpl: f, sleep, tries: 1 });
  assert.deepEqual(r, { go: false, reason: 'no quota reading: ECONNRESET' });
  assert.equal(f.calls, 1);
  assert.deepEqual(sleep.waits, []);
});
