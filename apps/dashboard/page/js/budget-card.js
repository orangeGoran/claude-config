// The settings card "Test cores (all projects)": the core budget of the machine-wide test line
// (docs/plans-dashboard.md, "Test line"). The data comes from GET /api/test-line.
import { esc } from './text.js';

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
    '<button class="pbtn" id="testBudgetDefault" title="go back to the default budget">↺ default</button></span>' +
    '</div><div class="pcard-foot">' +
    (saved > cores ? 'saved ' + esc(String(saved)) + ', cut to ' + esc(String(cores)) + ' cores. ' : '') +
    'Default ' + esc(String(defaultBudget)) + ' of ' + esc(String(cores)) + ' cores. Now: ' + esc(String(used)) + '/' +
    esc(String(budget)) + ' cores in use, ' + runs + (runs === 1 ? ' run waits.' : ' runs wait.') +
    ' <button class="pbtn" id="testLineOpen">🧪 Open the test line</button></div></div>';
}

/**
 * Gives the POST /api/test-budget body when the form value differs from the saved value, else null.
 * Example: `budgetChange(null, 8)` → `{ cores: 8 }`; `budgetChange(8, null)` → `{ cores: null }`; `budgetChange(8, 8)` → null.
 */
export function budgetChange(saved, value) {
  return value !== saved ? { cores: value } : null;
}
