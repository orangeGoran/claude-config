// The settings card "Test workers (all projects)": one on/off box per test worker (docs/plans-dashboard.md,
// "Test workers"). The data comes from GET /api/workers; a save posts POST /api/workers/switch per changed worker.
import { esc } from './text.js';

// esc() keeps quotes; an attribute value also needs them escaped
const escAttr = (x) => esc(String(x)).replace(/"/g, '&quot;');

/**
 * Gives the HTML of the workers card from the answer `w` of GET /api/workers and the form map `offNow` (name → true
 * while the box is cleared). An answer without a worker list gives '' (no card); an empty list gives the card with the
 * start hint. Example: `{ workers: [{ name: 'mini', os: 'darwin', budget: 6, held: 2, off: false }] }`, `{}` → one checked
 * box "mini · darwin · 2/6".
 */
export function workersCardHtml(w, offNow) {
  if (!w || typeof w !== 'object' || !Array.isArray(w.workers)) return '';
  const off = offNow || {};
  const rows = w.workers.map((x) => {
    const on = !(Object.hasOwn(off, x.name) ? off[x.name] : x.off);
    const cores = x.budget == null ? '–' : (x.held || 0) + '/' + x.budget;
    return '<label><input type="checkbox" data-worker="' + escAttr(x.name) + '"' + (on ? ' checked' : '') + '> ' +
      esc(String(x.name)) + ' <span class="dim">· ' + esc(String(x.os || '–')) + ' · ' + esc(cores) + '</span></label>';
  });
  return '<div class="pcard"><div class="pcard-body">' +
    // the boxes share the second grid column of .pcard-body: one wrapping list, each worker on one line
    '<span class="flabel">Test workers (all projects)</span><div class="tw-list">' + rows.join('') + '</div>' +
    '</div><div class="pcard-foot">' +
    (rows.length ? 'A cleared box turns the worker off: it gets no new test part; a running part ends normally.'
      : 'No worker has polled yet. Start one with the command of docs/plans-dashboard.md, "Test workers".') +
    '</div></div>';
}

/**
 * Gives the list of `{ name, on }` for each name whose off value in `now` differs from `saved` (both: name → true
 * when off; a missing name counts as on). Example: `switchChanges({ mini: false }, { mini: true })` → `[{ name: 'mini', on: false }]`.
 */
export function switchChanges(saved, now) {
  const s = saved || {}, n = now || {};
  return [...new Set([...Object.keys(s), ...Object.keys(n)])].filter((k) => !!s[k] !== !!n[k]).map((k) => ({ name: k, on: !n[k] }));
}

/**
 * The workers part of "Save changes" on the Settings form. Posts each change to POST /api/workers/switch in order and
 * calls `saved(name, on)` after each post that the server saved. Stops at the first refused post: it shows the
 * server's error (or a fixed text) unless the answer has an `output` that `post()` showed already, and gives false.
 * Gives true when all changes are saved (also with no change).
 * Example: `[{ name: 'mini', on: false }]` → `post('/api/workers/switch', { name: 'mini', on: false })`, then `saved('mini', false)`.
 */
export async function saveSwitches({ changes, post, alert, saved }) {
  for (const c of changes || []) {
    const t = await post('/api/workers/switch', { name: c.name, on: c.on });
    if (!t?.ok) {
      if (!t?.output) alert('⚠️ ' + (t?.error || 'The test worker ' + c.name + ' was not switched.'));
      return false;
    }
    saved(c.name, c.on);
  }
  return true;
}
