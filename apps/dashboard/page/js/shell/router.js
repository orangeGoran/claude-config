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
