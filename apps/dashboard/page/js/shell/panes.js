// panes.js — two panes side by side (split panes 1c). Each pane has its own tab strip, its own plan view (shell/view.js)
// and its own chat (features/chat/panel.js chatBind), with the divider between them.
//
// The focused pane owns the page globals: `selected`, `sessionTabs`, `previewTab`, `ch` (the chat) and `view` of main.js
// always hold the values of the focused pane. A focus change saves them into the old pane and loads the new pane's
// values, so the plan list, the palette, the tab keys and the router act on the focused pane with no change. The ids
// `stabs`, `detail`, `csplit` and `chat` move to the elements of the focused pane, so a byId() reader finds the focused
// pane; the CSS of these ids uses :is(#detail, .pdetail), so both panes look the same.
//
// A pane without the focus stays live: its chat object stays bound and streams, and tick() draws its plan view again
// when the state of its open item changes (renderDetail with the pane's view draws the key of that view, `v.key`).
// The layout is saved in the browser as `dash-panes` (see panesLoad).
import { viewBind } from './view.js';
import { isCkKey } from './ck-tab.js';
import { chatMid } from '../pr/tabs.js';
import { loadStackTop } from './stack-split.js';

let ctx = null;
const panes = [];   // { el, strip, detail, csplit, chat, view, tabs, sel, preview, ch }; the focused pane's last four are in ctx
let F = 0;          // the index of the focused pane
let ratio = 0.5;       // the share of the width that the first of two panes takes (the line between them sets it)
let gap = null;        // the line between two panes
let drag = null;       // { key, from }: the tab that is dragged and its pane
let starting = false;   // true while initPanes runs: before readUrl(), a focus change must not write the URL
const MAX = 2;      // this plan has two panes at most; free splits come later
// [pane field, id] of the parts whose id follows the focus
const IDS = [['strip', 'stabs'], ['detail', 'detail'], ['csplit', 'csplit'], ['chat', 'chat']];

/** Gives a clean layout from the saved JSON text of `dash-panes`: `{ panes: [{ tabs, sel, preview }], focus }`, one or two
 *  panes, tabs as strings with no duplicates and no key in two panes. Bad text gives null. */
export function panesLoad(raw) {
  let v;
  try { v = JSON.parse(raw); } catch { return null; }
  if (!v || !Array.isArray(v.panes) || !v.panes.length) return null;
  const seen = new Set(), out = [];
  for (const p of v.panes.slice(0, MAX)) {
    if (!p || typeof p !== 'object') continue;
    const tabs = (Array.isArray(p.tabs) ? p.tabs : []).filter((k) => typeof k === 'string' && !seen.has(k) && seen.add(k));
    const pick = (k) => (typeof k === 'string' && tabs.includes(k) ? k : null);
    out.push({ tabs, sel: pick(p.sel), preview: pick(p.preview) });
  }
  if (!out.length) return null;
  return { panes: out, focus: Number.isInteger(v.focus) && v.focus >= 0 && v.focus < out.length ? v.focus : 0,
    ratio: typeof v.ratio === 'number' && Number.isFinite(v.ratio) ? clampRatio(v.ratio) : 0.5 };
}
/** Gives the share `r` inside 0.15 … 0.85, so each pane keeps some width. */
export const clampRatio = (r) => Math.min(0.85, Math.max(0.15, r));

/** Gives the share of the left pane after its right edge moves `over` px right of its place at the share `start`, in a
 *  row `rowW` px wide with a `gapW` px divider. The share is never less than `start` and stays inside clampRatio(). */
export const pushedRatio = (start, over, rowW, gapW) =>
  clampRatio(Math.max(start, start + Math.max(0, over) / Math.max(1, rowW - gapW)));

/** Gives how many px the conductor dock must give for the line between the panes to be at the pointer `x`, in a row that
 *  started at `left` and was `w` px wide: 0 while the line can be at `x` with the largest share of the left pane. */
export const dockOver = (x, left, w) => Math.max(0, (x - left) / clampRatio(1) - w);

