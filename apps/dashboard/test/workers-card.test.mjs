import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { workersCardHtml, workersInnerHtml, switchChanges, saveSwitches, speedOrder, startOrder, moveName, ranksOf, rankChanges, saveRanks, shownName } from '../page/js/workers-card.js';

const PANEL = readFileSync(fileURLToPath(new URL('../features/settings/panel.js', import.meta.url)), 'utf8');
const W = { port: null, jobs: [], workers: [
  { name: 'mini', os: 'darwin', budget: 6, held: 2, off: false },
  { name: 'pc', os: null, budget: null, held: 0, off: true },
] };

test('workersCardHtml: a checked box for an on worker, an unchecked box for an off worker, and – for null values', () => {
  const h = workersCardHtml(W, {});
  assert.match(h, /<span class="flabel">Test workers \(all projects\)<\/span>/);
  assert.match(h, /<input type="checkbox" data-worker="mini" checked> mini <span class="dim">· darwin · 2\/6<\/span>/);
  assert.match(h, /<input type="checkbox" data-worker="pc"> pc <span class="dim">· – · –<\/span>/);
  // all boxes sit in one numbered list of the second grid column, one row per worker
  assert.match(h, /<\/span><div class="tw-col"><ol class="tw-list tw-order"><li><span class="tw-num" aria-hidden="true">1\.<\/span><label><input [^>]*data-worker="mini"[^]*<\/label><\/li><li><span class="tw-num" aria-hidden="true">2\.<\/span><label><input [^>]*data-worker="pc"[^]*<\/label><\/li><\/ol><button [^]*<\/button><\/div><\/div><div class="pcard-foot">/);
  // the form map wins over the saved value, so a redraw keeps an unsaved box
  const flipped = workersCardHtml(W, { mini: true, pc: false });
  assert.match(flipped, /data-worker="mini">/);
  assert.match(flipped, /data-worker="pc" checked>/);
  // a name that an object inherits is no form value: the saved value counts
  assert.match(workersCardHtml({ workers: [{ name: 'constructor', os: 'linux', budget: 2, held: 0, off: false }] }, {}),
    /data-worker="constructor" checked>/);
});

test('workersCardHtml: no card with no answer or an error answer, the start hint for an empty list, escaped names', () => {
  assert.equal(workersCardHtml(null, {}), '');
  assert.equal(workersCardHtml({ error: 'not found' }, {}), '');
  assert.match(workersCardHtml({ workers: [], jobs: [] }, {}),
    /No worker has polled yet\./);
  const h = workersCardHtml({ workers: [{ name: '<b>"x', os: 'linux', budget: 2, held: 0, off: false }] }, {});
  assert.ok(!h.includes('<b>'));
  assert.match(h, /data-worker="&lt;b&gt;&quot;x"/);
});

test('workersCardHtml: the Add a worker button shows with no worker and with workers in both order modes', () => {
  const tip = /<button type="button" class="pbtn" id="twAdd">[^]*Add a worker<\/button>/;
  assert.match(workersCardHtml({ workers: [], jobs: [] }, {}), tip);
  assert.match(workersCardHtml(W, {}, { mode: 'speed', order: [] }), tip);
  assert.match(workersCardHtml(W, {}, { mode: 'mine', order: ['mini', 'pc'] }), tip);
});

test('test-line.css: the worker boxes wrap as one list, each on one line; a touch label keeps its spaces and 44 px', () => {
  const css = readFileSync(fileURLToPath(new URL('../features/test-line/test-line.css', import.meta.url)), 'utf8');
  assert.match(css, /\.pcard \.tw-list \{ display:flex; flex-wrap:wrap; gap:4px 16px; min-width:0; \}/);
  assert.match(css, /\.pcard \.tw-list label \{ white-space:nowrap; \}/);
  assert.match(css, /@media \(pointer: coarse\) \{(?:[^@}]*\})*?[^@}]*\.pcard label:has\(\[data-worker\]\), \.pcard label:has\(\[data-tw\]\) \{ display:inline-flex; align-items:center; gap:0\.3em; min-height:44px; \}/);
});

test('switchChanges: only the changed names', () => {
  assert.deepEqual(switchChanges({ mini: false, pc: true }, { mini: true, pc: true }), [{ name: 'mini', on: false }]);
  assert.deepEqual(switchChanges({ mini: false, pc: true }, { mini: false, pc: false }), [{ name: 'pc', on: true }]);
  assert.deepEqual(switchChanges({ mini: false }, { mini: false }), []);
  assert.deepEqual(switchChanges(null, null), []);
});

