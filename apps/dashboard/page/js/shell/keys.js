import { tourState, endTour, tourGo } from '../../../features/settings/tour.js';
import { guideState } from '../../../features/settings/guide.js';
import { scopeRecentShown, scopeHas } from './scope.js';
import { scopeRecent, setProjScope } from './scope-menu.js';
import { newKeyOf, openNewSession } from '../../../features/chat/new-session.js';
import { focusChat } from '../../../features/chat/panel.js';
import { boardCol } from '../ship/board.js';
import { starting } from '../ship/plan-rows.js';
import { openSettings, settingsDirty } from '../../../features/settings/panel.js';
import { openUrl, routerState, showDashboard, showInsights } from './router.js';
import { toggleSideBar, showChats, revealSide, sideState } from './activity-bar.js';
import { askList, nextAsk, askState, keySheetHtml } from './key-sheet.js';

export let nativeMenu = false;
/** The context of initKeys(), for goNextAsk() and openKeySheet() (null before initKeys()). */
let keyCtx = null;

/**
 * Opens the next item that asks you (Control+Shift+A, Shipyard's View → Next Ask, the palette action "Next ask"), D1 and D2:
 * the list of askList() for the project pick, then the item after the one the last press opened. An empty list does nothing.
 */
export function goNextAsk() {
  const c = keyCtx;
  if (!c) return;
  const model = c.chatsModel(c.chatGroups(c.state), c.pcs, { scope: c.projScope, projects: c.state, q: '', answered: c.chatAnswered });
  // not visiblePlans(): the plan search box must not hide an ask
  const plans = c.plans.filter((p) => !p.archived && p.chatWaits > 0 && scopeHas(c.projScope, p.project, c.state));
  const item = nextAsk(askList(model, plans), askState.last);
  if (!item) return;
  askState.last = item.key;
  if (item.kind === 'plan') c.openSession(item.key);
  else c.openChatRow(item);
}

/** The views of ⌥⌘1 … ⌥⌘4 (Alt+Shift+1 … 4 on other systems), in the order of the icon bar. */
export const VIEW_KEYS = ['plans', 'chats', 'ship', 'stats'];

/**
 * Shows one view of the icon bar and never hides it: 'plans' or 'chats' in the side bar, 'ship' (the Dashboard page) or
 * 'stats' (the Insights page). ⌘B still hides the side bar.
 */
export function showView(view) {
  if (view === 'plans' || view === 'chats') return revealSide(view);
  if (view === 'ship' && routerState.pageNow !== 'dashboard') return showDashboard();
  if (view === 'stats' && routerState.pageNow !== 'insights') return showInsights();
}

/**
 * Shows the open plan or project chat in the side bar (⇧⌘E, Ctrl+Shift+E on other systems), as VS Code's
 * "Reveal in Explorer": a project chat shows its row in the Chats view; a plan or worktree shows its row in the plan list
 * (its folds open, a search that hides it is cleared) and scrolls it into view. With nothing open, it only shows the side bar.
 */
export function revealOpen() {
  const c = keyCtx;
  if (!c) return;
  const p = c.selected ? c.find(c.selected) : null;
  if (p && p.kind === 'chat') { revealSide('chats'); return c.revealChatRow(p.key); }
  if (!p) return revealSide(sideState.view);
  revealSide('plans');
  c.revealInSide(p.key);
  c.renderList();
  c.scrollToSelected();
}

/** Opens the ? sheet (#keysdlg) with every key of the page; Esc or its ✕ closes it, and the focus goes back where it was. */
export function openKeySheet() {
  const dlg = keyCtx && keyCtx.byId('keysdlg');
  if (!dlg || dlg.open) return;
  dlg.innerHTML = keySheetHtml();
  dlg.querySelector('[data-keys-close]').addEventListener('click', () => dlg.close());
  dlg.showModal();
}
/** Gives true while an overlay owns the keys: the keysOwned() test of initKeys() (before initKeys(), nothing owns them). */
export let keysOwnedNow = () => false;

