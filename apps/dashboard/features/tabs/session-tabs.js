import { ARCHIVE_ICON, setChatArchived } from '../../page/js/chat-archive.js';
import { icon } from '../../page/js/icons.js';
import { ckTabInScope, isCkKey } from '../../page/js/shell/ck-tab.js';
let ctx;
// --- session tabs ---
// Each plan or worktree item you open becomes a tab in the strip in the header row. A tab is its key
// ("<project>/<slug>"). Closing a tab never stops an agent or a run. These pure functions take and give
// plain lists, so the test can run them without the page.
/** Gives the list with key added at the end. Gives the same list when key is in it. */
export function tabsOpen(tabs, key) { return tabs.includes(key) ? tabs : [...tabs, key]; }
/**
 * Gives { tabs, preview } after a look at key from the list (a sidebar row, a board card). The preview
 * tab is one tab that the next look replaces, so browsing makes no new tabs. A key in the list keeps
 * the list and the preview as they are. Else key takes the place of the preview tab, or goes at the end.
 */
export function tabsPreview(tabs, preview, key) {
  if (tabs.includes(key)) return { tabs, preview };
  const i = preview == null ? -1 : tabs.indexOf(preview);
  return { tabs: i < 0 ? [...tabs, key] : tabs.map((k, n) => (n === i ? key : k)), preview: key };
}
/** Gives { tabs, next }: the list without key, and the key to show next (right, else left, else null). */
function tabsClose(tabs, key) {
  const i = tabs.indexOf(key);
  if (i < 0) return { tabs, next: null };
  const rest = tabs.filter((k) => k !== key);
  return { tabs: rest, next: rest[i] ?? rest[i - 1] ?? null };
}
/** Gives the key of tab n (1-based). n 9 gives the last tab. Out of range gives null. */
function tabAt(tabs, n) { return (n === 9 ? tabs[tabs.length - 1] : tabs[n - 1]) ?? null; }
/** Gives the key d places (1 or -1) from key, with wrap-around. A key not in the list gives the first tab. */
function tabStep(tabs, key, d) {
  if (!tabs.length) return null;
  const i = tabs.indexOf(key);
  return i < 0 ? tabs[0] : tabs[(i + d + tabs.length) % tabs.length];
}
/** Gives the list without the keys that known() rejects while their project is in projects. Other keys stay. */
export function tabsPrune(tabs, known, projects) {
  return tabs.filter((k) => known(k) || !projects.includes(k.split('/')[0]));
}
/** Gives the keys that known() accepts, in order: the tabs that show and get a number. */
export function tabsShown(tabs, known) { return tabs.filter((k) => known(k)); }
/** Gives the list with the keys that pinned() accepts first, sorted by key, then the other keys in their order. A pinned
 *  tab (the checklist of a group) stays at the start of the strip, in the same order in every pane. Gives the same list
 *  when the order does not change. */
export function tabsPinFirst(tabs, pinned) {
  const out = [...tabs.filter((k) => pinned(k)).sort(), ...tabs.filter((k) => !pinned(k))];
  return out.every((k, i) => k === tabs[i]) ? tabs : out;
}
/** Gives a clean tab list from the saved JSON text: strings only, no duplicates. Bad text gives []. */
function tabsLoad(raw) {
  let v;
  try { v = JSON.parse(raw); } catch { return []; }
  return Array.isArray(v) ? v.filter((k, i) => typeof k === 'string' && v.indexOf(k) === i) : [];
}
/** Gives the list with key moved next to target: before it, or after it when after is true.
 *  A key or target not in the list, or key === target, gives the same list. */
function tabsMove(tabs, key, target, after) {
  if (key === target || !tabs.includes(key) || !tabs.includes(target)) return tabs;
  const rest = tabs.filter((k) => k !== key);
  const i = rest.indexOf(target) + (after ? 1 : 0);
  return [...rest.slice(0, i), key, ...rest.slice(i)];
}
/** Gives the closed-tab stack with key on top, an older copy of key removed, at most 10 keys. */
function closedPush(closed, key) { return [...closed.filter((k) => k !== key), key].slice(-10); }
/** Gives the recently-used list with key first, an older copy of key removed, at most 50 keys. */
function mruTouch(mru, key) { return mru[0] === key ? mru : [key, ...mru.filter((k) => k !== key)].slice(0, 50); }
/** Gives the shown tabs in the order of last use (as VS Code's Ctrl+Tab): the used tabs newest first,
 *  then the tabs never opened in strip order. */
