// The settings card "Test cores (all projects)": the core budget of the machine-wide test line
// (docs/plans-dashboard.md, "Test line"). The data comes from GET /api/test-line.
import { esc } from './text.js';
import { icon } from './icons.js';

// esc() keeps quotes; an attribute value also needs them escaped
const escAttr = (x) => esc(String(x)).replace(/"/g, '&quot;');

/**
 * Gives the HTML of the budget card from the answer of GET /api/test-line and the value on the form
 * (`value` null shows an empty field, so the placeholder shows the default).
 * Example: `{ cores: 14, budget: 10, defaultBudget: 10, saved: null, used: 6, waitingRuns: 2 }`, null → an empty field
 * with `max="14"`, `placeholder="10"`, and the foot "Default 10 of 14 cores. Now: 6/10 cores in use, 2 runs wait.".
 */
export function budgetCardHtml(line, value) {
  const { cores, budget, defaultBudget, saved, used, waitingRuns } = line || {};
  const runs = Number(waitingRuns) || 0;
  return '<div class="pcard"><div class="pcard-body">' +
    '<span class="flabel">Test cores (all projects)</span>' +
    '<span class="plook"><input type="number" id="testBudget" min="1" max="' + escAttr(cores) + '" step="1" placeholder="' +
    escAttr(defaultBudget) + '" value="' + (value == null ? '' : escAttr(value)) + '" aria-label="test cores, all projects">' +
    '<span class="dim">1–' + esc(String(cores)) + '; empty = default</span>' +
    '<button class="pbtn" id="testBudgetDefault" title="go back to the default budget">' + icon('undo') + 'default</button></span>' +
    '</div><div class="pcard-foot">' +
    (saved > cores ? 'saved ' + esc(String(saved)) + ', cut to ' + esc(String(cores)) + ' cores. ' : '') +
    'Default ' + esc(String(defaultBudget)) + ' of ' + esc(String(cores)) + ' cores. Now: ' + esc(String(used)) + '/' +
    esc(String(budget)) + ' cores in use, ' + runs + (runs === 1 ? ' run waits.' : ' runs wait.') +
    ' <button class="pbtn" id="testLineOpen">' + icon('test') + 'Open the test line</button></div></div>';
}

/**
 * Gives the POST /api/test-budget body when the form value differs from the saved value, else null.
 * Example: `budgetChange(null, 8)` → `{ cores: 8 }`; `budgetChange(8, null)` → `{ cores: null }`; `budgetChange(8, 8)` → null.
 */
export function budgetChange(saved, value) {
  return value !== saved ? { cores: value } : null;
}

/**
 * The budget part of "Save changes" on the Settings form. Gives true when the save can go on (no change, or the
 * server saved the budget), false when it stops. `badInput` is true for text that is not a number: it shows an
 * alert and posts nothing, so the default is not saved by mistake. A failed post shows the server's error (or a
 * fixed text) unless the answer has an `output` that `post()` showed already.
 * Example: `{ badInput: false, cores: 14, saved: null, value: 8, post, alert }` → `post('/api/test-budget', { cores: 8 })`.
 */
export async function saveBudget({ badInput, cores, saved, value, post, alert }) {
  if (badInput) {
    alert('Test cores: type a whole number from 1 to ' + cores + ', or leave the field empty for the default.');
    return false;
  }
  const bc = budgetChange(saved, value);
  if (!bc) return true;
  const t = await post('/api/test-budget', bc);
  if (!t.ok) {
    if (!t.output) alert('⚠️ ' + (t.error || 'The test cores were not saved.'));
    return false;
  }
  return true;
}