/** Registers the tour and Escape keys. */
export function initEscapeKeys(ctx) {
const { byId, closeGuide, paintDemo, closeLog, goHome } = ctx;
document.addEventListener('keydown', (e) => {
  if (tourState.tourStep >= 0) {
    if (e.key === 'Escape') endTour();
    else if (e.key === 'ArrowRight') tourGo(1);
    else if (e.key === 'ArrowLeft') tourGo(-1);
    return;
  }
  if (byId('demohost') && byId('onb').classList.contains('open') && /^Arrow(Left|Right)$/.test(e.key)) {
    guideState.demoScene = Math.min(2, Math.max(0, guideState.demoScene + (e.key === 'ArrowRight' ? 1 : -1)));
    return paintDemo();
  }
  if (e.key !== 'Escape') return;
  if (byId('hdmenu').matches(':popover-open')) return;   // Esc closes only the ⋯ menu (the browser closes it)
  if (byId('scopemenu').matches(':popover-open')) return;   // the same for the project picker
  if (byId('insperpop').matches(':popover-open')) return;   // the same for the period popover of Insights
  if (document.querySelector('dialog[open]')) return;   // Esc closes only the open dialog (the browser closes it), not the plan, the log or Files changed behind it
  if (e.target.closest && e.target.closest('.monaco-editor') && document.querySelector('.monaco-editor .find-widget.visible')) return;
  if (byId('onb').classList.contains('open')) return closeGuide();
  if (e.target.closest && e.target.closest('#chat')) return;   // Esc in the chat closes only its menu
  // Files changed fills the window; Esc goes back to the plan, as ‹ Plan does
  if (document.body.classList.contains('review') && !byId('logpane').classList.contains('open'))
    return ctx.view.$('rback')?.click();
  if (byId('logpane').classList.contains('open')) return ctx.drawerBack ? ctx.drawerBack() : closeLog();
  // nothing else is open: Esc closes the open plan (not while typing in a box)
  if (ctx.selected && !(e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]'))) goHome();
});
}

/**
 * Registers global keys and the Mac app hooks. ctx: byId, chatDraft, chatImgs, PAGE_BOOT, chatGroups, chatsModel, openChatRow,
 * openSession, chatAnswered, find, revealInSide, renderList, scrollToSelected, revealChatRow, tabs, palette, and the getters
 * selected, projScope, state, plans and pcs.
 */
export function initKeys(ctx) {
keyCtx = ctx;
const { byId, chatDraft, chatImgs, PAGE_BOOT } = ctx;
const { switchSession, nextSession, closeSession, reopenSession, IS_MAC } = ctx.tabs;
const { getTabSw, tabSwStep, tabSwEnd, paletteOpen, openSearch, closeSearch } = ctx.palette;
// an overlay that owns the keys: the guide, the tour, a full-screen diagram or picture, the selection dialog
const keysOwned = () => byId('onb').classList.contains('open') || tourState.tourStep >= 0 ||
  !!document.querySelector('.mmdfull, .imgview') || byId('seldlg').open || byId('grpdlg').open || byId('newdlg').open || byId('boarddlg').open || byId('peekdlg').open || byId('keysdlg').open || !!byId('lhdlg')?.open || !!byId('shdlg')?.open;
keysOwnedNow = keysOwned;   // the key / of the checklist search reads it (features/checklist/peek.js)
// the global keys, in the capture phase so they work in text boxes too (on macOS, Ctrl with a digit, W or T types nothing)
document.addEventListener('keydown', (e) => {
  if (keysOwned()) return;
  // the Ctrl+Tab switcher owns the keys while Ctrl is held
  if (getTabSw()) {
    if (e.ctrlKey && e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); return tabSwStep(e.shiftKey); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); return tabSwStep(e.key === 'ArrowUp'); }
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); return tabSwEnd(true); }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return tabSwEnd(false); }
    if (e.key !== 'Control' && e.key !== 'Shift') tabSwEnd(false);
  }
  const open = paletteOpen();
  // Esc while an input method builds a word only stops the word
  if (open && e.key === 'Escape' && !e.isComposing) { e.preventDefault(); e.stopPropagation(); return closeSearch(true); }
  if ((IS_MAC ? e.metaKey : e.ctrlKey) && e.code === 'KeyK' && !e.altKey && !e.shiftKey) { e.preventDefault(); return openSearch(); }
  // ⌃N on macOS, Alt+N elsewhere (the browsers keep Ctrl+N there): the new-session sheet, also over the palette
  if (newKeyOf(e, IS_MAC)) { e.preventDefault(); return openNewSession(); }
  if (open) return;
  // ⌘B (Ctrl+B elsewhere): the plan list. In Shipyard only the menu takes it (View → Side Bar), else it would hide and show again
  if (!nativeMenu && (IS_MAC ? e.metaKey : e.ctrlKey) && e.code === 'KeyB' && !e.altKey && !e.shiftKey) { e.preventDefault(); return toggleSideBar(); }
  // ⇧⌘E (Ctrl+Shift+E elsewhere): the open plan or chat in the side bar
  const cmd = IS_MAC ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
  if (cmd && e.shiftKey && !e.altKey && e.code === 'KeyE') { e.preventDefault(); return revealOpen(); }
  // ⌥⌘1 … ⌥⌘4 (Alt+Shift+1 … 4 elsewhere: Ctrl+Alt is AltGr on many keyboards): Plans, Chats, Ship, Stats
  const viewMod = IS_MAC ? e.metaKey && e.altKey && !e.ctrlKey && !e.shiftKey : e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey;
  const viewDigit = /^Digit([1-4])$/.exec(e.code);
  if (viewMod && viewDigit) { e.preventDefault(); return showView(VIEW_KEYS[+viewDigit[1] - 1]); }
  const ctrlOnly = e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;
  const digit = /^Digit([1-9])$/.exec(e.code);
  if (ctrlOnly && digit) { e.preventDefault(); return switchSession(+digit[1]); }
  if (ctrlOnly && e.code === 'KeyW') { e.preventDefault(); return closeSession(); }
  // Ctrl+`: back to the previous project or group pick, as Alt+Tab; a second press comes back
  if (ctrlOnly && e.code === 'Backquote') {
    const prev = scopeRecentShown(scopeRecent, ctx.projScope, ctx.state, 1)[0];
    e.preventDefault();
    if (prev) setProjScope(prev);
    return;
  }
  // Ctrl+Tab and Ctrl+Shift+Tab: the recently used tabs, as in VS Code (most browsers keep these keys; Shipyard gives them
  // to the page). ⌘⇧[ and ⌘⇧] in Shipyard still step along the strip (nextSession).
  if (e.ctrlKey && !e.metaKey && !e.altKey && e.key === 'Tab') { e.preventDefault(); return tabSwStep(e.shiftKey); }
  if (e.ctrlKey && e.shiftKey && !e.metaKey && !e.altKey && e.code === 'KeyT') { e.preventDefault(); return reopenSession(); }
  // Control+Shift+A: the next chat that asks you, also in a text box (Chrome on Windows and Linux keeps it: the palette has "Next ask")
  if (e.ctrlKey && e.shiftKey && !e.metaKey && !e.altKey && e.code === 'KeyA') { e.preventDefault(); return goNextAsk(); }
  // ?: the key sheet, only outside text boxes, dialogs and open menus (the tab menu is a manual popover that a dialog
  // does not close), so a ? stays typeable in a chat (D4)
  const inBox = e.target && e.target.closest && (e.target.closest('input, textarea, select') || e.target.isContentEditable);
  if (e.key === '?' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.isComposing && !inBox && !document.querySelector('dialog[open], :popover-open')) { e.preventDefault(); return openKeySheet(); }
}, true);
/** Opens the board, or closes it when it is open. */
function toggleBoard() { byId('boardBtn').click(); }
// the hooks the Mac app (apps/plans-mac) calls from its menu shortcuts. They obey the same gates as the keys:
// nothing while an overlay owns the keys, and no tab hook while the palette is open
const tabHook = (f) => (...a) => { if (!keysOwned() && !paletteOpen()) f(...a); };
const searchHook = () => { if (!keysOwned()) openSearch(); };
// ⌘N in Shipyard: works while the palette is open (openNewSession closes it), as ⌘K does
const newHook = () => { if (!keysOwned()) openNewSession(); };
// Shipyard shows the ⋯ menu items in the macOS menu bar: useNativeMenu hides the ⋯ button, and each item has its hook
// (openQaReports loads the other origin in the main frame: Shipyard opens that in the default browser, and a script
// click on a target=_blank link is a pop-up that WebKit can block)
function openQaReports() { location.href = byId('qaLink').href; }
function useNativeMenu() { nativeMenu = true; document.documentElement.classList.add('nativemenu'); }
/**
 * Gives what Shipyard reads every 5 s, also while its window is hidden; it only reads and changes nothing.
 * needs: the plans in the Board column "Needs you", plus the plans whose chat asks (in another column), plus the
 * project chats (⌘N) that ask, plus each conductor that asks (once) and each lead chat that asks (chatGroups(state), all
 * projects); working: live or starting runs, busy plan chats, busy project chats, busy conductors and busy lead chats; typing: true when the page holds unsent work (a text field, on screen
 * or not, that is not read-only or disabled and differs from the value the page drew it with, except the sticky note
 * #notetext and the search filters (#q, #palq, the project picker's filter: type=search), which are not work; a chat
 * draft or pasted image of any plan; open Settings with unsaved rows); boot: the boot id of the server that served this page.
 */
