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
  readFileSync(new URL('./workers-view.js', import.meta.url), 'utf8').replaceAll(/^export /gm, '') +
  readFileSync(new URL('./worker-alarm.js', import.meta.url), 'utf8').replaceAll(/^export /gm, '') +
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
  const body = { innerHTML: '', buttons: [], links: [], folds: [], querySelectorAll(sel) {
    if (sel === 'details[data-tlfold]') {
      body.folds = [...body.innerHTML.matchAll(/<details data-tlfold="([^"]*)"( open)?>/g)]
        .map((m) => { const f = { dataset: { tlfold: m[1] }, open: !!m[2] }; f.addEventListener = (e, fn) => { f[e] = fn; }; return f; });
      return body.folds;
    }
    if (sel === 'button[data-tlpill]') {
      body.pills = [...body.innerHTML.matchAll(/<button type="button" class="chip[^"]*" data-tlpill="([^"]*)" aria-pressed="(true|false)"/g)]
        .map((m) => { const p = { dataset: { tlpill: m[1] }, on: m[2] === 'true' }; p.addEventListener = (e, fn) => { p[e] = fn; }; return p; });
      return body.pills;
    }
    if (sel === 'button[data-tlupdate]') {
      body.updates = [...body.innerHTML.matchAll(/<button type="button" class="tl-doupdate" data-tlupdate="([^"]*)"/g)]
        .map((m) => { const b = { dataset: { tlupdate: m[1] } }; b.addEventListener = (e, fn) => { b[e] = fn; }; return b; });
      return body.updates;
    }
    if (sel === 'button[data-tlforget]') return [];
    if (sel === 'button[data-tldismiss]') {
      body.dismisses = [...body.innerHTML.matchAll(/data-tldismiss="([^"]*)"/g)]
        .map((m) => { const b = { dataset: { tldismiss: m[1] } }; b.addEventListener = (e, fn) => { b[e] = fn; }; return b; });
      return body.dismisses;
    }
    if (sel === '[data-open]') {
      body.links = [...body.innerHTML.matchAll(/<span class="plink"[^>]* data-open="([^"]*)"/g)]
        .map((m) => { const a = { dataset: { open: m[1] } }; a.addEventListener = (e, fn) => { a[e] = fn; }; return a; });
      return body.links;
    }
    body.buttons = [...body.innerHTML.matchAll(/<button class="tl-runnow" data-project="([^"]*)" data-branch="([^"]*)"[^>]*>/g)]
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
    if (url === '/api/workers/update') { posts.push(JSON.parse(init.body)); return reply(o.update ?? { ok: true }); }
    if (url === '/api/workers/dismiss') { posts.push(JSON.parse(init.body)); return reply(o.dismiss ?? { ok: true }); }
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
  assert.match(h, /<div class="tl-pills"><button type="button" class="chip tl-busy" data-tlpill="" aria-pressed="false" title="cores in use · budget 10 of 14 cores">This Mac <b>10\/10<\/b><\/button><\/div>/);
  assert.equal((h.match(/<li/g) || []).length, 2, 'acme-web and the run with no project');
  assert.match(h, /runs 4 of 12 parts \(8 cores\), 8 wait/);
  assert.match(h, /<b>Running<\/b> <span class="dim">1<\/span>.*acme-web.*<b>Waiting<\/b> <span class="dim">1<\/span>.*waits, needs 1 core · in line 1 min 12 s</s);
  assert.match(h, /1 run of projects the picker hides \(demo-api\): 2 cores</);
  // every run hidden: no empty table, and the line names the projects and the waiting runs
  const none = drawer({ ...line, runs: line.runs.filter((r) => r.project) }, 'other-app');
  await none.render();
  const nh = none.body.innerHTML;
  assert.doesNotMatch(nh, /<b>(Running|Waiting)<\/b>/, 'no empty list');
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
  assert.match(empty.body.innerHTML, /<button type="button" class="chip" [^>]*>This Mac <b>0\/10<\/b>/, 'an idle Mac is not marked busy');
  const onlyOld = drawer({ ...line, used: 5, oldSlots: 1, tickets: [], runs: [], waitingRuns: 0 }, '');
  await onlyOld.render();
  assert.match(onlyOld.body.innerHTML, /No ticket in the line: only old slot files hold cores\./);
  assert.doesNotMatch(onlyOld.body.innerHTML, /The line is empty/);
  const e = drawer({ error: 'test line error' }, '');
  await e.render();
  assert.match(e.body.innerHTML, /did not answer/);
  const old = drawer({ ...line, oldSlots: 2 }, '');
  await old.render();
  assert.match(old.body.innerHTML, />2 old slot files \(projects not upgraded\)</);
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
  assert.match(h, /<b>acme-web<\/b> <span class="plink" role="button" tabindex="0" data-open="acme-web\/20261212-000000-demo" title="open the plan 20261212-000000-demo">demo<\/span>/);
  assert.match(h, /<b>acme-web<\/b> <span class="dim" title="sprint-x">sprint-x<\/span>/, 'a worktree with no plan row stays plain text');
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
  assert.match(h, /<b>acme-web<\/b> <span class="plink"[^>]* data-open="acme-web\/wt\.sprint-x" title="open the worktree sprint-x">sprint-x<\/span>/, 'the worktree row');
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
    assert.match(h, /<li class="tl-item"><div class="tl-main"><span title="tip abcdef1">acme-web <b>sprint\/lang-demo<\/b><\/span><\/div><div class="tl-side"><span class="tl-redrow">red<\/span><\/div><button.*?<\/button><div class="tl-why dim"><span class="tl-file" title="test\/a\.test\.mjs:12">a\.test\.mjs:12<\/span> · 1 fail: test\/a\.test\.mjs:12<\/div><\/li>/,
      name + ': the red row, the tip in the title, the failed file by its name with the full path in the title');
    assert.ok(h.indexOf('sprint/lang-demo') < h.indexOf('data-tlfold="suites"'), name + ': the red branch stands above the fold');
    assert.match(h, /<details data-tlfold="suites"><summary>2 other branches <span class="dim">1 green · 1 running<\/span><\/summary>/, name + ': the others are in a closed fold');
    assert.doesNotMatch(h, /demo-api/, name + ': the picker hides demo-api');
    assert.match(h, /<b>sprint\/old-demo<\/b>/, name + ': the row of the merge-back run shows');
    assert.deepEqual(d.body.buttons.map((b) => b.dataset), [{ project: 'acme-web', branch: 'sprint/lang-demo' },
      { project: 'acme-web', branch: 'main' }], name + ': one ▶ Run now per shown row, none on the merge-back row');
  }
  // all projects: the running branch of demo-api shows
  const all = drawer(emptyLine, '', { suite });
  await all.render();
  assert.match(all.body.innerHTML, /<span class="dim">running<\/span>/);
  // a click posts the project and the branch, and draws again
  const ok = drawer(emptyLine, 'acme-web', { suite });
  await ok.render();
  await ok.body.buttons[0].click();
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
  assert.match(long.body.innerHTML, new RegExp('<div class="tl-why dim"><span class="tl-file" title="apps/dashboard/features/test-line/branch-suite\\.test\\.mjs:120">' +
    'branch-suite\\.test\\.mjs:120</span>, <span class="tl-file" title="test/&lt;b&gt;\\.test\\.mjs">&lt;b&gt;\\.test\\.mjs</span> · ' +
    'flaky: <span class="tl-file" title="apps/dashboard/test/features\\.test\\.mjs">features\\.test\\.mjs</span></div>'));
});