/** Gives the tabs of `into` with the tabs of `from` added at the end (a key that is in both stays once). */
export const panesMerge = (into, from) => [...into, ...from.filter((k) => !into.includes(k))];

/** Gives the pane object of the pane element `el` with its view `view`. */
function paneOf(el, view) {
  const pn = { el, strip: el.querySelector('.stabs'), detail: el.querySelector('.pdetail'), csplit: el.querySelector('.pcsplit'),
    chat: el.querySelector('.pchat'), view, tabs: [], sel: null, preview: null, ch: null };
  view.pane = pn;
  return pn;
}
// the HTML of a new pane: the same parts as pane 1 in page.html, with no ids (the ids follow the focus)
const PANE_HTML = (ico) => '<div class="ptabs"><nav class="stabs" aria-label="Open plans" hidden></nav><span class="pbtns">' +
  '<button type="button" class="pbtn psplit" title="Split right: open a second pane beside this one" aria-label="Split right">' + ico('split') + '</button>' +
  '<button type="button" class="pbtn pclose" title="Close this pane. Its tabs move to the other pane." aria-label="Close pane">' + ico('x') + '</button></span></div>' +
  '<div class="mainrow"><section class="pdetail"></section>' +
  '<div class="csplit pcsplit" role="separator" aria-orientation="vertical" tabindex="0" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" hidden' +
  ' aria-label="Divider between the page and the chat" title="Drag to resize the chat. Double-click: default width."></div>' +
  '<section class="pchat" hidden aria-label="Chat with the agent"></section></div>';

/** Binds the focus and the buttons of the pane `pn`. A press or a keyboard focus in a pane gives it the focus before
 *  any click handler of the pane runs (capture phase), so the handlers act on that pane. */
function bindPane(pn) {
  const focusMe = () => focusPane(panes.indexOf(pn));
  pn.el.addEventListener('pointerdown', focusMe, true);
  pn.el.addEventListener('focusin', focusMe, true);
  pn.el.querySelector('.psplit').addEventListener('click', () => split());
  pn.el.querySelector('.pclose').addEventListener('click', () => closePane(pn));
  pn.el.addEventListener('animationend', (e) => { if (e.animationName === 'paneblink') pn.el.classList.remove('blink'); });
  // drag a tab into the other pane: onto its tab strip (before or after a tab) or anywhere on the pane (at the end)
  pn.el.addEventListener('dragstart', (e) => {
    const t = e.target.closest && e.target.closest('[data-drag-tab]');
    drag = t ? { key: t.dataset.dragTab, from: pn } : null;
  });
  pn.el.addEventListener('dragover', (e) => {
    if (!drag || drag.from === pn || !panes.includes(drag.from)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    pn.el.classList.add('dropin');
  });
  pn.el.addEventListener('dragleave', (e) => { if (!e.relatedTarget || !pn.el.contains(e.relatedTarget)) pn.el.classList.remove('dropin'); });
  // capture: the drop of the tab strip (it orders the tabs of one pane) does not run for a tab of the other pane
  pn.el.addEventListener('drop', (e) => {
    pn.el.classList.remove('dropin');
    if (!drag || drag.from === pn || !panes.includes(drag.from)) return;
    e.preventDefault(); e.stopPropagation();
    const t = e.target.closest && e.target.closest('[data-drag-tab]'), r = t && t.getBoundingClientRect?.();
    const ref = t && t.dataset.dragTab, after = !r || e.clientX > r.left + r.width / 2;
    const { key, from } = drag;
    drag = null;
    moveTab(key, from, pn, ref, after);
  }, true);
}

/** Makes the line between two panes: drag it to share the width, double-click for half and half, arrow keys step it. */
function makeGap() {
  const el = document.createElement('div');
  el.className = 'pgap';
  el.setAttribute?.('role', 'separator'); el.setAttribute?.('aria-orientation', 'vertical'); el.setAttribute?.('tabindex', '0');
  el.setAttribute?.('aria-label', 'Divider between the panes'); el.title = 'Drag to resize the panes. Double-click: half and half.';
  const set = (r) => { ratio = clampRatio(r); sizes(); };
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    el.setPointerCapture?.(e.pointerId);
    el.classList.add('on'); document.body.classList.add('dragging');
    const row0 = el.parentElement.getBoundingClientRect();
    // past the largest share of the left pane, the drag goes on into the conductor dock (features/checklist/dock.js): the
    // dock gets narrower, so the row gets wider and the line follows the pointer
    const dock = ctx.dockPush?.() || null;
    const move = (m) => {
      dock?.push(dockOver(m.clientX, row0.left, row0.width));
      const row = el.parentElement.getBoundingClientRect();
      set((m.clientX - row.left) / row.width);
    };
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      el.classList.remove('on'); document.body.classList.remove('dragging'); save(); dock?.done(); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  });
  el.addEventListener('dblclick', () => { set(0.5); save(); });
  el.addEventListener('keydown', (e) => {
    const d = e.key === 'ArrowLeft' ? -0.02 : e.key === 'ArrowRight' ? 0.02 : 0;
    if (!d) return;
    e.preventDefault(); set(ratio + d); save();
  });
  return el;
}
/** Sets the width share of two panes, or none for one pane. */
function sizes() {
  const two = panes.length > 1;
  // weights in percent, not 0…1: a flex-grow sum under 1 fills only that part of the row, so a pane left alone (the
  // other one hidden by the checklist, the Board or a phone) took only its share of the width
  panes.forEach((pn, i) => { pn.el.style.flex = two ? Math.round((i ? 1 - ratio : ratio) * 1000) / 10 + ' 1 0' : ''; });
  gap?.setAttribute?.('aria-valuenow', String(Math.round(ratio * 100)));
}