function appStatus() {
  let needs = ctx.plans.filter((p) => boardCol(p) === 'needs' || p.chatWaits > 0).length + ctx.pcs.filter((c) => c.chatWaits > 0).length;
  let working = ctx.plans.filter((p) => p.live || starting(p) || p.chatting).length + ctx.pcs.filter((c) => c.chatting).length;
  // the conductors and lead chats of every group (the Shipyard Dock badge and keep awake)
  for (const g of ctx.chatGroups(ctx.state)) {
    const c = g.conductor;
    if (c && (c.asks || c.ask)) needs++;
    if (c && c.busy) working++;
    for (const l of g.leads || []) { if (l.asks) needs++; if (l.busy) working++; }
  }
  const skip = new Set(['q', 'palq', 'notetext']);
  const fields = [...document.querySelectorAll('textarea, input:not([type]), input[type=text]')];
  // a field off screen counts too (a closed form can hold unsent text); a filter keeps its old value in a closed
  // popover and is no work, so the search inputs are not in the list
  const typing = fields.some((f) => !f.readOnly && !f.disabled && !skip.has(f.id) && f.value !== f.defaultValue)
    || Object.values(chatDraft).some((t) => typeof t === 'string' && t.trim() !== '')
    || Object.values(chatImgs).some((l) => Array.isArray(l) && l.length > 0)
    || (byId('logpane').classList.contains('open') && !!byId('saveReg') && settingsDirty());
  return { needs, working, typing, boot: PAGE_BOOT };
}
const menuHook = (id) => tabHook(() => byId(id).click());
window.dashboard = { switchSession: tabHook(switchSession), nextSession: tabHook(nextSession),
  closeSession: tabHook(() => closeSession()), reopenSession: tabHook(reopenSession), openSearch: searchHook,
  focusChat: tabHook(focusChat), toggleBoard: tabHook(toggleBoard), toggleSideBar: tabHook(toggleSideBar), openSettings: tabHook(() => openSettings()),
  toggleScout: menuHook('scoutBtn'), toggleChecklist: menuHook('checkBtn'), toggleFleet: menuHook('fleetBtn'), toggleTestLine: menuHook('testLineBtn'), toggleTelegram: menuHook('telegramBtn'), toggleNote: menuHook('noteBtn'), openQaReports: tabHook(openQaReports),
  addProject: menuHook('guidebtn'), toggleAlerts: menuHook('alertBtn'), toggleTheme: menuHook('themeBtn'), useNativeMenu,
  nextAsk: tabHook(goNextAsk), showChats: tabHook(showChats), revealOpen: tabHook(revealOpen), showView: tabHook(showView), newSession: newHook, appStatus, openUrl };
}
