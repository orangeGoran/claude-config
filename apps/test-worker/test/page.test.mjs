import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { PAGE_PORT, pageBindOk, pageHtml, pageLine, pageUrl, requestOk, startWorkerPage } from '../page.mjs';
import { pageHomes } from '../worker.mjs';

/** Sends one request to 127.0.0.1:`port`. Gives `{ status, headers, body }`. */
function get(port, { method = 'GET', path = '/', host = `127.0.0.1:${port}`, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path, headers: { host, ...headers }, agent: false }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    req.end();
  });
}

const fakeNets = (address) => () => ({ lo0: [{ address: '127.0.0.1' }], utun4: [{ address }] });

test('PAGE_PORT is 4896', () => {
  assert.equal(PAGE_PORT, 4896);
});

test('pageUrl(): an IPv6 bind is in brackets, an IPv4 bind is not (the page on line)', () => {
  assert.equal(pageUrl('::1', 4896), 'http://[::1]:4896/');
  assert.equal(pageUrl('fd7a:115c:a1e0::5', 5000), 'http://[fd7a:115c:a1e0::5]:5000/');
  assert.equal(pageUrl('127.0.0.1', 4896), 'http://127.0.0.1:4896/');
  assert.equal(pageUrl('100.101.102.103', 4896), 'http://100.101.102.103:4896/');
});

test('pageHomes(): a home behind a symlink gives the link and its real path; with pageLine() both become <home>', () => {
  const tmp = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'page-homes-')));
  try {
    const real = path.join(tmp, 'real-home');
    mkdirSync(real);
    const link = path.join(tmp, 'link-home');
    symlinkSync(real, link);
    assert.deepEqual(pageHomes(link), [link, real]);
    assert.deepEqual(pageHomes(real), [real]);
    assert.deepEqual(pageHomes(path.join(tmp, 'no-such-home')), [path.join(tmp, 'no-such-home')]);
    const line = `see ${link}/logs/a-1-setup.log and ${real}/logs/b-1-setup.log`;
    assert.equal(pageLine(line, pageHomes(link)), 'see <home>/logs/a-1-setup.log and <home>/logs/b-1-setup.log');
  } finally { rmSync(tmp, { recursive: true, force: true }); }
});

test('pageLine(): the home becomes <home>, another absolute path its last part, a relative path stays', () => {
  const home = '/Users/ana/.cache/claude-test-worker';
  assert.equal(pageLine('test worker mini: job 1-1-1 status test 4 s · now /Users/ana/private/x.test.mjs · last output 4 s ago', [home]),
    'test worker mini: job 1-1-1 status test 4 s · now x.test.mjs · last output 4 s ago');
  assert.equal(pageLine(`install failed; see ${home}/logs/abc-1-setup.log`, [home]), 'install failed; see <home>/logs/abc-1-setup.log');
  assert.equal(pageLine('test worker mini: asks 127.0.0.1:4897 for work', [home]), 'test worker mini: asks 127.0.0.1:4897 for work');
  assert.equal(pageLine('now apps/a/test/x.test.mjs, apps/b/test/y.test.mjs', [home]), 'now apps/a/test/x.test.mjs, apps/b/test/y.test.mjs');
  // the home as given and its real path both become <home>
  const real = '/private/var/folders/xy/home';
  assert.equal(pageLine(`a ${home}/logs/a.log b ${real}/logs/b.log`, [home, real]), 'a <home>/logs/a.log b <home>/logs/b.log');
  // a path after a quote, a bracket or `=` is shortened too; a URL keeps its form
  assert.equal(pageLine("open '/Users/ana/private/x.log' (/srv/a/b.txt) [/srv/c/d.txt] --home=/Users/ana/w", [home]),
    "open 'x.log' (b.txt) [d.txt] --home=w");
  assert.equal(pageLine('page on http://127.0.0.1:4896/', [home]), 'page on http://127.0.0.1:4896/');
});

