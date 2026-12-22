// Runs openSettings() of panel.js with a fake page, to prove the wiring of the test worker card
// and of the project box (the card helpers are tested in test/workers-card.test.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as panel from './panel.js';

const W = { port: null, jobs: [], workers: [
  { name: 'mini', os: 'darwin', budget: 6, held: 2, off: false },
  { name: 'pc', os: null, budget: null, held: 0, off: true },
] };

// a fake page (as test/page-modules-b.test.mjs): each id is a node that records its listeners; a node gives one
// fake box for each data-worker or data-tw box of its HTML, and one fake button for each move button
function settingsPage() {
  const nodes = new Map();
  const boxes = {}, moves = {};
  const node = () => {
    let moveHtml = null, moveNodes = [];
    return {
      innerHTML: '', on: {}, style: { removeProperty() {}, setProperty() {} },
      classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
      addEventListener(type, fn) { this.on[type] = fn; }, setAttribute() {}, focus() { focused = this; },
      querySelectorAll(sel) {
        if (sel === 'button[data-wmove]') {
          if (moveHtml !== this.innerHTML) {
            moveHtml = this.innerHTML;
            moveNodes = [...this.innerHTML.matchAll(/data-wmove="(up|down)" data-wname="([^"]*)"[^>]*?( disabled)?>/g)].map(([, wmove, wname, dis]) => {
              const el = { ...node(), disabled: !!dis, dataset: { wmove, wname } };
              moves[wmove + ':' + wname] = el;
              return el;
            });
          }
          return moveNodes;
        }
        const m = /^input\[data-(worker|tw)\]$/.exec(sel);
        if (!m) return [];
        const re = new RegExp('data-' + m[1] + '="([^"]*)"( checked)?', 'g');
        return [...this.innerHTML.matchAll(re)].map(([, v, on]) => {
          const el = { ...node(), checked: !!on, dataset: m[1] === 'worker' ? { worker: v } : { tw: v } };
          boxes[m[1] + ':' + v] = el;
          return el;
        });
      },
    };
  };
  let focused = null;
  const byId = (id) => { if (!nodes.has(id)) nodes.set(id, node()); return nodes.get(id); };
  return { byId, boxes, moves, focused: () => focused };
}

const esc = (v) => String(v ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
// the answers of the GET calls of openSettings(): only the registry and the workers, the other cards stay out
const fakeFetch = (registry, workers = W) => async (url) => {
  const body = url === '/api/registry' ? registry : url === '/api/workers' ? workers : null;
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

test('openSettings: My order and a move redraw the card, keep the focus on the moved worker, read out the place, and Save posts the places', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = fakeFetch([]);
  const { byId, moves, focused } = settingsPage();
  const posts = [];
  const post = async (url, body) => { posts.push([url, body]); return url === '/api/workers/rank' ? { ok: true } : { ok: false, output: 'not in this test' }; };
  panel.initSettings({ byId, esc, escA: esc, post, setBack() {}, projAutoHex: () => '#888888', projLook: () => ({ short: 'x' }) });
  try {
    await panel.openSettings();
    assert.match(byId('logbody').innerHTML, /<option value="speed" selected>/);
    byId('twMode').on.change({ target: { value: 'mine' } });
    assert.match(byId('twInner').innerHTML, /<option value="mine" selected>/);
    assert.equal(panel.settingsDirty(), true, 'My order is an edit: it gives each worker a place');
    // no scores: the start order is by name (mini, pc); the owner moves pc up
    moves['up:pc'].on.click();
    assert.match(byId('twInner').innerHTML, /data-wname="pc" aria-label="Move pc up \(place 1 of 2\)"[^>]* disabled>/);
    assert.equal(focused(), moves['down:pc'], 'pc is first now: the focus goes to its down button');
    assert.equal(byId('twLive').textContent, 'pc moved to place 1 of 2.');
    await byId('saveReg').on.click();
    assert.deepEqual(posts.filter(([u]) => u === '/api/workers/rank').map(([, b]) => b), [{ name: 'mini', rank: 2 }, { name: 'pc', rank: 1 }]);
    // back to Fastest first: Save clears both places
    posts.length = 0;
    byId('twMode').on.change({ target: { value: 'speed' } });
    await byId('saveReg').on.click();
    assert.deepEqual(posts.filter(([u]) => u === '/api/workers/rank').map(([, b]) => b), [{ name: 'mini', rank: null }, { name: 'pc', rank: null }]);
  } finally {
    globalThis.fetch = realFetch;
  }
});

// GET /api/workers with This Mac on place `hereRank`; `ranks`: worker name → place
const withHere = (hereRank, ranks) => ({ ...W, hereName: '@here', hereRank,
  workers: Object.entries(ranks).map(([name, rank]) => ({ ...W.workers.find((x) => x.name === name), rank })) });

/** Opens the form with the answer `workers` and runs `fn` with the fake page and `ranks()`: the posted places. */
async function withForm(workers, fn) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = fakeFetch([], workers);
  const page = settingsPage();
  const posts = [];
  const post = async (url, body) => { posts.push([url, body]); return url === '/api/workers/rank' ? { ok: true } : { ok: false, output: 'not in this test' }; };
  panel.initSettings({ byId: page.byId, esc, escA: esc, post, setBack() {}, projAutoHex: () => '#888888', projLook: () => ({ short: 'x' }) });
  try {
    await panel.openSettings();
    await fn({ ...page, ranks: () => posts.filter(([u]) => u === '/api/workers/rank').map(([, b]) => b) });
  } finally {
    globalThis.fetch = realFetch;
  }
}
// the names of the rows, by their move buttons
const rowNames = (h) => [...h.matchAll(/data-wmove="up" data-wname="([^"]*)"/g)].map((m) => m[1]);

