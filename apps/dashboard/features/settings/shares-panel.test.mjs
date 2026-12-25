// Runs openSettings() of panel.js with a fake page, to prove the wiring of the card of the slot shares
// (the card helpers are tested in ../launch/shares-card.test.mjs).
//
//   node --test apps/dashboard/features/settings/shares-panel.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as panel from './panel.js';

const SHARES = { maxRuns: 10, groups: [{ group: 'acme', weight: 6, slots: 6 }, { group: 'beta', weight: 4, slots: 4 }, { group: '', weight: 0, slots: 0 }] };
const esc = (v) => String(v ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

// a fake page (as workers-panel.test.mjs): each id is a node that records its listeners; a node gives one fake element
// for each weight field, slot text and move button of its HTML, the same ones until its HTML changes
function settingsPage() {
  const nodes = new Map(), page = { focused: null };
  const FINDS = {
    'input[data-gsw]': [/data-gsw="([^"]*)"[^>]* value="([^"]*)"/g, (m) => ({ value: m[2], dataset: { gsw: m[1] } })],
    '[data-gsslots]': [/data-gsslots="([^"]*)">([^<]*)</g, (m) => ({ textContent: m[2], dataset: { gsslots: m[1] } })],
    'button[data-gsmove]': [/data-gsmove="(up|down)" data-gsname="([^"]*)"[^>]*?( disabled)?>/g, (m) => ({ disabled: !!m[3], dataset: { gsmove: m[1], gsname: m[2] } })],
  };
  const node = () => {
    let html = null, found = {};
    return {
      innerHTML: '', on: {}, style: { removeProperty() {}, setProperty() {} },
      classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
      addEventListener(type, fn) { this.on[type] = fn; }, setAttribute() {}, focus() { page.focused = this; },
      querySelectorAll(sel) {
        if (!FINDS[sel]) return [];
        if (html !== this.innerHTML) { html = this.innerHTML; found = {}; }
        const [re, make] = FINDS[sel];
        return found[sel] ??= [...html.matchAll(re)].map((m) => Object.assign(node(), make(m)));
      },
    };
  };
  page.byId = (id) => { if (!nodes.has(id)) nodes.set(id, node()); return nodes.get(id); };
  // after a redraw the card is in #gsInner; before it, in the form
  page.root = () => (page.byId('gsInner').innerHTML ? page.byId('gsInner') : page.byId('logbody'));
  page.weight = (group, value) => {
    const el = page.root().querySelectorAll('input[data-gsw]').find((x) => x.dataset.gsw === group);
    el.value = value;
    el.on.input();
  };
  page.button = (group, dir) => page.root().querySelectorAll('button[data-gsmove]').find((x) => x.dataset.gsname === group && x.dataset.gsmove === dir);
  page.slots = () => page.root().querySelectorAll('[data-gsslots]').map((x) => x.textContent);
  return page;
}

/** Opens the form with `shares` (GET /api/group-shares) and `gate` (GET /api/launch-gate), and runs `fn(page, posts, alerts)`. `answer(url)` gives the answer of a post. */
async function withForm({ shares = SHARES, gate = null, answer }, fn) {
  const realFetch = globalThis.fetch, realAlert = globalThis.alert;
  const answers = { '/api/registry': [], '/api/group-shares': shares, '/api/launch-gate': gate };
  globalThis.fetch = async (url) => ({ ok: answers[url] != null, json: async () => answers[url] });
  const posts = [], alerts = [], page = settingsPage();
  globalThis.alert = (m) => alerts.push(m);
  const post = async (url, body) => { posts.push([url, body]); return answer(url); };
  panel.initSettings({ byId: page.byId, esc, escA: esc, post, setBack() {}, projAutoHex: () => '#888888', projLook: () => ({ short: 'x' }) });
  try {
    await panel.openSettings();
    await fn(page, posts, alerts);
  } finally {
    globalThis.fetch = realFetch;
    if (realAlert === undefined) delete globalThis.alert; else globalThis.alert = realAlert;
  }
}
// the registry save fails with an output, so the form stays open and Save can run again
const regFails = (url) => (url === '/api/registry' ? { ok: false, output: 'not in this test' } : { ok: true });

