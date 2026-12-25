import { scopeFromUrl, scopeToUrl } from './scope.js';

// --- page switch: the Dashboard (/dashboard), Insights (/insights) or Groups (/groups). The path names the page; `/` opens
// the page used last (dash-page). Insights and Groups hide the plan list, the plan and the chat; they keep the Dashboard query in
// routerState.dashSearch and clear `ctx.selected`, so a state refresh cannot pull the page back. A new way to show something in
// #detail (a plan, the Board, a checklist) calls setPage('dashboard') first, as renderDetail, openBoard, startTour and
// showChecklist do: Insights and Groups hide that area.
export const routerState = { pageNow: 'dashboard', dashSearch: '' };
/** The address of each page that is not the Dashboard. */
const PAGE_PATHS = { insights: '/insights', groups: '/groups' };
let ctx;
/** Sets the page operations used by the router. */
export function initRouter(operations) { ctx = operations; }
/** Shows the page of routerState.pageNow, marks its menu item, saves it as the page used last, and loads the data of Insights or Groups. */
export function applyPage() {
  const ins = routerState.pageNow === 'insights', groups = routerState.pageNow === 'groups';
  document.body.classList.toggle('insightsview', ins);
  document.body.classList.toggle('groupsview', groups);
  ctx.byId('insights').hidden = !ins;
  ctx.byId('groups').hidden = !groups;
  for (const [id, on] of [['pageDash', !ins && !groups], ['pageIns', ins], ['pageGroups', groups]])
    on ? ctx.byId(id).setAttribute('aria-current', 'page') : ctx.byId(id).removeAttribute('aria-current');
  try { localStorage.setItem('dash-page', routerState.pageNow); } catch {}
  if (ins) ctx.loadInsights();
  if (groups) ctx.loadGroups();
}
/** Sets the page and shows it. It writes no history. */
export function setPage(name) { routerState.pageNow = name; applyPage(); }
/**
 * Opens the page `name` of PAGE_PATHS: keeps the Dashboard query, closes the open plan, its run log and the Board, and
 * adds a history entry. From another page of PAGE_PATHS, the kept Dashboard query stays as it is.
 */
function leaveDashboard(name) {
  if (routerState.pageNow === 'dashboard') routerState.dashSearch = location.search;
  if (ctx.logKey) ctx.closeLog();   // the run log of a plan goes with the plan; the Scout and the other drawers stay
  ctx.selected = null; ctx.boardOn = false; ctx.applyView();
  setPage(name);
  ctx.renderEmptyDetail();   // after setPage: its syncUrl() returns at once; it clears the plan tabs and the chat stream
  history.pushState(null, '', PAGE_PATHS[name]);
}
/** Opens Insights and keeps the plan, tab or Board of the Dashboard for the way back. */
export function showInsights() { leaveDashboard('insights'); }
/** Opens Groups and keeps the plan, tab or Board of the Dashboard for the way back. */
export function showGroups() { leaveDashboard('groups'); }
/** Goes back to the Dashboard with the plan, tab or Board that was open when Insights or Groups opened. */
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
  if (routerState.pageNow !== 'dashboard') return;   // Insights and Groups have their own address; the Dashboard query waits in routerState.dashSearch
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
  routerState.pageNow = ctx.pageFromUrl(location.pathname, location.search, stored);
  if (routerState.pageNow === 'groups' && !ctx.hasGroups) routerState.pageNow = 'dashboard';   // the epics feature is missing
  const own = PAGE_PATHS[routerState.pageNow];
  if (own) {
    // the path wins over a query: the plan of /insights?sel=… waits in routerState.dashSearch for the Dashboard item
    ctx.selected = null; ctx.boardOn = false;
    if (ctx.logKey) ctx.closeLog();   // the run log of a plan goes with the plan; the Scout and the other drawers stay
    if (location.search) routerState.dashSearch = location.search;
    if (location.pathname !== own) history.replaceState(null, '', own);
    ctx.lastPrDraw = null;
    return;
  }
  if (location.pathname !== '/dashboard') history.replaceState(null, '', '/dashboard' + location.search);
  routerState.dashSearch = location.search;
  const q = new URLSearchParams(location.search);
  ctx.projScope = scopeFromUrl(q.get('proj'), ctx.projScope, atStart);
  // at the start, a URL with no plan keeps the open tab of the saved focused pane (shell/panes.js set it); later, no plan
  ctx.selected = q.get('sel') || (atStart ? ctx.selected || null : null);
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
 * the link as Back does (a link with no proj keeps the pick), then runs the one-time actions of its query (linkActions).
 * Gives true when it opened the link; false for a link of another origin or a bad link (the caller then loads it).
 */
export function openUrl(href) {
  let u;
  try { u = new URL(String(href), location.href); } catch { return false; }
  if (u.origin !== location.origin) return false;
  history.pushState(null, '', u.pathname + u.search + u.hash);
  readUrl(true); if (ctx.selected) ctx.revealInSide(ctx.selected);
  ctx.saveScope(); ctx.drawScopeBtn(); ctx.applyView(); applyPage(); ctx.renderList(); ctx.renderDetail(true); ctx.renderBoard(); ctx.drawSessionTabs(); ctx.scrollToSelected();
  linkActions(u.search);
  return true;
}

/**
 * Runs the one-time actions of a link query `search` (a notification click, a shared link): ?settings, ?scout,
 * ?fleet, ?checklist (with q), ?tour and ?guide. The start of the page runs it for its own URL; openUrl() for a
 * link that opens in the page that is open. The drawers wait for the first paint, so they know the plans.
 */
export function linkActions(search) {
  const q = new URLSearchParams(search);
  if (q.get('settings')) ctx.openSettings();
  // a click on a scout notification; after the first paint, so the drawer knows the plans
  if (q.get('scout')) {
    const scoutWhenPainted = () => (ctx.firstPaint ? ctx.openScout() : setTimeout(scoutWhenPainted, 200));
    scoutWhenPainted();
  }
  // a click on a fleet notification (?fleet=1&n=<notice key>): the fleet drawer, after the first paint
  if (q.get('fleet')) {
    const fleetWhenPainted = () => (ctx.firstPaint ? ctx.openFleet() : setTimeout(fleetWhenPainted, 200));
    fleetWhenPainted();
  }
  // a click on a "submodule behind" or "needs triage" notification: the checklist of that group (the first group when it is gone).
  // The link is about that group, so it always picks it, also from "All projects"; the start adds no history entry
  const ckq = q.get('checklist');
  if (ckq) {
    const checkWhenPainted = () => {
      if (!ctx.firstPaint) return setTimeout(checkWhenPainted, 200);
      // the link acts once: a reload must not pick the group again over a pick made after it
      const u = new URLSearchParams(location.search);
      u.delete('checklist');
      history.replaceState(null, '', location.pathname + (u.toString() ? '?' + u : ''));
      ctx.urlReplaceNext = true;
      if (ctx.ckGroups(ctx.state).includes(ckq)) ctx.scopeSet('group:' + ckq);
      ctx.showChecklist(ckq);
    };
    checkWhenPainted();
  }
  if (q.get('tour')) {
    const tourWhenPainted = () => (ctx.firstPaint ? ctx.startTour() : setTimeout(tourWhenPainted, 200));
    tourWhenPainted();
  }
  if (q.get('guide')) ctx.openGuide(+q.get('guide') - 1 || 0);
}
