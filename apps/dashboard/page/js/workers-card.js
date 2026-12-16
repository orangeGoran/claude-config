// The settings card "Test workers (all projects)": the order of test parts (fastest first, or the owner's order with
// move buttons) and one on/off box per test worker (docs/plans-dashboard.md, "Test workers"). The data comes from
// GET /api/workers; a save posts POST /api/workers/switch and POST /api/workers/rank per changed worker.
import { esc } from './text.js';
import { icon } from './icons.js';

// esc() keeps quotes; an attribute value also needs them escaped
const escAttr = (x) => esc(String(x)).replace(/"/g, '&quot;');

/** The order modes of the select: the value and its text. */
export const ORDER_MODES = Object.freeze([['speed', 'Fastest first (automatic)'], ['mine', 'My order']]);

/** The valid speed score (ms) of a worker for the workload version `benchV`, or null. */
const msOf = (x, benchV) => (x?.speed && Number.isFinite(x.speed.ms) && x.speed.ms > 0 && x.speed.v === benchV ? x.speed.ms : null);

/**
 * Gives the worker names in the speed order of the book: a valid score first (the lowest first), then the workers with
 * no valid score; a tie goes by name. Example: mini 40 s, pc 30 s, box no score → ['pc', 'mini', 'box'].
 */
export function speedOrder(workers, benchV) {
  return [...(workers || [])].sort((a, b) => {
    const ma = msOf(a, benchV), mb = msOf(b, benchV);
    if ((ma === null) !== (mb === null)) return ma === null ? 1 : -1;
    if (ma !== null && ma !== mb) return ma - mb;
    return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
  }).map((x) => x.name);
}

/**
 * Gives the start state of the order part from GET /api/workers: `mode` 'mine' when a worker has a place, else
 * 'speed'; `order` the workers with a place (the lowest first), then the others in the speed order.
 * Example: mini rank 2, pc rank 1, box no rank → `{ mode: 'mine', order: ['pc', 'mini', 'box'] }`.
 */
export function startOrder(w) {
  const list = Array.isArray(w?.workers) ? w.workers : [];
  const ranked = list.filter((x) => Number.isInteger(x.rank)).sort((a, b) => a.rank - b.rank).map((x) => x.name);
  const rest = speedOrder(list.filter((x) => !Number.isInteger(x.rank)), w?.benchV);
  return { mode: ranked.length ? 'mine' : 'speed', order: [...ranked, ...rest] };
}

/** Gives a copy of `order` with `name` one place up (`step` -1) or down (+1); at an end it gives the same order. */
export function moveName(order, name, step) {
  const i = order.indexOf(name), j = i + step;
  if (i < 0 || j < 0 || j >= order.length) return [...order];
  const next = [...order];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/**
 * Gives the places to save (name → place or null) for the names `names`: in 'mine' mode the place in `ord.order`
 * (1 first), in 'speed' mode null for each name. Example: `{ mode: 'mine', order: ['pc', 'mini'] }` → `{ pc: 1, mini: 2 }`.
 */
export function ranksOf(ord, names) {
  const out = Object.create(null);
  for (const n of names || []) {
    const i = ord?.mode === 'mine' ? ord.order.indexOf(n) : -1;
    out[n] = i < 0 ? null : i + 1;
  }
  return out;
}

/** Gives the line of one worker: its box, name, OS, cores and speed. */
function workerLabel(x, on, benchV) {
  const cores = x.budget == null ? '–' : (x.held || 0) + '/' + x.budget;
  const ms = msOf(x, benchV);
  const speed = ms === null ? '' : ' · ' + Math.round(ms / 1000) + ' s';
  return '<label><input type="checkbox" data-worker="' + escAttr(x.name) + '"' + (on ? ' checked' : '') + '> ' +
    esc(String(x.name)) + ' <span class="dim">· ' + esc(String(x.os || '–')) + ' · ' + esc(cores) + esc(speed) + '</span></label>';
}

/**
 * Gives the inner HTML of the workers card (the body and the foot), from the answer `w` of GET /api/workers, the form
 * map `offNow` (name → true while the box is cleared) and the order state `ord` (`{ mode, order }` of startOrder()).
 * Both modes list the workers numbered, one per row: 'speed' mode in the speed order; 'mine' mode in `ord.order`, each
 * with a move up and a move down button (`data-wmove`, disabled at the ends).
 */
export function workersInnerHtml(w, offNow, ord) {
  const off = offNow || {};
  const byName = new Map(w.workers.map((x) => [x.name, x]));
  const mine = ord?.mode === 'mine';
  // the order of the rows: the owner's order, or the speed order; a worker the order does not name comes last
  const names = mine ? [...ord.order.filter((n) => byName.has(n)), ...speedOrder(w.workers.filter((x) => !ord.order.includes(x.name)), w.benchV)]
    : speedOrder(w.workers, w.benchV);
  const isOn = (x) => !(Object.hasOwn(off, x.name) ? off[x.name] : x.off);
  const rows = names.map((n, i) => {
    const x = byName.get(n);
    const num = '<li><span class="tw-num" aria-hidden="true">' + (i + 1) + '.</span>' + workerLabel(x, isOn(x), w.benchV);
    if (!mine) return num + '</li>';
    const at = ' (place ' + (i + 1) + ' of ' + names.length + ')';
    const btn = (dir, ico, word, dis) => '<button type="button" class="pbtn" data-wmove="' + dir + '" data-wname="' + escAttr(n) + '"' +
      ' aria-label="Move ' + escAttr(n) + ' ' + word + at + '" title="Move ' + word + '"' + (dis ? ' disabled' : '') + '>' + icon(ico, 'solo') + '</button>';
    return num + '<span class="tw-move">' + btn('up', 'arrowUp', 'up', i === 0) + btn('down', 'arrowDown', 'down', i === names.length - 1) + '</span></li>';
  });
  const select = '<select id="twMode" aria-label="Order of test parts">' + ORDER_MODES.map(([v, t]) =>
    '<option value="' + v + '"' + ((mine ? 'mine' : 'speed') === v ? ' selected' : '') + '>' + esc(t) + '</option>').join('') + '</select>';
  // one numbered row per worker in both modes, so the order is easy to read; an empty list keeps the plain list
  const list = rows.length ? '<ol class="tw-list tw-order">' + rows.join('') + '</ol>' : '<div class="tw-list"></div>';
  const foot = !rows.length ? 'No worker has polled yet. Start one with the command of docs/plans-dashboard.md, "Test workers".'
    : (mine ? 'A waiting test part goes to the first free worker of your list, also when it is slower than this Mac. '
      : 'A waiting test part goes to the fastest free worker; a worker slower than this Mac gets it only when it still ends it sooner. ') +
      'A cleared box turns the worker off: it gets no new test part; a running part ends normally.';
  return '<div class="pcard-body">' +
    // the boxes share the second grid column of .pcard-body: one list, each worker on one line
    (rows.length ? '<span class="flabel">Order</span>' + select : '') +
    '<span class="flabel">Test workers (all projects)</span>' + list +
    '</div><div class="pcard-foot">' + foot + '</div>';
}

/**
 * Gives the HTML of the workers card: workersInnerHtml() in `#twInner` (the part that a move draws again) and the
 * status line `#twLive` (read out after a move; not drawn again). An answer without a worker list gives '' (no card).
 * Example: `{ workers: [{ name: 'mini', os: 'darwin', budget: 6, held: 2, off: false }] }`, `{}`, `{ mode: 'speed', order: [] }`
 * → the select "Fastest first (automatic)" and one checked box "mini · darwin · 2/6".
 */
export function workersCardHtml(w, offNow, ord) {
  if (!w || typeof w !== 'object' || !Array.isArray(w.workers)) return '';
  return '<div class="pcard" id="twCard"><div class="tw-inner" id="twInner">' + workersInnerHtml(w, offNow, ord) + '</div>' +
    '<span class="tw-live" id="twLive" role="status"></span></div>';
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
