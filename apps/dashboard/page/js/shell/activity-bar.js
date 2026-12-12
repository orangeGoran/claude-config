import { routerState, showDashboard, showInsights } from './router.js';
import { alignHeaderSwitch } from './top-menu.js';

// --- the icon bar (#actbar) at the left edge: Plans (a panel icon) shows or hides the plan list (⌘B), Chats, Ship (an anchor), Stats, Settings.
// The hidden state is the body class `sidehide`; the page saves it in `dash-side-hide` only from a wide window.

/** The views that hide the plan list by themselves: Stats, the Board and Files changed. */
const BLOCKING = ['insights', 'board', 'review'];
/** The saved key of the hidden plan list: '1' or absent. */
const SIDE_KEY = 'dash-side-hide';

/**
 * Gives true when the plan list starts hidden.
 * saved: the stored value of dash-side-hide ('1' or null); narrow: true at 600 px or less, where the list always starts hidden.
 */
export function sideStartHidden(saved, narrow) {
  return narrow ? true : saved === '1';
}

/**
 * Gives the next state of the plan list for one 🗂 click or ⌘B press.
 * hidden: the list is hidden now; blocked: the view that hides the list ('insights', 'board', 'review') or ''.
 * In a view that hides the list, the action leaves that view and shows the list (leave names the view); else it flips the hidden state.
 */
export function sideStep(hidden, blocked) {
  if (BLOCKING.includes(blocked)) return { hidden: false, leave: blocked };
  return { hidden: !hidden, leave: '' };
}

/** Gives true when 🗂 shows "pressed": the list is not hidden and no view hides it. */
export function sidePressed(hidden, blocked) {
  return !hidden && !blocked;
}

/** The hidden state of the plan list in this page. */
export const sideState = { hidden: false };

let ctx;
const narrow = () => matchMedia('(max-width:600px)').matches;
/** Gives the view that hides the plan list now, or ''. */
function blockedNow() {
  if (routerState.pageNow === 'insights') return 'insights';
  if (ctx.boardOn) return 'board';
  if (document.body.classList.contains('review')) return 'review';
  return '';
}
/** Sets the aria-pressed value of 🗂. */
function paintPressed() {
  const btn = ctx.byId('actPlans');
  if (btn) btn.setAttribute('aria-pressed', String(sidePressed(sideState.hidden, blockedNow())));
}
/** Shows or hides the plan list from sideState, paints 🗂 and lines up the header switch at once. */
function applySide() {
  document.body.classList.toggle('sidehide', sideState.hidden);
  paintPressed();
  alignHeaderSwitch();
}
/**
 * Leaves the views that hide the plan list: Stats opens the Dashboard (which can bring back the Board or Files changed
 * from its query, so the loop checks again), the Board closes, Files changed goes back to the plan. At most 3 passes.
 */
function leaveBlocking() {
  for (let pass = 0; pass < 3; pass++) {
    const view = blockedNow();
    if (!view) return;
    if (view === 'insights') showDashboard();
    else if (view === 'board') ctx.leaveBoard();
    else ctx.byId('rback')?.click();
  }
}

/** Shows or hides the plan list (🗂, ⌘B, the Shipyard hook). In a view that hides the list, it leaves the view and shows the list. */
export function toggleSideBar() {
  const step = sideStep(sideState.hidden, blockedNow());
  if (step.leave) leaveBlocking();
  sideState.hidden = step.hidden;
  applySide();
  if (!narrow()) {
    try { sideState.hidden ? localStorage.setItem(SIDE_KEY, '1') : localStorage.removeItem(SIDE_KEY); } catch {}
  }
}

/** Shows the plan list for this page and saves nothing; it leaves a view that hides the list first. The tour calls it. */
export function showSideBar() {
  leaveBlocking();
  sideState.hidden = false;
  applySide();
}

/** Wires the icon bar. operations: byId, openSettings, leaveBoard and the getter boardOn. */
export function initActivityBar(operations) {
  ctx = operations;
  const { byId } = ctx;
  let saved = null;
  try { saved = localStorage.getItem(SIDE_KEY); } catch {}
  sideState.hidden = sideStartHidden(saved, narrow());
  applySide();
  // Stats, the Board and Files changed set a body class: 🗂 follows them
  new MutationObserver(paintPressed).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  byId('actPlans').addEventListener('click', () => toggleSideBar());
  byId('actSettings').addEventListener('click', () => ctx.openSettings());
  // ⌘, Ctrl or Shift opens the link in a new tab or window, as the browser does
  const plainClick = (e) => !(e.metaKey || e.ctrlKey || e.shiftKey || e.button);
  byId('pageDash').addEventListener('click', (e) => {
    if (!plainClick(e)) return;
    e.preventDefault();
    if (routerState.pageNow !== 'dashboard') showDashboard();
  });
  byId('pageIns').addEventListener('click', (e) => {
    if (!plainClick(e)) return;
    e.preventDefault();
    if (routerState.pageNow !== 'insights') showInsights();
  });
  // a phone: a plan row opens the plan and the list hides again (a tick of the queue box keeps it); nothing is saved
  byId('side').addEventListener('click', (e) => {
    if (!narrow()) return;
    if (!e.target.closest('.item[data-key]') || e.target.dataset.check) return;
    sideState.hidden = true;
    applySide();
  });
}
