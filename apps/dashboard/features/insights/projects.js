import { esc } from '../../page/js/text.js';
const escA = (x) => esc(x).replace(/"/g, '&quot;');
import { insFmt } from './insights-math.js';
import { insState } from './filters.js';
import { insEmpty, insDay, insStepName, insChartName } from './panel-kit.js';

// Projects: one row per project that is on
export function insProjPanel(rows, look) {
  if (!rows.some((r) => r.runs)) return insEmpty;
  const fmt = insFmt(insState.insMetric);   // the numbers follow the $ / Tokens switch
  return '<div class="instscroll" tabindex="0"><table class="instable"><tr><th>Project</th><th>Runs</th><th>' + (insState.insMetric === 'tokens' ? 'Tokens' : 'Spend') + '</th><th>Median / run</th><th>PRs</th><th>Failed</th></tr>' +
    rows.map((r) => '<tr><td><span class="pcx insdot" style="' + escA(look(r.name)) + '"></span>' + esc(r.name) + '</td><td>' +
      esc(String(r.runs)) + '</td><td>' + esc(fmt(r.spend)) + '</td><td>' + esc(fmt(r.median)) + '</td><td>' +
      esc(String(r.prs)) + '</td><td' + (r.failed ? ' class="bad"' : '') + '>' + esc(String(r.failed)) + '</td></tr>').join('') +
    '</table></div>';
}
// Projects in the Plans view: plans created, PRs opened, merged and closed, and the merge rate (merged of the closed PRs)
export function insPlanProjPanel(rows, look) {
  if (!rows.some((r) => r.plans || r.opened || r.merged || r.closed)) return '<p class="dim insnone">No plans or PRs in this period.</p>';
  return '<div class="instscroll" tabindex="0"><table class="instable"><tr><th>Project</th><th>Plans</th><th>PRs opened</th><th>Merged</th><th>Closed</th><th>Merge rate</th></tr>' +
    rows.map((r) => { const ended = r.merged + r.closed, rate = ended ? r.merged / ended : null;
      return '<tr><td><span class="pcx insdot" style="' + escA(look(r.name)) + '"></span>' + esc(r.name) + '</td><td>' + r.plans + '</td><td>' +
        r.opened + '</td><td>' + r.merged + '</td><td' + (r.closed ? ' class="bad"' : '') + '>' + r.closed + '</td><td>' +
        (rate == null ? '–' : '<span class="insrate"><i style="width:' + (rate * 100).toFixed(0) + '%"></i></span>' + Math.round(rate * 100) + '%') + '</td></tr>'; }).join('') +
    '</table></div>';
}
