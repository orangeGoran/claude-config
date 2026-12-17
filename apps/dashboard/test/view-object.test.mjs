import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { viewBind } from '../page/js/shell/view.js';
import { esc } from '../page/js/text.js';
import * as selected from '../features/pr/selected-lines.js';
import * as settings from '../features/settings/panel.js';
import * as tabs from '../page/js/pr/tabs.js';

// A fake root element: innerHTML is kept as text, and querySelector('[data-v="name"]') gives one fake part per name,
// but only when the last HTML of this root wrote that part. So a lookup in the wrong root finds nothing.
function fakeRoot(name) {
  const parts = {};
  const root = {
    name, innerHTML: '', dataset: {},
    querySelector(sel) {
      const m = /^\[data-v="([^"]+)"\]$/.exec(sel);
      if (!m || !root.innerHTML.includes('data-v="' + m[1] + '"')) return null;
      return (parts[m[1]] ||= { root: name, part: m[1], innerHTML: '', dataset: {}, listeners: {}, appendChild() {}, insertBefore() {},
        addEventListener(type, fn) { this.listeners[type] = fn; }, querySelector: () => null, querySelectorAll: () => [] });
    },
    querySelectorAll: () => [],
  };
  return root;
}
const withDocument = async (fn) => {
  const before = globalThis.document;
  globalThis.document = { addEventListener() {}, createElement: () => ({ setAttribute() {}, addEventListener() {} }), body: { classList: { add() {}, remove() {}, toggle() {} } } };
  try { return await fn(); } finally { globalThis.document = before; }
};

test('viewBind: each view finds its parts in its own root, with its own ids and state', () => {
  const a = viewBind(fakeRoot('A')), b = viewBind(fakeRoot('B'));
  a.root.innerHTML = '<div data-v="prview"></div>';
  b.root.innerHTML = '<div data-v="prview"></div>';
  assert.equal(a.$('prview').root, 'A');
  assert.equal(b.$('prview').root, 'B');
  assert.equal(a.$('ptree'), null, 'a part the root does not have is null');
  assert.notEqual(a.id('mwhy'), b.id('mwhy'), 'a page-unique id per view (label targets, aria-describedby)');
  a.sig = 'sig A'; a.prDraw = 'draw A'; a.files.filesP = { key: 'x' }; a.mono.ed = {};
  assert.deepEqual([b.sig, b.prDraw, b.files.filesP, b.mono.ed], ['', null, undefined, undefined], 'the state of view A is not in view B');
});

test('a project chat head draws into the view it is given and binds its own buttons', async () => {
  const a = viewBind(fakeRoot('A')), b = viewBind(fakeRoot('B'));
  b.root.innerHTML = 'B keeps this';
  // the Files button: hidden until the repo root answers with a file that the chat changed
  const prLocal = {}, bound = [];
  let loaded;
  settings.initSettings({ byId: () => ({ addEventListener() {} }), view: a, esc, escA: esc, projPill: () => '', chatTime: (x) => x,
    filesBtn: () => '<button data-tab="files">Files</button>', bindPrTabs: (p, v) => bound.push(v.root.name), drawHdTabs() {}, prLocal,
    loadLocal: (p) => new Promise((r) => { loaded = () => { prLocal[p.key] = { d: { ok: true }, base: [{ path: 'a.txt' }] }; r(true); }; }) });
  await withDocument(() => {
    b.key = 'example-app/chat-20261216-230900';
    settings.renderProjectChatDetail({ key: b.key, client: 'Ana Example', project: 'example-app', title: 'Hello', createdAt: 'today', type: 'plan' }, b);
  });
  assert.deepEqual(bound, ['B'], 'the Files button of view B is bound');
  assert.equal(b.$('pcFiles').hidden, true, 'no Files button before the repo root answers');
  loaded();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(b.$('pcFiles').hidden, false, 'the chat changed a file: the Files button shows');
  assert.match(b.root.innerHTML, /data-v="pcBack"/);
  assert.equal(a.root.innerHTML, '', 'the focused view (ctx.view) is not touched');
  assert.equal(typeof b.$('pcBack').listeners.click, 'function', 'the ‹ Back of view B is bound');
  assert.equal(typeof b.$('pcArch').listeners.click, 'function');
});

test('the PR tab: each view keeps its own last draw, so a draw of view B does not stop the draw of view A', async () => {
  const a = viewBind(fakeRoot('A')), b = viewBind(fakeRoot('B'));
  const p = { key: 'example-app/demo', project: 'example-app', client: 'Ana Example', file: 'demo.md', title: 'Demo', pr: { number: 900, head: 'abc' } };
  const q = { ...p, key: 'example-app/other', file: 'other.md', pr: { number: 901, head: 'def' } };
  const drawn = [], noop = () => {};
  const ops = new Proxy({
    // byId: the page parts outside the view that initSelectedLines binds (the chat and side pane dividers)
    byId: () => ({ addEventListener() {}, style: {}, dataset: {} }),
    view: a, esc, escA: esc, inline: esc, projPill: () => '', prTab: {}, bindPrTabs: noop,
    prTabs: (plan, tab) => '<div class="prtabs">tabs ' + plan.pr.number + ' ' + tab + '</div>',
    prData: { [p.key]: { from: JSON.stringify(p.pr), state: 'OPEN' }, [q.key]: { from: JSON.stringify(q.pr), state: 'OPEN' } },
    drawPr: (plan, v) => drawn.push(plan.pr.number + ' in ' + v.root.name),
  }, { get: (t, k) => (k in t ? t[k] : noop), has: () => true });
  await withDocument(async () => {
    selected.initSelectedLines(ops);   // it binds a document mouseup
    await selected.renderPrTab(p, 'pr', false, a);
    await selected.renderPrTab(q, 'pr', false, b);
  });
  assert.equal(a.prDraw, p.key + 'pr900abc');
  assert.equal(b.prDraw, q.key + 'pr901def');
  assert.deepEqual(drawn, ['900 in A', '901 in B'], 'each PR draws into its own view');
  assert.match(a.root.innerHTML, /tabs 900 pr/);
  assert.match(b.root.innerHTML, /tabs 901 pr/);
});

