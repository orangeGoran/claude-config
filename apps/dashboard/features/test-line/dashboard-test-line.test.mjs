// Server tests of the 🧪 Test line through the shared test dashboard (dashboard-helpers.mjs). Its pool is
// CHECK_SLOT_DIR = <tmp>/check-slots, so the real ~/.cache/claude-check-slots is never touched.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { tmp, port, server as sharedServer, get, pageText, post, setup, cleanup, pageBlock, TEXT_SRC, raw } from '../../test/dashboard-helpers.mjs';

let server;
before(async () => { await setup(); server = sharedServer; });
after(async () => { await cleanup(server); });

const send = (method, p, body) => fetch(`http://127.0.0.1:${port}${p}`, { method,
  ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body }) });

test('GET /api/test-line and POST /api/test-budget through the server: save, default, refusals and access', async () => {
  const pool = path.join(tmp, 'check-slots');
  const file = path.join(pool, 'budget.json');
  rmSync(pool, { recursive: true, force: true });
  try {
    const l0 = await (await get('/api/test-line')).json();
    assert.deepEqual([l0.used, l0.tickets, l0.runs, l0.waitingRuns, l0.saved], [0, [], [], 0, null]);
    assert.equal(l0.budget, l0.defaultBudget);
    assert.deepEqual(await post('/api/test-budget', { cores: 1 }), { ok: true, budget: 1, saved: 1 });
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { cores: 1 });
    const l1 = await (await get('/api/test-line')).json();
    assert.deepEqual([l1.budget, l1.saved], [1, 1]);
    const bad = await send('POST', '/api/test-budget', JSON.stringify({ cores: 0 }));
    assert.equal(bad.status, 400);
    assert.match((await bad.json()).error, /^cores must be a whole number from 1 to \d+, or null$/);
    // the refused requests change nothing
    assert.equal(await raw('POST', '/api/test-budget', { Host: `127.0.0.1:${port}`, Origin: 'https://evil.example',
      'Content-Type': 'text/plain' }, JSON.stringify({ cores: null })), 403);
    assert.equal(await raw('GET', '/api/test-line', { Host: 'evil.example' }), 403);
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { cores: 1 }, 'the refused requests changed nothing');
    // the method is part of the route
    for (const [m, p] of [['GET', '/api/test-budget'], ['POST', '/api/test-line']]) {
      const r = await send(m, p, m === 'POST' ? '{}' : undefined);
      assert.equal(r.status, 404, m + ' ' + p);
      assert.deepEqual(await r.json(), { error: 'not found' });
    }
    const d = await post('/api/test-budget', { cores: null });
    assert.equal(d.ok, true);
    assert.equal(d.saved, null);
    assert.equal(existsSync(file), false);
  } finally { rmSync(pool, { recursive: true, force: true }); }
});

