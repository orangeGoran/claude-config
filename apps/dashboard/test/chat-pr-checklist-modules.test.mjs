// Unit tests for the chat, files, PR and checklist modules, with made-up data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { esc } from '../page/js/text.js';
import * as chat from '../features/chat/panel.js';
import * as stream from '../features/chat/stream.js';
import * as composer from '../features/chat/composer.js';
import * as selected from '../features/pr/selected-lines.js';
import * as local from '../features/pr/not-pushed.js';
import * as tabs from '../page/js/pr/tabs.js';
import * as body from '../features/pr/body-sections.js';
import * as prView from '../features/pr/view.js';
import * as merged from '../features/pr/merged-card.js';
import * as sprints from '../features/sprints/sprints.js';
import * as share from '../features/sprints/sprint-share.js';
import * as jump from '../features/contracts-jump/jump-card.js';
import * as view from '../features/checklist/view.js';
import * as panel from '../features/checklist/panel.js';
import { dock } from '../features/checklist/dock.js';
import { icon } from '../page/js/icons.js';
// a plan view (page/js/shell/view.js) whose parts come from the fake byId of a test
const fakeView = (byId, files = {}) => ({ root: byId('detail'), $: byId, id: (n) => n + '-v1', prDraw: null, sig: '', mono: {}, files });

