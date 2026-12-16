// Runs openSettings() of panel.js with a fake page, to prove the wiring of the test worker card
// and of the project box (the card helpers are tested in test/workers-card.test.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as panel from './panel.js';

const W = { port: null, jobs: [], workers: [
  { name: 'mini', os: 'darwin', budget: 6, held: 2, off: false },
  { name: 'pc', os: null, budget: null, held: 0, off: true },
] };

// a fake page (as test/page-modules-b.test.mjs): each id is a node that records its listeners,
// and #logbody gives one fake box for each data-worker or data-tw box of its HTML
function settingsPage() {
  const nodes = new Map();
  const node = () => ({
    innerHTML: '', on: {}, style: { removeProperty() {}, setProperty() {} },
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    addEventListener(type, fn) { this.on[type] = fn; }, setAttribute() {}, querySelectorAll: () => [],
  });
  const byId = (id) => { if (!nodes.has(id)) nodes.set(id, node()); return nodes.get(id); };
  const boxes = {};
  byId('logbody').querySelectorAll = (sel) => {
    const m = /^input\[data-(worker|tw)\]$/.exec(sel);
    if (!m) return [];
    const re = new RegExp('data-' + m[1] + '="([^"]*)"( checked)?', 'g');
    return [...byId('logbody').innerHTML.matchAll(re)].map(([, v, on]) => {
      const el = { ...node(), checked: !!on, dataset: m[1] === 'worker' ? { worker: v } : { tw: v } };
      boxes[m[1] + ':' + v] = el;
      return el;
    });
  };
  return { byId, boxes };
}

const esc = (v) => String(v ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
// the answers of the GET calls of openSettings(): only the registry and the workers, the other cards stay out
const fakeFetch = (registry) => async (url) => {
  const body = url === '/api/registry' ? registry : url === '/api/workers' ? W : null;
  return { ok: body != null, json: async () => body };
};

test('openSettings: the worker box and the project box change the form, Save posts the switch before the registry', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = fakeFetch([{ name: 'demo-web', root: '~/demo-web', _hasPipeline: true }]);
  const { byId, boxes } = settingsPage();
  const posts = [];
  // the registry save fails with an output, so the form stays and Save can run again
  const post = async (url, body) => { posts.push([url, body]); return url === '/api/workers/switch' ? { ok: true } : { ok: false, output: 'not in this test' }; };
  panel.initSettings({ byId, esc, escA: esc, post, setBack() {}, projAutoHex: () => '#888888', projLook: () => ({ short: 'dw' }) });
  try {
    await panel.openSettings();
    assert.match(byId('logbody').innerHTML, /data-worker="mini" checked>/);
    assert.match(byId('logbody').innerHTML, /data-worker="pc">/);
    assert.equal(panel.settingsDirty(), false, 'a fresh form has no edit');
    // the owner clears the box of mini (on → off) and ticks the project box
    boxes['worker:mini'].checked = false;
    boxes['worker:mini'].on.change();
    assert.equal(panel.settingsDirty(), true, 'a worker box counts as an edit');
    boxes['tw:0'].checked = true;
    boxes['tw:0'].on.change();
    await byId('saveReg').on.click();
    assert.deepEqual(posts.map(([u]) => u), ['/api/workers/switch', '/api/registry']);
    assert.deepEqual(posts[0][1], { name: 'mini', on: false });
    assert.equal(posts[1][1].projects[0].testWorkers, true, 'the project box sets the registry key');
    // the saved switch updates the saved map: a second Save posts no switch
    posts.length = 0;
    await byId('saveReg').on.click();
    assert.deepEqual(posts.map(([u]) => u), ['/api/registry']);
    // the project box cleared again deletes the key (off by default: only true is stored)
    boxes['tw:0'].checked = false;
    boxes['tw:0'].on.change();
    posts.length = 0;
    await byId('saveReg').on.click();
    assert.equal('testWorkers' in posts[0][1].projects[0], false);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('openSettings: a refused switch stops Save before the registry, and the box stays an edit', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = fakeFetch([]);
  const { byId, boxes } = settingsPage();
  const posts = [], alerts = [];
  const post = async (url, body) => { posts.push([url, body]); return { ok: false, error: 'bad switch' }; };
  const realAlert = globalThis.alert;
  globalThis.alert = (m) => alerts.push(m);
  panel.initSettings({ byId, esc, escA: esc, post, setBack() {}, projAutoHex: () => '#888888', projLook: () => ({ short: 'x' }) });
  try {
    await panel.openSettings();
    // pc is off; the owner ticks it on
    boxes['worker:pc'].checked = true;
    boxes['worker:pc'].on.change();
    await byId('saveReg').on.click();
    assert.deepEqual(posts, [['/api/workers/switch', { name: 'pc', on: true }]], 'no registry post after the refusal');
    assert.deepEqual(alerts, ['⚠️ bad switch']);
    assert.equal(panel.settingsDirty(), true, 'the unsaved switch is still an edit');
  } finally {
    globalThis.fetch = realFetch;
    if (realAlert === undefined) delete globalThis.alert; else globalThis.alert = realAlert;
  }
});