/** Marks the focused pane, shows Split right only while there is one pane and × only while there are two. */
function paint() {
  const two = panes.length > 1;
  document.getElementById('panes')?.classList.toggle('two', two);
  if (two) { gap ||= makeGap(); if (panes[0].el.nextSibling !== gap) panes[0].el.after(gap); } else if (gap) { gap.remove(); }
  sizes();
  panes.forEach((pn, i) => {
    // each pane keeps its own plan/chat height share (stack-split.js), saved by its index
    if (pn.stackAt !== i) { pn.el.dataset.pane = String(i); pn.stackAt = i; loadStackTop('plan', pn.el); }
    pn.el.classList.toggle('focus', i === F);
    pn.el.querySelector('.psplit').hidden = two;
    pn.el.querySelector('.pclose').hidden = !two;
  });
}

/** Saves the layout and the tabs of each pane (`dash-panes`). */
export function save() {
  if (!ctx) return;
  const list = panes.map((pn, i) => (i === F ? { tabs: ctx.sessionTabs, sel: ctx.selected, preview: ctx.previewTab } : { tabs: pn.tabs, sel: pn.sel, preview: pn.preview }));
  try { localStorage.setItem('dash-panes', JSON.stringify({ panes: list, focus: F, ratio })); } catch {}
}

/** Gives the focus to pane `i`: the page globals take the values of pane `i`, and the ids move to its parts.
 *  Nothing is drawn again, so a press that gave the focus still clicks the same button. */
function focusPane(i) {
  if (i === F || !panes[i] || !ctx) return;
  const a = panes[F], b = panes[i];
  a.tabs = ctx.sessionTabs; a.sel = ctx.selected; a.preview = ctx.previewTab; a.ch = ctx.ch;
  for (const [k, id] of IDS) { a[k].removeAttribute('id'); b[k].id = id; }
  a.view.focus = false; b.view.focus = true;
  ctx.sessionTabs = b.tabs; ctx.selected = b.sel; ctx.previewTab = b.preview; ctx.ch = b.ch; ctx.view = b.view;
  F = i;
  paint();
  // the page-wide classes follow the focused pane: Files changed takes the window, a project chat fills the middle
  document.body.classList.toggle('review', b.el.classList.contains('review'));
  if (starting) return;
  ctx.applyView(); ctx.syncUrl(); ctx.renderList(); ctx.drawHdTabs?.(ctx.find(ctx.selected) || null, b.view);
  // a checklist tab (shell/ck-tab.js) kept its last drawing while the pane had no focus: it paints a changed answer now.
  // Not byUser: an answer that did not change keeps the drawing, so the press that gave the focus still clicks its button
  const p = ctx.find(ctx.selected);
  if (p && p.kind === 'ck') { ctx.checkGroup = p.ckGroup; ctx.renderChecklist?.(false); }
  save();
}

