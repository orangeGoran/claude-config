import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { budgetCardHtml, budgetChange, saveBudget } from '../page/js/budget-card.js';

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

// a fake post() that records its calls and gives the answer of the test
const fakePost = (answer) => {
  const calls = [];
  const post = async (url, body) => { calls.push([url, body]); return answer; };
  return { calls, post };
};

test('saveBudget: text that is not a number alerts and posts nothing', async () => {
  const { calls, post } = fakePost({ ok: true });
  const alerts = [];
  const ok = await saveBudget({ badInput: true, cores: 14, saved: 8, value: null, post, alert: (m) => alerts.push(m) });
  assert.equal(ok, false);
  assert.deepEqual(calls, []);
  assert.deepEqual(alerts, ['Test cores: type a whole number from 1 to 14, or leave the field empty for the default.']);
});

test('saveBudget: a changed value posts its body; no change posts nothing; ↺ default posts null', async () => {
  const alerts = [];
  const alert = (m) => alerts.push(m);
  let f = fakePost({ ok: true });
  assert.equal(await saveBudget({ badInput: false, cores: 14, saved: null, value: 8, post: f.post, alert }), true);
  assert.deepEqual(f.calls, [['/api/test-budget', { cores: 8 }]]);
  f = fakePost({ ok: true });
  assert.equal(await saveBudget({ badInput: false, cores: 14, saved: 8, value: 8, post: f.post, alert }), true);
  assert.deepEqual(f.calls, []);
  f = fakePost({ ok: true });
  assert.equal(await saveBudget({ badInput: false, cores: 14, saved: 8, value: null, post: f.post, alert }), true);
  assert.deepEqual(f.calls, [['/api/test-budget', { cores: null }]]);
  assert.deepEqual(alerts, []);
});

test('saveBudget: a failed post stops the save and shows the server error, or nothing when post() showed output', async () => {
  const alerts = [];
  const alert = (m) => alerts.push(m);
  let f = fakePost({ ok: false, error: 'cores must be a whole number from 1 to 14' });
  assert.equal(await saveBudget({ badInput: false, cores: 14, saved: null, value: 99, post: f.post, alert }), false);
  f = fakePost({ ok: false });
  assert.equal(await saveBudget({ badInput: false, cores: 14, saved: null, value: 99, post: f.post, alert }), false);
  f = fakePost({ ok: false, output: 'shown already' });
  assert.equal(await saveBudget({ badInput: false, cores: 14, saved: null, value: 99, post: f.post, alert }), false);
  assert.deepEqual(alerts, ['⚠️ cores must be a whole number from 1 to 14', '⚠️ The test cores were not saved.']);
});

test('panel.js: imports the card, counts it as dirty, saves the budget through saveBudget, asks before it opens the line', () => {
  assert.match(PANEL, /import \{ budgetCardHtml, saveBudget \} from '\.\.\/\.\.\/page\/js\/budget-card\.js';/);
  assert.match(PANEL, /budgetVal !== budgetSaved/);
  assert.match(PANEL, /if \(line\) h \+= budgetCardHtml\(line, budgetVal\);/);
  const saveAt = PANEL.indexOf("byId('saveReg').addEventListener('click'");
  const budgetAt = PANEL.indexOf('await saveBudget({ badInput: !!(tb && tb.validity.badInput), cores: line.cores, saved: budgetSaved,', saveAt);
  const gateAt = PANEL.indexOf("post('/api/launch-gate'", saveAt);
  assert.ok(saveAt > 0 && budgetAt > saveAt && gateAt > budgetAt, 'the budget is saved first, before the other parts');
  assert.match(PANEL, /if \(line\) \{\s*const ok = await saveBudget\(\{ badInput: !!\(tb && tb\.validity\.badInput\), cores: line\.cores, saved: budgetSaved,\s*value: budgetVal, post, alert: \(m\) => alert\(m\) \}\);\s*if \(!ok\) return;\s*budgetSaved = budgetVal;/);
  // text that is not a number reads as null, which can equal the saved default: the form still counts as dirty
  assert.match(PANEL, /budgetBadInput = \(\) => \{ const tb = line && byId\('testBudget'\); return !!\(tb && tb\.validity\.badInput\); \};/);
  assert.match(PANEL, /\(!!line && budgetVal !== budgetSaved\) \|\| budgetBadInput\(\);/);
  assert.match(PANEL, /byId\('testLineOpen'\)\.addEventListener\('click', \(\) => \{\s*if \(settingsDirty\(\) && !confirm\('Leave settings without saving your changes\?'\)\) return;\s*byId\('testLineBtn'\)\.click\(\);/);
});