export function tabsByUse(shown, mru) {
  const used = mru.filter((k) => shown.includes(k));
  return [...used, ...shown.filter((k) => !used.includes(k))];
}
/** Gives the place to highlight first in the Ctrl+Tab switcher of list: the tab before the open one
 *  (back is true: the oldest tab). When no tab of the list is open, the first (back: the last) tab. */
export function switchStart(list, open, back) {
  if (!list.length) return -1;
  if (back) return list.length - 1;
  return list[0] === open ? Math.min(1, list.length - 1) : 0;
}
/** Gives the saved views of the tabs from the JSON text: { key: { tab, file } }, only for the keys in tabs.
 *  A bad text or a bad entry is left out. */
function viewsLoad(raw, tabs) {
  let v;
  try { v = JSON.parse(raw); } catch { return {}; }
  const out = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  for (const k of tabs) {
    const e = v[k];
    if (!e || typeof e.tab !== 'string') continue;
    out[k] = { tab: e.tab, file: typeof e.file === 'string' ? e.file : null };
  }
  return out;
}
/** Gives the tab list after a bulk close from the tab menu of key. only: the tabs the strip shows (the project pick);
 *  the tabs it hides ("+N other") stay. what: 'others' closes the shown tabs but key, 'right' the shown tabs right of key,
 *  'all' every shown tab. A key that pinned() accepts never closes. Gives { tabs, closed } (closed in strip order).
 *  A key that does not show closes nothing. */
function tabsCloseMany(tabs, shown, key, what, pinned = () => false) {
  const i = shown.indexOf(key);
  if (i < 0) return { tabs, closed: [] };
  const closed = (what === 'all' ? shown : what === 'right' ? shown.slice(i + 1) : shown.filter((k) => k !== key)).filter((k) => !pinned(k));
  return { tabs: tabs.filter((k) => !closed.includes(k)), closed };
}
// --- end session tabs ---
/** Puts key first in the recently-used list and saves the list when it changed. */
export function touchTab(key) {
  const was = ctx.tabMru;
  ctx.tabMru = mruTouch(ctx.tabMru, key);
  if (ctx.tabMru !== was) try { localStorage.setItem('dash-tab-mru', JSON.stringify(ctx.tabMru.filter((k) => ctx.sessionTabs.includes(k)))); } catch {}
}
// what each tab showed last (Plan or Files changed, and the open file), so a switch back or a reload opens it again.
// The address bar keeps it only for the open plan.
/** Saves what the open tabs show now (their Plan or Files tab and their open file). */
export function saveTabViews() {
  const out = {};
  for (const k of ctx.sessionTabs) if (ctx.prTab[k]) out[k] = { tab: ctx.prTab[k], file: ctx.prFile[k] || null };
  try { localStorage.setItem('dash-tab-views', JSON.stringify(out)); } catch {}
}
export const saveTabs = () => {
  if (!ctx.sessionTabs.includes(ctx.previewTab)) ctx.previewTab = null;
  ctx.panes?.save();   // the tabs of every pane (dash-panes); dash-tabs keeps the tabs of the focused pane
  try {
    localStorage.setItem('dash-tabs', JSON.stringify(ctx.sessionTabs));
    ctx.previewTab ? localStorage.setItem('dash-tab-preview', ctx.previewTab) : localStorage.removeItem('dash-tab-preview');
  } catch {}
};
/** True when a click on key at now is the second click of a double-click: the same row within 400 ms. */
export function sideDoubleClick(last, key, now) { return last.key === key && now - last.at < 400; }
/** Makes the preview tab of key a kept tab. A key that is not the preview changes nothing. */
export function keepTab(key) {
  if (key == null || key !== ctx.previewTab) return;
  ctx.previewTab = null; saveTabs(); drawSessionTabs();
}
// the status word of a tab: what the agent or the run does now, and whose turn it is
export function tabStatus(p) {
  if (p.kind === 'ck') return ['', 'checklist'];
  if (p.chatWaits) return ['bad', 'asks you'];
  if (p.kind === 'wt') return p.agent === 'working' ? ['live', 'working'] : ['', 'idle'];
  if (p.kind === 'upgrade') return p.chatting ? ['live', 'working'] : ['', 'idle'];
  if (p.kind === 'chat') return p.chatting ? ['live', 'working'] : ctx.chatAnswered.has(p.key) ? ['ok', 'answered'] : ['', 'idle'];
  if (p.chatting || p.live || ctx.starting(p) || ctx.inLine(p) || ctx.outOf(p) === 'running') return ['live', 'working'];
  if (ctx.notStarted(p) || ctx.outOf(p) === 'failed') return ['bad', 'failed'];
  if (p.pr && p.pr.state === 'MERGED') return ctx.chatAnswered.has(p.key) ? ['ok', 'answered'] : ['', 'merged'];
  if (ctx.outOf(p) === 'needs-you') return ['ok', 'your turn'];
  if (ctx.chatAnswered.has(p.key)) return ['ok', 'answered'];
  return ['', 'idle'];
}
// the readable name of a tab: the plan or PR title without the date the file name starts with
export const tabTitle = (p) => String(p.title && p.title !== p.slug ? p.title : p.slug || p.file || '').replace(/^\d{8}-\d{6}-/, '');
/** Gives the label HTML of a tab: the project pill, then the PR number, or the title when the plan has no PR,
 *  then the status as a colored dot (the word is in its tooltip and for screen readers). The tab is short,
 *  so many tabs fit in the header row; the full title is in the tab's tooltip. */