/** Opens a second pane right of the focused one and gives it the focus. `draw` false (the start of the page) draws
 *  nothing: the first state draws it. */
function split(draw = true) {
  if (!ctx || panes.length >= MAX) return;
  const el = document.createElement('div');
  el.className = 'pane';
  el.innerHTML = PANE_HTML((n) => ctx.icon(n, 'solo'));
  panes[F].el.after(el);
  const pn = paneOf(el, viewBind(el.querySelector('.pdetail')));
  pn.view.focus = false;
  panes.splice(F + 1, 0, pn);
  bindPane(pn);
  ctx.bindTabStrip?.(pn.strip);
  ctx.bindChatDivider?.(pn.csplit);
  ctx.watchChat?.(pn.chat);
  paint();
  focusPane(F + 1);
  if (!draw) return;
  ctx.renderDetail(false);
  ctx.drawSessionTabs();
}

/** Closes the pane `pn`: its tabs move to the other pane, its chat leaves the page. An empty other pane opens the plan
 *  that the closed pane showed. */
function closePane(pn) {
  if (!ctx || panes.length < 2 || !panes.includes(pn)) return;
  const other = panes.find((x) => x !== pn);
  if (panes.indexOf(pn) === F) focusPane(panes.indexOf(other));
  ctx.sessionTabs = panesMerge(ctx.sessionTabs, pn.tabs);
  if (pn.ch) ctx.chatUnbind?.(pn.ch);
  pn.ch = null;
  pn.el.remove();
  panes.splice(panes.indexOf(pn), 1);
  F = panes.indexOf(other);
  paint();
  ctx.watchChat?.(other.chat);   // the toasts follow the chat at the right edge again
  ctx.saveTabs();
  ctx.drawSessionTabs();
  if (!ctx.selected && pn.sel) { ctx.selected = pn.sel; ctx.renderList(); ctx.renderDetail(false); }
  save();
}

/** Gives `tabs` with `key` put before or `after` the tab `ref` (at the end when `ref` is not a tab). */
export function tabsInsert(tabs, key, ref, after = true) {
  const out = tabs.filter((k) => k !== key), i = ref != null ? out.indexOf(ref) : -1;
  out.splice(i < 0 ? out.length : i + (after ? 1 : 0), 0, key);
  return out;
}

/** Moves the tab `key` from the pane `from` into the pane `to`, next to its tab `ref`. The tab opens in `to`, and `to`
 *  gets the focus. `from` opens its next tab; a pane with no tab left closes. */
async function moveTab(key, from, to, ref, after) {
  if (!ctx || isCkKey(key) || from === to || !panes.includes(from) || !panes.includes(to)) return;
  // the focused pane's values live in ctx: put them into its pane object first
  const f = panes[F];
  f.tabs = ctx.sessionTabs; f.sel = ctx.selected; f.preview = ctx.previewTab; f.ch = ctx.ch;
  if (!from.tabs.includes(key)) return;
  // the chat of the tab leaves the old pane now, so the new pane binds the only copy
  // (the shown tab's chat: a checklist tab's chat has the key of its conductor, not the tab key)
  if (from.ch && (from.ch.key === key || from.sel === key)) { ctx.chatUnbind?.(from.ch); from.ch = null; }
  const i = from.tabs.indexOf(key);
  from.tabs = from.tabs.filter((k) => k !== key);
  if (from.preview === key) from.preview = null;
  if (from.sel === key) from.sel = from.tabs[Math.min(i, from.tabs.length - 1)] ?? null;
  from.view.key = undefined;   // the tick draws the old pane again
  to.tabs = tabsInsert(to.tabs, key, ref, after);
  if (to.preview === key) to.preview = null;
  to.sel = key;
  ctx.sessionTabs = f.tabs; ctx.selected = f.sel; ctx.previewTab = f.preview; ctx.ch = f.ch;
  if (!from.tabs.length) closePane(from);
  focusPane(panes.indexOf(to));
  ctx.selected = key;
  ctx.saveTabs(); ctx.drawSessionTabs(); ctx.renderList();
  await ctx.renderDetail(false);
  tick();
  save();
}