test('the Test line drawer: the branches with a problem stand above the fold, red first; no problem and one branch', async () => {
  const emptyLine = { cores: 14, budget: 10, used: 0, oldSlots: 0, tickets: [], runs: [] };
  const html = async (branches) => { const d = drawer(emptyLine, '', { suite: { branches } }); await d.render(); return d.body.innerHTML; };
  const ended = Date.now() - 76 * 60000;
  const h = await html([branchRow({ branch: 'a', result: 'stopped' }), branchRow({ branch: 'b', result: 'flaky' }), branchRow({ branch: 'c', result: 'red', running: true, endedAt: ended }),
    branchRow({ branch: 'd', result: 'skipped' }), branchRow({ branch: 'e', result: null, queued: true }), branchRow({ branch: 'f', result: null })]);
  const [above, below] = h.split('data-tlfold="suites"');
  const names = (s) => [...s.matchAll(/acme-web <b>(.)<\/b>/g)].map((m) => m[1]);
  assert.match(above, /<b>Branch suites<\/b> <span class="dim">3 to look at<\/span>/);
  assert.deepEqual(names(above), ['c', 'b', 'a']);
  assert.match(above, /<span class="tl-redrow">red, running<\/span> <span class="dim">1 h ago<\/span>/);
  assert.match(below, /3 other branches <span class="dim">1 skipped · 1 queued · 1 no run yet</);
  assert.deepEqual(names(below), ['d', 'e', 'f']);
  const good = await html([branchRow({})]);
  assert.match(good, /<span class="dim">no problem<\/span>/);
  assert.match(good, /<summary>1 branch <span class="dim">1 green</);
});