export function tabLabelHtml(p) {
  // a checklist tab (shell/ck-tab.js): the checklist icon and the group name
  if (p.kind === 'ck') return '<span class="stabck">' + icon('checklist') + '</span><span class="stabn">' + ctx.esc(p.ckGroup) + '</span>';
  const [stc, stw] = tabStatus(p);
  return ctx.projPill(p.project) + (p.pr ? '<span class="stabpr">#' + ctx.esc(String(p.pr.number)) + '</span>'
    : '<span class="stabn">' + ctx.esc(tabTitle(p)) + '</span>') +
    '<span class="dot stabdot ' + stc + '" title="' + ctx.escA(stw) + '"></span><span class="srt">' + ctx.esc(stw) + '</span>';
}
// only the tabs of the pick show and get a number; the other tabs stay open, hidden
// a checklist tab (the sprint view) is pinned: it shows first, has no ×, does not drag and does not move to another pane
export const shownTabs = (tabs = ctx.sessionTabs) => tabsShown(tabsPinFirst(tabs, isCkKey), (k) => { const p = ctx.find(k);
  return !!p && (p.kind === 'ck' ? ckTabInScope(ctx.projScope, p.ckGroup, ctx.state) : ctx.scopeHas(ctx.projScope, p.project, ctx.state)); });
export const IS_MAC = /Mac/.test(navigator.platform);
// the key hint of the tab at index i of n tabs: ⌃1–⌃8, and ⌃9 on the last one after the 8th
const tabHint = (i, n) => !IS_MAC ? '' : i === n - 1 && n > 8 ? '⌃9' : i < 8 ? '⌃' + (i + 1) : '';
// the dot of a tab or a palette row: a working worktree agent, a chat that asks you, else the run's dot
export const sessionDot = (p) => p.kind === 'ck' ? '' : p.kind === 'wt' ? (p.agent === 'working' ? 'live' : '') : p.chatWaits ? 'warn'
  : p.kind === 'upgrade' || p.kind === 'chat' ? (p.chatting ? 'live' : '') : ctx.dotClass(p);
/** Gives [attribute, key] of a tab-strip button (its go or close control), or null for any other element. */
export const tabControlOf = (el) => !el || !el.dataset ? null : el.dataset.goTab != null ? ['data-go-tab', el.dataset.goTab]
  : el.dataset.closeTab != null ? ['data-close-tab', el.dataset.closeTab] : null;
/** Gives the button of the tab strip `S` (default: the focused pane's) that tabControlOf() named, or null when the strip has none. */
export const findTabControl = (c, S = ctx.byId('stabs')) => !c ? null
  : [...S.querySelectorAll('[' + c[0] + ']')].find((el) => el.getAttribute(c[0]) === c[1]) || null;
let stabsShownSel = null;   // the open tab that the focused strip last scrolled into view
/** Draws the tab strip of each pane (shell/panes.js) from its shown tabs. The tab of the pane's open plan is marked. */
export function drawSessionTabs() {
  const list = ctx.panes?.strips() || [{ S: ctx.byId('stabs'), tabs: ctx.sessionTabs, sel: ctx.selected, preview: ctx.previewTab, focus: true }];
  for (const s of list) if (s.S) drawStrip(s);
}
/** Draws one tab strip `S` from `tabs`, with `sel` marked and `preview` as the preview tab. `focus` is true for the strip
 *  of the focused pane: only that strip scrolls its open tab into view. */