/** The tab menu item of the tab `key` of the focused pane: one pane → Split right (a new pane right of it takes the
 *  tab); two panes → Move to the other pane. Gives null when the tab cannot move (the only tab of the only pane). */
function menuMove(key) {
  if (!ctx || isCkKey(key) || !ctx.sessionTabs.includes(key)) return null;   // a checklist tab is pinned to its pane
  if (panes.length < MAX) return ctx.sessionTabs.length > 1 ? 'Split right' : null;
  return 'Move to the other pane';
}
/** Runs the menu item of menuMove() for the tab `key` of the focused pane. */
function moveOut(key) {
  if (!menuMove(key)) return;
  const from = panes[F];
  if (panes.length < MAX) split(false);
  const to = panes.find((x) => x !== from);
  return moveTab(key, from, to, null, true);
}

/** Closes the focused pane when it has no tab left and another pane is open (closeSession calls it). Gives true when it closed. */
function closeEmpty() {
  if (panes.length < 2 || ctx.sessionTabs.length) return false;
  closePane(panes[F]);
  return true;
}

/** Gives the pane, other than the focused one, that has `key` as a tab, or null (4A: one tab lives in one pane). */
function owner(key) {
  if (key == null) return null;
  return panes.find((pn, i) => i !== F && pn.tabs.includes(key)) || null;
}

/** Opens `key` in the pane `pn` that has it as a tab: the focus goes there, and the pane blinks once. The focused pane
 *  gets its open item `back` again (the caller set ctx.selected to `key` before renderDetail sent it here). */
function open(pn, key, loadPlan, back = null) {
  ctx.selected = back;
  focusPane(panes.indexOf(pn));
  ctx.selected = key;
  pn.el.classList.remove('blink');
  void pn.el.offsetWidth;   // starts the animation again
  pn.el.classList.add('blink');
  ctx.renderList();
  return ctx.renderDetail(loadPlan);
}

/** Shows or hides the chat of `p` in the pane of the view `v` that has no focus. */
function syncChat(v, p) {
  const pn = v.pane;
  if (pn) ctx.syncChat(p, pn);
}

/** Marks the pane of the view `v` for the item `p`: a project chat fills the middle of its pane, except in its Files view. */
function mark(v, p) {
  v.pane?.el.classList.toggle('chatmid', chatMid(p));
}

/** Draws the empty view into the view `v` of a pane that has no focus. */
function empty(v) {
  v.prDraw = null;
  v.pane?.el.classList.remove('review', 'chatmid');
  v.root.innerHTML = '<span class="dim">Open a plan from the list on the left, or a tab of this pane.</span>';
  if (v.pane) syncChat(v, null);
}

/** After each state tick: drops the gone tabs of the panes that have no focus, and draws their view again when the
 *  state of their open item changed (detailSig). */
function tick() {
  if (!ctx) return;
  const projects = ctx.state.map((s) => s.name);
  panes.forEach((pn, i) => {
    if (i === F) return;
    const kept = ctx.tabsPrune(pn.tabs, (k) => !!ctx.find(k), projects);
    if (kept.length !== pn.tabs.length) {
      if (pn.sel && !kept.includes(pn.sel)) pn.sel = kept[Math.min(pn.tabs.indexOf(pn.sel), kept.length - 1)] ?? null;
      pn.tabs = kept;
      if (!pn.tabs.includes(pn.preview)) pn.preview = null;
      save();
    }
    const v = pn.view, p = pn.sel && ctx.find(pn.sel);
    if (!p) { if (v.key !== null || !v.root.childElementCount) { v.key = null; v.sig = ''; empty(v); } return; }
    if (v.key !== pn.sel || ctx.detailSig(pn.sel, p) !== v.sig) { v.key = pn.sel; ctx.renderDetail(false, v); }
  });
}