test('the Test line drawer: the picker filter, the hidden runs line, escaped text, one reload timer, and its ways in', async () => {
  const page = await pageText();
  // the drawer code of the served page, run with a made-up page: the side pane shows the drawer, fetch gives `answer`
  const code = TEXT_SRC.esc + '\n' + TEXT_SRC.icon + '\n' +
    readFileSync(new URL('../../page/js/shell/scope.js', import.meta.url), 'utf8').replaceAll('export function ', 'function ') +
    readFileSync(new URL('./drawer.js', import.meta.url), 'utf8').split("const LINE_TITLE = '")[1].replace(/^/, "const LINE_TITLE = '")
      .replace('export function openTestLine', 'function openTestLine') + 'return renderTestLine;';
  const state = [{ name: 'acme-web' }, { name: 'demo-api' }];
  const drawer = (answer, projScope) => {
    const body = { innerHTML: '' };
    const els = { logpane: { classList: { contains: () => true, add() {} } }, logtitle: { textContent: 'test line' }, logbody: body };
    const live = new Set();
    let next = 1;
    const render = new Function('byId', 'fetch', 'setTimeout', 'clearTimeout', 'projScope', 'state', 'closeLog', 'setBack', 'ctx', code)(
      (id) => els[id], async () => ({ json: async () => answer }),
      () => { const t = next++; live.add(t); return t; }, (t) => live.delete(t),
      projScope, state, () => {}, () => {}, { projScope, state });
    return { render, body, live };
  };
  const run = (o) => ({ place: 1, project: null, slug: null, folder: null, suite: 'full', pid: 100, parts: 1, running: 0,
    waiting: 1, cores: 0, need: 1, inLineMs: null, ...o });
  const line = { cores: 14, budget: 10, defaultBudget: 10, saved: null, used: 10, oldSlots: 0, waitingRuns: 1,
    tickets: [{ number: 1 }], runs: [
      run({ place: 1, project: 'acme-web', slug: '20261212-000000-demo', parts: 12, running: 4, waiting: 8, cores: 8 }),
      run({ place: 2, project: 'demo-api', suite: 'one', running: 1, waiting: 0, cores: 2, need: null }),
      run({ place: 3, folder: '~/x/<img src=x>', pid: 300, inLineMs: 72000 }),
    ] };
  const d = drawer(line, 'acme-web');
  await d.render();
  const h = d.body.innerHTML;
  assert.match(h, /<b>10\/10<\/b> cores in use · budget 10 of 14 cores/);
  assert.equal((h.match(/<tr/g) || []).length, 3, 'the head row, acme-web and the run with no project');
  assert.match(h, /runs 4 of 12 parts \(8 cores\), 8 wait/);
  assert.match(h, /waits, needs 1 core/);
  assert.match(h, /in line 1 min 12 s/);
  assert.match(h, /1 run of projects the picker hides: 2 cores/);
  assert.ok(!h.includes('<img'), 'the texts are escaped');
  assert.match(h, /&lt;img src=x&gt;/);
  assert.doesNotMatch(h, /old slot file/);
  await d.render();
  assert.equal(d.live.size, 1, 'one timer');
  // all projects: no hidden line
  const all = drawer(line, '');
  await all.render();
  assert.doesNotMatch(all.body.innerHTML, /picker hides/);
  // an empty line, an error answer, old slot files
  const empty = drawer({ ...line, used: 0, tickets: [], runs: [], waitingRuns: 0 }, '');
  await empty.render();
  assert.match(empty.body.innerHTML, /The line is empty\./);
  const onlyOld = drawer({ ...line, used: 5, oldSlots: 1, tickets: [], runs: [], waitingRuns: 0 }, '');
  await onlyOld.render();
  assert.match(onlyOld.body.innerHTML, /No ticket in the line: only old slot files hold cores\./);
  assert.doesNotMatch(onlyOld.body.innerHTML, /The line is empty/);
  const e = drawer({ error: 'test line error' }, '');
  await e.render();
  assert.match(e.body.innerHTML, /did not answer/);
  const old = drawer({ ...line, oldSlots: 2 }, '');
  await old.render();
  assert.match(old.body.innerHTML, / · 2 old slot files \(projects not upgraded\)/);
  // the ways in: the ⋯ menu button, the palette entry, and the hidden button when the feature is missing
  assert.match(pageBlock(page, '<div id="hdmenu"', '</div>'), /id="testLineBtn"[^>]*><svg class="ico"[^>]*>[\s\S]*?<\/svg>Test line</);
  assert.match(readFileSync(new URL('../palette/palette.js', import.meta.url), 'utf8'),
    /\{ id: 'test-line', label: 'Test line', run: \(\) => byId\('testLineBtn'\)\.click\(\) \}/);
  assert.ok(readFileSync(new URL('../../page/js/main.js', import.meta.url), 'utf8')
    .includes("if (!FEATURE_PAGES['test-line']) document.getElementById('testLineBtn').hidden = true;"));
});