test('the card: a fresh form has no edit, and Save with no change posts no shares', async () => {
  await withForm({ answer: regFails }, async (page, posts) => {
    assert.match(page.byId('logbody').innerHTML, /id="gsCard"/);
    assert.deepEqual(page.slots(), ['6 of 10 slots', '4 of 10 slots', '0 of 10 slots']);
    assert.equal(panel.settingsDirty(), false);
    await page.byId('saveReg').on.click();
    assert.deepEqual(posts.map(([u]) => u), ['/api/registry']);
  });
});

test('the card: a weight changes only the slot texts, a move keeps the focus, and Save posts one body before the registry, one time', async () => {
  await withForm({ answer: regFails }, async (page, posts) => {
    page.weight('beta', '6');
    assert.equal(page.byId('gsInner').innerHTML, '', 'a weight edit draws no HTML again');
    assert.deepEqual(page.slots(), ['5 of 10 slots', '5 of 10 slots', '0 of 10 slots']);
    assert.equal(panel.settingsDirty(), true);
    page.button('beta', 'up').on.click();
    assert.equal(page.focused, page.button('beta', 'down'), 'beta is first now: the focus goes to its down button');
    assert.equal(page.byId('gsLive').textContent, 'beta moved to place 1 of 3.');
    await page.byId('saveReg').on.click();
    assert.deepEqual(posts, [
      ['/api/group-shares', { groups: [{ group: 'beta', weight: 6 }, { group: 'acme', weight: 6 }, { group: '', weight: 0 }] }],
      ['/api/registry', { projects: [] }],
    ]);
    assert.equal(panel.settingsDirty(), false, 'the saved shares are the new start state');
    // the registry post failed: the next Save does not post the shares again
    posts.length = 0;
    await page.byId('saveReg').on.click();
    assert.deepEqual(posts.map(([u]) => u), ['/api/registry']);
  });
});

test('the card: a refused post keeps the form open with its edit, and stops Save before the registry', async () => {
  const error = 'weight must be 0 to 100';
  await withForm({ answer: () => ({ ok: false, error }) }, async (page, posts, alerts) => {
    page.weight('acme', '');
    assert.deepEqual(page.slots(), ['–', '–', '–']);
    await page.byId('saveReg').on.click();
    assert.deepEqual(posts.map(([u]) => u), ['/api/group-shares']);
    assert.equal(posts[0][1].groups[0].weight, null);
    assert.deepEqual(alerts, ['⚠️ ' + error]);
    assert.equal(panel.settingsDirty(), true);
  });
});

test('the card: the slots follow the run limit in the form, and the limit saves before the shares', async () => {
  await withForm({ gate: { maxRuns: 5, quotaPct: 90 }, answer: regFails }, async (page, posts) => {
    assert.deepEqual(page.slots(), ['3 of 5 slots', '2 of 5 slots', '0 of 5 slots'], 'the limit of the form, not of the shares answer');
    const gm = page.byId('gateMax');
    gm.value = '20';
    gm.on.input();
    assert.deepEqual(page.slots(), ['12 of 20 slots', '8 of 20 slots', '0 of 20 slots']);
    gm.value = '';
    gm.on.input();
    assert.deepEqual(page.slots(), ['–', '–', '–']);
    gm.value = '20';
    gm.on.input();
    page.weight('acme', '1');
    await page.byId('saveReg').on.click();
    assert.deepEqual(posts.map(([u]) => u), ['/api/launch-gate', '/api/group-shares', '/api/registry']);
  });
});

test('the text button of the Settings bar has a line height, so its words do not lie on top of each other when they wrap', () => {
  const css = readFileSync(new URL('../../page/js/drawers/lanes.css', import.meta.url), 'utf8');
  assert.match(css, /^ {2}\.setupbar \.pbtn \{ line-height:1\.4; \}/m);
});

test('the card: no card when the shares cannot be read or no group is there', async () => {
  for (const shares of [null, { maxRuns: 10, groups: [] }]) {
    await withForm({ shares, gate: { maxRuns: 5, quotaPct: 90 }, answer: regFails }, async (page) => {
      assert.ok(!page.byId('logbody').innerHTML.includes('gsCard'));
      page.byId('gateMax').value = '6';
      page.byId('gateMax').on.input();
      assert.equal(page.byId('gsInner').innerHTML, '');
    });
  }
});