test('a PR action whose answer comes after the owner opened another plan does not paint that plan', async () => {
  const a = viewBind(fakeRoot('A'));
  const p = { key: 'example-app/demo', project: 'example-app', slug: 'demo', pr: { number: 900, head: 'abc' } };
  const drawn = [], noop = () => {};
  let release;
  const ops = new Proxy({
    byId: () => ({ addEventListener() {}, style: {}, dataset: {} }),
    view: a, esc, escA: esc, prTab: {}, prErr: {}, prNotes: {},
    prData: { [p.key]: { from: JSON.stringify(p.pr), state: 'OPEN', number: 900, url: 'https://example.test/pr/900' } },
    answer: async (x) => x,
    drawPr: (plan, v) => drawn.push('drawPr ' + plan.pr.number + ' in ' + v.root.name),
  }, { get: (t, k) => (k in t ? t[k] : noop), has: () => true });
  const fetchBefore = globalThis.fetch;
  // the merge answer waits until the test releases it; the PR read after it answers at once
  globalThis.fetch = async (url) => (String(url).startsWith('/api/pr-action') ? new Promise((r) => { release = () => r({ ok: true }); }) : { ok: true, pr: { number: 900, state: 'MERGED' } });
  try {
    await withDocument(async () => {
      selected.initSelectedLines(ops);
      a.key = p.key;
      a.root.innerHTML = '<div data-v="ract"></div><div data-v="prbody"></div>';
      const run = selected.prAct(p, { action: 'merge' }, a);
      await new Promise((r) => setImmediate(r));
      // the owner opens another plan in the same view while GitHub merges
      a.key = 'example-app/other';
      a.$('ract').innerHTML = 'other plan bar';
      release();
      assert.equal(await run, true, 'the merge itself worked');
    });
  } finally { globalThis.fetch = fetchBefore; }
  assert.deepEqual(drawn, [], 'the PR text of the old plan is not drawn into the view');
  assert.equal(a.$('ract').innerHTML, 'other plan bar', 'the bar of the plan now on screen stays');
  assert.equal(ops.prData[p.key].state, 'MERGED', 'the PR data of the old plan is still updated');
});

test('the Files button count goes on the button of the view it is given', () => {
  const a = viewBind(fakeRoot('A')), b = viewBind(fakeRoot('B'));
  const p = { key: 'acme/a', pr: { number: 42 } };
  const ops = { esc, prData: { 'acme/a': { changedFiles: 7 } }, prDiff: {}, prLocal: {}, localOn: () => false, view: a, setSelTitle() {} };
  tabs.initPrTabs(ops);
  a.root.innerHTML = tabs.filesBtn(p);
  b.root.innerHTML = tabs.filesBtn(p);
  a.$('filesBtn').innerHTML = 'Files'; b.$('filesBtn').innerHTML = 'Files';
  tabs.drawHdTabs(p, b);
  assert.equal(b.$('filesBtn').innerHTML, 'Files <span class="n">7</span>');
  assert.equal(a.$('filesBtn').innerHTML, 'Files', 'the other view keeps its button');
});

// the ids that moved into the view (data-v). No page file may look them up on the whole page again
const MOVED = ['prview', 'ract', 'rback', 'rseen', 'planmd', 'ptree', 'pfq', 'ptrows', 'pfcount', 'mono', 'showbig', 'mbox', 'mstat', 'mgo',
  'mmethod', 'mdel', 'madmin', 'madminl', 'mwhy', 'prbody', 'prdec', 'prmore', 'practs', 'filesBtn', 'actions', 'sessbox', 'morebox',
  'stSel', 'tagIn', 'tagRow', 'editL', 'planfold', 'upreport', 'pcBack', 'pcArch', 'lpush', 'ldiscard'];
const FILES = ['features/plans/plan-detail.js', 'features/pr/selected-lines.js', 'features/pr/view.js', 'features/pr/monaco.js',
  'features/pr/not-pushed.js', 'features/pr/diff.js', 'features/pr/dividers.js', 'features/pr/worktree-view.js',
  'features/settings/panel.js', 'features/settings/guide.js', 'page/js/pr/tabs.js', 'page/js/shell/keys.js',
  'page/js/shell/activity-bar.js', 'page/js/shell/divider-value.js', 'page/js/shell/sticky-note.js', 'page/js/shell/state-poll.js',
  'page/js/pr/review.css', 'page/js/shell/panel-frame.css', 'page/js/shell/status.css', 'features/plans/plan-tree.css', 'features/chat/panel.css'];
test('no page file looks up a part of the plan view by a fixed id', () => {
  const ids = MOVED.join('|');
  const bad = new RegExp("byId\\('(" + ids + ")'\\)|getElementById\\('(" + ids + ")'\\)|#(" + ids + ")\\b(?![-\\w])|\\bid=\"(" + ids + ")\"");
  for (const f of FILES) {
    const src = readFileSync(new URL('../' + f, import.meta.url), 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l));
    const hits = src.filter((l) => bad.test(l));
    assert.deepEqual(hits, [], f);
  }
});
