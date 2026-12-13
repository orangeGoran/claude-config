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

let ctx = null;
const panes = [];   // { el, strip, detail, csplit, chat, view, tabs, sel, preview, ch }; the focused pane's last four are in ctx
let F = 0;          // the index of the focused pane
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
  return { panes: out, focus: Number.isInteger(v.focus) && v.focus >= 0 && v.focus < out.length ? v.focus : 0 };
}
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
}

/** Marks the focused pane, shows Split right only while there is one pane and × only while there are two. */
function paint() {
  const two = panes.length > 1;
  document.getElementById('panes')?.classList.toggle('two', two);
  panes.forEach((pn, i) => {
    pn.el.dataset.pane = String(i);
    pn.el.classList.toggle('focus', i === F);
    pn.el.querySelector('.psplit').hidden = two;
    pn.el.querySelector('.pclose').hidden = !two;
  });
}

/** Saves the layout and the tabs of each pane (`dash-panes`). */
export function save() {
  if (!ctx) return;
  const list = panes.map((pn, i) => (i === F ? { tabs: ctx.sessionTabs, sel: ctx.selected, preview: ctx.previewTab } : { tabs: pn.tabs, sel: pn.sel, preview: pn.preview }));
  try { localStorage.setItem('dash-panes', JSON.stringify({ panes: list, focus: F })); } catch {}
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

/** Marks the pane of the view `v` for the item `p`: a project chat fills the middle of its pane. */
function mark(v, p) {
  v.pane?.el.classList.toggle('chatmid', !!p && p.kind === 'chat');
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
export const panesApi = { owner, open, syncChat, mark, empty, tick, strips, count, closeEmpty, chatShown, save };

/**
 * Starts the panes: pane 1 is the `.pane` of page.html with the view `operations.view`. A saved layout (`dash-panes`)
 * opens the second pane again; with no saved layout, the old tab list (`dash-tabs`, loaded by the tab strip) stays in
 * pane 1. Call it after initSessionTabs and before readUrl, so the URL opens its plan in the focused pane.
 */
export function initPanes(operations) {
  ctx = operations;
  const el = document.querySelector('.pane');
  if (!el) return;
  panes.length = 0; F = 0;
  panes.push(paneOf(el, ctx.view));
  ctx.view.focus = true;
  bindPane(panes[0]);
  let saved = null;
  try { saved = panesLoad(localStorage.getItem('dash-panes')); } catch {}
  if (saved) {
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
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
}
