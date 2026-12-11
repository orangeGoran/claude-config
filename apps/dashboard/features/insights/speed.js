import { esc } from '../../page/js/text.js';
const escA = (x) => esc(x).replace(/"/g, '&quot;');
import { insDur, insMin } from './insights-math.js';
import { insEmpty, insDay, insStepName, insChartName } from './panel-kit.js';

// Speed: launch to PR and PR to merge, then the median minutes per phase
export function insSpeedPanel(l2p, p2m, mins) {
  const tile = (k, v, s) => '<div class="insstep"><div class="v">' + esc(v) + '</div><div class="k dim">' + esc(k) + ' · ' + esc(s) + '</div></div>';
  const max = mins.length ? mins[0].median || 1 : 1;
  return '<div class="insduo">' + tile('Launch to PR', insDur(l2p.median), l2p.n + (l2p.n === 1 ? ' run' : ' runs')) +
    tile('PR to merge', insDur(p2m.median), p2m.n + (p2m.n === 1 ? ' PR' : ' PRs')) + '</div>' +
    '<h3 class="inssub">Minutes per phase</h3>' + (!mins.length ? insEmpty : mins.map((p) => '<div class="inshb" data-tip="' +
      escA('median of ' + p.n + (p.n === 1 ? ' run' : ' runs') + ' · slowest ' + insMin(p.max)) + '"><span class="n">' + esc(p.name) +
      '</span><span class="bar"><i style="width:' + (Math.max(0, p.median / max) * 100).toFixed(1) + '%"></i></span><span class="v">' +
      esc(insMin(p.median)) + '</span></div>').join(''));
}
