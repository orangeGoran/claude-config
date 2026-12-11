// Unit tests of the QA report server with temporary report folders.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { once } from 'node:events';
import os from 'node:os';
import path from 'node:path';
import { COPY_DIR, pngBytes, startQaReports } from '../qa-reports.mjs';

const dir = mkdtempSync(path.join(os.tmpdir(), 'qa-reports-test-'));
const reports = path.join(dir, 'pages'), scratch = path.join(dir, 'scratch');
const html = '<!doctype html><html><head><title>QA report for Ana Example</title></head><body>ana@example.test</body></html>';
let server, port;
before(async () => {
  for (const folder of ['reports', 'artifacts']) {
    const target = path.join(reports, 'demo-shop', folder);
    mkdirSync(target, { recursive: true });
    writeFileSync(path.join(target, 'example.html'), html);
  }
  mkdirSync(scratch);
  server = startQaReports({ QA_PORT: 0, QA_REPORTS: reports, CLAUDE_TMP: scratch,
    safeName: (s) => /^[A-Za-z0-9._-]+$/.test(s || ''), crossSiteReason: () => null });
  await once(server, 'listening');
  port = server.address().port;
});
after(async () => {
  if (server?.listening) await new Promise((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
  rmSync(dir, { recursive: true, force: true });
});
const get = (url, host = 'localhost') => new Promise((resolve, reject) => {
  http.get({ host: '127.0.0.1', port, path: url, headers: { Host: host } }, (res) => {
    let body = '';
    res.setEncoding('utf8');
    res.on('data', (chunk) => { body += chunk; });
    res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
  }).on('error', reject);
});

test('the list shows reports and artifacts and rejects a public host', async () => {
  const list = await get('/');
  assert.equal(list.status, 200);
  assert.match(list.body, /demo-shop/);
  assert.match(list.body, /QA report for Ana Example/);
  assert.match(list.body, /\/demo-shop\/artifacts\/example\.html/);
  assert.equal((await get('/', 'evil.example')).status, 403);
});

test('favicon and saved pages have the expected responses', async () => {
  const icon = await get('/favicon.ico');
  assert.equal(icon.status, 200);
  assert.equal(icon.headers['content-type'], 'image/svg+xml');
  for (const url of ['/demo-shop/example.html', '/demo-shop/artifacts/example.html']) {
    const page = await get(url);
    assert.equal(page.status, 200);
    assert.match(page.body, /ana@example\.test/);
    assert.match(page.body, /id="qa-bar"/);
    const download = await get(`${url}?download`);
    assert.equal(download.body, html);
    assert.doesNotMatch(download.body, /id="qa-bar"/);
  }
  assert.equal((await get('/demo-shop/x.txt')).status, 404);
  assert.equal((await get('/../etc/passwd')).status, 404);
});

test('pngBytes checks the signature and COPY_DIR is under the temp directory', () => {
  const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
  assert.deepEqual(pngBytes(bytes.toString('base64')), bytes);
  assert.equal(pngBytes(Buffer.from('not a PNG').toString('base64')), null);
  const relative = path.relative(os.tmpdir(), COPY_DIR);
  assert.ok(relative && !relative.startsWith('..') && !path.isAbsolute(relative));
});