test('the Test line drawer: an open fold stays open over the 5 s redraw, and a closed one stays closed', async () => {
  const d = drawer({ cores: 14, budget: 10, used: 0, oldSlots: 0, tickets: [], runs: [] }, '', { suite: { branches: [branchRow({})] } });
  await d.render();
  const fold = () => d.body.folds.find((f) => f.dataset.tlfold === 'suites');
  assert.equal(fold().open, false);
  fold().open = true; fold().toggle();
  await d.render();
  assert.equal(fold().open, true, 'the redraw keeps it open');
  fold().open = false; fold().toggle();
  await d.render();
  assert.equal(fold().open, false);
});

test('the Test line drawer: the focus goes back to the same control after a redraw', async () => {
  const d = drawer({ cores: 14, budget: 10, used: 0, oldSlots: 0, tickets: [], runs: [] }, '', { suite: { branches: [branchRow({})] } });
  const focused = [];
  const el = (key) => ({ dataset: {}, parentElement: { dataset: { tlfold: key } }, focus: () => focused.push(key) });
  const query = d.body.querySelectorAll;
  d.body.querySelectorAll = (sel) => (sel.startsWith('summary') ? [el('workers'), el('suites')] : query(sel));
  await d.render();
  assert.deepEqual(focused, [], 'no focus in the drawer: nothing takes it');
  d.body.ownerDocument = { activeElement: el('suites') };
  await d.render();
  assert.deepEqual(focused, ['suites']);
});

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
  assert.ok(at('<b>Running</b>') < at('<b>Branch suites</b>') && at('<b>Branch suites</b>') < at('<b>Test workers</b>'),
    'the runs, then the branch suites, then the workers');
  assert.ok(at('<button type="button" class="chip tl-busy" data-tlpill="mini" aria-pressed="false">mini <b>6/6</b></button>') > 0 && at('class="tl-pills"') < at('<b>Running</b>'), 'the worker pills are at the top');
  assert.ok(at('>This Mac <b>') < at('>mini <b>'), 'this Mac is the first pill');
  assert.match(h, /<summary>runs 1 of 2 parts \(2 cores\), 1 of 2 parts on mini<\/summary>/);
  assert.match(h, /<td>mini<\/td><td class="tl-nowrap">darwin<\/td><td class="tl-nowrap">6\/6<\/td><td class="tl-nowrap" title="not measured yet">–<\/td><td class="tl-nowrap">3 s ago<\/td><td class="tl-nowrap">on<\/td>/);
  await d.render();
  assert.equal(d.live.size, 1, 'one timer');
  // no local ticket: the remote-only row, no "The line is empty."
  const only = drawer(wLine([]), 'acme-web', { workers: { ...workers, jobs: [wJob({ part: 1, parts: 1 })] } });
  await only.render();
  const oh = only.body.innerHTML;
  assert.doesNotMatch(oh, /The line is empty\./);
  assert.match(oh, /<li class="tl-item tl-run"><div class="tl-main"><b>acme-web<\/b><details data-tlfold="run 4242 acme-web"><summary>on mini<\/summary>.*<div class="tl-side">full<\/div>/);
  assert.doesNotMatch(oh, /waits, needs/);
  // a remote-only run of a hidden project: counted in the hidden runs line, not as waiting, not drawn
  const hid = drawer(wLine([]), 'demo-api', { workers: { ...workers, jobs: [wJob({ part: 1, parts: 1 })] } });
  await hid.render();
  assert.match(hid.body.innerHTML, /1 run of projects the picker hides \(acme-web\): 0 cores</);
  assert.doesNotMatch(hid.body.innerHTML, /<b>Running<\/b>/);
  // a failed read and a 404 answer: the line and the suites still draw, the section is one line
  for (const answer of [new Error('down'), { error: 'not found' }]) {
    const f = drawer(wLine([wRun({})]), '', { workers: answer, suite: { branches: [branchRow({})] } });
    await f.render();
    assert.match(f.body.innerHTML, /<summary>runs 1 of 2 parts \(2 cores\)<\/summary>/);
    assert.match(f.body.innerHTML, /Test workers: the dashboard did not answer\./);
    assert.match(f.body.innerHTML, /<b>Branch suites<\/b>/);
  }
  // an empty worker list: no section
  const none = drawer(wLine([wRun({})]), '', { workers: { port: null, workers: [], jobs: [] } });
  await none.render();
  assert.doesNotMatch(none.body.innerHTML, /Test workers/);
});