test('openSettings: an order file with no place for This Mac opens with it first and no edit; Save posts only the changed places', async () => {
  await withForm(withHere(null, { mini: 1, pc: 2 }), async ({ byId, moves, ranks }) => {
    assert.deepEqual(rowNames(byId('logbody').innerHTML), ['@here', 'mini', 'pc']);
    assert.equal(panel.settingsDirty(), false, 'the shown place 1 of This Mac is no edit of the owner');
    moves['down:@here'].on.click();
    assert.deepEqual(rowNames(byId('twInner').innerHTML), ['mini', '@here', 'pc']);
    assert.equal(panel.settingsDirty(), true);
    await byId('saveReg').on.click();
    assert.deepEqual(ranks(), [{ name: 'pc', rank: 3 }, { name: '@here', rank: 2 }], 'mini keeps place 1: no post');
    assert.equal(panel.settingsDirty(), false, 'the saved places are no edit any more');
  });
});

test('openSettings: a move of two workers keeps the place of a sleeping worker and of This Mac', async () => {
  const awake = (name, rank) => ({ name, os: 'darwin', budget: 6, held: 0, off: false, rank });
  const pc = { name: 'pc', os: null, budget: null, held: 0, polling: false, seenAt: null, off: false, rank: 2 };
  const w = { ...W, hereName: '@here', hereRank: 3, workers: [awake('box', 4), awake('lab', 5), awake('mini', 1), pc] };
  await withForm(w, async ({ byId, moves, ranks }) => {
    assert.deepEqual(rowNames(byId('logbody').innerHTML), ['mini', 'pc', '@here', 'box', 'lab']);
    moves['up:lab'].on.click();
    await byId('saveReg').on.click();
    assert.deepEqual(ranks(), [{ name: 'box', rank: 5 }, { name: 'lab', rank: 4 }], 'pc stays 2 and This Mac stays 3');
  });
});

test('openSettings: a gap in the places of the order file: Save with no edit of the order posts no place', async () => {
  // the order file is @here 2, pc 3: no name has place 1
  await withForm(withHere(2, { pc: 3 }), async ({ byId, moves, ranks }) => {
    assert.deepEqual(rowNames(byId('logbody').innerHTML), ['@here', 'pc']);
    assert.equal(panel.settingsDirty(), false);
    await byId('saveReg').on.click();
    assert.deepEqual(ranks(), []);
    moves['up:pc'].on.click();
    await byId('saveReg').on.click();
    assert.deepEqual(ranks(), [{ name: 'pc', rank: 1 }], 'an edit of the order still posts the changed places');
  });
});

test('openSettings: a switch from Fastest first to My order starts with This Mac at place 1', async () => {
  await withForm(withHere(null, { mini: null, pc: null }), async ({ byId }) => {
    assert.match(byId('logbody').innerHTML, /<option value="speed" selected>/);
    byId('twMode').on.change({ target: { value: 'mine' } });
    assert.deepEqual(rowNames(byId('twInner').innerHTML), ['@here', 'mini', 'pc']);
  });
});

test('openSettings: This Mac moves up over a worker, the live line names it This Mac, and Save posts both places', async () => {
  await withForm(withHere(2, { mini: 1 }), async ({ byId, moves, ranks }) => {
    assert.deepEqual(rowNames(byId('logbody').innerHTML), ['mini', '@here']);
    moves['up:@here'].on.click();
    assert.equal(byId('twLive').textContent, 'This Mac moved to place 1 of 2.');
    await byId('saveReg').on.click();
    assert.deepEqual(ranks(), [{ name: 'mini', rank: 2 }, { name: '@here', rank: 1 }]);
  });
});

test('openSettings: a partly failed order save stays pending after another move and retries only unsaved places', async () => {
  const realFetch = globalThis.fetch;
  const realAlert = globalThis.alert;
  globalThis.fetch = fakeFetch([], withHere(null, { mini: 1, pc: 2 }));
  const { byId, moves } = settingsPage();
  const posts = [], alerts = [];
  let refuse = true;
  globalThis.alert = (message) => alerts.push(message);
  const post = async (url, body) => {
    posts.push([url, body]);
    if (url !== '/api/workers/rank') return { ok: false, output: 'not in this test' };
    if (body.name === '@here' && refuse) { refuse = false; return { ok: false, error: 'bad rank' }; }
    return { ok: true };
  };
  panel.initSettings({ byId, esc, escA: esc, post, setBack() {}, projAutoHex: () => '#888888', projLook: () => ({ short: 'x' }) });
  try {
    await panel.openSettings();
    moves['down:@here'].on.click();
    await byId('saveReg').on.click();
    assert.deepEqual(posts.map(([, body]) => body), [{ name: 'pc', rank: 3 }, { name: '@here', rank: 2 }]);
    assert.deepEqual(alerts, ['⚠️ bad rank']);
    assert.equal(panel.settingsDirty(), true);
    moves['up:@here'].on.click();
    assert.equal(panel.settingsDirty(), true, 'the partial save still needs a retry');
    posts.length = 0;
    await byId('saveReg').on.click();
    assert.deepEqual(posts, [
      ['/api/workers/rank', { name: 'mini', rank: 2 }],
      ['/api/workers/rank', { name: '@here', rank: 1 }],
      ['/api/registry', { projects: [] }],
    ]);
    assert.equal(panel.settingsDirty(), false);
  } finally {
    globalThis.fetch = realFetch;
    if (realAlert === undefined) delete globalThis.alert; else globalThis.alert = realAlert;
  }
});
