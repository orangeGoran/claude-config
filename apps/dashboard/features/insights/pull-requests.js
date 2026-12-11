import { esc } from '../../page/js/text.js';
const escA = (x) => esc(x).replace(/"/g, '&quot;');
import { insEmpty, insDay, insStepName, insChartName } from './panel-kit.js';

/**
 * PR flow: an outcome bar of the PRs opened in the period (merged, open, closed without merge, as on GitHub Pulse), then one
 * diverging bar per step: the PRs opened go up, the PRs merged and closed go down.
 */
export function insPrPanel(f, steps, unit) {
  if (!f.opened && !f.merged && !f.closed) return '<p class="dim insnone">No PR activity in this period.</p>';
  const seg = (v, c, t) => (v ? '<i style="flex:' + v + ';background:var(' + c + ')" title="' + escA(v + ' ' + t) + '"></i>' : '');
  const key = (c, t, v) => '<span><i style="background:var(' + c + ')"></i>' + esc(t) + ' <b>' + v + '</b></span>';
  let out = '';
  if (f.opened) out += '<div class="insout" role="img" aria-label="' + escA(f.opened + ' PRs opened: ' + f.openedMerged + ' merged, ' +
    f.stillOpen + ' open, ' + f.openedClosed + ' closed without merge') + '">' + seg(f.openedMerged, '--merge', 'merged') +
    seg(f.stillOpen, '--ok', 'still open') + seg(f.openedClosed, '--bad', 'closed without merge') + '</div>' +
    '<div class="inskey dim">' + key('--merge', 'Merged', f.openedMerged) + key('--ok', 'Open', f.stillOpen) +
    key('--bad', 'Closed', f.openedClosed) + '<span>of ' + f.opened + ' opened</span></div>';
  const now = Date.now(), W = 320, H = 130, mid = H / 2, half = mid - 6;
  const top = Math.max(1, ...steps.map((e) => Math.max(e.opened, e.merged + e.closed)));
  const bw = W / Math.max(1, steps.length), gap = Math.min(4, bw * 0.25), h = (v) => (v / top) * half;
  let svg = '<line class="insgl" x1="0" x2="' + W + '" y1="' + mid + '" y2="' + mid + '"/>';
  steps.forEach((e, i) => {
    const x = (i * bw + gap / 2).toFixed(1), w = Math.max(1, bw - gap).toFixed(1);
    const name = insStepName(e.start, unit, now), tip = [(unit === 'week' ? 'Week of ' : '') + name, 'Opened ' + e.opened, 'Merged ' + e.merged, 'Closed without merge ' + e.closed].join('\n');
    svg += '<g class="insweek" data-tip="' + escA(tip) + '"><rect class="inshit" x="' + (i * bw).toFixed(1) + '" y="0" width="' + bw.toFixed(1) + '" height="' + H + '"/>' +
      (e.opened ? '<rect x="' + x + '" y="' + (mid - h(e.opened)).toFixed(1) + '" width="' + w + '" height="' + h(e.opened).toFixed(1) + '" style="fill:var(--ok)"/>' : '') +
      (e.merged ? '<rect x="' + x + '" y="' + mid + '" width="' + w + '" height="' + h(e.merged).toFixed(1) + '" style="fill:var(--merge)"/>' : '') +
      (e.closed ? '<rect x="' + x + '" y="' + (mid + h(e.merged)).toFixed(1) + '" width="' + w + '" height="' + h(e.closed).toFixed(1) + '" style="fill:var(--bad)"/>' : '') + '</g>';
  });
  return out + '<svg class="insweeks insflow" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="PRs opened and closed per ' + unit + '">' + svg + '</svg>' +
    '<div class="inskey dim"><span>▲ opened</span><span>▼ merged / closed</span><span>per ' + esc(unit) + '</span></div>';
}
