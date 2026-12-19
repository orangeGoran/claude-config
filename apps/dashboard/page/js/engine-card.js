// The settings card "Engine per pipeline step": one select per pipeline step (docs/plans-dashboard.md, "Engine per pipeline step").
import { esc } from './text.js';

// the page names of the Codex usage windows; another name shows as it is
const WINDOW_NAMES = { five_hour: '5-hour window', seven_day: 'weekly window' };
// esc() keeps quotes; an attribute value also needs them escaped
const escAttr = (x) => esc(String(x)).replace(/"/g, '&quot;');

/**
 * Gives the Codex usage line of the card from the `codex` value of GET /api/engines.
 * Example: two windows at 12 % and 40 % give "Codex now: 5-hour window 12 %, weekly window 40 %.".
 * No window gives "Codex now: no reading.". The text is escaped for HTML.
 */
export function codexUsageText(codex) {
  const wins = (codex && Array.isArray(codex.windows)) ? codex.windows : [];
  if (!wins.length) return 'Codex now: no reading.';
  return 'Codex now: ' + wins.map((w) =>
    esc(WINDOW_NAMES[w.name] || String(w.name)) + ' ' + esc(String(Number(w.pct) || 0)) + ' %').join(', ') + '.';
}

/**
 * Gives only the steps whose value on the form differs from the saved value, for POST /api/engines.
 * The server merges, so a step that another window saved keeps its value.
 * Example: saved `{ implement: 'claude', test: 'claude', 'code-review': 'claude', 'test-review': 'claude' }`,
 * form `{ implement: 'codex', test: 'claude', 'code-review': 'claude', 'test-review': 'claude' }` → `{ implement: 'codex' }`.
 */
export function changedEngines(saved, form) {
  const was = saved || {};
  return Object.fromEntries(Object.entries(form || {}).filter(([k, v]) => was[k] !== v));
}

/**
 * Gives the HTML of the engine card from the answer of GET /api/engines.
 * Each step gets one select (data-engine = the step) with one option per value of the step (`stepValues[step]`, else `values`);
 * the saved value is selected.
 * The option text comes from valueLabels, the step text from labels; without a label the raw name shows.
 */
export function engineCardHtml({ steps = [], labels = {}, values = [], stepValues = {}, valueLabels = {}, nearPct, engines = {}, codex } = {}) {
  let h = '<div class="pcard"><div class="pcard-body">' +
    '<span class="flabel">Engine per pipeline step (all projects)</span><span></span>';
  for (const step of steps) {
    const names = valueLabels[step] || {};
    h += '<span class="flabel">' + esc(String(labels[step] || step)) + '</span>' +
      '<select data-engine="' + escAttr(step) + '" aria-label="' + escAttr(labels[step] || step) + '">' +
      (Array.isArray(stepValues[step]) ? stepValues[step] : values).map((v) => '<option value="' + escAttr(v) + '"' + (engines[step] === v ? ' selected' : '') + '>' +
        esc(String(names[v] || v)) + '</option>').join('') +
      '</select>';
  }
  h += '</div><div class="pcard-foot">Codex falls back to Claude when it is missing, not logged in, or a window is at ' +
    esc(String(nearPct)) + ' % or more. A repo without the Codex review in verify (no codex module, or ' +
    '<code>pipeline.codexInVerify: false</code>) keeps its review as it is. ' +
    'Codex runs with full access, limited to the worktree by its skill. A test step with a browser test, and every step of a fast run, stay on Claude. ' + codexUsageText(codex) + '</div></div>';
  return h;
}
