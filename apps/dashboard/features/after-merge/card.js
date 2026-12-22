// The after-merge card: one card per merged PR whose body has steps in its "After merge" box. The card stays until
// each step is ticked; the server keeps the ticks (POST /api/after-merge), so a reload, a restart or another browser
// shows the same card. The – button folds a card to its title line (+ opens it again); the fold is kept in the browser,
// and a folded card stays in the list while it has open steps. The cards are to-dos, so they never open over the page by
// themselves: they count in the 🔔 pill of the header and show when the owner clicks it. The × button closes it for good, also with open
// steps. A muted project shows no card.
// The copy button of a step, and Copy steps, put the text on the clipboard, with the PR link, ready to paste to an agent.
// Guide: docs/plans-dashboard.md, "After-merge card".
import { icon } from '../../page/js/icons.js';
import { copyText } from '../../page/js/shell/copy.js';
let ctx;
// the card keys folded with –, kept in the browser (a reload and a restart keep the fold)
const FOLD_KEY = 'dash-am-folded';
const folded = new Set();
const closing = new Set();   // the card keys closed with ×, until the server answer removes the entry
try { for (const k of JSON.parse(localStorage.getItem(FOLD_KEY) || '[]')) folded.add(k); } catch {}
function saveFolded() { try { localStorage.setItem(FOLD_KEY, JSON.stringify([...folded].slice(-50))); } catch {} }
let lastSig = null;   // the HTML of the last paint; null paints again, also an empty list

/**
 * Gives the open after-merge entries of the project list `projects` (GET /api/state) that show a card:
 * each entry with a step that is not done, of a project that is not muted (`muted(name)`), and not in `hiddenKeys`
 * (cards closed with ×). Each item is { key, project, entry, folded }, the key is `<project>#<number>`; `folded` is
 * true when the key is in `foldedKeys` (the card shows only its title line).
 */
export function afterMergeCards(projects, muted, hiddenKeys, foldedKeys = new Set()) {
  const out = [];
  for (const s of Array.isArray(projects) ? projects : []) {
    if (!s || muted(s.name)) continue;
    for (const e of Array.isArray(s.afterMerge) ? s.afterMerge : []) {
      if (!e || !Array.isArray(e.steps) || !e.steps.some((x) => !x.done)) continue;
      const key = s.name + '#' + e.number;
      if (!hiddenKeys.has(key)) out.push({ key, project: s.name, entry: e, folded: foldedKeys.has(key) });
    }
  }
  return out;
}

/**
 * Gives the clipboard text of the entry `e` (an after-merge entry of /api/state) of the project `project`.
 * With a step index `step`, the text is that step; without it, the text is each open step, numbered.
 * The text names the PR and its link, so an agent that gets it knows where the step comes from.
 */
export function afterMergeCopyText(project, e, step) {
  const head = 'After-merge step' + (step == null ? 's' : '') + ' of ' + project + ' PR #' + e.number +
    (e.title ? ' (' + e.title + ')' : '') + (e.url ? ': ' + e.url : '');
  if (step != null) return head + '\n\n' + ((e.steps[step] || {}).text || '');
  const open = e.steps.filter((x) => !x.done);
  return head + '\n\n' + open.map((x, i) => (i + 1) + '. ' + x.text).join('\n');
}

/** Gives the HTML of one card (`c` of afterMergeCards()). Only the box ticks a step: the step text is not in a label, so the owner can select and copy it. `esc`/`escA` escape text and attributes; `short` gives the short project name. */
export function afterMergeCardHtml(c, esc, escA, short) {
  const e = c.entry, left = e.steps.filter((x) => !x.done).length;
  const steps = e.steps.map((x, i) => '<li' + (x.done ? ' class="done"' : '') + '><input type="checkbox" data-amstep="' + i + '"' +
    (x.done ? ' checked' : '') + ' aria-label="Step ' + (i + 1) + ' done"> <span>' + esc(x.text) + '</span>' +
    '<button class="amcopy" data-amcopy="' + i + '" title="Copy this step, with the PR link" aria-label="Copy step ' + (i + 1) + ' with the PR link">' + icon('copy') + '</button></li>').join('');
  const head = '<b>PR #' + e.number + ' merged: ' + left + ' step' + (left === 1 ? '' : 's') + ' left</b>' +
    '<div class="tb">' + esc(short(c.project)) + (e.title ? ' · ' + esc(e.title) : '') + '</div>';
  const attrs = '<div class="toast warn amcard' + (c.folded ? ' folded' : '') + '" data-amkey="' + escA(c.key) + '" data-amproj="' + escA(c.project) + '" data-amnum="' + e.number + '">';
  const close = '<button class="tx" data-amclose title="Close for good, also with steps not done" aria-label="Close">×</button></div>';
  if (c.folded) return attrs + '<div class="tt">' + head + '</div>' +
    '<button class="th" data-amhide title="Show the steps" aria-label="Show the steps" aria-expanded="false">+</button>' + close;
  return attrs + '<div class="tt">' + head +
    '<div class="tb">After merge, by hand:</div><ol class="amsteps">' + steps + '</ol>' +
    '<div class="amfoot"><button class="amact" data-amcopy="all" title="Copy the open steps, with the PR link">' + icon('copy') + '<span>Copy steps</span></button>' +
    (e.url ? '<a class="amact" href="' + escA(e.url) + '" target="_blank" rel="noopener" title="Open the merged PR on GitHub">' + icon('external') + '<span>Open PR</span></a>' : '') +
    '</div><span class="amlive" aria-live="polite"></span></div><button class="th" data-amhide title="Fold to one line. The card stays until you tick each step." aria-label="Fold" aria-expanded="true">–</button>' +
    close;
}

