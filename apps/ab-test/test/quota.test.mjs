import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { quotaCheck, QUOTA_MARGIN } from '../quota.mjs';
import { usageServer } from './ab-helpers.mjs';

const now = Date.now();
const win = (name, pct, extra = {}) => ({ name, pct, resetsAt: now + 3600000, at: now, ...extra });
const body = (claude, { codex = [], quotaPct = 90 } = {}) => ({ claude: { windows: claude }, codex: { windows: codex }, ...(quotaPct === undefined ? {} : { quotaPct }) });

const check = async (t, b) => {
  const s = await usageServer(t, b);
  return quotaCheck({ port: s.port, now });
};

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
  const r = await quotaCheck({ port, now });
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