test('pageBindOk(): loopback, a local Tailscale address; never any address, a LAN address or another 127.x', () => {
  assert.equal(pageBindOk('127.0.0.1', fakeNets('100.64.0.10')), true);
  assert.equal(pageBindOk('::1', fakeNets('100.64.0.10')), true);
  for (const bad of ['0.0.0.0', '::', '192.168.1.10', '127.0.0.2']) assert.equal(pageBindOk(bad, fakeNets(bad)), false, bad);
  assert.equal(pageBindOk('100.64.0.10', fakeNets('100.64.0.10')), true);
  assert.equal(pageBindOk('100.64.0.10', fakeNets('100.64.0.11')), false);
  assert.equal(pageBindOk('fd7a:115c:a1e0::5', fakeNets('fd7a:115c:a1e0::5')), true);
});

test('requestOk(): the Host rule and the cross-site rule', () => {
  assert.equal(requestOk({ host: '127.0.0.1:4896' }, '127.0.0.1', 4896), null);
  assert.equal(requestOk({ host: 'localhost:4896' }, '127.0.0.1', 4896), null);
  assert.deepEqual(requestOk({ host: 'evil.example:4896' }, '127.0.0.1', 4896), [421, 'unknown host']);
  assert.deepEqual(requestOk({ host: '127.0.0.1:4897' }, '127.0.0.1', 4896), [421, 'unknown host']);
  assert.deepEqual(requestOk({}, '127.0.0.1', 4896), [421, 'unknown host']);
  assert.equal(requestOk({ host: '[::1]:4896' }, '::1', 4896), null);
  assert.equal(requestOk({ host: '100.64.0.10:4896' }, '100.64.0.10', 4896), null);
  assert.deepEqual(requestOk({ host: 'localhost:4896' }, '100.64.0.10', 4896), [421, 'unknown host']);
  assert.deepEqual(requestOk({ host: 'mini:4896' }, '100.64.0.10', 4896), [421, 'unknown host']);
  assert.deepEqual(requestOk({ host: '127.0.0.1:4896', 'sec-fetch-site': 'cross-site' }, '127.0.0.1', 4896), [403, 'cross-site request']);
  assert.deepEqual(requestOk({ host: '127.0.0.1:4896', 'sec-fetch-site': 'same-site' }, '127.0.0.1', 4896), [403, 'cross-site request']);
  assert.equal(requestOk({ host: '127.0.0.1:4896', 'sec-fetch-site': 'same-origin' }, '127.0.0.1', 4896), null);
  assert.equal(requestOk({ host: '127.0.0.1:4896', 'sec-fetch-site': 'none' }, '127.0.0.1', 4896), null);
  assert.deepEqual(requestOk({ host: '127.0.0.1:4896', origin: 'http://evil.example' }, '127.0.0.1', 4896), [403, 'cross-site request']);
  assert.deepEqual(requestOk({ host: '127.0.0.1:4896', origin: 'null' }, '127.0.0.1', 4896), [403, 'cross-site request']);
  assert.deepEqual(requestOk({ host: '127.0.0.1:4896', origin: 'http://127.0.0.1:4899' }, '127.0.0.1', 4896), [403, 'cross-site request']);
  assert.equal(requestOk({ host: '127.0.0.1:4896', origin: 'http://127.0.0.1:4896' }, '127.0.0.1', 4896), null);
  // port 80: a browser sends the Host and the Origin with no port
  assert.equal(requestOk({ host: '127.0.0.1', origin: 'http://127.0.0.1' }, '127.0.0.1', 80), null);
  assert.equal(requestOk({ host: 'localhost' }, '127.0.0.1', 80), null);
  assert.equal(requestOk({ host: '[::1]' }, '::1', 80), null);
  assert.equal(requestOk({ host: '127.0.0.1:80' }, '127.0.0.1', 80), null);
  assert.deepEqual(requestOk({ host: 'evil.example' }, '127.0.0.1', 80), [421, 'unknown host']);
  assert.deepEqual(requestOk({ host: '127.0.0.1' }, '127.0.0.1', 4896), [421, 'unknown host']);
});