const escA = (s) => esc(String(s)).replace(/"/g, '&quot;');

test('chat identifiers distinguish project, group and lead chats', () => {
  assert.equal(chat.hasChat({ kind: 'wt', sessions: ['x'] }), false);
  assert.equal(chat.chatNoPlan({ group: 'example-team' }), true);
  assert.deepEqual(chat.chatWho({ lead: 'example-app', slug: 'lead' }), { lead: 'example-app', slug: 'lead' });
  assert.equal(chat.chatQs({ project: 'example app', slug: 'one' }), 'project=example%20app&slug=one');
  assert.equal(chat.chatMetaKey({ group: 'example-team' }), 'group:example-team');
});

test('stream formats durations and ticket URLs', () => {
  assert.equal(stream.minutesText(65.9), '1h 05m');
  assert.equal(stream.minutesText(-2), '0m');
  assert.equal(stream.ticketUrl({ number: 7 }, 'https://example.test/issues/'), 'https://example.test/issues/7');
  assert.equal(stream.ticketUrl({ number: 7 }, ''), '');
});

test('composer menu filters and escapes commands of the chat it gets', () => {
  const input = { value: '/pl', selectionStart: 3 };
  const menu = { hidden: true, querySelectorAll: () => [], querySelector: () => null };
  const parts = { cin: input, cmenu: menu };
  const chat = (key) => ({ key, p: { project: key }, menu: { items: [], at: 0, pick: 0 }, $: (n) => parts[n] });
  composer.initChatComposer({ esc, chatMetaKey: (p) => p.project, prDiff: {},
    chatMetas: { a: { commands: [{ name: 'plan', description: '<b>unsafe</b>' }] }, b: { commands: [{ name: 'plugin' }] } } });
  composer.chatMenu(chat('a'));
  assert.match(menu.innerHTML, /\/plan/);
  assert.match(menu.innerHTML, /&lt;b&gt;unsafe&lt;\/b&gt;/);
  assert.doesNotMatch(menu.innerHTML, /<b>unsafe<\/b>/);
  composer.chatMenu(chat('b'));
  assert.match(menu.innerHTML, /\/plugin/);
  assert.doesNotMatch(menu.innerHTML, /\/plan/);
  input.value = '/missing'; input.selectionStart = input.value.length;
  composer.chatMenu(chat('b'));
  assert.equal(menu.hidden, true);
});

test('selected lines module splits decision sheet sections without losing text', () => {
  const text = 'Intro\n<!-- decision-sheet:start -->\n## Decide\nChoice\n## Findings\nMore\n<!-- decision-sheet:end -->';
  const parts = selected.splitPrBody(text);
  assert.equal(parts.pre, 'Intro\n');
  assert.match(parts.dec, /## Decide\nChoice/);
  assert.match(parts.post, /## Findings/);
  assert.equal(parts.pre + parts.dec + parts.post, text);
  assert.deepEqual(selected.splitPrBody('plain'), { pre: 'plain', dec: '', post: '' });
});

test('not-pushed helper recognizes meaningful local changes', () => {
  assert.equal(local.localOn(null), false);
  assert.equal(local.localOn({ d: { ok: true }, pr: [] }), false);
  assert.equal(local.localOn({ d: { ok: true, dirty: 1 }, pr: [] }), true);
  assert.equal(local.localOn({ d: { ok: true, none: true, dirty: 1 }, pr: [] }), false);
});

test('Monaco file view shows an escaped error without loading the editor', async () => {
  const old = globalThis.ResizeObserver;
  globalThis.ResizeObserver = class { observe() {} };
  try {
    const monaco = await import('../features/pr/monaco.js');
    const element = { style: {} };
    monaco.initMonaco({ byId: () => element, view: fakeView(() => element), prDiff: { a: { error: '<b>error</b>' } }, esc });
    monaco.drawFilesView({ key: 'a' });
    assert.match(element.innerHTML, /&lt;b&gt;error&lt;\/b&gt;/);
  } finally { if (old === undefined) delete globalThis.ResizeObserver; else globalThis.ResizeObserver = old; }
});

// monaco.js calls `new ResizeObserver` when it loads: set the stub first, then import it
const loadMonacoModule = async () => {
  const old = globalThis.ResizeObserver;
  globalThis.ResizeObserver = class { observe() {} };
  try { return await import('../features/pr/monaco.js'); }
  finally { if (old === undefined) delete globalThis.ResizeObserver; else globalThis.ResizeObserver = old; }
};
test('saveClosedGroups saves the folded groups as main.js reads them, and never throws', async () => {
  const { saveClosedGroups } = await loadMonacoModule();
  const calls = [];
  saveClosedGroups(new Set(['local']), () => ({ setItem: (k, v) => calls.push([k, v]) }));
  assert.deepEqual(calls, [['dash-closed-groups', '["local"]']]);
  assert.equal(new Set(JSON.parse(calls[0][1])).has('local'), true);
  assert.doesNotThrow(() => saveClosedGroups(new Set(['pr']), () => ({ setItem: () => { throw new Error('quota'); } })));
  assert.doesNotThrow(() => saveClosedGroups(new Set(['pr']), () => { throw new Error('SecurityError'); }));
});

test('monaco.js reads byId and closedGroups only through ctx, and the fold saves through saveClosedGroups', async () => {
  const { readFile } = await import('node:fs/promises');
  const src = await readFile(new URL('../features/pr/monaco.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /(?<!ctx\.)\bbyId\(/);
  assert.doesNotMatch(src, /(?<!ctx\.)\bclosedGroups\b/);
  // the save comes right after the fold toggles the group, so it saves the new state
  assert.match(src, /ctx\.closedGroups\.has\(g\) \? ctx\.closedGroups\.delete\(g\) : ctx\.closedGroups\.add\(g\);\n\s*saveClosedGroups\(ctx\.closedGroups, \(\) => localStorage\);/);
});

// #208: Monaco cancels its own diff work on a repaint and rejects with this error; its stack starts in the CDN script
const CDN = 'https://cdn.jsdelivr.net/npm/monaco-editor@0.52.2/min';
const monacoCancel = () => Object.assign(new Error('Canceled'), { name: 'Canceled',
  stack: 'Error: Canceled\n    at x (' + CDN + '/vs/editor/editor.main.js:1:1)' });
// the real Node.prototype.appendChild throws "Illegal invocation" unless `this` is the head, so the fake records it
const fakeHead = () => {
  const got = [], self = [];
  return { got, self, appendChild(node) { got.push(node); self.push(this); return node; } };
};

test('corsMonacoScripts sets crossorigin only on scripts under the Monaco CDN base, and adds every node', async () => {
  const { corsMonacoScripts } = await loadMonacoModule();
  const head = fakeHead();
  corsMonacoScripts(head, CDN);
  const main = { tagName: 'SCRIPT', src: CDN + '/vs/editor/editor.main.js' };
  assert.equal(head.appendChild(main), main);
  assert.equal(main.crossOrigin, 'anonymous');
  const others = [{ tagName: 'SCRIPT', src: 'https://example.test/x.js' }, { tagName: 'SCRIPT', src: CDN + '-other/x.js' },
    { tagName: 'SCRIPT' }, { tagName: 'LINK', href: CDN + '/vs/editor/editor.main.css' }];
  for (const node of others) {
    assert.equal(head.appendChild(node), node);
    assert.equal(node.crossOrigin, undefined, JSON.stringify(node));
  }
  assert.deepEqual(head.got, [main, ...others]);
  assert.ok(head.self.every((s) => s === head), 'the real appendChild runs with the head as this');
});

test('corsMonacoScripts wraps a head once and ignores a missing head', async () => {
  const { corsMonacoScripts } = await loadMonacoModule();
  const head = fakeHead();
  corsMonacoScripts(head, CDN);
  const wrapped = head.appendChild;
  corsMonacoScripts(head, CDN);
  assert.equal(head.appendChild, wrapped, 'a second call does not wrap the wrapper');
  head.appendChild({ tagName: 'SCRIPT', src: CDN + '/vs/loader.js' });
  assert.equal(head.got.length, 1);
  assert.doesNotThrow(() => corsMonacoScripts(undefined, CDN));
});

test('isMonacoCancel is true only for the Monaco Canceled error whose first frame is Monaco', async () => {
  const { isMonacoCancel } = await loadMonacoModule();
  assert.equal(isMonacoCancel(monacoCancel()), true);
  const page = '    at y (http://127.0.0.1:4899/page/js/main.js:1:1)';
  const named = (message, stack) => Object.assign(new Error(message), { name: 'Canceled', ...(stack === undefined ? {} : { stack }) });
  assert.equal(isMonacoCancel(new Error('boom')), false);
  assert.equal(isMonacoCancel(new Error('Canceled')), false);
  assert.equal(isMonacoCancel(named('Canceled by user', monacoCancel().stack)), false);
  assert.equal(isMonacoCancel(named('Canceled', 'Error: Canceled\n' + page)), false);
  assert.equal(isMonacoCancel(named('Canceled', 'Error: Canceled\n' + page + '\n    at x (' + CDN + '/vs/editor/editor.main.js:1:1)')), false);
  // WebKit (the Shipyard app) writes a frame as fn@url, with no "at " and no header line
  assert.equal(isMonacoCancel(named('Canceled', 'CancellationError@' + CDN + '/vs/editor/editor.main.js:1:1\n@' + CDN + '/vs/editor/editor.main.js:2:2')), true);
  assert.equal(isMonacoCancel(named('Canceled', 'y@http://127.0.0.1:4899/page/js/main.js:1:1\nx@' + CDN + '/vs/editor/editor.main.js:1:1')), false);
  assert.equal(isMonacoCancel(named('Canceled', 'promiseReactionJob@[native code]\nx@' + CDN + '/vs/editor/editor.main.js:1:1')), false);
  // a WebKit frame name can hold a space (global code, module code): it is still the first frame
  assert.equal(isMonacoCancel(named('Canceled', 'global code@http://127.0.0.1:4899/page/js/main.js:1:1\nx@' + CDN + '/vs/editor/editor.main.js:1:1')), false);
  assert.equal(isMonacoCancel(named('Canceled', 'module code@http://127.0.0.1:4899/page/js/main.js:1:1\nx@' + CDN + '/vs/editor/editor.main.js:1:1')), false);
  for (const value of ['Canceled', null, undefined]) {
    assert.doesNotThrow(() => isMonacoCancel(value));
    assert.equal(isMonacoCancel(value), false);
  }
});

test('watchMonacoCancel hides only the Monaco Canceled error, once per window', async () => {
  const { watchMonacoCancel } = await loadMonacoModule();
  const fakeWin = () => { const on = {}; return { on, addEventListener: (name, fn) => { (on[name] ||= []).push(fn); } }; };
  const fire = (fn, key, value) => { let hidden = false; fn({ [key]: value, preventDefault: () => { hidden = true; } }); return hidden; };
  const win = fakeWin();
  watchMonacoCancel(win);
  watchMonacoCancel(win);
  assert.equal(win.on.unhandledrejection.length, 1);
  assert.equal(win.on.error.length, 1);
  const [rej] = win.on.unhandledrejection, [err] = win.on.error;
  assert.equal(fire(rej, 'reason', monacoCancel()), true);
  assert.equal(fire(rej, 'reason', new Error('boom')), false);
  assert.equal(fire(rej, 'reason', undefined), false);
  assert.equal(fire(err, 'error', monacoCancel()), true);
  assert.equal(fire(err, 'error', new TypeError('x')), false);
  const other = fakeWin();
  watchMonacoCancel(other);
  assert.equal(other.on.unhandledrejection.length, 1);
  assert.equal(other.on.error.length, 1);
});

test('loadMonaco adds the guard and the CORS wrapper before it makes the loader tag, with crossorigin before src', async () => {
  const { readFile } = await import('node:fs/promises');
  const src = await readFile(new URL('../features/pr/monaco.js', import.meta.url), 'utf8');
  const fn = src.slice(src.indexOf('function loadMonaco()'), src.indexOf('export function monoTheme'));
  const at = (text) => { const i = fn.indexOf(text); assert.ok(i >= 0, text); return i; };
  const make = at("document.createElement('script')");
  assert.ok(at('watchMonacoCancel(window)') < make);
  assert.ok(at('corsMonacoScripts(document.head, MONACO)') < make);
  assert.ok(make < at("sc.crossOrigin = 'anonymous'"));
  assert.ok(at("sc.crossOrigin = 'anonymous'") < at("sc.src = MONACO + '/vs/loader.js'"));
});

// A fake page for drawFilesView: each element keeps its listeners and its focus count, and v.innerHTML keeps the
// drawn HTML. Every file is binary, so no editor loads and no request goes out.
const fakeEl = (extra = {}) => {
  const on = {};
  return { style: {}, dataset: {}, innerHTML: '', textContent: '', scrollTop: 0, focused: 0, on,
    addEventListener: (name, fn) => { (on[name] ||= []).push(fn); }, focus() { this.focused++; }, setSelectionRange() {},
    querySelector: () => null, querySelectorAll: () => [], ...extra };
};
async function drawFakeFiles(files, closedDirs, lists = {}, extraCtx = {}) {
  const monaco = await loadMonacoModule();
  const pdbody = fakeEl(), els = {};
  els.prview = fakeEl({ querySelector: (sel) => (sel === '.pdbody' ? pdbody : null), querySelectorAll: (sel) => lists[sel] || [] });
  const p = { key: 'ex/demo', project: 'example-app', slug: 'demo', pr: { number: 7 } };
  const viewed = {}, isViewed = (_p, f) => !!(viewed.k && viewed.k[f.path] === f.hash);
  const ctx = { byId: (id) => (els[id] ||= fakeEl()), esc, escA, prDiff: { [p.key]: { files } }, prLocal: { [p.key]: { fresh: {} } },
    viewFiles: () => files, localStrip: () => '', prFile: {}, syncUrl() {}, prClosedDirs: { [p.key]: new Set(closedDirs) },
    prFileQ: {}, localShow: 'all', closedGroups: new Set(), FRESH_MS: 1000, isViewed, isRecheck: () => false,
    marksText: () => '', diffSplit: false, diffFull: false, bindStrip() {}, marksKey: () => 'k', prViewed: viewed, prRecheck: {},
    saveViewed() {}, saveRecheck() {}, narrowDiff: () => false, watchNarrow: () => () => {}, ...extraCtx };
  ctx.view ||= fakeView(ctx.byId);
  monaco.initMonaco(ctx);
  monaco.drawFilesView(p);
  return { els, viewed, html: els.prview.innerHTML };
}
const binFile = (path, where) => ({ path, where, st: 'M', hunks: [], binary: true, add: 1, del: 0, n: 1, hash: 'h-' + path });

test('the file list moves the focus with the arrow keys and gives no page error', async () => {
  const before = globalThis.document;
  globalThis.document = { activeElement: null };
  try {
    const { els, html } = await drawFakeFiles([binFile('src/a.js'), binFile('src/b.js')], []);
    // the file list divider has its ARIA value, also with no window (widthShare() gives 0)
    const tsplit = html.match(/<div class="tsplit"[^>]*>/)[0];
    assert.match(tsplit, /aria-valuemin="0"/);
    assert.match(tsplit, /aria-valuemax="100"/);
    assert.match(tsplit, /aria-valuenow="0"/);
    const rowA = fakeEl(), rowB = fakeEl();
    els.ptree.querySelectorAll = (sel) => (sel === '.pf' ? [rowA, rowB] : []);
    const keydown = els.ptree.on.keydown[0];
    globalThis.document.activeElement = rowA;
    keydown({ key: 'ArrowDown', preventDefault() {} });
    assert.equal(rowB.focused, 1);
    globalThis.document.activeElement = rowB;
    keydown({ key: 'ArrowUp', preventDefault() {} });
    assert.equal(rowA.focused, 1);
    globalThis.document.activeElement = rowA;
    keydown({ key: 'ArrowUp', preventDefault() {} });   // up from the first row goes to the search box
    assert.equal(els.pfq.focused, 1);
  } finally { globalThis.document = before; }
});

test('the file list divider starts at the saved file list width as a share of the window width', async () => {
  const before = globalThis.document, hadWidth = 'innerWidth' in globalThis, width = globalThis.innerWidth;
  globalThis.document = { activeElement: null };
  globalThis.innerWidth = 1000;
  try {
    const { html } = await drawFakeFiles([binFile('src/a.js')], [], {}, { treeWidth: 250 });
    assert.match(html.match(/<div class="tsplit"[^>]*>/)[0], /aria-valuenow="25"/);
  } finally {
    globalThis.document = before;
    if (hadWidth) globalThis.innerWidth = width; else delete globalThis.innerWidth;
  }
});

test('a folder in both groups folds and marks viewed only in its own group', async () => {
  const before = globalThis.document;
  globalThis.document = { activeElement: null };
  try {
    const files = [binFile('src/a.js', 'local'), binFile('src/b.js', 'pr')];
    const box = fakeEl({ dataset: { seendir: 'src', seengrp: 'local' }, checked: true });
    const prBox = fakeEl({ dataset: { seendir: 'src', seengrp: 'pr' }, checked: true });
    const { html, viewed } = await drawFakeFiles(files, ['local:src'], { '[data-seendir]': [box, prBox] });
    // the folded "src" of "Not in the PR yet" hides a.js; the "src" of the PR group stays open and shows b.js
    assert.match(html, /data-dir="local:src"><span class="chev"><svg class="ico solo"[^>]*><path d="M9\.5 6l6 6-6 6"/);
    assert.match(html, /data-dir="pr:src"><span class="chev"><svg class="ico solo"[^>]*><path d="M6 9\.5l6 6 6-6"/);
    assert.doesNotMatch(html, /data-file="src\/a\.js"/);
    assert.match(html, /data-file="src\/b\.js"/);
    assert.match(html, /data-seendir="src" data-seengrp="local"/);
    box.on.change[0]();
    assert.deepEqual(viewed.k, { 'src/a.js': 'h-src/a.js' });
    // the redraw of the boxes counts each group alone: b.js of the PR group is not viewed
    assert.equal(box.checked, true);
    assert.equal(prBox.checked, false);
  } finally { globalThis.document = before; }
});

test('a click on a file group folds it and saves the folded groups', async () => {
  const before = globalThis.document, beforeStore = globalThis.localStorage, saved = [];
  globalThis.document = { activeElement: null };
  globalThis.localStorage = { setItem: (k, v) => saved.push([k, v]) };
  try {
    const row = fakeEl({ dataset: { grp: 'local' } });
    await drawFakeFiles([binFile('src/a.js', 'local'), binFile('src/b.js', 'pr')], [], { '[data-grp]': [row] });
    row.on.click[0]();
    assert.deepEqual(saved, [['dash-closed-groups', '["local"]']]);
  } finally {
    globalThis.document = before;
    if (beforeStore === undefined) delete globalThis.localStorage; else globalThis.localStorage = beforeStore;
  }
});

test('narrowDiff is true only when the window matches the 600 px query', async () => {
  const { narrowDiff, NARROW_DIFF } = await import('../features/pr/diff.js');
  assert.equal(NARROW_DIFF, '(max-width:600px)');
  assert.equal(narrowDiff({ matchMedia: (q) => ({ matches: q === '(max-width:600px)' }) }), true);
  assert.equal(narrowDiff({ matchMedia: () => ({ matches: false }) }), false);
  assert.equal(narrowDiff({}), false);
});

test('watchNarrow calls back on a width change and its remover removes the same listener', async () => {
  const { watchNarrow } = await import('../features/pr/diff.js');
  const added = [], removed = [];
  let asked = '';
  const win = { matchMedia: (q) => { asked = q; return {
    addEventListener: (name, fn) => added.push([name, fn]), removeEventListener: (name, fn) => removed.push([name, fn]) }; } };
  let calls = 0;
  const off = watchNarrow(() => { calls++; }, win);
  assert.equal(asked, '(max-width:600px)');
  assert.equal(added.length, 1);
  assert.equal(added[0][0], 'change');
  added[0][1]({ matches: true });
  assert.equal(calls, 1);
  off();
  assert.deepEqual(removed, [['change', added[0][1]]]);
  assert.doesNotThrow(() => watchNarrow(() => {}, {})());
});

// A fake page for the width redraw: byId reads a map the test can empty, and the files list can grow.
function widthHarness(files, state = {}) {
  const pdbody = fakeEl();
  const els = { prview: fakeEl({ querySelector: (sel) => (sel === '.pdbody' ? pdbody : null) }), ptree: fakeEl(), pfq: fakeEl(), ptrows: fakeEl(), pfcount: fakeEl() };
  const p = { key: 'ex/width', project: 'example-app', slug: 'width', pr: { number: 9 } };
  const rec = { cbs: [], watched: 0, removed: 0, draws: 0 };
  const ctx = { byId: (id) => els[id], esc, escA, prDiff: { [p.key]: { files } }, prLocal: { [p.key]: { fresh: {} } },
    viewFiles: () => { rec.draws++; return files; }, localStrip: () => '', prFile: {}, syncUrl() {}, prClosedDirs: {},
    prFileQ: {}, localShow: 'all', closedGroups: new Set(), FRESH_MS: 1000, isViewed: () => false, isRecheck: () => false,
    marksText: () => '', diffSplit: true, diffFull: false, bindStrip() {}, marksKey: () => 'k', prViewed: {}, prRecheck: {},
    saveViewed() {}, saveRecheck() {}, narrowDiff: () => true,
    watchNarrow: (cb) => { rec.watched++; rec.cbs.push(cb); return () => { rec.removed++; }; } };
  ctx.view = fakeView((id) => els[id], state);
  return { els, p, rec, ctx };
}

test('a width change draws Files changed again, once per listener, and not when the view is gone', async () => {
  const before = globalThis.document;
  globalThis.document = { activeElement: null };
  try {
    const monaco = await loadMonacoModule();
    const files = [binFile('src/a.js')];
    const { els, p, rec, ctx } = widthHarness(files);
    monaco.initMonaco(ctx);
    monaco.drawFilesView(p);
    monaco.drawFilesView(p);
    assert.equal(rec.watched, 1);
    files.push(binFile('src/width-new.js'));
    rec.cbs[0]();
    assert.match(els.prview.innerHTML, /width-new\.js/);
    const draws = rec.draws;
    delete els.ptree;
    assert.doesNotThrow(() => rec.cbs[0]());
    assert.equal(rec.draws, draws);
  } finally { globalThis.document = before; }
});

test('a width change waits while an input method builds a word in the file search', async () => {
  const before = globalThis.document;
  globalThis.document = { activeElement: null };
  try {
    const monaco = await loadMonacoModule();
    const { els, p, rec, ctx } = widthHarness([binFile('src/a.js')]);
    monaco.initMonaco(ctx);
    monaco.drawFilesView(p);
    const draws = rec.draws;
    els.pfq.on.compositionstart.at(-1)();
    rec.cbs[0]();
    assert.equal(rec.draws, draws);
    // the box holds the finished word; its input event has not come yet (Safari sends it after compositionend)
    els.pfq.value = '日本';
    els.pfq.on.compositionend.at(-1)();
    assert.equal(rec.draws, draws + 1);
    assert.equal(ctx.prFileQ[p.key], '日本');
  } finally { globalThis.document = before; }
});

test('a new ctx removes the width listener of the old one in the same view', async () => {
  const before = globalThis.document;
  globalThis.document = { activeElement: null };
  try {
    const monaco = await loadMonacoModule();
    const one = widthHarness([binFile('src/a.js')]), two = widthHarness([binFile('src/b.js')], one.ctx.view.files);
    monaco.initMonaco(one.ctx);
    monaco.drawFilesView(one.p);
    monaco.initMonaco(two.ctx);
    monaco.drawFilesView(two.p);
    assert.equal(one.rec.removed, 1);
    assert.equal(two.rec.cbs.length, 1);
  } finally { globalThis.document = before; }
});

// A fake scroll box over table rows of 20 px; each row is [old line number, new line number], null = a hunk header.
function fakeTable(rows) {
  const body = { scrollTop: 0, getBoundingClientRect: () => ({ top: 100 }) };
  const trs = rows.map((nums, i) => ({
    getBoundingClientRect: () => ({ top: 100 + i * 20 - body.scrollTop, bottom: 100 + (i + 1) * 20 - body.scrollTop }),
    querySelectorAll: (sel) => (sel === 'td.ln' && nums ? nums.map((t) => ({ textContent: t })) : []) }));
  body.reads = 0;   // how often the rows of the table were collected
  const tab = { querySelectorAll: (sel) => { if (sel !== 'tr') return []; body.reads += 1; return trs; } };
  body.querySelector = (sel) => (sel === '.dtab' ? tab : null);
  return body;
}

test('a width redraw of the table keeps the top row by its line numbers, not by a share of the height', async () => {
  const { tableTop, toTableRow } = await loadMonacoModule();
  // one column: a removed and an added line are two rows
  const one = fakeTable([null, ['1', '1'], ['2', ''], ['', '2'], ['3', '3'], ['4', '4']]);
  one.scrollTop = 45;   // the row of old line 2 is at the top
  const top = tableTop(one);
  assert.deepEqual(top, { o: '2', n: '' });
  // side by side: the removed and the added line share one row, and the hunk header is at the top
  const two = fakeTable([null, ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4']]);
  assert.equal(toTableRow(two, top), true);
  assert.equal(two.scrollTop, 40);   // row 2 (old line 2) at the top of the box
  // an old line number that no row has: the new one finds the row
  two.scrollTop = 0;
  assert.equal(toTableRow(two, { o: '9', n: '3' }), true);
  assert.equal(two.scrollTop, 60);
  // side by side to one column: a row of removed old 2 and added new 2 goes to the removed line, not below the removed block
  const unified = fakeTable([null, ['1', '1'], ['2', ''], ['3', ''], ['', '2'], ['', '3'], ['4', '4']]);
  assert.equal(toTableRow(unified, { o: '2', n: '2' }), true);
  assert.equal(unified.scrollTop, 40);
  // a hunk header at the top: the next row with a line number is the place
  assert.deepEqual(tableTop(fakeTable([null, ['7', '8']])), { o: '7', n: '8' });
  // no row with these numbers: nothing moves
  two.scrollTop = 5;
  assert.equal(toTableRow(two, { o: '50', n: '51' }), false);
  assert.equal(two.scrollTop, 5);
  // the rows of a drawn table are collected once, not on each scroll frame
  tableTop(one);
  tableTop(one);
  assert.equal(one.reads, 1);
});

test('the place kept over the Loading paint of the whole file is a line or a row, so a width change then keeps it', async () => {
  const { readFile } = await import('node:fs/promises');
  const src = await readFile(new URL('../features/pr/monaco.js', import.meta.url), 'utf8');
  // the held place reads the line and the top row of the old view, not only its pixel top
  assert.match(src, /const now = readPlace\(vw\);\n\s*diffHeld\[p\.key\] = \{ view: fullView, top: topNow, line: now\.line, row: now\.row \};/);
  // the held place is only for the whole-file view it was saved for, and it is dropped when no load runs
  assert.match(src, /if \(!loadingFull\) delete diffHeld\[p\.key\];/);
  assert.match(src, /const heldNow = held && held\.view === view \? held : null;/);
  // a width redraw's own place wins; else the held line goes to Monaco and the held row to the table
  assert.match(src, /const keepLine = hold && typeof hold\.line === 'number' \? hold\.line : heldNow && typeof heldNow\.line === 'number' \? heldNow\.line : null;/);
  assert.match(src, /const keepRow = \(hold && hold\.row\) \|\| \(heldNow && heldNow\.row\) \|\| null;/);
});

test('Monaco shows one column and no minimap when narrow, and a width redraw keeps the top line', async () => {
  const { readFile } = await import('node:fs/promises');
  const src = await readFile(new URL('../features/pr/monaco.js', import.meta.url), 'utf8');
  assert.match(src, /const narrow = !!ctx\.narrowDiff\(\);/);
  assert.match(src, /renderSideBySide: ctx\.diffSplit && !narrow,/);
  assert.match(src, /minimap: \{ enabled: !narrow \}/);
  // a narrow window gives the text the room of the overview ruler and of the old-side line numbers
  assert.match(src, /renderOverviewRuler: !narrow,/);
  assert.match(src, /if \(narrow\) ed\.getOriginalEditor\(\)\.updateOptions\(\{ lineNumbers: 'off', glyphMargin: false \}\);/);
  // the kept line is the exact top (revealLineNearTop moved it up a few lines on each width change),
  // and it comes before the kept pixel top
  assert.match(src, /if \(typeof keepLine === 'number'\) return m\.setScrollTop\(m\.getTopForLineNumber\(keepLine\)\);\n\s*if \(keepTop != null\) return m\.setScrollTop\(keepTop\);/);
  assert.match(src, /function readPlace\(vw\) \{[\s\S]*?getVisibleRanges\(\)[\s\S]*?tableTop\(body\)/);
  assert.match(src, /function widthRedraw\(vw\) \{[\s\S]*?vw\.files\.widthHold = vw\.files\.heldPlace \|\| readPlace\(vw\);[\s\S]*?drawFilesView\(vw\.files\.filesP, vw\);/);
  // a redraw that waits for compositionend reads the place when it starts to wait, before the new layout moves it
  assert.match(src, /if \(vw\.files\.composingQ\) \{\n\s*if \(!vw\.files\.widthPending\) vw\.files\.heldPlace = readPlace\(vw\);/);
  // the kept place is taken before the first early return, so a draw that stops early does not give it to a later file
  assert.match(src, /const hold = vw\.files\.widthHold;\n\s*vw\.files\.widthHold = null;\n\s*if \(!v \|\| !df\) return;/);
  // the view key stays on the saved pick, so a width redraw is the same view
  assert.match(src, /const view = cur\.path \+ '\|' \+ ctx\.diffSplit \+ '\|'/);
  // the draw gives the kept place on: the top line to Monaco, the top row to the table (both from a CDN or a layout,
  // so node cannot run them; the browser test measures the place)
  assert.match(src, /if \(showMono\) \{\n[^\n]*const openFile = [^\n]*\n[^\n]*openFile\.paths = [^\n]*\n\s*mountMonaco\(cur, keepTop, keepLine, vw, openFile\);/);
  assert.match(src, /const rowBack = keepRow;[^\n]*\n\s*if \(rowBack && toTableRow\(body, rowBack\)\)/);
});

test('a new draw during a composition does not hold the width redraw for ever', async () => {
  const before = globalThis.document;
  globalThis.document = { activeElement: null };
  try {
    const monaco = await loadMonacoModule();
    const { els, p, rec, ctx } = widthHarness([binFile('src/a.js')]);
    monaco.initMonaco(ctx);
    monaco.drawFilesView(p);
    // a word is in progress, then another path draws Files changed: the new box has no word in progress
    els.pfq.on.compositionstart.at(-1)();
    monaco.drawFilesView(p);
    const draws = rec.draws;
    rec.cbs[0]();
    assert.equal(rec.draws, draws + 1);
  } finally { globalThis.document = before; }
});

test('monaco.js encodes the project and the head sha in the whole-file URLs', async () => {
  const { readFile } = await import('node:fs/promises');
  const src = await readFile(new URL('../features/pr/monaco.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /=' \+ p\.(project|slug|pr\.head)\b/);
  assert.match(src, /'\/api\/pr-file\?project=' \+ encodeURIComponent\(p\.project\) \+ '&sha=' \+ encodeURIComponent\(p\.pr\.head\)/);
  // the PR diff and the PR read of the same Files changed flow encode the project too
  for (const file of ['diff.js', 'selected-lines.js']) {
    const other = await readFile(new URL('../features/pr/' + file, import.meta.url), 'utf8');
    assert.doesNotMatch(other, /=' \+ p\.(project|slug|pr\.number)\b/, file);
    assert.match(other, /project=' \+ encodeURIComponent\(p\.project\) \+ '&number=' \+ encodeURIComponent\(p\.pr\.number\)/, file);
  }
  // the side pane (log, report) and the plan text read the plan with the same two names
  for (const file of ['chat/log.js', 'plans/plan-detail.js']) {
    const other = await readFile(new URL('../features/' + file, import.meta.url), 'utf8');
    assert.doesNotMatch(other, /=' \+ p\.(project|slug)\b/, file);
    assert.match(other, /project=' \+ encodeURIComponent\(p\.project\) \+ '&slug=' \+ encodeURIComponent\(p\.slug\)/, file);
  }
});

test('PR chips show draft and merged states and file marks', () => {
  tabs.initPrTabs({ esc, prViewed: { 'local:a': { 'file.js': 'h1' } }, prRecheck: { 'local:a': { 'other.js': true } } });
  assert.match(tabs.prNumChip({ number: 12, state: 'OPEN', isDraft: true }), /#12 <small>draft/);
  assert.match(tabs.prChip({ number: 12, state: 'MERGED' }), /<\/svg>PR #12 · merged/);
  assert.equal(tabs.marksText({ key: 'a' }, [{ path: 'file.js', hash: 'h1' }, { path: 'other.js', hash: 'h2' }]), '1 of 2 viewed · ' + icon('flag') + '1 to recheck');
});

test('the Files button of the plan view: its count, its title, and none with no files to show', () => {
  const els = {};
  const ops = { esc, prData: {}, prDiff: {}, prLocal: {}, localOn: (l) => !!(l && l.base), byId: (id) => els[id] || null, view: fakeView((id) => els[id] || null), titles: [], setSelTitle: (p) => ops.titles.push(p && p.key) };
  tabs.initPrTabs(ops);
  const pr = { key: 'acme/a', pr: { number: 42 } };
  assert.equal(tabs.filesBtn(pr), '<button type="button" data-v="filesBtn" class="filesbtn" data-tab="files" title="Files changed in PR #42">Files</button>', 'no count yet: only "Files"');
  ops.prData['acme/a'] = { changedFiles: 9 };
  assert.match(tabs.filesBtn(pr), />Files <span class="n">9<\/span><\/button>$/, 'the PR count');
  const wt = { key: 'acme/b', worktree: '/tmp/wt', kind: 'plan' };
  ops.prLocal['acme/b'] = { base: ['x.js', 'y.js'] };
  assert.match(tabs.filesBtn(wt), /title="Files the run changed in its worktree \(no PR yet\)">Files <span class="n">2<\/span>/, 'a run with a worktree and no PR');
  assert.equal(tabs.filesBtn({ key: 'acme/c' }), '', 'no PR and no worktree: no button');
  assert.equal(tabs.filesBtn(null), '');
  // drawHdTabs puts a count that arrives later on the button, and sets the window title
  els.filesBtn = { innerHTML: 'Files' };
  ops.prData['acme/a'] = { changedFiles: 12 };
  tabs.drawHdTabs(pr);
  assert.equal(els.filesBtn.innerHTML, 'Files <span class="n">12</span>');
  tabs.drawHdTabs(null);
  assert.deepEqual(ops.titles, ['acme/a', null]);
});

test('drawPr: the size line shows above the body also for a body with no Checks and details block (an upgrade PR)', () => {
  const el = (id) => ({ id, innerHTML: '', className: '', style: {}, addEventListener() {}, querySelectorAll: () => [] });
  const els = { prview: el('prview'), prbody: el('prbody'), prdec: el('prdec') };
  body.initPrBodySections({ BT: '`', esc, inline: esc, md: (x) => x });
  const pr = { title: 'chore(claude): upgrade', number: 42, state: 'MERGED', baseRefName: 'main', headRefName: 'auto/up',
    additions: 11429, deletions: 1741, changedFiles: 58, commits: 3, checks: { failed: [], running: 0, passed: 0 } };
  const draw = (text) => {
    prView.initPrView({ ...prViewOps(), prData: { 'acme/up': { ...pr, body: text } } });
    prView.drawPr({ key: 'acme/up', project: 'acme' });
    return els.prview.innerHTML;
  };
  const sizeLine = /<div class="prhead"><div class="prmeta"><b class="prtitle">chore\(claude\): upgrade<\/b>[\s\S]*?<div class="prsize"><span class="dim"><code>main<\/code> ← <code>auto\/up<\/code> · <\/span><span class="add">\+11429<\/span> <span class="del">−1741<\/span> <span class="dim">· 58 files · 3 commits<\/span><\/div><\/div>/;
  const old = draw('## TLDR\nSafe to merge.');
  assert.match(old, sizeLine, 'an older body: the size line is above the fold');
  assert.match(old, /<details class="prmore" data-v="prmore" open><summary>PR description<\/summary><div class="mdc prbody" data-v="prbody">/, 'the fold holds only the body');
  const secs = draw('## Summary\nx\n<details>\n<summary>Checks and details</summary>\nmore\n</details>');
  assert.match(secs, sizeLine, 'a pipeline body: the same size line');
  assert.doesNotMatch(secs, /prmore/);
  function prViewOps() {
    return { byId: (id) => els[id] || null, view: fakeView((id) => els[id] || null), esc, prNotes: {}, prErr: {}, prSections: body.prSections,
      splitPrBody: (t) => ({ pre: t, dec: '', post: '' }), prMoreOpen: {}, prStatusOpen: new Set(), prTaskRender: () => ({ render: (x) => x, count: () => 0 }),
      mdState: {}, prSecIsOpen: () => true, prFoldOpen: {}, prBodyHtml: body.prBodyHtml, prSecOpen: {}, prMdOpen: {}, foldKeys: () => [] };
  }
});

test('PR body parser preserves fenced headings and renders section and checks', () => {
  body.initPrBodySections({ BT: '`', esc, inline: esc, md: (s) => s });
  assert.equal(body.prSections('## Old\ntext'), null);
  const items = body.prSections('## Summary\n```\n## code\n```\nChecks: all passed\n<details>\n<summary>Checks and details</summary>\nMore\n</details>');
  assert.deepEqual(items.map((i) => i.kind), ['sec', 'checks', 'fold']);
  assert.match(items[0].src, /## code/);
  const html = body.prBodyHtml(items, esc, (_title, def) => def);
  assert.match(html, /class="prsec" data-sec="Summary" open/);
  assert.match(html, /class="prchecks ok"/);
  assert.match(html, /class="prfold"/);
  assert.equal(body.checksTone('Checks: failed and skipped'), 'bad');
});

test('merged card eligibility honors closure, age and worktrees', () => {
  const now = Date.parse('2026-01-10T00:00:00Z');
  const p = { key: 'a', pr: { state: 'MERGED', mergedAt: '2026-01-09T00:00:00Z' } };
  assert.equal(merged.mergedCardShows(p, new Set(), now), true);
  assert.equal(merged.mergedCardShows(p, new Set(['a']), now), false);
  assert.equal(merged.mergedCardShows(p, new Set(), now + 8 * 86400000), false);
  assert.equal(merged.mergedCardShows({ ...p, worktree: true }, new Set(), now + 8 * 86400000), true);
});

test('the merged card starts hidden on a narrow window unless you showed it, and – wins', () => {
  assert.equal(merged.MERGED_NARROW, '(max-width:600px)');
  const none = new Set();
  assert.equal(merged.mergedCardHidden('acme/a', none, none, false), false);
  assert.equal(merged.mergedCardHidden('acme/a', new Set(['acme/a']), none, false), true);
  assert.equal(merged.mergedCardHidden('acme/a', none, none, true), true);
  assert.equal(merged.mergedCardHidden('acme/a', none, new Set(['acme/a']), true), false);
  assert.equal(merged.mergedCardHidden('acme/a', new Set(['acme/a']), new Set(['acme/a']), true), true);
  assert.equal(merged.mergedCardHidden('acme/a', none, new Set(['acme/b']), true), true);
});

test('the merged card follows the window width, the Merged card click and the open plan', () => {
  const beforeDoc = globalThis.document;
  const hadWindow = 'window' in globalThis, beforeWindow = globalThis.window;
  const hadMatch = 'matchMedia' in globalThis, beforeMatch = globalThis.matchMedia;
  let narrow = false, onClick = null, onChange = null, onMin = null;
  globalThis.document = { addEventListener(type, fn) { if (type === 'click') onClick = fn; } };
  globalThis.window = { addEventListener() {} };
  globalThis.matchMedia = () => ({ get matches() { return narrow; }, addEventListener(type, fn) { if (type === 'change') onChange = fn; } });
  try {
    const M = { hidden: true, dataset: {}, innerHTML: '', style: {}, addEventListener() {} };
    const p = { key: 'acme/narrow-a', kind: 'plan', pr: { state: 'MERGED', number: 7, base: 'main', mergedAt: new Date(Date.now() - 3600000).toISOString() } };
    const ctx = {
      byId: (id) => (id === 'mergedcard' ? M : id === 'mcMin' ? { addEventListener(type, fn) { if (type === 'click') onMin = fn; } } : null),
      find: (k) => (k === p.key ? p : null), selected: p.key,
      esc, escA: esc, projLook: () => ({ short: 'acme' }), tabTitle: () => 'Plan A',
    };
    merged.initMergedCard(ctx);
    assert.equal(typeof onClick, 'function');
    assert.equal(typeof onChange, 'function');
    narrow = true;
    merged.paintMergedCard(p);
    assert.equal(M.hidden, true);
    narrow = false; onChange();
    assert.equal(M.hidden, false);
    assert.match(M.innerHTML, /PR #7/);
    narrow = true; onChange();
    assert.equal(M.hidden, true);
    onClick({ target: { closest: () => ({ dataset: { mcopen: p.key } }) } });
    assert.equal(M.hidden, false);
    // – on a narrow window hides the card you showed; Merged card shows it again
    assert.equal(typeof onMin, 'function');
    onMin();
    assert.equal(M.hidden, true);
    onClick({ target: { closest: () => ({ dataset: { mcopen: p.key } }) } });
    assert.equal(M.hidden, false);
    ctx.selected = null; onChange();
    assert.equal(M.hidden, true);
  } finally {
    globalThis.document = beforeDoc;
    if (hadWindow) globalThis.window = beforeWindow; else delete globalThis.window;
    if (hadMatch) globalThis.matchMedia = beforeMatch; else delete globalThis.matchMedia;
  }
});

test('the merged card starts hidden on a narrow window also where the media list has no change listener (old Safari)', () => {
  const beforeDoc = globalThis.document;
  const hadWindow = 'window' in globalThis, beforeWindow = globalThis.window;
  const hadMatch = 'matchMedia' in globalThis, beforeMatch = globalThis.matchMedia;
  globalThis.document = { addEventListener() {} };
  globalThis.window = { addEventListener() {} };
  globalThis.matchMedia = () => ({ matches: true });
  try {
    const M = { hidden: false, dataset: {}, innerHTML: '', style: {}, addEventListener() {} };
    const p = { key: 'acme/narrow-old', kind: 'plan', pr: { state: 'MERGED', number: 8, base: 'main', mergedAt: new Date(Date.now() - 3600000).toISOString() } };
    const ctx = {
      byId: (id) => (id === 'mergedcard' ? M : null), find: (k) => (k === p.key ? p : null), selected: p.key,
      esc, escA: esc, projLook: () => ({ short: 'acme' }), tabTitle: () => 'Plan B',
    };
    assert.doesNotThrow(() => merged.initMergedCard(ctx));
    merged.paintMergedCard(p);
    assert.equal(M.hidden, true);
  } finally {
    globalThis.document = beforeDoc;
    if (hadWindow) globalThis.window = beforeWindow; else delete globalThis.window;
    if (hadMatch) globalThis.matchMedia = beforeMatch; else delete globalThis.matchMedia;
  }
});

test('sprint facts count work and choose the nearest future checkpoint', () => {
  sprints.initSprints({});
  const later = { at: 8000000 }, next = { at: 2000000 }, missed = { at: 1, missed: true };
  assert.deepEqual(sprints.sprintFacts({ tickets: [{ done: true }, { plans: [{ step: 'running' }] }], checkpoints: [later, missed, next] }, 1000000),
    { total: 2, done: 1, going: 1, missed: [missed], next, soon: true });
  assert.equal(sprints.cpName({ refs: ['example/app#1', 'example/app#2'] }, 1), '#1 +1');
});

test('sprint copy action formats the visible table as text', async () => {
  let click, copied;
  const cell = (text) => ({ cloneNode: () => ({ textContent: text, querySelectorAll: () => [] }) });
  const card = { querySelector: (sel) => sel === '.ck-sp-name' ? { textContent: 'One' } : null,
    querySelectorAll: (sel) => sel === '.ck-tt tbody tr' ? [{ cells: ['1', 'Fix', '#7', '@example-app', 'plan', 'running', 'review'].map(cell), className: 'ck-tr-going', classList: { contains: () => true } }] : [] };
  const button = { innerHTML: 'Copy', dataset: { sprintCopy: 'text' }, closest: () => card, addEventListener: (_name, fn) => { click = fn; } };
  share.initSprintShare({ copyText: (text) => { copied = text; return true; } });
  share.bindSprintBox({ querySelectorAll: (sel) => sel === '[data-sprint-copy]' ? [button] : [] }, 'example-team');
  await click();
  assert.equal(copied, 'Sprint One\n👉 1. #7 Fix @example-app — running\n   Plan: plan\n   Waits for: review');
  assert.equal(button.innerHTML, icon('check') + 'Copied');
});

test('a click on a sprint name copies the name and says so in a tooltip, the name stays', async () => {
  const on = {}, copied = [];
  const nm = { textContent: 'lang-demo' };
  const name = { dataset: { sprintName: 'lang-demo' }, querySelector: (sel) => sel === '.ck-sp-nm' ? nm : null, addEventListener: (ev, fn) => { on[ev] = fn; } };
  share.initSprintShare({ copyText: async (text) => { copied.push(text); return true; } });
  share.bindSprintBox({ querySelectorAll: (sel) => sel === '[data-sprint-name]' ? [name] : [] }, 'example-team');
  await on.click();
  assert.deepEqual(copied, ['lang-demo']);
  assert.equal(name.dataset.tip, 'Copied!', 'the tooltip (data-tip) says the result');
  assert.equal(nm.textContent, 'lang-demo', 'the name text does not change');
  let prevented = false;
  await on.keydown({ key: 'Enter', preventDefault: () => { prevented = true; } });
  assert.ok(prevented && copied.length === 2, 'Enter copies too');
  share.initSprintShare({ copyText: async () => false });
  await on.click();
  assert.equal(name.dataset.tip, 'Copy failed');
});

test('jump card renders selected recommendations and escapes titles', () => {
  jump.initJumpCard({ esc, escA, projPill: esc });
  const item = { project: 'example-app', path: 'contract', state: 'batch', pin: '12345678', tip: 'abcdef12', recommended: [{ number: 7, title: '<b>change</b>' }] };
  const html = jump.jumpCardHtml([item], new Set(['example-app\ncontract#7']));
  assert.match(html, /1234567 → abcdef1/);
  assert.match(html, /&lt;b&gt;change&lt;\/b&gt;/);
  assert.doesNotMatch(html, / checked/);
  assert.equal(jump.jumpCardHtml([], new Set()), '');
  assert.equal(jump.ledgerBody('# Title\n## Empty\n\n## Notes\nHello'), '## Notes\n\nHello');
});

test('a base card and a sprint card of one path have their own keys, PR boxes and Confirm body', async () => {
  const posts = [];
  jump.initJumpCard({ esc, escA, projPill: esc, post: async (url, b) => { posts.push([url, b]); return {}; }, renderChecklist: () => {} });
  const rec = [{ number: 7, title: 'change' }];
  const base = { project: 'example-app', path: 'contract', sprint: null, branch: 'main', state: 'batch', pin: '12345678', tip: 'abcdef12', recommended: rec };
  const spr = { ...base, sprint: 'demo', branch: 'sprint/demo', tip: '99999999' };
  // the PR #7 of the sprint card is unticked: the base card keeps its #7 ticked
  const html = jump.jumpCardHtml([base, spr], new Set(['example-app\ncontract\ndemo#7']));
  assert.equal(html.match(/class="ck-jump"/g).length, 2);
  assert.match(html, /<b>contract<\/b> · sprint demo <span class="dim">1234567 → 9999999 \(origin\/sprint\/demo\)/);
  assert.match(html, /<b>contract<\/b> <span class="dim">1234567 → abcdef1 \(origin\/main\)/);
  const keys = [...html.matchAll(/data-jconfirm="([^"]*)"/g)].map((m) => m[1]);
  assert.deepEqual(keys, ['example-app\ncontract', 'example-app\ncontract\ndemo']);
  const boxes = [...html.matchAll(/data-jkey="([^"]*)" data-jpr="7"( checked)?/g)].map((m) => [m[1], !!m[2]]);
  assert.deepEqual(boxes, [['example-app\ncontract', true], ['example-app\ncontract\ndemo', false]]);
  // Confirm splits the key: the base card sends no sprint, the sprint card sends it, each with its own ticked PRs
  const clicks = [];
  const btn = (k) => ({ dataset: { jconfirm: k }, addEventListener: (_, fn) => clicks.push(fn) });
  const box = (k, checked) => ({ dataset: { jkey: k, jpr: '7' }, checked, addEventListener: () => {} });
  const body = { querySelectorAll: (sel) => (sel === '[data-jpr]' ? [box(keys[0], true), box(keys[1], false)] : [btn(keys[0]), btn(keys[1])]) };
  jump.bindJumpCard(body);
  for (const fn of clicks) await fn();
  assert.deepEqual(posts, [
    ['/api/contracts/jump', { project: 'example-app', path: 'contract', prs: [7] }],
    ['/api/contracts/jump', { project: 'example-app', path: 'contract', prs: [], sprint: 'demo' }],
  ]);
});

test('checklist chat tabs read the current fallback slot getter', () => {
  let slot = 'lead-one';
  view.initChecklistView({ esc, escA, projPill: esc, get LEAD_SLUG() { return slot; } });
  const data = { live: true, leads: [{ project: 'example-app', live: true, busy: true }] };
  assert.match(view.ckChatTabsHtml(data, null), /data-slot="lead-one"/);
  assert.doesNotMatch(view.ckChatTabsHtml(data, null), /aria-current/);
  slot = 'lead-two';
  const html = view.ckChatTabsHtml(data, { project: 'example-app', slug: 'lead-two' });
  assert.match(html, /data-slot="lead-two" aria-current="true"/);
  assert.doesNotMatch(view.ckChatTabsHtml(data, { project: 'other-app', slug: 'lead-two' }), /aria-current/);
  assert.match(html, /working/);
  assert.deepEqual(view.ckAskLines(' First \n\n Second '), ['First', 'Second']);
  assert.deepEqual(view.ckAskLines('x'.repeat(281) + ' (A) One (B) Two').slice(1), ['(A) One', '(B) Two']);
});

test('checklist panel detects the open checklist drawer', () => {
  panel.initChecklistPanel({ byId: (id) => id === 'grpdlg' ? { addEventListener() {} } : id === 'logpane' ? { classList: { contains: (name) => name === 'open' } } : { textContent: panel.CK_DRAWER } });
  assert.equal(panel.ckDrawer(), true);
});

test('opening a conductor view puts the cursor in the chat box of the dock, but not in the phone drawer', async () => {
  let drawerOpen = false, focused = 0, how = null;
  const input = { focus(o) { focused++; how = o; } };
  panel.initChecklistPanel({ byId: (id) => id === 'grpdlg' ? { addEventListener() {} } : id === 'logpane' ? { classList: { contains: () => drawerOpen } } : { textContent: panel.CK_DRAWER },
    state: [], ckGroups: () => [], ckPick: () => null, syncChat() {} });
  const before = dock.pn;
  dock.pn = { ch: { $: (name) => (name === 'cin' ? input : null) } };
  try {
    await panel.showDockChat();
    assert.equal(focused, 1, 'the chat box of the dock gets the cursor');
    assert.deepEqual(how, { preventScroll: true });
    drawerOpen = true;
    await panel.showDockChat();
    assert.equal(focused, 1, 'the phone drawer has no dock chat: no focus');
  } finally { dock.pn = before; }
});

// Each module reads page values through the operations object that main.js passes to its init function. A name
// that the module reads (`ctx.<name>` or the `({ … } = operations)` list) but the object does not give is
// undefined at run time: the Pull request tab once threw "prTabs is not defined" this way.
test('every operations object gives each name its modules read', async () => {
  const { readFileSync } = await import('node:fs');
  const page = new URL('../page/', import.meta.url);
  const app = readFileSync(new URL('js/main.js', page), 'utf8');
  const keysOf = (name) => {
    const start = app.indexOf('const ' + name + ' = {');
    assert.ok(start >= 0, name + ' is in main.js');
    let depth = 0, i = app.indexOf('{', start);
    const from = i;
    for (; i < app.length; i++) {
      if (app[i] === '{') depth++;
      else if (app[i] === '}' && --depth === 0) break;
    }
    const body = app.slice(from + 1, i);
    return new Set([...body.matchAll(/(?:^|[{,\n])\s*(?:get |set )?([A-Za-z_$][\w$]*)\s*(?=[,(:}\n]|$)/g)].map((m) => m[1]));
  };
  const modules = {
    'pr/tabs.js': 'prOperations', '../features/pr/body-sections.js': 'prOperations', '../features/pr/merged-card.js': 'prOperations',
    '../features/pr/monaco.js': 'monacoOperations', '../features/pr/not-pushed.js': 'notPushedOperations',
    '../features/pr/selected-lines.js': 'selectedLinesOperations',
    '../features/chat/composer.js': 'chatOperations', '../features/chat/panel.js': 'chatOperations', '../features/chat/stream.js': 'chatOperations',
    '../features/contracts-jump/jump-card.js': 'checklistOperations', '../features/checklist/view.js': 'checklistOperations',
    '../features/checklist/panel.js': 'checklistOperations',
     '../../features/sprints/sprints.js': 'checklistOperations',
    '../../features/sprints/sprint-share.js': 'checklistOperations',
  };
  for (const [file, ops] of Object.entries(modules)) {
    assert.match(app, new RegExp('\\(' + ops + '\\);'), ops + ' is passed to an init function');
    const src = readFileSync(new URL(file.startsWith('../features/') ? file : 'js/' + file, page), 'utf8');
    const keys = keysOf(ops);
    const read = new Set([...src.matchAll(/\bctx\.([A-Za-z_$][\w$]*)/g)].map((m) => m[1]));
    const list = src.match(/^ {2}\(\{([^}]*)\} = operations\);/m);
    if (list) for (const n of list[1].split(',')) if (n.trim()) read.add(n.trim());
    const missing = [...read].filter((n) => !keys.has(n));
    assert.deepEqual(missing, [], file + ' reads names that ' + ops + ' does not give');
  }
});

test('the Pull request tab renders its tabs row through prTabs', async () => {
  // a fake page: #detail takes the HTML, #ract is missing, so the bar action draws nothing
  const els = {}, byId = (id) => (id === 'ract' ? null : (els[id] ||= { id, innerHTML: '', dataset: {}, addEventListener() {} }));
  const before = globalThis.document;
  globalThis.document = { addEventListener() {}, body: { classList: { toggle() {} } } };
  try {
    const p = { key: 'example-app/demo', project: 'example-app', client: 'Ana Example', file: 'demo.md', title: 'Demo', pr: { number: 900, head: 'abc' } };
    const drawn = [], noop = () => {};
    // the PR data is already loaded (same `from`), so no request goes out
    const ops = new Proxy({
      prTabs: (plan, tab) => '<div class="prtabs">tabs ' + plan.pr.number + ' ' + tab + '</div>',
      byId, view: fakeView(byId), esc, escA: esc, inline: esc, projPill: () => '', prTab: {}, bindPrTabs: noop,
      prData: { [p.key]: { from: JSON.stringify(p.pr), state: 'OPEN' } },
      drawPr: (plan) => drawn.push('pr ' + plan.pr.number), drawFiles: async () => drawn.push('files'),
    }, { get: (t, k) => (k in t ? t[k] : noop), has: () => true });
    selected.initSelectedLines(ops);
    await selected.renderPrTab(p, 'pr', false);
    assert.match(els.detail.innerHTML, /<div class="prtabsrow"><div class="prtabs">tabs 900 pr<\/div>/);
    assert.deepEqual(drawn, ['pr 900']);
  } finally { globalThis.document = before; }
});

test('the PR read and the PR diff send a project name with reserved characters encoded', async () => {
  // a made-up project name with each character that would cut or change the query string
  const p = { key: 'odd/demo', project: 'ex ample&x=1#y', slug: 'demo', file: 'demo.md', title: 'Demo', pr: { number: 900, head: 'abc' } };
  const urls = [], beforeFetch = globalThis.fetch, beforeDoc = globalThis.document;
  globalThis.fetch = async (url) => { urls.push(url); return { json: async () => ({ ok: true, diff: '', pr: { state: 'OPEN', number: 900 } }) }; };
  globalThis.document = { addEventListener() {}, body: { classList: { toggle() {} } } };
  try {
    const els = {}, byId = (id) => (id === 'ract' ? null : (els[id] ||= { id, innerHTML: '', dataset: {}, addEventListener() {} })), noop = () => {};
    // no PR data yet: the Pull request tab reads it from the server
    const ops = new Proxy({ byId, view: fakeView(byId), esc, escA: esc, inline: esc, projPill: () => '', prTab: {}, prData: {}, prTabs: () => '',
      answer: (r) => r.json() }, { get: (t, k) => (k in t ? t[k] : noop), has: () => true });
    selected.initSelectedLines(ops);
    await selected.renderPrTab(p, 'pr', false);
    const diff = await import('../features/pr/diff.js');
    diff.initDiff({ prDiff: {}, drawFilesView: noop, loadLocal: async () => false, view: { ...fakeView(() => null), prDraw: 'x' } });
    await diff.drawFiles(p, false);
    assert.deepEqual(urls, ['/api/pr?project=ex%20ample%26x%3D1%23y&number=900', '/api/pr-diff?project=ex%20ample%26x%3D1%23y&number=900']);
  } finally {
    if (beforeFetch === undefined) delete globalThis.fetch; else globalThis.fetch = beforeFetch;
    globalThis.document = beforeDoc;
  }
});

// A getter `get x() { return x; }` in main.js hands a page value to a module. When x moved to a module and main.js
// neither declares nor imports it, the getter throws "x is not defined" only when the module reads it: the left
// list's guide link once failed this way (onbOpenCards).
function missingGetterNames(app) {
  const known = new Set(['Boolean']);
  for (const m of app.matchAll(/^import \{([^}]*)\}/gm)) for (const n of m[1].split(',')) if (n.trim()) known.add(n.trim().split(' as ').pop().trim());
  for (const m of app.matchAll(/^(?:async )?(?:function\*?|const|let|var|class) ([A-Za-z_$][\w$]*)/gm)) known.add(m[1]);
  for (const line of app.split('\n').filter((l) => /^(?:let|const) /.test(l))) {
    let depth = 0, quote = '', escaped = false, segment = '';
    const declaration = line.replace(/^(?:let|const)\s+/, '');
    const destructured = declaration.startsWith('{');
    for (const ch of declaration) {
      if (quote) {
        segment += ch;
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === quote) quote = '';
      } else if (ch === '"' || ch === "'" || ch === '`') { quote = ch; segment += ch; }
      else if ('([{'.includes(ch)) { depth++; segment += ch; }
      else if (')]}'.includes(ch)) { depth--; segment += ch; }
      else if (ch === ',' && depth === 0) {
        const name = segment.match(/^\s*([A-Za-z_$][\w$]*)/);
        if (name) known.add(name[1]);
        segment = '';
      } else segment += ch;
    }
    const name = segment.match(/^\s*([A-Za-z_$][\w$]*)/);
    if (name) known.add(name[1]);
    if (destructured && /\}\s*=\s*FEATURE_PAGES/.test(declaration)) {
      const bindings = declaration.slice(1, declaration.lastIndexOf('} = FEATURE_PAGES'));
      // The defaults can contain nested commas; only depth-zero commas split bindings.
      let level = 0, part = '', quoted = '', escape = false;
      for (const ch of bindings + ',') {
        if (quoted) { part += ch; if (escape) escape = false; else if (ch === '\\') escape = true; else if (ch === quoted) quoted = ''; }
        else if (ch === '"' || ch === "'" || ch === '`') { quoted = ch; part += ch; }
        else if ('([{'.includes(ch)) { level++; part += ch; }
        else if (')]}'.includes(ch)) { level--; part += ch; }
        else if (ch === ',' && !level) { const m = part.match(/^\s*([A-Za-z_$][\w$]*)/); if (m) known.add(m[1]); part = ''; }
        else part += ch;
      }
    }
  }
  const returned = [...app.matchAll(/\bget ([A-Za-z_$][\w$]*)\(\) \{ return ([A-Za-z_$][\w$]*); \}/g)].map((m) => m[2]);
  return { returned, missing: [...new Set(returned.filter((n) => !known.has(n)))] };
}

test('getter check rejects names that occur only as object properties', () => {
  assert.deepEqual(missingGetterNames('const facts = { count: 1, total: 2 };\nget value() { return total; }').missing, ['total']);
});

test('every getter in main.js returns a name that main.js declares or imports', async () => {
  const { readFileSync } = await import('node:fs');
  const app = readFileSync(new URL('../page/js/main.js', import.meta.url), 'utf8');
  const { returned, missing } = missingGetterNames(app);
  assert.ok(returned.length > 50, 'the getters are found');
  assert.deepEqual(missing, []);
});