function drawStrip({ S, tabs, sel, preview, focus }) {
  const list = shownTabs(tabs);
  // the button that has the focus, so the redraw can give it back
  const a = S.contains(document.activeElement) ? document.activeElement : null;
  const focused = tabControlOf(a);
  // the open tabs that the pick hides: one "+N other" button brings them back (all projects)
  const hidden = tabs.filter((k) => !!ctx.find(k) && !list.includes(k));
  S.hidden = !list.length && !hidden.length;
  S.innerHTML = list.map((key, i) => {
    const p = ctx.find(key), on = key === sel, prev = key === preview, pin = isCkKey(key);
    const hint = focus ? tabHint(i, list.length) : '';
    return '<div class="stab' + (on ? ' on' : '') + (prev ? ' prev' : '') + (pin ? ' pin' : '') + '" role="presentation" draggable="' + !pin + '" data-drag-tab="' + ctx.escA(key) + '">' +
      '<button class="stabgo" data-go-tab="' + ctx.escA(key) + '"' + (on ? ' aria-current="true"' : '') + ' title="' +
        ctx.escA((p.title || p.file) + ' · ' + tabStatus(p)[1] + (hint ? ' · ' + hint : '') + '\n' + p.file +
          (prev ? '\nPreview: the next plan you open from the list takes this tab. Click the tab to keep it.' : '')) + '">' +
      tabLabelHtml(p) + '</button>' + (pin ? '' :
      '<button class="stabx" data-close-tab="' + ctx.escA(key) + '" aria-label="Close tab" title="Close tab' + (IS_MAC ? ' (⌃W)' : '') + '">×</button>') + '</div>';
  }).join('') + (hidden.length ? '<button class="stabmore" data-scope-all title="' + ctx.escA('Open tabs of other projects (click: all projects):\n' +
    hidden.map((k) => ctx.find(k).project + ' · ' + tabTitle(ctx.find(k))).join('\n')) + '">+' + hidden.length + ' other</button>' : '');
  S.querySelector('[data-scope-all]')?.addEventListener('click', () => ctx.setProjScope(''));
  S.querySelectorAll('[data-go-tab]').forEach((el) => el.addEventListener('click', () => { keepTab(el.dataset.goTab); openSession(el.dataset.goTab); }));
  S.querySelectorAll('[data-close-tab]').forEach((el) => el.addEventListener('click', () => closeSession(el.dataset.closeTab)));
  // a newly opened tab comes into view (a redraw for a ctx.state tick keeps the strip where you scrolled it),
  // and the strip keeps the keyboard focus the redraw took away
  const cur = S.querySelector('.stab.on .stabgo');
  // the pinned tabs stick side by side at the left edge (each one right of the one before it), and a tab scrolled into
  // view stops right of them, not under them
  let pinW = 0;
  for (const el of S.querySelectorAll('.stab.pin')) { el.style.left = pinW + 'px'; pinW += el.offsetWidth; }
  S.style.scrollPaddingLeft = pinW ? pinW + 'px' : '';
  if (focus) {
    if (cur && sel !== stabsShownSel) cur.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    stabsShownSel = cur ? sel : null;
  }
  if (a) (findTabControl(focused, S) || cur)?.focus();
}
/** Opens the plan or worktree item of key, as a click on its sidebar row does. A folded project
 *  or a search that hides the plan opens, so the side list shows the open plan, as an alert does. */
export function openSession(key) {
  if (key === ctx.selected) return;
  ctx.selected = key; ctx.revealInSide(key); ctx.renderList(); ctx.renderDetail(true); ctx.scrollToSelected();
  if (ctx.boardOn) ctx.renderBoard();
}
/** Closes the tab of key (default: the open plan). The plan stays in the sidebar; its run goes on. */
export function closeSession(key = ctx.selected) {
  const shown = shownTabs();
  if (key == null || !shown.includes(key) || isCkKey(key)) return;   // a pinned tab does not close
  const { next } = tabsClose(shown, key);
  ctx.sessionTabs = ctx.sessionTabs.filter((k) => k !== key);
  ctx.closedTabs = closedPush(ctx.closedTabs, key);
  saveTabs();
  if (key !== ctx.selected) return drawSessionTabs();
  // the last tab of a pane closed while another pane is open: the pane closes (shell/panes.js)
  if (next) openSession(next); else if (!ctx.panes?.closeEmpty()) ctx.goHome();
}
/** Closes many tabs from the tab menu of key (see tabsCloseMany): only the tabs of the project pick.
 *  When the open plan closes, key opens (Close all: the home page). */