/** Paints the after-merge cards from the last /api/state (`ctx.state`). The state poll calls it after each answer. */
export function paintAfterMerge() {
  if (!ctx) return;
  const list = ctx.byId('amList');
  if (!list) return;
  const muted = (name) => ctx.alertMuted(null, name, ctx.state);
  const cards = afterMergeCards(ctx.state, muted, closing, folded);
  const html = cards.map((c) => afterMergeCardHtml(c, ctx.esc, ctx.escA, (n) => ctx.projLook(n).short)).join('');
  // the same cards: no paint, so a checkbox keeps its focus
  if (html === lastSig) return;
  lastSig = html;
  list.innerHTML = html;
  ctx.setTodoCards(cards.length);
}

/** Connects the after-merge cards to the page: a list above the alert cards, and its clicks. */
export function initAfterMerge(operations) {
  ctx = operations;
  const box = ctx.byId('toasts');
  if (!box || ctx.byId('amList')) return;
  const list = document.createElement('div');
  list.id = 'amList';
  box.insertBefore(list, ctx.byId('toastList'));
  list.addEventListener('click', async (ev) => {
    const card = ev.target.closest('.amcard');
    if (!card) return;
    const cp = ev.target.closest('[data-amcopy]');
    if (cp) {
      const c = afterMergeCards(ctx.state, () => false, new Set()).find((x) => x.key === card.dataset.amkey);
      if (!c) return;
      const ok = await copyText(afterMergeCopyText(c.project, c.entry, cp.dataset.amcopy === 'all' ? null : +cp.dataset.amcopy));
      // the icon becomes a check mark (or the label says why not) for 1.5 s, next to the button; a live region tells screen readers
      const svg = cp.querySelector('svg'), label = cp.querySelector('span'), was = svg && svg.outerHTML, wasText = label && label.textContent;
      if (svg) svg.outerHTML = icon(ok ? 'check' : 'x');
      if (label) label.textContent = ok ? 'Copied' : 'Copy failed';
      cp.classList.add(ok ? 'copied' : 'copyfail');
      const live = card.querySelector('.amlive');
      if (live) live.textContent = ok ? 'Copied' : 'Copy failed';
      clearTimeout(cp._t);
      cp._t = setTimeout(() => {
        const now = cp.querySelector('svg');
        if (now && was) now.outerHTML = was;
        if (label) label.textContent = wasText;
        cp.classList.remove('copied', 'copyfail');
        if (live) live.textContent = '';
      }, 1500);
      return;
    }
    if (ev.target.closest('[data-amclose]')) {
      // a folded card has no checkboxes, so the count comes from the state
      const c = afterMergeCards(ctx.state, () => false, new Set()).find((x) => x.key === card.dataset.amkey);
      const left = c ? c.entry.steps.filter((x) => !x.done).length : 0;
      if (left && !window.confirm('Close the card of PR #' + card.dataset.amnum + ' for good? ' + left + ' step' + (left === 1 ? ' is' : 's are') + ' not ticked.')) return;
      closing.add(card.dataset.amkey); folded.delete(card.dataset.amkey); saveFolded();   // goes at once; the server removes the entry
      lastSig = null;
      paintAfterMerge();
      await ctx.post('/api/after-merge', { project: card.dataset.amproj, number: +card.dataset.amnum, close: true }, true);
      return;
    }
    if (!ev.target.closest('[data-amhide]')) return;
    const k = card.dataset.amkey;
    if (folded.has(k)) folded.delete(k); else folded.add(k);
    saveFolded();
    paintAfterMerge();
  });
  list.addEventListener('change', async (ev) => {
    const box = ev.target.closest('[data-amstep]'), card = ev.target.closest('.amcard');
    if (!box || !card) return;
    box.disabled = true;
    lastSig = null;   // the next state answer paints again, also when the tick failed or the list is now empty
    await ctx.post('/api/after-merge', { project: card.dataset.amproj, number: +card.dataset.amnum, step: +box.dataset.amstep, done: box.checked }, true);
  });
}
