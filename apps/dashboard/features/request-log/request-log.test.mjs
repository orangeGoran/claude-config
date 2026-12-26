// Tests of the request log: the names keep no private part, the totals survive a save, and the server's own requests are counted.
//
//   node --test apps/dashboard/features/request-log/request-log.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { requestLog, watchRequests, inName, gitName, ghName, KEEP_DAYS } from '../../core/request-log.mjs';
import { requestLogRoutes } from './routes.mjs';
import { requestsText } from '../../core/request-text.mjs';

const tmp = mkdtempSync(path.join(os.tmpdir(), 'request-log-'));
after(() => rmSync(tmp, { recursive: true, force: true }));
const HOUR = 3600000, NOON = Date.parse('2026-12-26T12:10:00Z');

test('the names hold no query, repo, number, branch or path', () => {
  assert.equal(inName('GET', '/api/plan?project=acme&slug=secret-plan', 200), 'GET /api/plan');
  assert.equal(inName('GET', '/acme/report.html', 200), 'GET (page files and reports)');
  assert.equal(inName('GET', '/api/acme-secret', 404), 'GET (not found)');
  assert.equal(inName('GET', '/worker/next?id=1', 200), 'GET /worker/next (stays open)');
  assert.equal(gitName(['-C', '/home/ana', '-c', 'core.hooksPath=/dev/null', '--no-optional-locks', 'fetch', 'origin', 'auto/secret']), 'git fetch');
  assert.equal(gitName([]), 'git');
  assert.equal(ghName(['api', 'repos/{owner}/{repo}/pulls?state=all&page=2', '--jq', '.']), 'gh api pulls');
  assert.equal(ghName(['api', 'repos/acme/web/issues/12/comments?per_page=100']), 'gh api issues/<n>/comments');
  assert.equal(ghName(['api', '-X', 'DELETE', 'repos/acme/web/git/refs/heads/auto/secret']), 'gh api DELETE git');
  assert.equal(ghName(['api', 'graphql', '-f', 'owner=acme']), 'gh api graphql');
  assert.equal(ghName(['pr', 'view', '7']), 'gh pr view');
});

test('the totals: count, average, slowest, slow, failed; a save adds to the day file and a second save counts nothing twice', () => {
  const dir = path.join(tmp, 'totals');
  let at = NOON;
  const log = requestLog({ now: () => at });
  log.note('in', 'GET /api/state', 100, 200);
  log.note('in', 'GET /api/state', 1500, 500, true);
  log.note('in', 'GET /worker/next (stays open)', 50000, 200);
  log.save(dir); log.save(dir);
  log.note('in', 'GET /api/state', 200, 200);
  const row = log.rows(dir, 1).find((r) => r.name === 'GET /api/state');
  assert.deepEqual(row, { kind: 'in', name: 'GET /api/state', count: 3, avgMs: 600, maxMs: 1500, totalMs: 1800, slow: 1, bad: 1, status: { 200: 2, 500: 1 } });
  assert.equal(log.rows(dir, 1).find((r) => /next/.test(r.name)).slow, 0, 'a request that waits for news is not slow');
  assert.equal(requestLog({ now: () => at }).rows(dir, 1).length, 2, 'a new server reads the saved totals');
  at = NOON + 2 * HOUR;
  assert.deepEqual(log.rows(dir, 2), [], 'older hours are left out');
  assert.equal(log.rows(dir, 3).length, 2);
});

test('save deletes only its own day files that are too old', () => {
  const dir = path.join(tmp, 'old');
  const log = requestLog({ now: () => NOON });
  log.note('run', 'ps', 5, 0);
  log.save(dir);
  const old = new Date(NOON - (KEEP_DAYS + 1) * 24 * HOUR).toISOString().slice(0, 10) + '.json';
  writeFileSync(path.join(dir, old), '{}');
  writeFileSync(path.join(dir, 'notes.txt'), 'keep');
  log.save(dir);
  assert.deepEqual(readdirSync(dir).sort(), ['2026-12-26.json', 'notes.txt']);
});

test('watchRequests counts an answered request and a sent request, and stops', async () => {
  const log = requestLog(), stop = watchRequests(log);
  const server = http.createServer((req, res) => { res.writeHead(req.url.startsWith('/api/bad') ? 500 : 200); res.end('x'); });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const host = '127.0.0.1:' + server.address().port;
  try {
    await (await fetch('http://' + host + '/api/good?token=secret')).text();
    await (await fetch('http://' + host + '/api/bad')).text();
    const dir = path.join(tmp, 'none');
    let rows = [];
    for (let i = 0; i < 100 && rows.reduce((n, r) => n + r.count, 0) < 4; i++) { await new Promise((ok) => setTimeout(ok, 10)); rows = log.rows(dir, 1); }
    const of = (name) => { const r = rows.find((x) => x.name === name); return r && [r.kind, r.count, r.bad, r.status]; };
    assert.deepEqual(of('GET /api/good'), ['in', 1, 0, { 200: 1 }]);
    assert.deepEqual(of('GET /api/bad'), ['in', 1, 1, { 500: 1 }]);
    assert.deepEqual(of('GET ' + host), ['out', 2, 1, { 200: 1, 500: 1 }]);
    assert.doesNotMatch(JSON.stringify(rows), /secret/);
    stop();
    await (await fetch('http://' + host + '/api/later')).text();
    await new Promise((ok) => setTimeout(ok, 30));
    assert.ok(!log.rows(dir, 1).some((r) => /later/.test(r.name)));
  } finally { stop(); server.closeAllConnections(); server.close(); }
});

test('GET /api/requests: the hours are checked; only the dashboard with the watcher writes the files', async () => {
  let lock = false;
  const log = requestLog({ now: () => NOON });
  log.note('run', 'git status', 1200, 0);
  const json = (_res, code, body) => [code, body];
  const central = path.join(tmp, 'central');
  const area = requestLogRoutes({ json, CENTRAL: central, holdsLock: () => lock }, log);
  const ask = (q) => area.routes[0].handler({ res: null, url: new URL('http://x/api/requests' + q) });
  for (const q of ['?hours=0', '?hours=169', '?hours=x', '?hours=']) assert.equal((await ask(q))[0], 400, q);
  const [code, body] = await ask('');
  assert.equal(code, 200);
  assert.equal(body.hours, 24);
  assert.equal(body.rows[0].name, 'git status');
  area.save();
  assert.throws(() => readdirSync(path.join(central, 'request-log')));
  lock = true; area.save();
  assert.deepEqual(readdirSync(path.join(central, 'request-log')), ['2026-12-26.json']);
  assert.match(requestsText(body), /Commands the server started\n.*\n +1 +1\.2 s +1\.2 s +1\.2 s +1 +0 {2}git status/);
  assert.equal(requestsText({ hours: 2, rows: [] }), 'No requests in the last 2 h.');
});