test('pageHtml(): the name is escaped; no CDN, no innerHTML; the script reads /status.json every 2000 ms', () => {
  const html = pageHtml('<b>');
  assert.match(html, /^<!doctype html>/);
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<title>Test worker &lt;b&gt;<\/title>/);
  assert.doesNotMatch(html, /<b>/);
  assert.doesNotMatch(html, /(src|href)\s*=\s*["']?https?:\/\//i);
  assert.doesNotMatch(html, /innerHTML/);
  assert.match(html, /fetch\('\/status\.json'/);
  assert.match(html, /setTimeout\(read, 2000\)/);
  assert.match(html, /No job runs\./);
  assert.match(html, /The worker does not answer\./);
});

const STATE = {
  name: 'mini', at: 1765900000000,
  jobs: [{ id: '4242-7-1', repo: 'example-app', sha: 'abc1234', suite: 'full', part: 1, parts: 3, startedAt: 1765899990000, text: 'status test 10 s · cpu - · mem - · last output 4 s ago', warn: false }],
  lines: ['test worker mini: asks 127.0.0.1:4897 for work'],
};

test('startWorkerPage(): GET / and /status.json with the headers; 404, 405, 421, 403 and 500', async () => {
  let fail = false;
  const page = startWorkerPage({ bind: '127.0.0.1', port: 0, state: () => { if (fail) throw new Error('x'); return STATE; } });
  try {
    await page.ready;
    const port = page.port();
    assert.ok(port > 0);
    const checkHeaders = (h) => {
      assert.equal(h['cache-control'], 'no-store');
      assert.equal(h['x-content-type-options'], 'nosniff');
      assert.equal(h['x-frame-options'], 'DENY');
      assert.equal(h['content-security-policy'], "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'");
    };
    const home = await get(port);
    assert.equal(home.status, 200);
    assert.match(home.headers['content-type'], /^text\/html/);
    assert.match(home.body, /Test worker mini/);
    assert.doesNotMatch(home.body, /(src|href)\s*=\s*["']?https?:\/\//i);
    assert.doesNotMatch(home.body, /innerHTML/);
    assert.match(home.body, /\/status\.json/);
    assert.match(home.body, /2000/);
    checkHeaders(home.headers);
    const js = await get(port, { path: '/status.json' });
    assert.equal(js.status, 200);
    assert.match(js.headers['content-type'], /^application\/json/);
    assert.deepEqual(JSON.parse(js.body), STATE);
    checkHeaders(js.headers);
    const local = await get(port, { path: '/status.json', host: `localhost:${port}` });
    assert.equal(local.status, 200);
    for (const [opts, code] of [
      [{ path: '/x' }, 404],
      [{ method: 'POST' }, 405],
      [{ host: 'evil.example' }, 421],
      [{ host: `evil.example:${port}` }, 421],
      [{ headers: { 'sec-fetch-site': 'cross-site' } }, 403],
      [{ path: '/status.json', headers: { origin: 'http://evil.example' } }, 403],
    ]) {
      const r = await get(port, opts);
      assert.equal(r.status, code, JSON.stringify(opts));
      checkHeaders(r.headers);
      assert.doesNotMatch(r.body, /asks 127/);
    }
    fail = true;
    const broken = await get(port, { path: '/status.json' });
    assert.equal(broken.status, 500);
    assert.equal(broken.body, '');
    checkHeaders(broken.headers);
  } finally { await page.close(); }
});

test('startWorkerPage(): a name <b> is escaped in the served HTML', async () => {
  const page = startWorkerPage({ bind: '127.0.0.1', port: 0, state: () => ({ ...STATE, name: '<b>' }) });
  try {
    await page.ready;
    const r = await get(page.port());
    assert.match(r.body, /Test worker &lt;b&gt;/);
    assert.doesNotMatch(r.body, /<b>/);
  } finally { await page.close(); }
});

test('startWorkerPage(): a second page on the same port → ready rejects with EADDRINUSE', async () => {
  const one = startWorkerPage({ bind: '127.0.0.1', port: 0, state: () => STATE });
  try {
    await one.ready;
    const two = startWorkerPage({ bind: '127.0.0.1', port: one.port(), state: () => STATE });
    await assert.rejects(two.ready, (e) => e.code === 'EADDRINUSE');
    await two.close();
  } finally { await one.close(); }
});
