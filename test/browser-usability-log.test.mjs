// Tests for the log of a browser run (skills/browser-usability-test/scripts/log-summary.mjs):
// the collector with a fake page (step tags, filters, throttle, pending body reads), the
// summary, redaction, the count line and the saved file. Made-up URLs and keys only.
//   node --test test/browser-usability-log.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  logLine,
  makeCollector,
  markStep,
  newLog,
  redactDeep,
  redactLogText,
  saveRunLog,
  settleLog,
  summarizeLog,
} from '../skills/browser-usability-test/scripts/log-summary.mjs';

const tmp = mkdtempSync(path.join(os.tmpdir(), 'qa-log-test-'));
test.after(() => rmSync(tmp, { recursive: true, force: true }));

// ── fakes ────────────────────────────────────────────────────────────────────

/** A fake Playwright page: an EventEmitter with url(). */
function fakePage(url = 'http://app.test/orders') {
  const page = new EventEmitter();
  page.url = () => url;
  return page;
}
const consoleMsg = (type, text) => ({ type: () => type, text: () => text });
const request = (method, url, errorText) => ({
  method: () => method,
  url: () => url,
  failure: () => (errorText ? { errorText } : null),
});
/** A fake response; `text` is the promise text() gives (never resolves when not given). */
const response = (status, url, text = new Promise(() => {}), method = 'GET') => ({
  status: () => status,
  url: () => url,
  request: () => request(method, url),
  text: () => text,
});
const never = () => new Promise(() => {});
const collector = (opts = {}) => makeCollector({ isNoise: () => false, apiUrl: 'http://api.test', ...opts });

// ── collector ────────────────────────────────────────────────────────────────

test('each entry names the step it came from', () => {
  const page = fakePage();
  const log = collector()(page);
  page.emit('console', consoleMsg('error', 'boom'));
  markStep(log, 'save');
  page.emit('pageerror', new Error('crash'));
  page.emit('requestfailed', request('GET', 'http://api.test/v1/x', 'net::ERR_FAILED'));
  assert.equal(log.console[0].step, 'load');
  assert.equal(log.pageErrors[0].step, 'save');
  assert.equal(log.failed[0].step, 'save');
});

test('an HTTP entry keeps the step of the moment it came, and gets the body after the read', async () => {
  const page = fakePage();
  const log = collector()(page);
  let resolveBody;
  const body = new Promise((r) => { resolveBody = r; });
  page.emit('response', response(500, 'http://api.test/v1/x', body));
  markStep(log, 'later');
  resolveBody('server exploded');
  assert.equal(await settleLog(log), 0);
  assert.equal(log.http.length, 1);
  assert.equal(log.http[0].step, 'load');
  assert.equal(log.http[0].body, 'server exploded');
});

test('the body is cut to 300 characters and a failed read leaves an empty body', async () => {
  const page = fakePage();
  const log = collector()(page);
  page.emit('response', response(500, 'http://api.test/v1/a', Promise.resolve('x'.repeat(400))));
  page.emit('response', response(502, 'http://api.test/v1/b', Promise.reject(new Error('gone'))));
  assert.equal(await settleLog(log), 0);
  assert.equal(log.http[0].body.length, 300);
  assert.equal(log.http[1].body, '');
});

test('pending reads: the entry is there at once; settleLog waits at most ms and counts what is still open', async () => {
  const page = fakePage();
  const log = collector()(page);
  page.emit('response', response(503, 'http://api.test/v1/slow', never()));
  assert.deepEqual(log.http[0], { status: 503, method: 'GET', url: 'http://api.test/v1/slow', body: '', step: 'load' });
  const t0 = Date.now();
  assert.equal(await settleLog(log, 50), 1);
  const ms = Date.now() - t0;
  assert.ok(ms >= 40 && ms < 2000, `waited ${ms} ms`);

  const empty = collector()(fakePage());
  const t1 = Date.now();
  assert.equal(await settleLog(empty), 0);
  assert.ok(Date.now() - t1 < 500);
});

test('filters stay: a log message, an ERR_ABORTED failure and a 200 add nothing; noise goes to log.noise', async () => {
  const page = fakePage();
  const log = makeCollector({
    apiUrl: 'http://api.test',
    isNoise: (kind, e) => (kind === 'console' && /favicon/.test(e.text)) || (kind === 'http' && e.status === 401),
  })(page);
  page.emit('console', consoleMsg('log', 'hello'));
  page.emit('requestfailed', request('GET', 'http://api.test/v1/sse', 'net::ERR_ABORTED'));
  page.emit('response', response(200, 'http://api.test/v1/ok', Promise.resolve('ok')));
  assert.deepEqual([log.console, log.failed, log.http, log.noise], [[], [], [], []]);
  page.emit('console', consoleMsg('error', 'favicon.ico 404'));
  page.emit('response', response(401, 'http://api.test/v1/me', Promise.resolve('')));
  assert.equal(log.noise.length, 2);
  assert.equal(log.console.length, 0);
  assert.equal(log.http.length, 0);
  await settleLog(log);
});

