// The settings card "Test workers (all projects)": one on/off box and one order field per test worker
// (docs/plans-dashboard.md, "Test workers"). The data comes from GET /api/workers; a save posts
// POST /api/workers/switch and POST /api/workers/rank per changed worker.
import { esc } from './text.js';

// esc() keeps quotes; an attribute value also needs them escaped
const escAttr = (x) => esc(String(x)).replace(/"/g, '&quot;');

/**
 * Gives the HTML of the workers card from the answer `w` of GET /api/workers (`rankTop` gives the field's max), the
 * form map `offNow` (name → true while the box is cleared) and the form map `rankNow` (name → the place in the order
 * field, or null when empty).
 * An answer without a worker list gives '' (no card); an empty list gives the card with the start hint.
 * Example: `{ workers: [{ name: 'mini', os: 'darwin', budget: 6, held: 2, off: false, rank: 1 }] }`, `{}`, `{}` → one
 * checked box "mini · darwin · 2/6" with the order field 1.
 */
export function workersCardHtml(w, offNow, rankNow) {
  if (!w || typeof w !== 'object' || !Array.isArray(w.workers)) return '';
  const off = offNow || {}, ranks = rankNow || {};
  const rows = w.workers.map((x) => {
    const on = !(Object.hasOwn(off, x.name) ? off[x.name] : x.off);
    const cores = x.budget == null ? '–' : (x.held || 0) + '/' + x.budget;
    const rank = Object.hasOwn(ranks, x.name) ? ranks[x.name] : x.rank ?? null;
    return '<label><input type="checkbox" data-worker="' + escAttr(x.name) + '"' + (on ? ' checked' : '') + '> ' +
      esc(String(x.name)) + ' <span class="dim">· ' + esc(String(x.os || '–')) + ' · ' + esc(cores) + '</span> ' +
      // a click on the field does not toggle the box: the label's control is the first input
      '<input type="number" data-wrank="' + escAttr(x.name) + '" min="1"' + (Number.isInteger(w.rankTop) ? ' max="' + w.rankTop + '"' : '') + ' step="1" placeholder="auto"' +
      ' value="' + (rank == null ? '' : escAttr(rank)) + '" aria-label="order of ' + escAttr(x.name) + '"' +
      ' title="1 gets test parts first; empty: by speed"></label>';
  });
  return '<div class="pcard"><div class="pcard-body">' +
    // the boxes share the second grid column of .pcard-body: one wrapping list, each worker on one line
    '<span class="flabel">Test workers (all projects)</span><div class="tw-list">' + rows.join('') + '</div>' +
    '</div><div class="pcard-foot">' +
    (rows.length ? 'A cleared box turns the worker off: it gets no new test part; a running part ends normally. ' +
      'A number sets your order: 1 gets test parts first, before the speed order and with no slow-worker wait; empty: by speed.'
      : 'No worker has polled yet. Start one with the command of docs/plans-dashboard.md, "Test workers".') +
    '</div></div>';
}

/**
 * Gives the place of an order field value: a whole number from 1 to `top` (`rankTop` of GET /api/workers), null for
 * an empty field, or undefined for any other text (the save stops).
 * Example: `rankValue('2', 99)` → 2, `rankValue('', 99)` → null, `rankValue('0', 99)` → undefined.
 */
export function rankValue(text, top) {
  const s = String(text ?? '').trim();
  if (s === '') return null;
  const n = Number(s);
  return Number.isInteger(n) && n >= 1 && n <= top ? n : undefined;
}

/**
 * Gives the list of `{ name, rank }` for each name whose place in `now` differs from `saved` (both: name → place or
 * null; a missing name counts as null). Example: `rankChanges({ mini: null }, { mini: 1 })` → `[{ name: 'mini', rank: 1 }]`.
 */
export function rankChanges(saved, now) {
  const s = saved || {}, n = now || {};
  return [...new Set([...Object.keys(s), ...Object.keys(n)])].filter((k) => (s[k] ?? null) !== (n[k] ?? null))
    .map((k) => ({ name: k, rank: n[k] ?? null }));
}

/**
 * The order part of "Save changes" on the Settings form. Posts each change to POST /api/workers/rank in order and
 * calls `saved(name, rank)` after each post that the server saved. Stops at the first refused post, as saveSwitches().
 * Example: `[{ name: 'mini', rank: 1 }]` → `post('/api/workers/rank', { name: 'mini', rank: 1 })`, then `saved('mini', 1)`.
 */
export async function saveRanks({ changes, post, alert, saved }) {
  for (const c of changes || []) {
    const t = await post('/api/workers/rank', { name: c.name, rank: c.rank });
    if (!t?.ok) {
      if (!t?.output) alert('⚠️ ' + (t?.error || 'The order of the test worker ' + c.name + ' was not saved.'));
      return false;
    }
    saved(c.name, c.rank);
  }
  return true;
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
