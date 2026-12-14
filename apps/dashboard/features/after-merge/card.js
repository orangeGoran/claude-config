// The after-merge card: one card per merged PR whose body has steps in its "After merge" box. The card stays until
// each step is ticked; the server keeps the ticks (POST /api/after-merge), so a reload, a restart or another browser
// shows the same card. The – button hides a card until the page loads again. A muted project shows no card.
// Guide: docs/plans-dashboard.md, "After-merge card".
import { icon } from '../../page/js/icons.js';
let ctx;
const hidden = new Set();   // the card keys hidden with –, until the page loads again
let lastSig = '';

/**
 * Gives the open after-merge entries of the project list `projects` (GET /api/state) that show a card:
 * each entry with a step that is not done, of a project that is not muted (`muted(name)`), and not in `hiddenKeys`.
 * Each item is { key, project, entry }, the key is `<project>#<number>`.
 */
export function afterMergeCards(projects, muted, hiddenKeys) {
  const out = [];
  for (const s of Array.isArray(projects) ? projects : []) {
    if (!s || muted(s.name)) continue;
    for (const e of Array.isArray(s.afterMerge) ? s.afterMerge : []) {
      if (!e || !Array.isArray(e.steps) || !e.steps.some((x) => !x.done)) continue;
      const key = s.name + '#' + e.number;
      if (!hiddenKeys.has(key)) out.push({ key, project: s.name, entry: e });
    }
  }
  return out;
}

/** Gives the HTML of one card (`c` of afterMergeCards()). `esc`/`escA` escape text and attributes; `short` gives the short project name. */
export function afterMergeCardHtml(c, esc, escA, short) {
  const e = c.entry, left = e.steps.filter((x) => !x.done).length;
  const steps = e.steps.map((x, i) => '<li' + (x.done ? ' class="done"' : '') + '><label><input type="checkbox" data-amstep="' + i + '"' +
    (x.done ? ' checked' : '') + '> ' + esc(x.text) + '</label></li>').join('');
  return '<div class="toast warn amcard" data-amkey="' + escA(c.key) + '" data-amproj="' + escA(c.project) + '" data-amnum="' + e.number + '">' +
    '<div class="tt"><b>PR #' + e.number + ' merged: ' + left + ' step' + (left === 1 ? '' : 's') + ' left</b>' +
    '<div class="tb">' + esc(short(c.project)) + (e.title ? ' · ' + esc(e.title) : '') + '</div>' +
    '<div class="tb">After merge, by hand:</div><ol class="amsteps">' + steps + '</ol>' +
    (e.url ? '<a class="mini ta" href="' + escA(e.url) + '" target="_blank" rel="noopener" title="Open the merged PR on GitHub">' + icon('external') + 'Open PR</a>' : '') +
    '</div><button class="th" data-amhide title="Hide until the page loads again. The card comes back until you tick each step." aria-label="Hide">–</button></div>';
}

/** Paints the after-merge cards from the last /api/state (`ctx.state`). The state poll calls it after each answer. */
export function paintAfterMerge() {
  if (!ctx) return;
  const list = ctx.byId('amList');
  if (!list) return;
  const muted = (name) => ctx.alertMuted(null, name, ctx.state);
  const cards = afterMergeCards(ctx.state, muted, hidden);
  const html = cards.map((c) => afterMergeCardHtml(c, ctx.esc, ctx.escA, (n) => ctx.projLook(n).short)).join('');
  // the same cards: no paint, so a checkbox keeps its focus
  if (html === lastSig) return;
  lastSig = html;
  list.innerHTML = html;
}

/** Connects the after-merge cards to the page: a list above the alert cards, and its clicks. */
export function initAfterMerge(operations) {
  ctx = operations;
  const box = ctx.byId('toasts');
  if (!box || ctx.byId('amList')) return;
  const list = document.createElement('div');
  list.id = 'amList';
  box.insertBefore(list, box.firstChild);
  list.addEventListener('click', (ev) => {
    const card = ev.target.closest('.amcard');
    if (!card || !ev.target.closest('[data-amhide]')) return;
    hidden.add(card.dataset.amkey);
    paintAfterMerge();
  });
  list.addEventListener('change', async (ev) => {
    const box = ev.target.closest('[data-amstep]'), card = ev.target.closest('.amcard');
    if (!box || !card) return;
    box.disabled = true;
    lastSig = '';   // the next state answer paints again, also when the tick failed
    await ctx.post('/api/after-merge', { project: card.dataset.amproj, number: +card.dataset.amnum, step: +box.dataset.amstep, done: box.checked }, true);
  });
}