function closeSessions(key, what) {
  const { tabs, closed } = tabsCloseMany(ctx.sessionTabs, shownTabs(), key, what, isCkKey);
  if (!closed.length) return;
  ctx.sessionTabs = tabs;
  for (const k of closed) ctx.closedTabs = closedPush(ctx.closedTabs, k);
  saveTabs();
  if (!closed.includes(ctx.selected)) return drawSessionTabs();
  // Close all keeps the pinned tabs: the first one opens, else the home page
  const pinned = shownTabs().find(isCkKey);
  if (what !== 'all') openSession(key); else if (pinned) openSession(pinned); else ctx.goHome();
}
// right-click on a tab: Close, Close others, Close to the right, Close all, as in VS Code.
// Only the tabs of the project pick close; the "+N other" tabs stay open.
/** Moves the open plan's tab d places (1 or -1) along the strip, without wrap-around. */
export function moveSession(d) {
  const shown = shownTabs(), i = shown.indexOf(ctx.selected), j = i + d;
  if (i < 0 || j < 0 || j >= shown.length || isCkKey(ctx.selected) || isCkKey(shown[j])) return;
  keepTab(ctx.selected);
  ctx.sessionTabs = tabsMove(ctx.sessionTabs, ctx.selected, shown[j], d > 0); saveTabs(); drawSessionTabs();
}
// drag a tab onto another tab to move it there: the left half of a tab puts it before, the right half after
let dragTab = null;
const dropSide = (el, e) => { const r = el.getBoundingClientRect(); return e.clientX > r.left + r.width / 2; };
/** Opens the last closed tab that still exists and is not open. */
export function reopenSession() {
  while (ctx.closedTabs.length) {
    const key = ctx.closedTabs.pop();
    if (ctx.find(key) && !ctx.sessionTabs.includes(key)) return openSession(key);
  }
}
/** Opens tab n (1-based; 9 is the last tab). */
export function switchSession(n) {
  const key = tabAt(shownTabs(), n);
  if (key != null) openSession(key);
}
/** Opens the tab d places (1 or -1) from the open one, with wrap-around. */
export function nextSession(d) {
  const key = tabStep(shownTabs(), ctx.selected, d);
  if (key != null) openSession(key);
}

/** Binds the wheel, the tab menu and the drag of a tab strip `S` (one per pane, shell/panes.js). A press in a pane gives
 *  it the focus first, so the handlers act on the tabs of that pane. */
export function bindTabStrip(S) {
  // the tab strip has no scrollbar (it covered the tabs): an up/down mouse wheel scrolls it sideways
  S.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || S.scrollWidth <= S.clientWidth) return;
    e.preventDefault(); S.scrollLeft += e.deltaY;
  }, { passive: false });
  S.addEventListener('contextmenu', (e) => {
    const t = e.target.closest && e.target.closest('[data-drag-tab]');
    if (!t) return;
    e.preventDefault();
    const key = t.dataset.dragTab, shown = shownTabs(), i = shown.indexOf(key), M = ctx.byId('tabmenu');
    const item = (what, label, off) => '<button role="menuitem" data-tabmenu="' + what + '"' + (off ? ' disabled' : '') + '>' + label + '</button>';
    // a project chat tab also offers Archive chat (it closes the tab and moves the chat to Archived)
    const tp = ctx.find(key), chat = tp && tp.kind === 'chat' && !tp.archived;
    // split panes: Split right moves the tab into a new pane on the right; with two panes it moves to the other pane
    // a pinned tab (the checklist) has no Close and no move; Close others and Close all leave the pinned tabs open
    const pin = isCkKey(key), mv = !pin && ctx.panes?.menuMove?.(key), loose = shown.filter((k) => !isCkKey(k) && k !== key);
    M.innerHTML = (mv ? item('move', mv) + '<hr>' : '') + (pin ? '' : item('one', 'Close' + (IS_MAC ? ' <kbd>⌃W</kbd>' : ''))) +
      item('others', 'Close others', !loose.length) +
      item('right', 'Close to the right', !shown.slice(i + 1).some((k) => !isCkKey(k))) + '<hr>' + item('all', 'Close all', !loose.length && pin) +
      (chat ? '<hr>' + item('archive', '<span class="tmarc">' + ARCHIVE_ICON + 'Archive chat</span>') : '');
    M.dataset.key = key;
    M.style.left = Math.min(e.clientX, innerWidth - 220) + 'px';
    M.style.top = e.clientY + 'px';
    if (!M.matches(':popover-open')) M.showPopover();
    M.querySelector('button:not([disabled])')?.focus();
  });
  S.addEventListener('dragstart', (e) => {
    const t = e.target.closest && e.target.closest('[data-drag-tab]');
    if (!t || isCkKey(t.dataset.dragTab)) return;
    dragTab = t.dataset.dragTab;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', dragTab);
    t.classList.add('dragging');
  });
  S.addEventListener('dragover', (e) => {
    const t = dragTab && e.target.closest('[data-drag-tab]');
    S.querySelectorAll('.dropl, .dropr').forEach((el) => el.classList.remove('dropl', 'dropr'));
    if (!t || t.dataset.dragTab === dragTab || isCkKey(t.dataset.dragTab)) return;   // nothing goes before a pinned tab
    e.preventDefault();
    t.classList.add(dropSide(t, e) ? 'dropr' : 'dropl');
  });
  S.addEventListener('drop', (e) => {
    const t = dragTab && e.target.closest('[data-drag-tab]');
    if (!t || isCkKey(t.dataset.dragTab)) return;
    e.preventDefault();
    keepTab(dragTab);
    ctx.sessionTabs = tabsMove(ctx.sessionTabs, dragTab, t.dataset.dragTab, dropSide(t, e)); saveTabs(); drawSessionTabs();
  });
  S.addEventListener('dragend', () => {
    dragTab = null;
    S.querySelectorAll('.dragging, .dropl, .dropr').forEach((el) => el.classList.remove('dragging', 'dropl', 'dropr'));
  });
}

