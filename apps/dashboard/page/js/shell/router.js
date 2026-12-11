import { pageFromUrl } from '../insights-math.js';
import { scopeFromUrl, scopeToUrl } from './scope.js';

// --- page switch: the Dashboard (/dashboard) or Insights (/insights). The path names the page; `/` opens the page
// used last (dash-page). Insights hides the plan list, the plan and the chat; it keeps the Dashboard query in
// routerState.dashSearch and clears `ctx.selected`, so a state refresh cannot pull the page back. A new way to show something in
// #detail (a plan, the Board, a checklist) calls setPage('dashboard') first, as renderDetail, openBoard, startTour and
// showChecklist do: Insights hides that area.
export const routerState = { pageNow: 'dashboard', dashSearch: '' };
let ctx;
/** Sets the page operations used by the router. */
export function initRouter(operations) { ctx = operations; }
/** Shows the page of routerState.pageNow, marks its menu item, saves it as the page used last, and loads the Insights data. */
export function applyPage() {
  const ins = routerState.pageNow === 'insights';
  document.body.classList.toggle('insightsview', ins);
  ctx.byId('insights').hidden = !ins;
  for (const [id, on] of [['pageDash', !ins], ['pageIns', ins]])
    on ? ctx.byId(id).setAttribute('aria-current', 'page') : ctx.byId(id).removeAttribute('aria-current');
  ctx.byId('home').title = ins ? 'Stats. Click to go to Ship (the plans)' : 'Ship. Click to go to Stats (the run log)';
  try { localStorage.setItem('dash-page', routerState.pageNow); } catch {}
  if (ins) ctx.loadInsights();
}
/** Sets the page and shows it. It writes no history. */
export function setPage(name) { routerState.pageNow = name; applyPage(); }
/** Leaves the Dashboard for Insights: keeps the Dashboard query, closes the open plan, its run log and the Board, and adds a history entry. */
export function showInsights() {
  routerState.dashSearch = location.search;
  if (ctx.logKey) ctx.closeLog();   // the run log of a plan goes with the plan; the Scout and the other drawers stay
  ctx.selected = null; ctx.boardOn = false; ctx.applyView();
  setPage('insights');
  ctx.renderEmptyDetail();   // after setPage: its syncUrl() returns at once; it clears the plan tabs and the chat stream
  history.pushState(null, '', '/insights');
}
/** Goes back to the Dashboard with the plan, tab or Board that was open when Insights opened. */
export function showDashboard() {
  history.pushState(null, '', '/dashboard' + routerState.dashSearch);
  setPage('dashboard');
  ctx.readUrl(true); if (ctx.selected) ctx.revealInSide(ctx.selected);   // true: a Dashboard query with no proj keeps the pick
  ctx.drawScopeBtn();
  ctx.applyView(); ctx.renderList(); ctx.renderDetail(true); ctx.renderBoard(); ctx.scrollToSelected();
}

// The address bar follows the open plan, tab and file, so a reload reopens them and Back
// goes to the previous plan or tab. A new plan or tab is a history entry; a file is not.
// The pick (proj) is a history entry only when the owner picked it (ctx.scopePush); a pick that follows a plan or a state
// change replaces the entry. A start link (ctx.urlReplaceNext) replaces the entry for any change.
export function syncUrl() {
  if (routerState.pageNow === 'insights') return;   // Insights has its own address; the Dashboard query waits in routerState.dashSearch
  const pickPush = ctx.scopePush, replaceAll = ctx.urlReplaceNext;
  ctx.scopePush = ctx.urlReplaceNext = false;
  const q = new URLSearchParams(location.search);
  const want = { sel: ctx.selected, tab: ctx.selected && ctx.prTab[ctx.selected] !== 'plan' ? ctx.prTab[ctx.selected] : null,
    file: ctx.selected && ctx.prTab[ctx.selected] === 'files' ? ctx.prFile[ctx.selected] : null, view: ctx.boardOn ? 'board' : null,
    proj: scopeToUrl(ctx.projScope) };
  if (ctx.selected && ctx.sessionTabs.includes(ctx.selected)) ctx.saveTabViews();   // the tab remembers its Plan or Files view and its file
  const same = (k) => (q.get(k) || null) === (want[k] || null);
  const here = location.pathname === '/dashboard';
  if (here && same('sel') && same('tab') && same('file') && same('view') && same('proj')) return;
  const push = !here || !same('sel') || !same('tab') || !same('view') || (pickPush && !same('proj'));
  for (const [k, v] of Object.entries(want)) v ? q.set(k, v) : q.delete(k);
  const url = '/dashboard' + (q.toString() ? '?' + q : '');
  push && !replaceAll ? history.pushState(null, '', url) : history.replaceState(null, '', url);
}
// `atStart` is true at page start: a URL with no proj then keeps the stored pick
export function readUrl(atStart) {
  let stored = null;
  try { stored = localStorage.getItem('dash-page'); } catch {}
  routerState.pageNow = pageFromUrl(location.pathname, location.search, stored);
  if (routerState.pageNow === 'insights') {
    // the path wins over a query: the plan of /insights?sel=… waits in routerState.dashSearch for the Dashboard item
    ctx.selected = null; ctx.boardOn = false;
    if (ctx.logKey) ctx.closeLog();   // the run log of a plan goes with the plan; the Scout and the other drawers stay
    if (location.search) routerState.dashSearch = location.search;
    if (location.pathname !== '/insights') history.replaceState(null, '', '/insights');
    ctx.lastPrDraw = null;
    return;
  }
  if (location.pathname !== '/dashboard') history.replaceState(null, '', '/dashboard' + location.search);
  routerState.dashSearch = location.search;
  const q = new URLSearchParams(location.search);
  ctx.projScope = scopeFromUrl(q.get('proj'), ctx.projScope, atStart);
  ctx.selected = q.get('sel') || null;
  ctx.boardOn = q.get('view') === 'board';
  if (ctx.selected) {
    ctx.prTab[ctx.selected] = q.get('tab') || 'plan';
    if (q.get('file')) ctx.prFile[ctx.selected] = q.get('file');
  }
  ctx.lastPrDraw = null;
}
if (typeof window !== 'undefined') window.addEventListener('popstate', () => {
  readUrl(false); if (ctx.selected) ctx.revealInSide(ctx.selected);
  ctx.saveScope(); ctx.drawScopeBtn(); ctx.applyView(); applyPage(); ctx.renderList(); ctx.renderDetail(true); ctx.renderBoard(); ctx.drawSessionTabs(); ctx.scrollToSelected();
});
/**
 * Opens a link of this origin in the page that is open, with no reload: the open chats, tabs and drafts stay.
 * Shipyard calls it (window.dashboard.openUrl) for a notification click. It adds a history entry, draws the page of
 * the link as Back does (a link with no proj keeps the pick), then runs the one-time actions of its query (ctx.linkActions).
 * Gives true when it opened the link; false for a link of another origin or a bad link (the caller then loads it).
 */
export function openUrl(href) {
  let u;
  try { u = new URL(String(href), location.href); } catch { return false; }
  if (u.origin !== location.origin) return false;
  history.pushState(null, '', u.pathname + u.search + u.hash);
  readUrl(true); if (ctx.selected) ctx.revealInSide(ctx.selected);
  ctx.saveScope(); ctx.drawScopeBtn(); ctx.applyView(); applyPage(); ctx.renderList(); ctx.renderDetail(true); ctx.renderBoard(); ctx.drawSessionTabs(); ctx.scrollToSelected();
  ctx.linkActions(u.search);
  return true;
}
