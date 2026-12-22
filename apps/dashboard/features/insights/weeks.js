import { esc } from '../../page/js/text.js';
const escA = (x) => esc(x).replace(/"/g, '&quot;');
import { insFmt } from './insights-math.js';
import { insState } from './filters.js';
import { insEmpty, insDay, insStepName, insChartName } from './panel-kit.js';

// Spend per day, week or month: stacked bars (one colour per project) or the same numbers as a table
export function insWeekPanel(weeks, shown, look, unit = 'week', noun = 'run') {
  if (!weeks.length) return insEmpty;
  const fmt = insFmt(insState.insMetric);   // the numbers follow the $ / Tokens switch
  const now = Date.now(), name = (t) => insStepName(t, unit, now), Unit = unit[0].toUpperCase() + unit.slice(1);
  if (insState.insTable) {
    return '<div class="instscroll" tabindex="0"><table class="instable"><tr><th>' + Unit + '</th><th>' + (insState.insMetric === 'plans' ? 'Plans' : noun === 'turn' ? 'Turns' : 'Runs') + '</th>' +
      shown.map((n) => '<th>' + esc(n) + '</th>').join('') + '<th>Total</th></tr>' +
      weeks.map((w) => '<tr><td>' + esc(name(w.start)) + '</td><td>' + esc(String(w.runs)) + '</td>' +
        shown.map((n) => '<td>' + esc(fmt(w.by[n] || 0)) + '</td>').join('') + '<td><b>' + esc(fmt(w.total)) + '</b></td></tr>').join('') +
      '</table></div>';
  }
  const W = 640, H = 190, L = 44, B = 22, T = 8, top = Math.max(...weeks.map((w) => w.total), 0);
  const max = insState.insMetric === 'plans' ? Math.max(2, Math.ceil(top / 2) * 2) : top || 0.01;   // counts: whole numbers on the axis
  const bw = (W - L) / weeks.length, gap = Math.min(6, bw * 0.25), y = (v) => H - B - (v / max) * (H - B - T);
  const every = Math.ceil(weeks.length / 8);
  let svg = '';
  // no spend at all (every value null or 0): only the 0 line, not a made-up $0.01 scale
  for (const f of top ? [0, 0.5, 1] : [0]) {
    const yy = y(max * f).toFixed(1);
    svg += '<line class="insgl" x1="' + L + '" x2="' + W + '" y1="' + yy + '" y2="' + yy + '"/>' +
      '<text class="insax" x="' + (L - 6) + '" y="' + yy + '" text-anchor="end" dominant-baseline="middle">' + esc(fmt(max * f)) + '</text>';
  }
  weeks.forEach((w, i) => {
    const x = L + i * bw + gap / 2, bwid = Math.max(1, bw - gap);
    let acc = 0, segs = '';
    for (const n of shown) {
      const v = w.by[n] || 0;
      if (!v) continue;
      const y1 = y(acc + v), y0 = y(acc);
      segs += '<rect class="pcx" style="' + escA(look(n)) + ';fill:var(--pc)" x="' + x.toFixed(1) + '" y="' + y1.toFixed(1) +
        '" width="' + bwid.toFixed(1) + '" height="' + Math.max(0, y0 - y1).toFixed(1) + '"/>';
      acc += v;
    }
    const tip = [(unit === 'week' ? 'Week of ' : '') + name(w.start), insState.insMetric === 'plans' ? w.total + (w.total === 1 ? ' plan' : ' plans')
      : w.runs + ' ' + noun + (w.runs === 1 ? '' : 's') + ' · ' + fmt(w.total),
      ...shown.filter((n) => w.by[n]).map((n) => n + ': ' + fmt(w.by[n]))].join('\n');
    svg += '<g class="insweek" data-tip="' + escA(tip) + '"><rect class="inshit" x="' + (L + i * bw).toFixed(1) + '" y="0" width="' +
      bw.toFixed(1) + '" height="' + (H - B) + '"/>' + segs + '</g>';
    if (i % every === 0) svg += '<text class="insax" x="' + (x + bwid / 2).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle">' + esc(name(w.start)) + '</text>';
  });
  return '<svg class="insweeks" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + (noun === 'turn' ? 'Chats' : insChartName()) + ' per ' + unit + '">' + svg + '</svg>';
}