// a fake post() that records its calls and gives the answers of the test in order
const fakePost = (...answers) => {
  const calls = [];
  const post = async (url, body) => { calls.push([url, body]); return answers.shift(); };
  return { calls, post };
};

test('saveSwitches: posts each change and reports each saved one; no change posts nothing', async () => {
  const saved = [], alerts = [];
  const f = fakePost({ ok: true, off: ['mini'] }, { ok: true, off: ['mini'] });
  assert.equal(await saveSwitches({ changes: [{ name: 'mini', on: false }, { name: 'pc', on: true }], post: f.post,
    alert: (m) => alerts.push(m), saved: (n, on) => saved.push([n, on]) }), true);
  assert.deepEqual(f.calls, [['/api/workers/switch', { name: 'mini', on: false }], ['/api/workers/switch', { name: 'pc', on: true }]]);
  assert.deepEqual(saved, [['mini', false], ['pc', true]]);
  const none = fakePost();
  assert.equal(await saveSwitches({ changes: [], post: none.post, alert: (m) => alerts.push(m), saved: () => {} }), true);
  assert.deepEqual(none.calls, []);
  assert.deepEqual(alerts, []);
});

test('saveSwitches: stops at the first refused post with its error, a fixed text, or nothing when post() showed output', async () => {
  for (const [answer, alertText] of [[{ ok: false, error: 'bad switch' }, '⚠️ bad switch'],
    [{ ok: false }, '⚠️ The test worker pc was not switched.'], [{ ok: false, output: 'shown already' }, null]]) {
    const saved = [], alerts = [];
    const f = fakePost({ ok: true }, answer, { ok: true });
    const ok = await saveSwitches({ changes: [{ name: 'mini', on: false }, { name: 'pc', on: true }, { name: 'box', on: false }],
      post: f.post, alert: (m) => alerts.push(m), saved: (n, on) => saved.push([n, on]) });
    assert.equal(ok, false);
    assert.deepEqual(saved, [['mini', false]], 'the change before the refusal is reported');
    assert.equal(f.calls.length, 2, 'the change after the refusal is not posted');
    assert.deepEqual(alerts, alertText ? [alertText] : []);
  }
});

test('panel.js: reads /api/workers, draws the card after the budget card, counts it as dirty, saves before the gate, the project switch', () => {
  assert.match(PANEL, /import \{ workersCardHtml, workersInnerHtml, switchChanges, saveSwitches, startOrder, moveName, ranksOf, rankChanges, saveRanks, shownName \} from '\.\.\/\.\.\/page\/js\/workers-card\.js';/);
  assert.match(PANEL, /fetch\('\/api\/workers'\)\.then\(\(r\) => \(r\.ok \? r\.json\(\) : null\)\)\.catch\(\(\) => null\)/);
  const budgetAt = PANEL.indexOf('h += budgetCardHtml(');
  assert.ok(budgetAt > 0 && PANEL.indexOf('h += workersCardHtml(wk, offNow, ord);') > budgetAt, 'the card comes after the budget card');
  assert.match(PANEL, /workersDirty\(\) \|\| \(!!line && budgetVal !== budgetSaved\) \|\| budgetBadInput\(\);/);
  // the off maps live outside render(), so a redraw keeps the unsaved boxes
  const renderAt = PANEL.indexOf('const render = () => {');
  const mapsAt = PANEL.indexOf('const offSaved = Object.create(null), offNow = Object.create(null);');
  assert.ok(mapsAt > 0 && mapsAt < renderAt);
  const saveAt = PANEL.indexOf("byId('saveReg').addEventListener('click'");
  const budgetSaveAt = PANEL.indexOf('await saveBudget(', saveAt);
  const switchAt = PANEL.indexOf('await saveSwitches(', saveAt);
  const gateAt = PANEL.indexOf("post('/api/launch-gate'", saveAt);
  assert.ok(budgetSaveAt > saveAt && switchAt > budgetSaveAt && gateAt > switchAt, 'the switches save after the budget, before the gate');
  assert.match(PANEL, /saved: \(name, on\) => \{ offSaved\[name\] = !on; \} \}\)\) return;/);
  assert.match(PANEL, /data-tw="' \+ i \+ '"' \+ \(e\.testWorkers === true \? ' checked' : ''\) \+\s*'> send waiting test runs to test workers<\/label>'/);
  assert.match(PANEL, /if \(el\.checked\) rows\[\+el\.dataset\.tw\]\.testWorkers = true;\s*else delete rows\[\+el\.dataset\.tw\]\.testWorkers;/);
  assert.match(PANEL, /querySelectorAll\('input\[data-worker\]'\)\.forEach\(\(el\) =>\s*el\.addEventListener\('change', \(\) => \{ offNow\[el\.dataset\.worker\] = !el\.checked; \}\)\);/);
});