export function initSessionTabs(value) {
  ctx = value;
bindTabStrip(ctx.byId('stabs'));
ctx.sessionTabs = [];
try { ctx.sessionTabs = tabsLoad(localStorage.getItem('dash-tabs')); } catch {}
// the preview tab: the next plan opened from the list takes its place; a click on it or a chat message keeps it
ctx.previewTab = null;
try { ctx.previewTab = localStorage.getItem('dash-tab-preview'); } catch {}
if (!ctx.sessionTabs.includes(ctx.previewTab) || isCkKey(ctx.previewTab)) ctx.previewTab = null;   // a pinned tab is never the preview
ctx.tabPreviewNext = false;   // set just before ctx.renderDetail by an open that only looks (a sidebar row, a board card)
ctx.closedTabs = [];   // in memory only: Ctrl+Shift+T after a reload has nothing to reopen
// the tabs in the order of last use, for Ctrl+Tab; kept across reloads
ctx.tabMru = [];
try { ctx.tabMru = tabsLoad(localStorage.getItem('dash-tab-mru')).filter((k) => ctx.sessionTabs.includes(k)); } catch {}
try {
  const views = viewsLoad(localStorage.getItem('dash-tab-views'), ctx.sessionTabs);
  for (const [k, v] of Object.entries(views)) {
    if (ctx.prTab[k] == null) ctx.prTab[k] = v.tab;
    if (v.file && ctx.prFile[k] == null) ctx.prFile[k] = v.file;
  }
} catch {}
// a manual popover: on macOS the right-click opens the menu on mouse down, and an auto popover took the mouse up
// as a click outside and closed at once. This menu closes on a press outside it, Esc or a blur (not on a scroll:
// the press on a tab can scroll the strip).
const tabMenuHide = () => { const M = ctx.byId('tabmenu'); if (M.matches(':popover-open')) M.hidePopover(); };
document.addEventListener('pointerdown', (e) => { if (!ctx.byId('tabmenu').contains(e.target)) tabMenuHide(); }, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ctx.byId('tabmenu').matches(':popover-open')) { e.preventDefault(); e.stopPropagation(); tabMenuHide(); } }, true);
window.addEventListener('blur', tabMenuHide);
ctx.byId('tabmenu').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tabmenu]'), M = ctx.byId('tabmenu');
  if (!b || b.disabled) return;
  M.hidePopover();
  if (b.dataset.tabmenu === 'move') ctx.panes?.moveOut?.(M.dataset.key);
  else if (b.dataset.tabmenu === 'archive') setChatArchived(ctx.find(M.dataset.key), true, { post: ctx.post, closeSession, refresh: ctx.refresh });
  else if (b.dataset.tabmenu === 'one') closeSession(M.dataset.key); else closeSessions(M.dataset.key, b.dataset.tabmenu);
});
}
