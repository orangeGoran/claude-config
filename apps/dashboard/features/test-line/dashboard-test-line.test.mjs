// Server tests of the 🧪 Test line through the shared test dashboard (dashboard-helpers.mjs). Its pool is
// CHECK_SLOT_DIR = <tmp>/check-slots, so the real ~/.cache/claude-check-slots is never touched.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { tmp, home, port, server as sharedServer, get, pageText, post, setup, cleanup, pageBlock, TEXT_SRC, raw } from '../../test/dashboard-helpers.mjs';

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

// the drawer code of the served page, run with a made-up page: the side pane shows the drawer; fetch answers by URL
const DRAWER_CODE = TEXT_SRC.esc + '\n' + TEXT_SRC.icon + '\n' +
  readFileSync(new URL('../../page/js/shell/scope.js', import.meta.url), 'utf8').replaceAll('export function ', 'function ') +
  readFileSync(new URL('./workers-view.js', import.meta.url), 'utf8').replaceAll('export function ', 'function ') +
  readFileSync(new URL('./drawer.js', import.meta.url), 'utf8').split("const LINE_TITLE = '")[1].replace(/^/, "const LINE_TITLE = '")
    .replace('export function openTestLine', 'function openTestLine') + 'return { renderTestLine, paintSuiteMark, pollSuite, pollPill };';
const STATE = [{ name: 'acme-web' }, { name: 'demo-api' }];
/** A made-up button with a class list and a title. */
const fakeBtn = (title, classes = []) => {
  const set = new Set(classes);
  return { title, set, classList: { add: (c) => set.add(c), remove: (c) => set.delete(c), contains: (c) => set.has(c) } };
};
/**
 * Runs the drawer code: `answer` is the GET /api/test-line answer (an Error throws), `o.suite` the GET /api/suite answer
 * (default no branch; an Error throws), `o.run` the POST /api/suite/run answer, `o.workers` the GET /api/workers answer
 * (with no `o.workers` the read throws; an Error throws). The body finds the ▶ Run now buttons
 * in its HTML (`body.buttons`).
 */
const drawer = (answer, projScope, o = {}) => {
  const state = o.state || STATE;
  const body = { innerHTML: '', buttons: [], links: [], querySelectorAll(sel) {
    if (sel === '[data-open]') {
      body.links = [...body.innerHTML.matchAll(/<span class="plink"[^>]* data-open="([^"]*)"/g)]
        .map((m) => { const a = { dataset: { open: m[1] } }; a.addEventListener = (e, fn) => { a[e] = fn; }; return a; });
      return body.links;
    }
    body.buttons = [...body.innerHTML.matchAll(/<button class="tl-runnow" data-project="([^"]*)" data-branch="([^"]*)">/g)]
      .map((m) => { const b = { dataset: { project: m[1], branch: m[2] } }; b.addEventListener = (e, fn) => { b[e] = fn; }; return b; });
    return body.buttons;
  } };
  const els = { logpane: { classList: { contains: () => true, add() {} } }, logtitle: { textContent: 'test line' }, logbody: body,
    hdmenuBtn: o.hdmenu || fakeBtn('More'), testLineBtn: o.testLine || fakeBtn(''), ...(o.pill ? { hdtestline: o.pill } : {}) };
  const live = new Set(), posts = [], delays = [], reads = [];
  let next = 1;
  const reply = (v) => { if (v instanceof Error) throw v; return { json: async () => v }; };
  const fetchFake = async (url, init) => {
    reads.push(url);
    if (url === '/api/test-line') return reply(answer);
    if (url === '/api/test-line/live' && o.live) return reply(o.live);
    if (url === '/api/suite') return reply(o.suite ?? { branches: [] });
    if (url === '/api/suite/run') { posts.push(JSON.parse(init.body)); return reply(o.run ?? { ok: true, started: true }); }
    if (url === '/api/workers' && 'workers' in o) return reply(o.workers);
    throw new Error('unknown url ' + url);
  };
  const ctx = { projScope, state, ...(o.ctx || {}) };
  const { renderTestLine, paintSuiteMark, pollSuite, pollPill } = new Function('byId', 'fetch', 'setTimeout', 'clearTimeout', 'projScope', 'state',
    'closeLog', 'setBack', 'ctx', DRAWER_CODE)(
    (id) => els[id], fetchFake,
    (fn, ms) => { const t = next++; live.add(t); delays.push(ms); return t; }, (t) => live.delete(t),
    projScope, state, () => {}, () => {}, ctx);
  return { render: renderTestLine, paintSuiteMark, pollSuite, pollPill, body, live, els, posts, delays, reads, ctx };
};
/** A made-up branch row of GET /api/suite. */
const branchRow = (o) => ({ project: 'acme-web', branch: 'main', result: 'green', tip: 'abcdef1234567890', startedAt: 1, endedAt: null,
  counts: null, failed: [], flaky: [], reason: null, running: false, queued: false, due: false, ...o });