test('the Test line drawer: a click on a pill shows only that computer, a second click shows all, and the filter stays over a reload', async () => {
  const pc = { name: 'pc', jobs: [], held: 0, refused: { reason: 'setup failed', project: 'acme-web', at: Date.now() - 1000 } };
  const workers = { workers: [wWorker({}), wWorker(pc)], jobs: [wJob({}), wJob({ id: '9-1-1', pid: 9, project: 'far-app', part: 1, parts: 1 })] };
  const d = drawer(wLine([wRun({}), wRun({ place: 2, project: 'demo-api', pid: 5, parts: 1 })]), '',
    { workers, suite: { branches: [branchRow({})] }, live: { jobs: [], log: [{ at: 1, project: 'acme-web', text: 'line' }] } });
  const click = (name) => d.body.pills.find((p) => p.dataset.tlpill === name).click();
  const shows = () => [...d.body.innerHTML.matchAll(/<li class="tl-item tl-run"><div class="tl-main"><b>([^<]*)</g)].map((m) => m[1]);
  const on = () => d.body.pills.filter((p) => p.on).map((p) => p.dataset.tlpill);
  const has = (s) => d.body.innerHTML.includes(s);
  await d.render();
  assert.deepEqual([shows(), on()], [['acme-web', 'demo-api', 'far-app'], []]);
  const reads = d.reads.length;
  click('mini');
  assert.equal(d.reads.length, reads, 'the click draws at once, with no new read');
  assert.deepEqual([shows(), on()], [['acme-web', 'far-app'], ['mini']], 'a run on two computers shows under both');
  assert.ok(!has('Branch suites') && !has('This Mac log') && !has('setup failed') && has('<td>mini</td>') && !has('<td>pc</td>'));
  await d.render();
  assert.deepEqual([shows(), on()], [['acme-web', 'far-app'], ['mini']], 'the reload keeps the filter');
  click('');
  assert.deepEqual([shows(), on()], [['acme-web', 'demo-api'], ['']]);
  assert.ok(has('This Mac log') && !has('<b>Test workers</b>') && !has('Branch suites'));
  click('pc');
  assert.deepEqual([shows(), on()], [[], ['pc']]);
  assert.ok(has('No test run on pc.') && has('setup failed'));
  // the worker leaves the list: no pill is left to press, so the drawer shows all
  workers.workers.pop();
  await d.render();
  assert.deepEqual([shows(), on()], [['acme-web', 'demo-api', 'far-app'], []]);
  click('mini');
  click('mini');
  assert.deepEqual([shows(), on()], [['acme-web', 'demo-api', 'far-app'], []]);
  assert.ok(has('Branch suites') && has('<b>Test workers</b>'));
});

