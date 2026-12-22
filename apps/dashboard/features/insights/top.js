import { esc } from '../../page/js/text.js';
const escA = (x) => esc(x).replace(/"/g, '&quot;');
import { insUsd, insMin } from './insights-math.js';
import { insEmpty, insDay, insStepName, insChartName } from './panel-kit.js';
import { insAccountCell } from './account-panel.js';

// Most expensive runs: the runs with the highest cost; the row tooltip names the launch day, the most expensive phase and the PR.
// The Account cell draws the accounts of the run with the colours of `looks` (insAccountLooks()); a run with no split shows an empty cell
export function insTopPanel(list, look, names = {}, looks = {}) {
  if (!list.length) return insEmpty;
  return '<div class="instscroll" tabindex="0"><table class="instable"><tr><th>Plan</th><th>Project</th><th>Account</th><th>Cost</th><th>Time</th></tr>' +
    list.map((r) => {
      const tip = [r.launched ? 'Launched ' + insDay(r.launched) : '', r.big ? 'Most expensive phase: ' + r.big.name + ' (' + insUsd(r.big.cost) + ')' : '',
        r.pr && r.pr.number != null ? 'Draft PR #' + r.pr.number : ''].filter(Boolean).join('\n');
      return '<tr' + (tip ? ' data-tip="' + escA(tip) + '"' : '') + '><td>' + esc(r.slug) + '</td><td><span class="pcx insdot" style="' + escA(look(r.project)) + '"></span>' +
        esc(r.project) + '</td><td>' + insAccountCell(r.accounts, names, looks) + '</td><td>' + esc(insUsd(r.cost)) + '</td><td>' + esc(insMin(r.minutes)) + '</td></tr>';
    }).join('') + '</table></div>';
}
