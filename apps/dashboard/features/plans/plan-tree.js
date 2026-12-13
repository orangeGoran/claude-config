import { esc } from '../../page/js/text.js';
import { icon } from '../../page/js/icons.js';

const escA = (x) => esc(x).replace(/"/g, '&quot;');

// --- plan tree ---
// Child plans sit under their parent plan (`- **Parent**:` line, `p.parent` from the server).
// Guide: docs/plans-dashboard.md, "Parent plans in the sidebar".
export const ROW0 = { depth: 0, shown: 0, drawn: 0, hidden: null, rails: [] };
/**
 * Gives the rows of one project card in the order to draw: [{ p, depth, shown, drawn, hidden, rails }].
 * `shown` is the number of child rows the row has, `drawn` the number of them drawn under it; `hidden`
 * ({ running, asks, queued }) counts the rows below a folded row that are not drawn. `rails` has one
 * entry per level above the row: true when the guide line of that level goes on below the row (the
 * last entry: true = ├, false = └). With `flat` (a search) every item is a top row; with `flat` and `pool`
 * (all plans of the project) each match keeps its parent chain from `pool`, every parent open, and a parent
 * that only gives the chain is a row with `context: true`.
 * A child shows under its parent only when its parent chain ends at a top row: a plan that names itself
 * or sits in a cycle is a top row. A parent is open unless `folded` has its key; under a folded parent only
 * the `selected` row and its parents show.
 */
export function planRows(items, folded, selected, flat, picked, pool) {
  if (flat && !pool) return items.map((p) => ({ p, ...ROW0 }));
  if (flat) {
    const hit = new Set(items.map((p) => p.key)), poolBy = new Map(pool.map((p) => [p.slug, p])), need = new Set(hit);
    for (const p of items) {
      for (let q = p.parent && p.parent !== p.slug && poolBy.get(p.parent); q && !need.has(q.key);
        q = q.parent && q.parent !== q.slug && poolBy.get(q.parent)) need.add(q.key);
    }
    return planRows(pool.filter((p) => need.has(p.key)), new Set(), selected, false, picked)
      .map((r) => (hit.has(r.p.key) ? r : { ...r, context: true }));
  }
  const bySlug = new Map(items.map((p) => [p.slug, p]));
  const up = (p) => (p.parent && p.parent !== p.slug && bySlug.get(p.parent)) || null;
  // true when the chain of parents above p ends at a row with no parent (no cycle)
  const rooted = (p) => {
    const seen = new Set([p.slug]);
    for (let q = up(p); q; q = up(q)) { if (seen.has(q.slug)) return false; seen.add(q.slug); }
    return true;
  };
  const kids = new Map();
  const tops = [];
  for (const p of items) {
    const par = up(p);
    if (par && rooted(p)) (kids.get(par.slug) || kids.set(par.slug, []).get(par.slug)).push(p);
    else tops.push(p);
  }
  for (const list of kids.values()) list.sort((a, b) => a.slug.localeCompare(b.slug));
  const onPath = new Set();
  for (let q = bySlug.get((items.find((p) => p.key === selected) || {}).slug); q; q = up(q)) {
    if (onPath.has(q.key)) break;
    onPath.add(q.key);
  }
  const out = [], drawn = new Set();
  const below = (p, f) => (kids.get(p.slug) || []).forEach((k) => { f(k); below(k, f); });
  const walk = (p, depth, rails) => {
    const isOpen = !folded.has(p.key);
    const show = (kids.get(p.slug) || []).filter((k) => isOpen || onPath.has(k.key));
    const row = { p, depth, shown: (kids.get(p.slug) || []).length, drawn: show.length, hidden: null, rails };
    out.push(row); drawn.add(p.key);
    show.forEach((k, i) => walk(k, depth + 1, [...rails, i < show.length - 1]));
    if (!isOpen && row.shown) {
      const h = { running: 0, asks: 0, queued: 0 };
      below(p, (k) => {
        if (drawn.has(k.key)) return;
        if (k.live) h.running++;
        if (k.chatWaits) h.asks++;
        if (picked && picked.has(k.key)) h.queued++;
      });
      row.hidden = h;
    }
  };
  tops.forEach((p) => walk(p, 0, []));
  return out;
}
/** Gives the fold button and the "N/M done" chip of a parent row, plus what a folded row hides. */
export function kidChips(p, row, open) {
  if (!p.kids || !p.kids.total) return '';
  const { done, total } = p.kids, pct = Math.round(done / total * 100);
  let c = row.shown ? '<button class="kidfold" data-kidfold="' + escA(p.key) + '" aria-expanded="' + open +
    '" aria-label="' + (open ? 'Hide' : 'Show') + ' the child plans">' + icon(open ? 'chevDown' : 'chevRight', 'solo') + '</button>' : '';
  const todo = p.kids.todo || 0;
  c += '<span class="chip kidsc" title="' + done + ' of ' + total + ' child plans are in .plans/done/' +
    (todo ? '; ' + todo + ' of them are not written yet' : '') + '"><span class="kbar"><i style="width:' +
    pct + '%"></i></span>' + done + '/' + total + ' done</span>';
  const h = row.hidden;
  if (h) {
    if (h.running) c += '<span class="chip live" title="Child plans that run now">' + icon('dot') + h.running + ' running</span>';
    if (h.asks) c += '<span class="chip bad" title="A child plan waits for your permission">' + icon('lock') + 'asks you</span>';
    if (h.queued) c += '<span class="chip st" title="Child plans ticked for the launch queue">' + icon('checklist') + h.queued + ' queued</span>';
  }
  return c;
}
/** Gives the guide lines of a child row: per level a straight line (│), a fork (├) or an end (└). */
export function treeGuides(row) {
  if (!row.depth) return '';
  return '<span class="tree" aria-hidden="true">' + row.rails.map((on, i) => {
    const last = i === row.rails.length - 1;
    return '<i class="' + (last ? (on ? 'tg-t' : 'tg-l') : (on ? 'tg-v' : 'tg-n')) + '" style="--lv:' + i + '"></i>';
  }).join('') + '</span>';
}
// --- end plan tree ---
