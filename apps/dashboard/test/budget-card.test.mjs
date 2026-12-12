import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { budgetCardHtml, budgetChange } from '../page/js/budget-card.js';

const PANEL = readFileSync(fileURLToPath(new URL('../features/settings/panel.js', import.meta.url)), 'utf8');
const LINE = { cores: 14, budget: 10, defaultBudget: 10, saved: null, used: 6, waitingRuns: 2 };

test('budgetCardHtml: the field, its range, the default button, the foot and the open button', () => {
  const h = budgetCardHtml(LINE, null);
  assert.match(h, /<input type="number" id="testBudget" min="1" max="14" step="1" placeholder="10" value=""/);
  assert.ok(h.includes('1–14; empty = default'));
  assert.ok(h.includes('Default 10 of 14 cores. Now: 6/10 cores in use, 2 runs wait.'));
  assert.ok(h.includes('id="testBudgetDefault"'));
  assert.ok(h.includes('id="testLineOpen"'));
  assert.ok(!h.includes('cut to'));
  assert.ok(budgetCardHtml(LINE, 8).includes('value="8"'));
  assert.ok(budgetCardHtml({ ...LINE, waitingRuns: 1 }, null).includes('1 run waits.'));
});

test('budgetCardHtml: a saved value above the cores shows the cut note; text is escaped', () => {
  assert.ok(budgetCardHtml({ ...LINE, saved: 20, budget: 14 }, 20).includes('saved 20, cut to 14 cores'));
  const h = budgetCardHtml(LINE, '<b>"x');
  assert.ok(!h.includes('<b>'));
  assert.ok(h.includes('value="&lt;b&gt;&quot;x"'));
});

test('test-line.css: on a narrow screen the card row wraps and the field and default button keep their size', () => {
  const css = readFileSync(fileURLToPath(new URL('../features/test-line/test-line.css', import.meta.url)), 'utf8');
  assert.match(css, /\.pcard \.plook:has\(#testBudget\) \{ flex-wrap:wrap; \}/);
  assert.match(css, /\.pcard #testBudget \{ flex-shrink:0; \}/);
  assert.match(css, /\.pcard #testBudgetDefault \{ white-space:nowrap; \}/);
});

test('budgetChange: the POST body only when the value changed', () => {
  assert.deepEqual(budgetChange(null, 8), { cores: 8 });
  assert.deepEqual(budgetChange(8, null), { cores: null });
  assert.equal(budgetChange(8, 8), null);
  assert.equal(budgetChange(null, null), null);
});

test('panel.js: imports the card, counts it as dirty, checks badInput before the post, asks before it opens the line', () => {
  assert.match(PANEL, /import \{ budgetCardHtml, budgetChange \} from '\.\.\/\.\.\/page\/js\/budget-card\.js';/);
  assert.match(PANEL, /budgetVal !== budgetSaved/);
  assert.match(PANEL, /if \(line\) h \+= budgetCardHtml\(line, budgetVal\);/);
  const saveAt = PANEL.indexOf("byId('saveReg').addEventListener('click'");
  const bad = PANEL.indexOf('tb.validity.badInput) {', saveAt);
  const postAt = PANEL.indexOf("post('/api/test-budget'");
  assert.ok(saveAt > 0 && bad > saveAt && postAt > bad, 'the save checks badInput before the post');
  // text that is not a number reads as null, which can equal the saved default: the form still counts as dirty
  assert.match(PANEL, /budgetBadInput = \(\) => \{ const tb = line && byId\('testBudget'\); return !!\(tb && tb\.validity\.badInput\); \};/);
  assert.match(PANEL, /\(!!line && budgetVal !== budgetSaved\) \|\| budgetBadInput\(\);/);
  assert.ok(PANEL.includes('Test cores: type a whole number from 1 to '));
  assert.match(PANEL, /byId\('testLineOpen'\)\.addEventListener\('click', \(\) => \{\s*if \(settingsDirty\(\) && !confirm\('Leave settings without saving your changes\?'\)\) return;\s*byId\('testLineBtn'\)\.click\(\);/);
  assert.ok(PANEL.includes('(the test core budget)'));
});