// mini 40 s, pc 30 s, box no score: the speed order is pc, mini, box
const S = { benchV: 1, workers: [
  { name: 'mini', os: 'darwin', budget: 6, held: 2, off: false, speed: { ms: 40000, at: 1, v: 1 }, rank: null },
  { name: 'pc', os: 'linux', budget: 8, held: 0, off: false, speed: { ms: 30000, at: 1, v: 1 }, rank: null },
  { name: 'box', os: 'linux', budget: 4, held: 0, off: true, speed: null, rank: null },
] };
const rowNames = (h) => [...h.matchAll(/data-worker="([^"]+)"/g)].map((m) => m[1]);

test('speedOrder and startOrder: the fastest valid score first, no score last; places first in My order mode', () => {
  assert.deepEqual(speedOrder(S.workers, 1), ['pc', 'mini', 'box']);
  assert.deepEqual(speedOrder(S.workers, 2), ['box', 'mini', 'pc'], 'a score of another version is no score: by name');
  assert.deepEqual(startOrder(S), { mode: 'speed', order: ['pc', 'mini', 'box'] });
  const ranked = { ...S, workers: S.workers.map((x) => ({ ...x, rank: { mini: 2, box: 1 }[x.name] ?? null })) };
  assert.deepEqual(startOrder(ranked), { mode: 'mine', order: ['box', 'mini', 'pc'] });
  assert.deepEqual(startOrder(null), { mode: 'speed', order: [] });
});

test('moveName and ranksOf: one place up or down, no change at an end; places only in My order mode', () => {
  assert.deepEqual(moveName(['pc', 'mini', 'box'], 'mini', -1), ['mini', 'pc', 'box']);
  assert.deepEqual(moveName(['pc', 'mini', 'box'], 'mini', 1), ['pc', 'box', 'mini']);
  assert.deepEqual(moveName(['pc', 'mini'], 'pc', -1), ['pc', 'mini'], 'the first stays first');
  assert.deepEqual(moveName(['pc', 'mini'], 'mini', 1), ['pc', 'mini'], 'the last stays last');
  assert.deepEqual({ ...ranksOf({ mode: 'mine', order: ['pc', 'mini'] }, ['mini', 'pc', 'box']) }, { mini: 2, pc: 1, box: null });
  assert.deepEqual({ ...ranksOf({ mode: 'speed', order: ['pc', 'mini'] }, ['mini', 'pc']) }, { mini: null, pc: null });
  assert.deepEqual(rankChanges({ mini: null, pc: 2 }, { mini: 1, pc: 2 }), [{ name: 'mini', rank: 1 }]);
  assert.deepEqual(rankChanges({ mini: 1 }, { mini: null }), [{ name: 'mini', rank: null }]);
});

test('workersCardHtml: Fastest first numbers the workers by speed with their score, no move buttons, the speed foot', () => {
  const h = workersCardHtml(S, {}, startOrder(S));
  assert.match(h, /^<div class="pcard" id="twCard"><div class="tw-inner" id="twInner">/);
  assert.match(h, /<span class="tw-live" id="twLive" role="status"><\/span><\/div>$/);
  assert.match(h, /<span class="flabel">Order<\/span><select id="twMode" aria-label="Order of test parts"><option value="speed" selected>Fastest first \(automatic\)<\/option><option value="mine">My order<\/option><\/select>/);
  assert.deepEqual(rowNames(h), ['pc', 'mini', 'box']);
  assert.match(h, /data-worker="pc" checked> pc <span class="dim">· linux · 0\/8 · 30 s<\/span>/);
  assert.match(h, /data-worker="box"> box <span class="dim">· linux · 0\/4<\/span>/, 'no score: no speed part');
  assert.doesNotMatch(h, /data-wmove/);
  assert.match(h, /This Mac runs each test part it has room for first\. A waiting part goes to the fastest free worker; a worker slower than this Mac gets it only when it still ends it sooner\./);
});

