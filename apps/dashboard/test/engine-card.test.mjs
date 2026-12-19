// Tests of the settings card "Engine per pipeline step" (page/js/engine-card.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { engineCardHtml, codexUsageText, changedEngines } from '../page/js/engine-card.js';
import { ENGINE_VALUE_LABELS, ENGINE_STEPS, ENGINE_LABELS } from '../engines.mjs';

const base = {
  steps: ENGINE_STEPS,
  labels: ENGINE_LABELS,
  values: ['claude', 'codex'],
  valueLabels: ENGINE_VALUE_LABELS,
  nearPct: 90,
  engines: { implement: 'codex', test: 'claude', 'code-review': 'claude', 'test-review': 'codex' },
  codex: { windows: [] },
};
// the select of one step, with its options
const selectOf = (h, step) => h.match(new RegExp('<select data-engine="' + step + '"[^>]*>(.*?)</select>'));

test('engineCardHtml: stepValues gives each step its own options (claude-lean only for code-review); no stepValues uses values', () => {
  const stepValues = { implement: ['claude', 'codex'], test: ['claude', 'codex'], 'code-review': ['claude', 'codex', 'claude-lean'], 'test-review': ['claude', 'codex'] };
  const h = engineCardHtml({ ...base, stepValues, engines: { ...base.engines, 'code-review': 'claude-lean' } });
  const opts = (step) => [...selectOf(h, step)[1].matchAll(/<option value="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(opts('code-review'), ['claude', 'codex', 'claude-lean']);
  assert.match(selectOf(h, 'code-review')[1], /<option value="claude-lean" selected>Both, lean Claude<\/option>/);
  for (const step of ['implement', 'test', 'test-review']) assert.deepEqual(opts(step), ['claude', 'codex'], step);
  const old = engineCardHtml(base);
  assert.deepEqual([...selectOf(old, 'code-review')[1].matchAll(/<option value="([^"]+)"/g)].map((m) => m[1]), ['claude', 'codex']);
});

test('engineCardHtml: the foot text shows the nearPct of the server', () => {
  const h = engineCardHtml({ ...base, nearPct: 85 });
  assert.match(h, /a window is at 85 % or more/);
  assert.match(h, /Engine per pipeline step \(all projects\)/);
});

test('engineCardHtml: the foot text names the steps that stay on Claude', () => {
  const h = engineCardHtml(base);
  assert.ok(h.includes('Codex runs with full access, limited to the worktree by its skill. A test step with a browser test, and every step of a fast run, stay on Claude.'), h);
});

test('engineCardHtml: one select per step, the saved value selected, the option labels per step', () => {
  const h = engineCardHtml(base);
  assert.deepEqual([...h.matchAll(/<select data-engine="([^"]+)"/g)].map((m) => m[1]), ['implement', 'test', 'code-review', 'test-review']);
  assert.match(h, /<span class="flabel">implement<\/span>/);
  assert.match(h, /<span class="flabel">test<\/span>/);
  const im = selectOf(h, 'implement')[1];
  assert.match(im, /<option value="claude">Claude \(today\)<\/option>/);
  assert.match(im, /<option value="codex" selected>Codex<\/option>/);
  const te = selectOf(h, 'test')[1];
  assert.match(te, /<option value="claude" selected>Claude \(today\)<\/option>/);
  assert.match(te, /<option value="codex">Codex<\/option>/);
  assert.match(h, /<span class="flabel">verify › test-review<\/span>/);
  assert.match(h, /<span class="flabel">verify › code-review<\/span>/);
  const tr = selectOf(h, 'test-review')[1];
  assert.match(tr, /<option value="codex" selected>Codex<\/option>/);
  assert.match(tr, /<option value="claude">Claude \(today\)<\/option>/);
  const cr = selectOf(h, 'code-review')[1];
  assert.match(cr, /<option value="claude" selected>Both \(today\)<\/option>/);
  assert.match(cr, /<option value="codex">Codex only<\/option>/);
});

test('engineCardHtml: a step with no label shows its name, and its options show the values', () => {
  const h = engineCardHtml({ ...base, steps: ['x-step'], engines: {} });
  assert.match(h, /<span class="flabel">x-step<\/span>/);
  const xs = selectOf(h, 'x-step')[1];
  assert.match(xs, /<option value="claude">claude<\/option>/);
  assert.match(xs, /<option value="codex">codex<\/option>/);
});

test('the card selects get the field style of the settings form, and fit their column (browser test, 390 px)', () => {
  const css = readFileSync(new URL('../page/js/drawers/lanes.css', import.meta.url), 'utf8');
  const rule = css.match(/\.pcard select \{([^}]*)\}/);
  assert.ok(rule, 'a .pcard select rule');
  for (const part of ['background:var(--input)', 'border:1px solid var(--line)', 'max-width:100%'])
    assert.ok(rule[1].includes(part), part);
});

test('changedEngines: only the steps that differ from the saved value, for the merge save', () => {
  const saved = { 'code-review': 'claude', 'test-review': 'claude' };
  assert.deepEqual(changedEngines(saved, { 'code-review': 'claude', 'test-review': 'codex' }), { 'test-review': 'codex' });
  assert.deepEqual(changedEngines(saved, { ...saved }), {});
  assert.deepEqual(changedEngines(null, { 'code-review': 'codex' }), { 'code-review': 'codex' });
});

test('the settings save posts changedEngines, not the whole form', () => {
  const src = readFileSync(new URL('../features/settings/panel.js', import.meta.url), 'utf8');
  assert.match(src, /post\('\/api\/engines', \{ engines: changedEngines\(JSON\.parse\(enginesSaved\), engines\) \}\)/);
});

test('codexUsageText: window names, no reading, and escaped text', () => {
  assert.equal(codexUsageText({ windows: [{ name: 'five_hour', pct: 12 }, { name: 'seven_day', pct: 40 }] }),
    'Codex now: 5-hour window 12 %, weekly window 40 %.');
  assert.equal(codexUsageText({ windows: [] }), 'Codex now: no reading.');
  assert.equal(codexUsageText(null), 'Codex now: no reading.');
  const t = codexUsageText({ windows: [{ name: '<b>x', pct: 5 }] });
  assert.ok(!t.includes('<b>'), t);
  assert.match(t, /&lt;b&gt;x 5 %/);
});