test('a throttled auth 429 shows at once, before its body read ends', () => {
  const page = fakePage();
  const log = collector({ throttleRe: /\/auth\/refresh/ })(page);
  page.emit('response', response(429, 'http://api.test/auth/refresh', never(), 'POST'));
  assert.equal(log.throttled.length, 1);
  assert.equal(log.http.length, 1);
  page.emit('response', response(429, 'http://api.test/v1/search', never()));
  assert.equal(log.throttled.length, 1);
  assert.equal(log.http.length, 2);
});

test('API requests are counted per step; other hosts are not counted', () => {
  const page = fakePage();
  const log = collector()(page);
  page.emit('request', request('GET', 'http://api.test/v1/x'));
  page.emit('request', request('GET', 'http://api.test/v1/x'));
  markStep(log, 'save');
  page.emit('request', request('GET', 'http://api.test/v1/x'));
  page.emit('request', request('GET', 'http://cdn.test/a.js'));
  assert.deepEqual(log.requests, { load: { 'GET /v1/x': 2 }, save: { 'GET /v1/x': 1 } });
});

// ── summary ──────────────────────────────────────────────────────────────────

/** A made-up log with known counts. */
function sampleLog() {
  const log = newLog();
  log.console.push({ type: 'error', text: 'a' }, { type: 'error', text: 'b' }, { type: 'warning', text: 'c' });
  log.pageErrors.push({ text: 'd' });
  log.failed.push({ method: 'GET', url: 'http://api.test/v1/z', failure: 'net::ERR_FAILED' });
  log.http.push({ status: 404 }, { status: 404 }, { status: 500 });
  log.noise.push({}, {}, {}, {});
  log.requests = { load: { 'GET /v1/x': 2, 'GET /v1/y': 1 } };
  return log;
}

test('summarizeLog gives the counts and the duplicates per segment, with the same keys as before', () => {
  const s = summarizeLog(sampleLog());
  assert.deepEqual(Object.keys(s), [
    'throttled', 'consoleErrors', 'consoleWarnings', 'pageErrors', 'failedRequests', 'httpErrors', 'duplicates', 'ignoredNoise',
  ]);
  assert.equal(s.consoleErrors.length, 2);
  assert.equal(s.consoleWarnings.length, 1);
  assert.equal(s.pageErrors.length, 1);
  assert.equal(s.failedRequests.length, 1);
  assert.equal(s.httpErrors.length, 3);
  assert.equal(s.ignoredNoise, 4);
  assert.deepEqual(s.duplicates, [{ segment: 'load', key: 'GET /v1/x', n: 2 }]);
  assert.equal(summarizeLog(sampleLog(), { unreadBodies: 2 }).unreadBodies, 2);
});

test('summarizeLog prints the 429 warning, and not with warn: false', (t) => {
  const lines = [];
  t.mock.method(console, 'error', (...a) => lines.push(a.join(' ')));
  const log = newLog();
  log.throttled.push({ status: 429, url: 'http://api.test/auth/refresh' });
  summarizeLog(log);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /got 429/);
  summarizeLog(log, { warn: false });
  assert.equal(lines.length, 1);
});

// ── redaction ────────────────────────────────────────────────────────────────

