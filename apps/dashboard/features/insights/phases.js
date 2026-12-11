import { esc } from '../../page/js/text.js';
const escA = (x) => esc(x).replace(/"/g, '&quot;');
import { insUsd } from './insights-math.js';
import { insEmpty, insDay, insStepName, insChartName } from './panel-kit.js';

// Cost by phase: one horizontal bar per phase, with its cost and share
export function insPhasePanel(ph) {
  if (!ph.length) return insEmpty;
  const max = ph[0].cost || 1;
  return ph.map((p) => '<div class="inshb"><span class="n">' + esc(p.name) + '</span><span class="bar"><i style="width:' +
    (Math.max(0, p.cost / max) * 100).toFixed(1) + '%"></i></span><span class="v">' + esc(insUsd(p.cost)) + ' · ' +
    esc(String(Math.round(p.share * 100))) + '%</span></div>').join('');
}