test('workersInnerHtml: My order numbers the rows in the order, with move buttons named by worker and place; the ends are disabled', () => {
  const h = workersInnerHtml(S, {}, { mode: 'mine', order: ['mini', 'box', 'pc'] });
  assert.match(h, /<option value="mine" selected>My order<\/option>/);
  assert.deepEqual(rowNames(h), ['mini', 'box', 'pc']);
  assert.match(h, /<ol class="tw-list tw-order"><li><span class="tw-num" aria-hidden="true">1\.<\/span><label>/);
  assert.match(h, /<button type="button" class="pbtn" data-wmove="up" data-wname="mini" aria-label="Move mini up \(place 1 of 3\)" title="Move up" disabled>/);
  assert.match(h, /data-wmove="down" data-wname="mini" aria-label="Move mini down \(place 1 of 3\)" title="Move down">/);
  assert.match(h, /data-wmove="down" data-wname="pc" aria-label="Move pc down \(place 3 of 3\)" title="Move down" disabled>/);
  assert.match(h, /A test part goes to the first free computer of your list\. A worker above This Mac gets it before it starts here; a worker below This Mac gets it only when it waits here\./);
  // a worker that the order does not name (a new worker) comes last, by speed
  assert.deepEqual(rowNames(workersInnerHtml(S, {}, { mode: 'mine', order: ['box'] })), ['box', 'pc', 'mini']);
});

// S with this computer (35 s: between pc and mini); `ranks`: name → place
const withHere = (hereRank, ranks = {}) => ({ ...S, hereName: '@here', hereRank, here: { speed: { ms: 35000, at: 1, v: 1 } },
  workers: S.workers.map((x) => ({ ...x, rank: ranks[x.name] ?? null })) });
// the names of the numbered rows, also the row with no box
const allRows = (h) => [...h.matchAll(/<li><span class="tw-num" aria-hidden="true">\d+\.<\/span>(?:<label><input [^>]*data-worker="([^"]+)"|<span class="tw-here">([^<]+))/g)].map((m) => m[1] ?? m[2]);

test('startOrder with This Mac: its place, place 1 with no place, first on a tie; ranksOf gives its place', () => {
  assert.deepEqual(startOrder(withHere(2, { pc: 1, mini: 3 })), { mode: 'mine', order: ['pc', '@here', 'mini', 'box'] });
  assert.deepEqual(startOrder(withHere(2)), { mode: 'mine', order: ['@here', 'pc', 'mini', 'box'] }, 'only This Mac has a place');
  assert.deepEqual(startOrder(withHere(null)), { mode: 'speed', order: ['@here', 'pc', 'mini', 'box'] });
  assert.deepEqual(startOrder(withHere(2, { pc: 1, mini: 2 })).order, ['pc', '@here', 'mini', 'box'], 'a worker on the same place is not above This Mac');
  // an order file with only workers: This Mac takes parts first, as the book does
  const old = startOrder(withHere(null, { mini: 1 }));
  assert.deepEqual(old, { mode: 'mine', order: ['@here', 'mini', 'pc', 'box'] });
  assert.deepEqual({ ...ranksOf(old, ['mini', '@here']) }, { mini: 2, '@here': 1 });
  assert.deepEqual({ ...ranksOf({ ...old, mode: 'speed' }, ['mini', '@here']) }, { mini: null, '@here': null });
  assert.deepEqual(startOrder({ ...withHere(2), workers: [] }), { mode: 'speed', order: [] });
});

test('workersInnerHtml: This Mac is a row with no box: by speed in Fastest first, with move buttons in My order', () => {
  const w = withHere(null);
  const speed = workersInnerHtml(w, {}, startOrder(w));
  assert.deepEqual(allRows(speed), ['pc', 'This Mac', 'mini', 'box']);
  assert.match(speed, /<span class="tw-here">This Mac<span class="dim"> · 35 s<\/span><\/span><\/li>/);
  assert.doesNotMatch(speed, /data-wmove|data-worker="@here"/);
  const mine = workersInnerHtml(w, {}, { mode: 'mine', order: ['mini', '@here', 'pc'] });
  assert.deepEqual(allRows(mine), ['mini', 'This Mac', 'pc', 'box']);
  assert.match(mine, /data-wmove="up" data-wname="@here" aria-label="Move This Mac up \(place 2 of 4\)" title="Move up">/);
  assert.match(mine, /data-wmove="down" data-wname="@here" aria-label="Move This Mac down \(place 2 of 4\)" title="Move down">/);
  assert.doesNotMatch(mine, /data-worker="@here"/);
  // a score of another version is no score, and an empty list keeps the start hint
  assert.match(workersInnerHtml({ ...w, benchV: 2 }, {}, null), /<span class="tw-here">This Mac<span class="dim"><\/span><\/span>/);
  const none = workersInnerHtml({ ...w, workers: [] }, {}, { mode: 'speed', order: [] });
  assert.doesNotMatch(none, /tw-here/);
  assert.match(none, /No worker has polled yet\./);
  assert.equal(shownName(w, '@here'), 'This Mac');
  assert.equal(shownName(w, 'mini'), 'mini');
});

test('saveRanks: posts each change to /api/workers/rank, reports each saved one, stops at the first refusal', async () => {
  const saved = [], alerts = [];
  const f = fakePost({ ok: true }, { ok: false, error: 'bad rank' }, { ok: true });
  assert.equal(await saveRanks({ changes: [{ name: 'mini', rank: 1 }, { name: 'pc', rank: null }, { name: 'box', rank: 2 }], post: f.post,
    alert: (m) => alerts.push(m), saved: (n, r) => saved.push([n, r]) }), false);
  assert.deepEqual(f.calls, [['/api/workers/rank', { name: 'mini', rank: 1 }], ['/api/workers/rank', { name: 'pc', rank: null }]]);
  assert.deepEqual(saved, [['mini', 1]]);
  assert.deepEqual(alerts, ['⚠️ bad rank']);
  const g = fakePost({ ok: false });
  await saveRanks({ changes: [{ name: 'pc', rank: 3 }], post: g.post, alert: (m) => alerts.push(m), saved: () => {} });
  assert.equal(alerts.at(-1), '⚠️ The order of the test worker pc was not saved.');
});

test('panel.js: the order state lives outside render(), counts as dirty, a move keeps the focus and reads out the place, the order saves after the switches', () => {
  const renderAt = PANEL.indexOf('const render = () => {');
  const ordAt = PANEL.indexOf('const ord = startOrder(wk);');
  assert.ok(ordAt > 0 && ordAt < renderAt);
  assert.match(PANEL, /rankChanges\(rankOpen, rankNow\(\)\)\.length > 0;/);
  assert.match(PANEL, /byId\('twInner'\)\.innerHTML = workersInnerHtml\(wk, offNow, ord\); bindWorkers\(byId\('twInner'\)\);/);
  assert.match(PANEL, /\(same && !same\.disabled \? same : btns\.find\(\(b\) => b\.dataset\.wmove !== dir\)\)\?\.focus\?\.\(\);/);
  assert.match(PANEL, /byId\('twLive'\)\.textContent = shownName\(wk, name\) \+ ' moved to place ' \+/);
  const saveAt = PANEL.indexOf("byId('saveReg').addEventListener('click'");
  const switchAt = PANEL.indexOf('await saveSwitches(', saveAt);
  const rankAt = PANEL.indexOf('await saveRanks(', saveAt);
  const gateAt = PANEL.indexOf("post('/api/launch-gate'", saveAt);
  assert.ok(switchAt > saveAt && rankAt > switchAt && gateAt > rankAt, 'the switches, the order, then the gate');
  assert.match(PANEL, /saved: \(name, rank\) => \{ rankSaved\[name\] = rankOpen\[name\] = rank; \} \}\)\) return;\s*rankOpen = rankNow\(\);/);
});