test('the Test line drawer: the picker filter, the hidden runs line, escaped text, one reload timer, and its ways in', async () => {
  const page = await pageText();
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
  assert.match(h, /1 run of projects the picker hides \(demo-api\): 2 cores</);
  // every run hidden: no empty table, and the line names the projects and the waiting runs
  const none = drawer({ ...line, runs: line.runs.filter((r) => r.project) }, 'other-app');
  await none.render();
  const nh = none.body.innerHTML;
  assert.doesNotMatch(nh, /<table/, 'no empty table head');
  assert.match(nh, /2 runs of projects the picker hides \(acme-web, demo-api\): 10 cores</);
  const wait = drawer({ ...line, runs: [...line.runs, run({ place: 4, project: 'demo-api', pid: 400 })] }, 'acme-web');
  await wait.render();
  assert.match(wait.body.innerHTML, /2 runs of projects the picker hides \(demo-api\): 2 cores, 1 waiting</);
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

test('the Test line drawer: a run of a known plan links to it and opens its view; an unknown worktree stays text', async () => {
  const run = (o) => ({ place: 1, project: 'acme-web', slug: null, folder: null, suite: 'full', pid: 100, parts: 1, running: 1,
    waiting: 0, cores: 2, need: null, inLineMs: null, ...o });
  const line = { cores: 14, budget: 10, defaultBudget: 10, saved: null, used: 2, oldSlots: 0, waitingRuns: 0, tickets: [{ number: 1 }],
    runs: [run({ slug: '20261212-000000-demo' }), run({ place: 2, slug: 'sprint-x', pid: 200 }), run({ place: 3, pid: 300 })] };
  const calls = [];
  const known = new Set(['acme-web/20261212-000000-demo']);
  const ctx = { find: (k) => (known.has(k) ? { key: k } : undefined), renderList: () => calls.push('list'), renderDetail: (f) => calls.push('detail ' + f) };
  const d = drawer(line, '', { ctx });
  await d.render();
  const h = d.body.innerHTML;
  assert.match(h, /acme-web <span class="plink" role="button" tabindex="0" data-open="acme-web\/20261212-000000-demo"[^>]*>20261212-000000-demo<\/span>/);
  assert.match(h, /acme-web <span class="dim">sprint-x<\/span>/, 'a worktree with no plan row stays plain text');
  assert.equal(d.body.links.length, 1);
  d.body.links[0].click();
  assert.equal(d.ctx.selected, 'acme-web/20261212-000000-demo');
  assert.equal(d.ctx.tabPreviewNext, true);
  assert.deepEqual(calls, ['list', 'detail true']);
  // Enter opens it too; a plan that left the list does nothing
  let prevented = false;
  d.body.links[0].keydown({ key: 'Enter', preventDefault: () => { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(calls.length, 4);
  known.clear();
  d.body.links[0].click();
  assert.equal(calls.length, 4);
});

test('the Test line drawer: a worktree row and the chat that started the run are links; a plan chat gets no second link', async () => {
  const run = (o) => ({ place: 1, project: 'acme-web', slug: null, folder: null, suite: 'full', pid: 100, parts: 1, running: 1,
    waiting: 0, cores: 2, need: null, inLineMs: null, chat: null, ...o });
  const long = 'I need a window manager like the one in the editor, with tabs that split <b>left</b> and right';
  const line = { cores: 14, budget: 10, defaultBudget: 10, saved: null, used: 2, oldSlots: 0, waitingRuns: 0, tickets: [{ number: 1 }],
    runs: [run({ slug: 'sprint-x', chat: 'acme-web/chat-1' }), run({ place: 2, pid: 200, chat: 'acme-web/chat-2' }),
      run({ place: 3, pid: 300, slug: '20261212-000000-demo', chat: 'acme-web/20261212-000000-demo' }),
      run({ place: 4, pid: 400, chat: 'acme-web/chat-gone' })] };
  const rows = { 'acme-web/wt.sprint-x': { key: 'acme-web/wt.sprint-x' }, 'acme-web/chat-1': { title: long },
    'acme-web/chat-2': { title: 'Short chat' }, 'acme-web/20261212-000000-demo': { title: 'Demo plan' } };
  const d = drawer(line, '', { ctx: { find: (k) => rows[k], renderList() {}, renderDetail() {} } });
  await d.render();
  const h = d.body.innerHTML;
  assert.match(h, /acme-web <span class="plink"[^>]* data-open="acme-web\/wt\.sprint-x" title="open the worktree">sprint-x<\/span>/, 'the worktree row');
  assert.match(h, /<div class="tl-chat"><span class="plink"[^>]* data-open="acme-web\/chat-1" title="open the chat: I need[^"]*&lt;b&gt;left/);
  assert.match(h, /data-open="acme-web\/chat-1"[^>]*><svg[\s\S]*?<\/svg>I need a window manager like the one in the editor, with ta…<\/span>/, 'cut at 60');
  assert.match(h, /data-open="acme-web\/chat-2"[^>]*><svg[\s\S]*?<\/svg>Short chat<\/span>/, 'a chat of a run in the main checkout');
  assert.equal((h.match(/data-open="acme-web\/20261212-000000-demo"/g) || []).length, 1, 'a plan chat: only the plan link');
  assert.doesNotMatch(h, /chat-gone/, 'a chat that is not a row of the page');
  assert.ok(!h.includes('<b>left'), 'the title is escaped');
  assert.deepEqual(d.body.links.map((a) => a.dataset.open),
    ['acme-web/wt.sprint-x', 'acme-web/chat-1', 'acme-web/chat-2', 'acme-web/20261212-000000-demo']);
});

test('the Test line drawer: the Branch suites section on every path, ▶ Run now, a refused run, and the picker filter', async () => {
  const red = branchRow({ branch: 'sprint/lang-demo', result: 'red', failed: [{ file: 'test/a.test.mjs', line: 12 }],
    reason: '1 fail: test/a.test.mjs:12' });
  const suite = { branches: [branchRow({}), red, branchRow({ project: 'demo-api', branch: 'main', result: null, running: true }),
    branchRow({ branch: 'sprint/old-demo', result: null, running: true, mergeBack: true })] };
  const emptyLine = { cores: 14, budget: 10, used: 0, oldSlots: 0, tickets: [], runs: [] };
  for (const [name, answer] of [['empty line', emptyLine], ['error answer', { error: 'test line error' }], ['no answer', new Error('down')]]) {
    const d = drawer(answer, 'acme-web', { suite });
    await d.render();
    const h = d.body.innerHTML;
    assert.match(h, /<b>Branch suites<\/b>/, name);
    assert.match(h, /<td class="tl-redrow">red<\/td><td class="tl-nowrap"><code>abcdef1<\/code><\/td><td class="tl-nowrap">/,
      name + ': the red row, the 7-character tip and the time ago, each on one line');
    assert.match(h, /<td><span class="tl-file" title="test\/a\.test\.mjs:12">a\.test\.mjs:12<\/span> · 1 fail: test\/a\.test\.mjs:12<\/td>/,
      name + ': the failed file in its own cell, its name shown and its full path in the title');
    assert.doesNotMatch(h, /demo-api/, name + ': the picker hides demo-api');
    assert.match(h, /<code>sprint\/old-demo<\/code>/, name + ': the row of the merge-back run shows');
    assert.deepEqual(d.body.buttons.map((b) => b.dataset), [{ project: 'acme-web', branch: 'main' },
      { project: 'acme-web', branch: 'sprint/lang-demo' }], name + ': one ▶ Run now per shown row, none on the merge-back row');
  }
  // all projects: the running branch of demo-api shows
  const all = drawer(emptyLine, '', { suite });
  await all.render();
  assert.match(all.body.innerHTML, /<td class="">running<\/td>/);
  // a click posts the project and the branch, and draws again
  const ok = drawer(emptyLine, 'acme-web', { suite });
  await ok.render();
  await ok.body.buttons[1].click();
  assert.deepEqual(ok.posts, [{ project: 'acme-web', branch: 'sprint/lang-demo' }]);
  assert.doesNotMatch(ok.body.innerHTML, /tl-suite-msg/);
  assert.equal(ok.body.buttons.length, 2, 'drawn again with its buttons');
  // a 409 answer shows its error text
  const busy = drawer(emptyLine, 'acme-web', { suite, run: { ok: false, error: 'another run waits: try again when it starts' } });
  await busy.render();
  await busy.body.buttons[0].click();
  assert.match(busy.body.innerHTML, /<div class="tl-suite-msg">another run waits: try again when it starts<\/div>/);
  // a failed /api/suite answer: one line, no button
  const down = drawer(emptyLine, '', { suite: new Error('down') });
  await down.render();
  assert.match(down.body.innerHTML, /Branch suites: the dashboard did not answer\./);
  assert.equal(down.body.buttons.length, 0);
  // escaped texts, also in the data attributes
  const odd = drawer(emptyLine, '', { suite: { branches: [branchRow({ branch: 'x"<b>', reason: '<img src=x>' })] } });
  await odd.render();
  assert.ok(!odd.body.innerHTML.includes('<img'), 'the reason is escaped');
  assert.match(odd.body.innerHTML, /data-branch="x&quot;&lt;b&gt;"/);
  // a long failed path and a flaky file show only their file names; the full path is in the title, escaped
  const long = drawer(emptyLine, '', { suite: { branches: [branchRow({ result: 'red',
    failed: [{ file: 'apps/dashboard/features/test-line/branch-suite.test.mjs', line: 120 }, { file: 'test/<b>.test.mjs', line: null }],
    flaky: ['apps/dashboard/test/features.test.mjs'] })] } });
  await long.render();
  assert.match(long.body.innerHTML, new RegExp('<td><span class="tl-file" title="apps/dashboard/features/test-line/branch-suite\\.test\\.mjs:120">' +
    'branch-suite\\.test\\.mjs:120</span>, <span class="tl-file" title="test/&lt;b&gt;\\.test\\.mjs">&lt;b&gt;\\.test\\.mjs</span> · ' +
    'flaky: <span class="tl-file" title="apps/dashboard/test/features\\.test\\.mjs">features\\.test\\.mjs</span></td>'));
  // the tip and the time ago do not break inside their value (td of .tl-table wraps anywhere)
  const css = readFileSync(new URL('./test-line.css', import.meta.url), 'utf8');
  assert.match(css, /\.tl-table td\.tl-nowrap \{ white-space:nowrap; overflow-wrap:normal; \}/);});

test('the Test line red mark: set and cleared with the old titles, muted projects, and the Scout flag', async () => {
  const hdmenu = fakeBtn('More', ['flag']), testLine = fakeBtn('Test line');
  const d = drawer({ runs: [] }, '', { hdmenu, testLine });
  d.paintSuiteMark([branchRow({}), branchRow({ branch: 'sprint/lang-demo', result: 'red' }), branchRow({ project: 'demo-api', result: 'red' })]);
  for (const b of [hdmenu, testLine]) {
    assert.ok(b.set.has('tl-red'));
    assert.equal(b.title, 'suite red: acme-web sprint/lang-demo, demo-api main');
  }
  assert.ok(hdmenu.set.has('flag'), 'the Scout flag stays when the mark is set');
  d.paintSuiteMark([branchRow({ project: 'demo-api', result: 'red' })]);
  assert.equal(testLine.title, 'suite red: demo-api main', 'a new red list changes the title');
  d.paintSuiteMark([branchRow({})]);
  assert.deepEqual([...hdmenu.set], ['flag'], 'the mark is gone, the flag stays');
  assert.deepEqual([hdmenu.title, testLine.title], ['More', 'Test line'], 'the old titles are back');
  // a red branch of a muted project sets no mark
  const quiet = drawer({ runs: [] }, '', { state: [{ name: 'acme-web', mute: true }, { name: 'demo-api' }] });
  quiet.paintSuiteMark([branchRow({ result: 'red' })]);
  assert.ok(!quiet.els.hdmenuBtn.set.has('tl-red'));
  assert.ok(!quiet.els.testLineBtn.set.has('tl-red'));
  // the drawer read paints the mark too
  const r = drawer({ runs: [] }, '', { suite: { branches: [branchRow({ result: 'red' })] } });
  await r.render();
  assert.ok(r.els.testLineBtn.set.has('tl-red'));
});

test('the Test line red mark poll: waits 1 s for the project list, then reads GET /api/suite every 60 s with one timer', async () => {
  const p = drawer({ runs: [] }, '', { state: [], suite: { branches: [branchRow({ result: 'red' })] } });
  await p.pollSuite();
  assert.deepEqual(p.reads, [], 'no read before the first project list (muted projects not known yet)');
  assert.deepEqual(p.delays, [1000], 'it tries again in 1 s');
  assert.ok(!p.els.testLineBtn.set.has('tl-red'));
  p.ctx.state = STATE;   // the page got its project list
  await p.pollSuite();
  assert.deepEqual(p.reads, ['/api/suite']);
  assert.ok(p.els.testLineBtn.set.has('tl-red'), 'the read paints the mark');
  assert.deepEqual(p.delays, [1000, 60000], 'then it reads again in 60 s');
  assert.equal(p.live.size, 1, 'one timer');
  // a failed read keeps the mark and still reads again in 60 s
  const down = drawer({ runs: [] }, '', { suite: new Error('down') });
  down.paintSuiteMark([branchRow({ result: 'red' })]);
  await down.pollSuite();
  assert.ok(down.els.testLineBtn.set.has('tl-red'), 'the mark stays');
  assert.deepEqual(down.delays, [60000]);
});

/** A made-up header pill: a button with innerHTML, a class list with toggle, attributes and hidden. */
const fakePill = () => {
  const b = fakeBtn('Test line'), attrs = {};
  b.innerHTML = ''; b.hidden = true; b.attrs = attrs;
  b.classList.toggle = (c, on) => (on ? b.set.add(c) : b.set.delete(c));
  b.setAttribute = (k, v) => { attrs[k] = v; };
  return b;
};

test('the Test line header pill: cores and waiting runs, the run list in the title, one 10 s timer, and a failed read', async () => {
  const run = (o) => ({ place: 1, project: null, slug: null, folder: null, suite: 'full', pid: 100, parts: 1, running: 1,
    waiting: 0, cores: 8, need: null, inLineMs: null, ...o });
  const line = { cores: 14, budget: 10, used: 8, oldSlots: 0, waitingRuns: 1, tickets: [{ number: 1 }], runs: [
    run({ project: 'acme-web', slug: '20261212-000000-demo' }),
    run({ place: 2, folder: '~/x/<img src=x>', running: 0, waiting: 1, cores: 0, need: 4 }),
  ] };
  const d = drawer(line, 'demo-api', { pill: fakePill() });
  const pill = d.els.hdtestline;
  await d.pollPill();
  assert.equal(pill.hidden, false, 'the first answer shows the pill');
  assert.match(pill.innerHTML, /<\/svg>8\/10 · 1 wait$/);
  assert.ok(pill.set.has('warn'), 'a waiting run marks the pill');
  assert.equal(pill.title, 'Test line: 8/10 cores in use · budget 10 of 14 cores\n' +
    '1. acme-web 20261212-000000-demo · full · runs 1 of 1 part (8 cores)\n2. ~/x/<img src=x> · full · waits, needs 4 cores\n' +
    'Click: open the test line', 'the title lists every run of the machine, also of projects the picker hides');
  assert.equal(pill.attrs['aria-label'], pill.title);
  assert.deepEqual(d.delays, [10000]);
  await d.pollPill();
  assert.equal(d.live.size, 1, 'one timer');
  // an idle line: no wait text, no mark; the drawer render paints the pill too
  const idle = drawer({ ...line, used: 0, waitingRuns: 0, tickets: [], runs: [] }, '', { pill: fakePill() });
  idle.els.hdtestline.set.add('warn');
  await idle.render();
  assert.match(idle.els.hdtestline.innerHTML, /<\/svg>0\/10$/);
  assert.ok(!idle.els.hdtestline.set.has('warn'));
  assert.match(idle.els.hdtestline.title, /\nThe line is empty\.\n/);
  // a failed read and an error answer keep the pill as it is and still read again
  for (const answer of [new Error('down'), { error: 'test line error' }]) {
    const down = drawer(answer, '', { pill: fakePill() });
    await down.pollPill();
    assert.equal(down.els.hdtestline.hidden, true);
    assert.deepEqual(down.delays, [10000]);
  }
  // the page has the pill in the header, hidden until the first answer
  assert.match(await pageText(), /<span class="hdusage" id="hdusage"><\/span>\s*<button class="hdtl" id="hdtestline" hidden /);
});

/** A made-up worker of GET /api/workers: `mini` holds 6 of 6 cores for the job 4242-7-1, seen 3 s ago. */
const wWorker = (o) => ({ name: 'mini', os: 'darwin', budget: 6, held: 6, polling: false, seenAt: Date.now() - 3000, off: false,
  jobs: ['4242-7-1'], ...o });
/** A made-up job of GET /api/workers. */
const wJob = (o) => ({ id: '4242-7-1', pid: 4242, worker: 'mini', project: 'acme-web', suite: 'full', part: 2, parts: 2, state: 'run',
  since: 1, ...o });
const wLine = (runs) => ({ cores: 14, budget: 10, used: 8, oldSlots: 0, waitingRuns: 0, tickets: runs.length ? [{ number: 1 }] : [], runs });
const wRun = (o) => ({ place: 1, project: 'acme-web', slug: null, folder: null, suite: 'full', pid: 4242, parts: 2, running: 1, waiting: 0,
  cores: 2, need: null, inLineMs: null, ...o });

test('the Test line drawer with test workers: the section, remote parts, remote-only rows, failed reads and one timer', async () => {
  const workers = { port: null, workers: [wWorker({})], jobs: [wJob({})] };
  const d = drawer(wLine([wRun({})]), 'acme-web', { workers, suite: { branches: [branchRow({})] } });
  await d.render();
  const h = d.body.innerHTML;
  const at = (s) => h.indexOf(s);
  assert.ok(at('</table>') < at('<b>Test workers</b>') && at('<b>Test workers</b>') < at('<b>Branch suites</b>'),
    'the section is between the line table and Branch suites');
  assert.match(h, /<td>runs 1 of 2 parts \(2 cores\), 1 of 2 parts on mini<\/td>/);
  assert.match(h, /<td>mini<\/td><td class="tl-nowrap">darwin<\/td><td class="tl-nowrap">6\/6<\/td><td class="tl-nowrap" title="not measured yet">–<\/td><td>acme-web full 2\/2<\/td><td class="tl-nowrap">3 s ago<\/td><td class="tl-nowrap">on<\/td>/);
  await d.render();
  assert.equal(d.live.size, 1, 'one timer');
  // no local ticket: the remote-only row, no "The line is empty."
  const only = drawer(wLine([]), 'acme-web', { workers: { ...workers, jobs: [wJob({ part: 1, parts: 1 })] } });
  await only.render();
  const oh = only.body.innerHTML;
  assert.doesNotMatch(oh, /The line is empty\./);
  assert.match(oh, /<tr class="tl-run"><td class="tl-nowrap">remote<\/td><td>acme-web<\/td><td>full<\/td><td>1 of 1 part on mini<\/td>/);
  assert.doesNotMatch(oh, /waits, needs/);
  // a remote-only run of a hidden project: counted in the hidden runs line, not as waiting, not drawn
  const hid = drawer(wLine([]), 'demo-api', { workers: { ...workers, jobs: [wJob({ part: 1, parts: 1 })] } });
  await hid.render();
  assert.match(hid.body.innerHTML, /1 run of projects the picker hides \(acme-web\): 0 cores</);
  assert.doesNotMatch(hid.body.innerHTML, />remote<\/td>/);
  assert.match(hid.body.innerHTML, /<td>\+1 hidden<\/td>/);
  // a failed read and a 404 answer: the line and the suites still draw, the section is one line
  for (const answer of [new Error('down'), { error: 'not found' }]) {
    const f = drawer(wLine([wRun({})]), '', { workers: answer, suite: { branches: [branchRow({})] } });
    await f.render();
    assert.match(f.body.innerHTML, /<td>runs 1 of 2 parts \(2 cores\)<\/td>/);
    assert.match(f.body.innerHTML, /Test workers: the dashboard did not answer\./);
    assert.match(f.body.innerHTML, /<b>Branch suites<\/b>/);
  }
  // an empty worker list: no section
  const none = drawer(wLine([wRun({})]), '', { workers: { port: null, workers: [], jobs: [] } });
  await none.render();
  assert.doesNotMatch(none.body.innerHTML, /Test workers/);
});

test('the Test line drawer: a status line under the run of its part, the log at the end, the picker filter and escaped text', async () => {
  const st = { phase: 'test', elapsedMs: 95000, cpu: 180, rssKb: 2048, procs: 5, pass: 37, fail: 0, skip: 0, files: [], fileCount: 0, silentMs: 4000, warn: false, ageMs: 0 };
  const r = wRun({});
  const j = { number: 1, pid: r.pid, project: r.project, suite: 'full', part: 1, parts: 2, status: st };
  const live = { jobs: [j, { ...j, pid: r.pid + 1, suite: 'other' }], log: [{ at: 1000, project: 'acme-web', text: 'first <b>' }, { at: 2000, project: 'acme-web', text: 'second' },
    { at: 3000, project: 'demo-api', text: 'hidden one' }] };
  const d = drawer(wLine([r]), 'acme-web', { live });
  await d.render();
  const h = d.body.innerHTML;
  assert.match(h, /<\/td><\/tr><tr class="tl-wstatus"><td colspan="5">acme-web full 1\/2 · test 95 s · cpu 180% · mem 2 MB · 5 procs · tests 37 passed, 0 failed · last output 4 s ago<\/td><\/tr>/);
  assert.equal((h.match(/tl-wstatus/g) || []).length, 1, 'a part of another run is not drawn here');
  assert.match(h, /<b>This Mac log<\/b>.*<pre class="tl-log">[\d:]{8} second\n[\d:]{8} first &lt;b&gt;<\/pre><\/div>$/s);
  assert.doesNotMatch(h, /hidden one/);
  const warn = drawer(wLine([r]), '', { live: { jobs: [{ ...j, status: { ...st, warn: true } }], log: [] } });
  await warn.render();
  assert.match(warn.body.innerHTML, /<tr class="tl-wstatus tl-warn"><td colspan="5">/);
  assert.doesNotMatch(warn.body.innerHTML, /This Mac log/);
});

test('the Test line header pill with test workers: the worker cores, the off count, the title line and one timer', async () => {
  const line = wLine([wRun({ running: 1, cores: 8 })]);
  const d = drawer(line, '', { pill: fakePill(), workers: { workers: [wWorker({})], jobs: [wJob({})] } });
  await d.pollPill();
  const pill = d.els.hdtestline;
  assert.match(pill.innerHTML, /<\/svg>8\/10 · workers 6\/6$/);
  assert.match(pill.title, /\nTest workers:\nmini \(darwin\): 6\/6 cores, 1 part, seen 3 s ago\nClick: open the test line$/);
  await d.pollPill();
  assert.equal(d.live.size, 1, 'one timer');
  assert.deepEqual(d.delays, [10000, 10000]);
  // an off worker that still holds a job
  const off = drawer(line, '', { pill: fakePill(), workers: { workers: [wWorker({ off: true })], jobs: [wJob({})] } });
  await off.pollPill();
  assert.match(off.els.hdtestline.innerHTML, /<\/svg>8\/10 · workers 6\/6 \(1 off\)$/);
  assert.ok(!off.els.hdtestline.set.has('warn'), 'no wait and no refusal: no mark');
  // a worker that refused a part 3 min ago: the count on the pill, the warn mark (also with no wait), and the title part
  const refused = drawer(line, '', { pill: fakePill(), workers: { workers: [wWorker({ refused: { reason: 'origin not allowed', project: 'acme-web',
    at: Date.now() - 180_000 } })], jobs: [wJob({})] } });
  await refused.pollPill();
  assert.match(refused.els.hdtestline.innerHTML, /<\/svg>8\/10 · workers 6\/6 · 1 refused$/);
  assert.ok(refused.els.hdtestline.set.has('warn'), 'a refusal marks the pill');
  assert.match(refused.els.hdtestline.title, /seen 3 s ago, last refusal 3 min 0 s ago: origin not allowed \(acme-web\); the part ran here\n/);
  // an empty local line with a part on a worker: the title names the remote run, not "The line is empty."
  const remote = drawer(wLine([]), '', { pill: fakePill(), workers: { workers: [wWorker({})], jobs: [wJob({ part: 1, parts: 1 })] } });
  await remote.pollPill();
  assert.doesNotMatch(remote.els.hdtestline.title, /The line is empty/);
  assert.match(remote.els.hdtestline.title, /\nremote acme-web · full · 1 of 1 part on mini\nTest workers:\n/);
  // no live worker, and a failed read: the line part only
  for (const workers of [{ workers: [wWorker({ off: true, jobs: [], held: 0 })], jobs: [] }, new Error('down')]) {
    const p = drawer(line, '', { pill: fakePill(), workers });
    await p.pollPill();
    assert.match(p.els.hdtestline.innerHTML, /<\/svg>8\/10$/);
    assert.doesNotMatch(p.els.hdtestline.title, /Test workers/);
  }
});

test('POST /api/workers/switch from another site is refused and writes no switch file', async () => {
  const file = path.join(home, '.claude', 'pipeline-dashboard', 'test-workers-off.json');
  assert.equal(await raw('POST', '/api/workers/switch', { Host: `127.0.0.1:${port}`, Origin: 'https://evil.example',
    'Content-Type': 'text/plain' }, JSON.stringify({ name: 'mini', on: false })), 403);
  assert.equal(existsSync(file), false);
});
