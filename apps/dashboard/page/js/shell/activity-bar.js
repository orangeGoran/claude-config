import { routerState, showDashboard, showGroups, showInsights } from './router.js';
import { alignHeaderSwitch } from './top-menu.js';

// --- the icon bar (#actbar) at the left edge: Plans (a panel icon) shows or hides the plan list (⌘B), Chats, Ship (an anchor), Stats, Groups, Settings.
// The hidden state is the body class `sidehide`; the page saves it in `dash-side-hide` only from a wide window.

/** The views that hide the plan list by themselves: Stats, Groups, the Board and Files changed. */
const BLOCKING = ['insights', 'groups', 'board', 'review'];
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
 * hidden: the list is hidden now; blocked: the view that hides the list ('insights', 'groups', 'board', 'review') or ''.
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

/**
 * Gives what one click on the icon of the side view `view` ('plans' or 'chats') does (D6): 'hide' when that view shows
 * now (cur), the side bar is not hidden and no view hides it (blocked: 'insights', 'groups', 'board', 'review' or ''); else 'show'.
 */
export function sideClick(view, cur, hidden, blocked) {
  return !hidden && !blocked && view === cur ? 'hide' : 'show';
}

/** Gives true on macOS (the keys use ⌘ there, Ctrl elsewhere). */
const onMac = () => typeof navigator !== 'undefined' && /Mac/.test(navigator.platform || '');
/** Gives the key of icon bar view n (1 Plans, 2 Chats, 3 Ship, 4 Stats): ⌥⌘n on macOS (mac), Alt+Shift+n elsewhere. */
export const viewKey = (n, mac = onMac()) => (mac ? '⌥⌘' : 'Alt+Shift+') + n;
/** Gives the key that shows the open plan or chat in the side bar: ⇧⌘E on macOS (mac), Ctrl+Shift+E elsewhere. */
export const revealKey = (mac = onMac()) => (mac ? '⇧⌘E' : 'Ctrl+Shift+E');
/**
 * Gives the hover texts of the icon bar buttons with their keys, by element id (actPlans, pageDash, pageIns; pageGroups has no key). The 💬 text
 * has counts, so drawChatsBtn() in features/chat/chats-side.js writes it with viewKey(2) and revealKey().
 */
export function actTitles(mac = onMac()) {
  return {
    actPlans: 'Plans (' + viewKey(1, mac) + ') · ' + (mac ? '⌘B' : 'Ctrl+B') + ': show or hide the side bar · ' + revealKey(mac) + ': show the open plan or chat',
    pageDash: 'Ship: the plans (' + viewKey(3, mac) + ')',
    pageIns: 'Stats: the run log (' + viewKey(4, mac) + ')',
    pageGroups: 'Groups: the epics, the merge list and the slots of all groups',
  };
}

/** The saved key of the side view: 'plans' or 'chats' (missing: 'plans'). */
const VIEW_KEY = 'dash-side-view';

/** The state of the side bar in this page: hidden, and the view it shows ('plans' or 'chats'). */
export const sideState = { hidden: false, view: 'plans' };

let ctx;
const narrow = () => !!(globalThis.matchMedia && globalThis.matchMedia('(max-width:600px)').matches);
/** Gives the view that hides the plan list now, or ''. */
function blockedNow() {
  if (routerState.pageNow === 'insights') return 'insights';
  if (routerState.pageNow === 'groups') return 'groups';
  if (ctx.boardOn) return 'board';
  if (document.body.classList.contains('review')) return 'review';
  return '';
}
/** Sets the aria-pressed value of 🗂 and 💬: only the icon of the side view that shows is pressed. */
function paintPressed() {
  const on = sidePressed(sideState.hidden, blockedNow());
  const plans = ctx.byId('actPlans'), chats = ctx.byId('chatsBtn');
  if (plans) plans.setAttribute('aria-pressed', String(on && sideState.view === 'plans'));
  if (chats) chats.setAttribute('aria-pressed', String(on && sideState.view === 'chats'));
}
/** Shows or hides the side bar from sideState, shows its view, paints 🗂 and 💬 and lines up the open-plan tabs at once. */
function applySide() {
  document.body.classList.toggle('sidehide', sideState.hidden);
  document.body.classList.toggle('sidechats', sideState.view === 'chats');
  paintPressed();
  alignHeaderSwitch();
  if (sideState.view === 'chats' && ctx.renderChatSide) ctx.renderChatSide();
}
/**
 * Leaves the views that hide the plan list: Stats or Groups opens the Dashboard (which can bring back the Board or Files
 * changed from its query, so the loop checks again), the Board closes, Files changed goes back to the plan. At most 3 passes.
 */