test('test-line.css: the ordered rows, the move buttons (44 px on touch) and the hidden status line', () => {
  const css = readFileSync(fileURLToPath(new URL('../features/test-line/test-line.css', import.meta.url)), 'utf8');
  assert.match(css, /\.pcard \.tw-order \{ flex-direction:column;/);
  assert.match(css, /\.pcard \.tw-move \{ margin-left:auto;/);
  assert.match(css, /\.pcard \.tw-order label \{ white-space:normal; min-width:0; overflow-wrap:anywhere; \}/, "a long label wraps: the move buttons stay in view at 390 px");
  assert.match(css, /@media \(pointer: coarse\) \{(?:[^@}]*\})*?[^@}]*\.pcard \.tw-order label:has\(\[data-worker\]\) \{ display:block; box-sizing:border-box; padding:12px 0; \}/, 'on touch the name and the details of an ordered row wrap as one text');
  assert.match(css, /@media \(max-width: 440px\) \{\s*\.pcard \.tw-col \{ grid-column:1 \/ -1; \}\s*\.pcard \.tw-order li \{ gap:4px; \}/, 'on a phone the ordered rows take the full card width, with small gaps');
  assert.match(css, /\.tw-live \{ position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset\(50%\);/);
  assert.match(css, /@media \(pointer: coarse\) \{(?:[^@}]*\})*?[^@}]*\.pcard \.tw-move \.pbtn \{ min-width:44px; min-height:44px; \}/);
});