test('redactLogText removes secrets', () => {
  const secrets = [
    ['Bearer abc.def.ghi', 'abc.def.ghi'],
    ['token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig here', 'eyJhbGciOiJIUzI1NiJ9'],
    ['GET /v1/x?token=abc&page=2', 'token=abc'],
    ['GET /cb?code=abc123', 'abc123'],
    ['{"password":"x"}', '"x"'],
    ['{"code":"123456"}', '123456'],
    ['{"code":123456}', '123456'],
    ['{"code":"4/0AeaYSHBxyz"}', '4/0AeaYSHBxyz'],
    ['{"code":"ab.CD12ef.gh"}', 'ab.CD12ef.gh'],
    ['{"code":"AB12CD34"}', 'AB12CD34'],
    ['{"code":"abc_123"}', 'abc_123'],
    ['{"code":"abcdefgh"}', 'abcdefgh'],
    ['{"code":"Res_Missing"}', 'Res_Missing'],
    ['{"accessToken":"abc"}', 'abc'],
    ['{"clientSecret":"abc"}', 'abc'],
    ['{"user":"ana","password":"abcdef', 'abcdef'],
    ['api_key=sk-test-0000000000000000', 'sk-test-0000000000000000'],
    ['key sk-test-0000000000000000 used', 'sk-test-0000000000000000'],
    ['?refresh_token=r1&x=1', 'r1'],
    ['{"password":"my secret pass"}', 'secret pass'],
    ['{"password":"a,b&c}d"}', 'b&c}d'],
    ['{"password":"open secret pass', 'secret pass'],
    ['Request failed: {\\"password\\":\\"hunter2\\"}', 'hunter2'],
    ['{"Authorization": "Bearer abc def"}', 'def'],
    ['{"password":"pa\\"ss tail"}', 'ss tail'],
    ['{"code":"abc def"}', 'def'],
    ["login failed password='my secret' for ana", 'my secret'],
    ['token="tok en" sent', 'tok en'],
    ["session='cut-off", 'cut-off'],
    ['{"x-api-key":"k-0000"}', 'k-0000'],
    ['GET /v1/x?api-key=k-0000', 'k-0000'],
    ['{"code":"ORDER_NOT_FOUND', 'ORDER_NOT_FOUND'],
    ['{\\"code\\":\\"4/secret\\"}', '4/secret'],
    ['{\\"code\\":\\"abc def', 'abc def'],
  ];
  for (const [input, secret] of secrets) {
    const out = redactLogText(input);
    assert.ok(!out.includes(secret), `${input} → ${out}`);
    assert.match(out, /<redacted>/, input);
  }
  assert.match(redactLogText('GET /v1/x?token=abc&page=2'), /page=2/);
  assert.equal(redactLogText('{"password":"a b","user":"ana"}'), '{"password":"<redacted>","user":"ana"}');
  assert.equal(redactLogText('{\\"password\\":\\"x y\\",\\"user\\":1}'), '{\\"password\\":\\"<redacted>\\",\\"user\\":1}');
});

test('redactLogText keeps normal paths, error codes and names', () => {
  for (const kept of [
    'GET /v1/orders?status=paid',
    'GET /v1/task-list',
    '{"code":"ORDER_NOT_FOUND"}',
    '{"code":"LIMIT_2"}',
    '{"code":"resource_missing"}',
    '{\\"code\\":\\"resource_missing\\"}',
    '{"code":"errors.order.missing"}',
    '{"code":123}',
    '{"messageKey":"errors.order.missing"}',
    '{\\"code\\":\\"ORDER_NOT_FOUND\\"}',
  ]) {
    assert.equal(redactLogText(kept), kept);
  }
});

test('redactDeep redacts every string and leaves its input unchanged', () => {
  const summary = {
    duplicates: [{ segment: 'load', key: 'GET /v1/x?token=abc', n: 2 }],
    httpErrors: [{ status: 400, url: 'http://api.test/v1/login', body: '{"password":"x"}' }],
    ignoredNoise: 0,
  };
  const before = structuredClone(summary);
  const out = JSON.stringify(redactDeep(summary));
  assert.ok(!out.includes('token=abc'));
  assert.ok(!out.includes('"password":"x"'));
  assert.deepEqual(summary, before);
});

// ── count line ───────────────────────────────────────────────────────────────

test('logLine of an empty summary has every count 0', () => {
  const line = logLine(summarizeLog(newLog()));
  assert.equal(line, 'log: 0 console errors, 0 warnings, 0 page errors, 0 failed requests, 0 HTTP ≥ 400, 0 noise ignored');
  assert.match(logLine({ ...summarizeLog(newLog()), unreadBodies: 2 }), /, 2 bodies not read$/);
});

test('logLine groups the HTTP errors by status and names each count', () => {
  const s = summarizeLog(sampleLog());
  s.httpErrors = [{ status: 500 }, { status: 404 }, { status: 429 }, { status: 404 }];
  s.throttled = [{ status: 429 }];
  assert.equal(
    logLine(s),
    'log: 2 console errors, 1 warning, 1 page error, 1 failed request, 4 HTTP ≥ 400 (2 × 404, 1 × 429, 1 × 500; 1 auth 429), 4 noise ignored',
  );
});

// ── saved file ───────────────────────────────────────────────────────────────

test('saveRunLog writes a redacted file, never overwrites, and returns null when it cannot write', () => {
  const dir = path.join(tmp, 'run');
  const s = { duplicates: [{ key: 'GET /v1/x?token=abc' }] };
  const at = { script: 'Seed Order', now: new Date(2026, 10, 30, 9, 5, 7) };
  const first = saveRunLog(dir, s, at);
  assert.equal(first, path.join(dir, `log-seed-order-20261130-090507-${process.pid}-1.json`));
  assert.ok(!readFileSync(first, 'utf8').includes('token=abc'));
  const second = saveRunLog(dir, s, at);
  assert.equal(second, path.join(dir, `log-seed-order-20261130-090507-${process.pid}-2.json`));
  assert.ok(existsSync(first) && existsSync(second));

  assert.match(path.basename(saveRunLog(dir, s, { script: '', now: at.now })), /^log-run-/);

  const blocker = path.join(tmp, 'a-file');
  writeFileSync(blocker, 'x');
  assert.equal(saveRunLog(path.join(blocker, 'sub'), s, at), null);
});