function leaveBlocking() {
  for (let pass = 0; pass < 3; pass++) {
    const view = blockedNow();
    if (!view) return;
    if (view === 'insights' || view === 'groups') showDashboard();
    else if (view === 'board') ctx.leaveBoard();
    else ctx.view.$('rback')?.click();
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

/**
 * Shows the plan list for this page and saves nothing; it leaves a view that hides the list first. The tour calls it.
 * The Chats view hides the plan list and the launch bar that the tour points at, so it shows the Plans view.
 */
export function showSideBar() {
  leaveBlocking();
  sideState.hidden = false;
  sideState.view = 'plans';
  applySide();
}

/**
 * Hides the side bar at 600 px or less, where it covers the plan view, and saves nothing. renderDetail() calls it for
 * each item that the owner opens (a run strip row, the palette, a new chat, an alert), so the item is on screen.
 */
export function hideSideNarrow() {
  if (sideState.hidden || !narrow()) return;
  sideState.hidden = true;
  applySide();
}

/**
 * Shows the side view `view` ('plans' or 'chats') for a click on its icon (D6): a click on the icon of the view that
 * shows hides the side bar (as ⌘B does); else it saves the view, leaves a view that hides the side bar and shows it.
 */
export function showSideView(view) {
  if (sideClick(view, sideState.view, sideState.hidden, blockedNow()) === 'hide') return toggleSideBar();
  revealSide(view);
}

/**
 * Shows the side view `view` ('plans' or 'chats') and never hides it (⌥⌘1, ⌥⌘2, ⇧⌘E): it saves the view, leaves a view
 * that hides the side bar (Stats, Groups, the Board, Files changed) and shows the side bar.
 */
export function revealSide(view) {
  sideState.view = view;
  try { localStorage.setItem(VIEW_KEY, view); } catch {}
  leaveBlocking();
  sideState.hidden = false;
  applySide();
  if (!narrow()) { try { localStorage.removeItem(SIDE_KEY); } catch {} }
}

/**
 * Shows the Chats side view and never hides it (D7, Shipyard's View → Chats): only when a click on 💬 would show it
 * (the side bar is hidden, shows the plan list, or Stats, Groups, the Board or Files changed hides it). ⌘B hides it.
 */
export function showChats() {
  if (sideClick('chats', sideState.view, sideState.hidden, blockedNow()) === 'show') showSideView('chats');
}

/** Wires the icon bar. operations: byId, openSettings, leaveBoard, renderChatSide and the getter boardOn. */
export function initActivityBar(operations) {
  ctx = operations;
  const { byId } = ctx;
  let saved = null;
  try { saved = localStorage.getItem(SIDE_KEY); } catch {}
  try { sideState.view = localStorage.getItem(VIEW_KEY) === 'chats' ? 'chats' : 'plans'; } catch { sideState.view = 'plans'; }
  sideState.hidden = sideStartHidden(saved, narrow());
  for (const [id, text] of Object.entries(actTitles())) { const b = byId(id); if (b) b.title = text; }
  applySide();
  // Stats, Groups, the Board and Files changed set a body class: 🗂 and 💬 follow them
  new MutationObserver(paintPressed).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  byId('actPlans').addEventListener('click', () => showSideView('plans'));
  byId('chatsBtn').addEventListener('click', () => showSideView('chats'));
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
  byId('pageGroups').addEventListener('click', (e) => {
    if (!plainClick(e)) return;
    e.preventDefault();
    if (routerState.pageNow !== 'groups') showGroups();
  });
  // a phone: a plan row opens the plan and the list hides again (a tick of the queue box keeps it); nothing is saved
  byId('side').addEventListener('click', (e) => {
    if (!e.target.closest('.item[data-key]') || e.target.dataset.check) return;
    hideSideNarrow();
  });
  // the same for a chat row of the Chats view
  byId('chatlist')?.addEventListener('click', (e) => {
    if (e.target.closest('[data-chat-row]')) hideSideNarrow();
  });
}