test('the Test line drawer: the progress of a run with its status line in the fold, the log at the end, the picker filter and escaped text', async () => {
  const st = { phase: 'test', elapsedMs: 95000, cpu: 180, rssKb: 2048, procs: 5, pass: 37, fail: 0, skip: 0, files: [], fileCount: 0, silentMs: 4000, warn: false, ageMs: 0 };
  const r = wRun({});
  const j = { number: 1, pid: r.pid, project: r.project, suite: 'full', part: 1, parts: 2, status: st };
  const live = { jobs: [j, { ...j, pid: r.pid + 1, suite: 'other' }], log: [{ at: 1000, project: 'acme-web', text: 'first <b>' }, { at: 2000, project: 'acme-web', text: 'second' },
    { at: 3000, project: 'demo-api', text: 'hidden one' }] };
  const d = drawer(wLine([r]), 'acme-web', { live });
  await d.render();
  const h = d.body.innerHTML;
  assert.match(h, /<summary>37 passed · runs 1 of 2 parts \(2 cores\)<\/summary><div class="tl-more"><div>runs 1 of 2 parts \(2 cores\)<\/div><div>acme-web full 1\/2 · test 95 s · cpu 180% · mem 2 MB · 5 procs · tests 37 passed, 0 failed · last output 4 s ago<\/div><\/div>/);
  assert.equal((h.match(/cpu 180%/g) || []).length, 1, 'a part of another run is not drawn here');
  assert.match(h, /<div class="tl-side">full <span class="dim">1 min 35 s<\/span><\/div>/);
  assert.match(h, /<details data-tlfold="log"><summary><b>This Mac log<\/b> <span class="dim">2 lines<\/span><\/summary><pre class="tl-log">[\d:]{8} second\n[\d:]{8} first &lt;b&gt;<\/pre><\/details><\/div><\/div>$/s);
  assert.doesNotMatch(h, /hidden one/);
  const warn = drawer(wLine([r]), '', { live: { jobs: [{ ...j, status: { ...st, fail: 2, silentMs: 135000, warn: true } }], log: [] } });
  await warn.render();
  assert.match(warn.body.innerHTML, /<summary><span class="tl-bad">2 failed<\/span> · 37 passed · .* · <span class="tl-warn">no output for 2 min 15 s<\/span><\/summary>/);
  assert.doesNotMatch(warn.body.innerHTML, /This Mac log/);
  // a run on a worker shows the same progress, once: the workers section does not name it again
  const far = drawer(wLine([]), '', { workers: { workers: [wWorker({})], jobs: [wJob({ part: 1, parts: 1, status: st })] } });
  await far.render();
  assert.match(far.body.innerHTML, /<summary>37 passed · on mini<\/summary>/);
  assert.equal((far.body.innerHTML.match(/cpu 180%/g) || []).length, 1);
  // the estimate: of a local run from its job, of a worker run by the job id; a run with a waiting part has none
  const estimate = { total: 90, usualMs: 300000, leftMs: 205000 };
  const est = async (run, jobs, more = {}) => {
    const e = drawer(wLine(run ? [run] : []), '', { live: { jobs, log: [], ...more }, ...(run ? {} : { workers: { workers: [wWorker({})], jobs: [wJob({ part: 1, parts: 1, status: st })] } }) });
    await e.render();
    return /<summary>(.*?)<\/summary>/.exec(e.body.innerHTML)[1];
  };
  const alone = wRun({ parts: 1, running: 1, waiting: 0 });
  assert.equal(await est(alone, [{ ...j, parts: 1, estimate }]), '37 of ~90 tests · ~3 min 25 s left · on this Mac');
  assert.equal(await est(alone, [{ ...j, parts: 1, estimate: { ...estimate, total: 20 } }]), '37 passed · ~3 min 25 s left · on this Mac');
  assert.equal(await est(alone, [{ ...j, parts: 1, estimate, status: { ...st, pass: null, fail: null, skip: null } }]), '~90 tests · ~3 min 25 s left · on this Mac');
  assert.equal(await est(alone, [{ ...j, parts: 1, estimate: null }]), '37 passed · no estimate yet · on this Mac');
  assert.doesNotMatch(await est(wRun({ running: 1, waiting: 1 }), [{ ...j, estimate }]), /left|~/);
  assert.equal(await est(null, [], { remote: { [wJob({}).id]: estimate } }), '37 of ~90 tests · ~3 min 25 s left · on mini');
  const early = drawer(wLine([]), '', { workers: { workers: [wWorker({})], jobs: [wJob({ part: 1, parts: 1, status: { ...st, phase: 'wait', pass: null, fail: null } })] } });
  await early.render();
  assert.match(early.body.innerHTML, /<summary>starting · on mini<\/summary>/);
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

test('the drawer: a click on Update posts the worker name; a refused answer shows its text', async () => {
  const line = { cores: 14, budget: 10, defaultBudget: 10, saved: null, used: 0, oldSlots: 0, waitingRuns: 0, tickets: [], runs: [] };
  const mini = { name: 'mini', os: 'darwin', budget: 6, held: 0, polling: true, seenAt: Date.now(), off: false, jobs: [], speed: null,
    refused: null, version: 'a'.repeat(40), canUpdate: true, updating: false, updateError: null, behind: 1 };
  const o = { workers: { workers: [mini], jobs: [] }, update: { error: 'mini cannot update itself' } };
  const d = drawer(line, '', o);
  await d.render();
  assert.match(d.body.innerHTML, /mini runs old code \(aaaaaaa, 1 change behind\)/);
  await d.body.updates[0].click();
  assert.deepEqual(d.posts, [{ name: 'mini' }]);
  assert.match(d.body.innerHTML, /<div class="tl-suite-msg">mini cannot update itself<\/div>/);
  o.update = { ok: true };
  await d.body.updates[0].click();
  assert.doesNotMatch(d.body.innerHTML, /tl-suite-msg/);
});

test('a test worker that needs the owner: red words in the header pill, also with no live worker, and its line on top of the drawer', async () => {
  const line = { cores: 14, budget: 10, used: 0, oldSlots: 0, waitingRuns: 0, tickets: [], runs: [] };
  const problem = { name: 'mini', kind: 'lost', since: 5, title: 'Test worker mini is not running', text: 'No contact.' };
  const pillEl = () => { const p = fakeBtn(''); p.classList.toggle = (c, on) => (on ? p.set.add(c) : p.set.delete(c)); p.setAttribute = () => {}; return p; };
  const bad = pillEl();
  const d = drawer(line, null, { pill: bad, workers: { workers: [], jobs: [], problems: [problem] } });
  await d.pollPill();
  assert.match(bad.innerHTML, /0\/10 · 1 worker needs you$/);
  assert.equal(bad.set.has('tl-down'), true);
  assert.match(bad.title, /Test worker mini is not running\. No contact\./);
  await d.render();
  assert.match(d.body.innerHTML, /^<div class="tl"><div class="tl-update"><span class="tl-bad"><b>Test worker mini is not running/);
  const good = pillEl();
  await drawer(line, null, { pill: good, workers: { workers: [], jobs: [], problems: [] } }).pollPill();
  assert.doesNotMatch(good.innerHTML, /needs you/);
  assert.equal(good.set.has('tl-down'), false);
});

test('the Test line drawer: Clear of a refused worker posts its name, and a refused answer shows its error', async () => {
  const line = { cores: 14, budget: 10, defaultBudget: 10, saved: null, used: 0, oldSlots: 0, waitingRuns: 0, tickets: [], runs: [] };
  const workers = { port: 4897, workers: [], jobs: [], here: null,
    problems: [{ name: 'mini', kind: 'refused', since: 1000, at: 2000, title: 'Test worker mini cannot run tests of acme-web', text: 'install failed.' }] };
  const o = { workers };
  const d = drawer(line, null, o);
  await d.render();
  await d.body.dismisses[0].click();
  assert.deepEqual(d.posts, [{ name: 'mini' }]);
  o.dismiss = { error: 'mini has no alarm to clear.' };
  await d.body.dismisses[0].click();
  assert.match(d.body.innerHTML, /mini has no alarm to clear\./);
});
