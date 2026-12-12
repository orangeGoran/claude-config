import { esc } from '../../page/js/text.js';
const escA = (x) => esc(x).replace(/"/g, '&quot;');
import { insEmpty, insDay, insStepName, insChartName } from './panel-kit.js';

// the empty text of a quality panel: no run in the period, or no run with this data; null when there is data
function insQualityNone(q) {
  if (!q.of) return insEmpty;
  if (!q.have) return '<p class="dim insnone">No run in this period has this data.</p>';
  return null;
}
// one .inshb bar row of a quality panel: the name, the bar (width n / max) and the value text
const insQBar = (name, n, max, value, cls = '') => '<div class="inshb' + (cls ? ' ' + cls : '') + '"><span class="n">' + esc(name) +
  '</span><span class="bar"><i style="width:' + (Math.max(0, n / (max || 1)) * 100).toFixed(1) + '%"></i></span><span class="v">' + esc(value) + '</span></div>';
// Review rounds: one bar per round count, with the number of runs
export function insRoundPanel(q) {
  const none = insQualityNone(q);
  if (none) return none;
  const max = Math.max(...q.bars.map((b) => b.n));
  return q.bars.map((b) => insQBar(String(b.k) + (b.k === 1 ? ' round' : ' rounds'), b.n, max, String(b.n) + (b.n === 1 ? ' run' : ' runs'))).join('');
}
// Findings: the review findings by state, with the share of the total
export function insFindPanel(q) {
  const none = insQualityNone(q);
  if (none) return none;
  const rows = [['Fixed', q.fixed, ''], ['Deferred', q.deferred, 'warn'], ['Decided', q.decided, ''], ['Invalid or other', q.other, '']];
  const total = rows.reduce((s, r) => s + r[1], 0), max = Math.max(...rows.map((r) => r[1]));
  return rows.map(([k, n, cls]) => insQBar(k, n, max, String(n) + (total ? ' · ' + String(Math.round((n / total) * 100)) + '%' : ''), cls)).join('');
}
// Revert checks: killed, survived and invalid, and the share of the valid checks that killed
export function insRevertPanel(q) {
  const none = insQualityNone(q);
  if (none) return none;
  const rows = [['Killed', q.killed, ''], ['Survived', q.survived, 'bad'], ['Invalid', q.invalid, '']];
  const max = Math.max(...rows.map((r) => r[1]));
  return rows.map(([k, n, cls]) => insQBar(k, n, max, String(n), cls)).join('') +
    (q.rate == null ? '' : '<p class="dim insnote">' + esc(String(Math.round(q.rate * 100))) + '% of the valid checks killed (' +
      esc(String(q.killed)) + ' of ' + esc(String(q.killed + q.survived)) + ')</p>');
}
