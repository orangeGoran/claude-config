import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { workersCardHtml, switchChanges, saveSwitches } from '../page/js/workers-card.js';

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
  // all boxes sit in one list of the second grid column, so the second worker does not fall into the label column
  assert.match(h, /<\/span><div class="tw-list"><label><input [^>]*data-worker="mini"[^]*<\/label><label><input [^>]*data-worker="pc"[^]*<\/label><\/div><\/div><div class="pcard-foot">/);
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
    /No worker has polled yet\. Start one with the command of docs\/plans-dashboard\.md, "Test workers"\./);
  const h = workersCardHtml({ workers: [{ name: '<b>"x', os: 'linux', budget: 2, held: 0, off: false }] }, {});
  assert.ok(!h.includes('<b>'));
  assert.match(h, /data-worker="&lt;b&gt;&quot;x"/);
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
  assert.match(PANEL, /import \{ workersCardHtml, switchChanges, saveSwitches \} from '\.\.\/\.\.\/page\/js\/workers-card\.js';/);
  assert.match(PANEL, /fetch\('\/api\/workers'\)\.then\(\(r\) => \(r\.ok \? r\.json\(\) : null\)\)\.catch\(\(\) => null\)/);
  const budgetAt = PANEL.indexOf('h += budgetCardHtml(');
  assert.ok(budgetAt > 0 && PANEL.indexOf('h += workersCardHtml(wk, offNow);') > budgetAt, 'the card comes after the budget card');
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