/** Gives the tab strips to draw: one entry per pane, `{ S, tabs, sel, preview, focus }`. */
function strips() {
  return panes.map((pn, i) => (i === F ? { S: pn.strip, tabs: ctx.sessionTabs, sel: ctx.selected, preview: ctx.previewTab, focus: true }
    : { S: pn.strip, tabs: pn.tabs, sel: pn.sel, preview: pn.preview, focus: false }));
}

/** Gives the number of panes. */
const count = () => panes.length;
/** Tells if any pane shows the chat of `key` (the alerts leave a chat on screen alone). */
const chatShown = (key) => (ctx?.boundChats?.() || []).some((c) => c.key === key);

/** The pane operations that the page modules call through `ctx.panes` (each call is optional, so a module test needs none). */
/** For the chat divider `bar` at the start of a drag: gives a function `push(over)` that makes room for the chat when
 *  it is at its smallest width and the pointer is `over` px past that place (0 or less puts all back): in the left pane
 *  of two, the line between the panes moves right first; what that line cannot take (and all of it in the last pane)
 *  makes the conductor dock narrower. `push.done()` saves the changes at the release. Gives null when nothing can move. */
function chatPush(bar) {
  const dock = ctx.dockPush?.() || null;
  const left = panes.length > 1 && !!gap?.offsetWidth && !!panes[1].el.offsetWidth && !!panes[0].el.contains?.(bar);
  if (!left && !dock) return null;
  const start = ratio, rowW = left ? gap.parentElement.getBoundingClientRect().width : 0, gapW = left ? gap.offsetWidth : 0;
  const push = (over) => {
    let rest = over;
    if (left) {
      const r = pushedRatio(start, over, rowW, gapW);
      if (r !== ratio) { ratio = r; sizes(); }
      // the dock gives room to the whole row, and the left pane gets its share of it
      rest = (over - (r - start) * (rowW - gapW)) / r;
    }
    dock?.push(rest);
  };
  push.done = () => { if (left) save(); dock?.done(); };
  return push;
}
export const panesApi = { moveTab, menuMove, moveOut, owner, open, syncChat, mark, empty, tick, strips, count, closeEmpty, chatShown, save, chatPush };

/**
 * Starts the panes: pane 1 is the `.pane` of page.html with the view `operations.view`. A saved layout (`dash-panes`)
 * opens the second pane again; with no saved layout, the old tab list (`dash-tabs`, loaded by the tab strip) stays in
 * pane 1. Call it after initSessionTabs and before readUrl, so the URL opens its plan in the focused pane.
 */
export function initPanes(operations) {
  ctx = operations;
  const el = document.querySelector('.pane');
  if (!el) return;
  panes.length = 0; F = 0; ratio = 0.5; gap = null;
  panes.push(paneOf(el, ctx.view));
  ctx.view.focus = true;
  bindPane(panes[0]);
  let saved = null;
  try { saved = panesLoad(localStorage.getItem('dash-panes')); } catch {}
  if (saved) {
    ratio = saved.ratio;
    starting = true;
    const [a, b] = saved.panes;
    ctx.sessionTabs = a.tabs; ctx.previewTab = a.preview; ctx.selected = a.sel;
    if (b) {
      split(false);
      ctx.sessionTabs = b.tabs; ctx.previewTab = b.preview; ctx.selected = b.sel;
      if (saved.focus === 0) focusPane(0);
    }
    starting = false;
  }
  paint();
  addEventListener('pagehide', save);
  document.addEventListener('dragend', () => { drag = null; panes.forEach((pn) => pn.el.classList.remove('dropin')); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
}
