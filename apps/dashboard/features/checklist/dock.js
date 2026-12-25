// dock.js — the conductor dock: a fixed column at the right edge of the page that always shows the conductors of the groups.
// It looks like a pane: a tab row (one tab per group, in the style of the plan tabs), "Needs you now" of the picked group on
// top and its conductor chat under it. The sprints of the group open as a checklist tab in the panes on the left
// (page/js/shell/ck-tab.js), as plans and project chats do.
// The dock shows only when a group exists and the screen is wider than 600 px; a phone keeps the checklist drawer.
import { icon } from '../../page/js/icons.js';
import { setDividerValue, widthShare } from '../../page/js/shell/divider-value.js';
import { loadStackTop, setStackTop, stackDrag, stackKey } from '../../page/js/shell/stack-split.js';

const DOCK_W_KEY = 'dash-dock-w';
/** The smallest width of the dock in px; the largest is DOCK_MAX of the window width. */
export const DOCK_MIN = 320, DOCK_MAX = 0.6;
const NARROW = '(max-width: 600px)';

let ctx;
/** The parts of the dock (initDock() makes them): `pn` is the chat place that syncChat(p, pn) of the chat feature fills. */
export const dock = { el: null, split: null, tabs: null, ck: null, body: null, pn: null };
/** The lead tabs of the dock row (setDockLeads()): their HTML, the group they belong to, and if one of them is open. */
const leads = { h: '', group: null, open: false };

/** Gives the state word of a conductor `c` (the `conductor` of a chatsInfo of /api/state): asks, working, idle or off. */
export const dockState = (c) => (!c ? 'off' : c.asks ? 'asks' : c.busy ? 'working' : c.on || c.live ? 'idle' : 'off');

/**
 * Gives the HTML of the dock tabs, in the markup of the plan tabs (.stab, features/tabs/session-tabs.js): one tab per group
 * of `groups` (names, in this order) with the checklist icon, the group name and the status dot of its conductor from
 * `infos` (the chatsInfo of each group, from /api/state): red when it asks you (a permission or a message for you), blue
 * while it works, none when it is idle or off. A group tab shows the conductor of its group. The lead tabs `leadTabs`
 * (ckChatTabsHtml() of view.js) come right after the tab of `pick`, so the group and its chats are one row. The tab of
 * `pick` is the open one, unless `leadOpen` says that a lead tab is open. With `all` (`{ open, info }`, info: the `all` of
 * a chatsInfo) the first tab is All groups, the chat for all groups; while it is open, no other tab is. All text is escaped.
 * Example: dockTabsHtml(['shop'], [{ group: 'shop', conductor: { busy: true } }], 'shop', esc, escA) gives one open tab
 * with a blue dot and the hidden word "working".
 */
export function dockTabsHtml(groups, infos, pick, esc, escA, leadTabs = '', leadOpen = false, all = null) {
  const by = new Map((infos || []).map((i) => [i.group, i]));
  // one tab: `data` is its data attribute, `title` its tooltip without the state word
  const tab = (data, name, title, c, on) => {
    const st = dockState(c), asks = !!(c && (c.asks || c.ask));
    const [dot, word] = asks ? ['bad', 'asks you'] : st === 'working' ? ['live', 'working'] : ['', st];
    return '<div class="stab' + (on ? ' on' : '') + '" role="presentation"><button class="stabgo" ' + data +
      (on ? ' aria-current="true"' : '') + ' title="' + escA(title + ': ' + word) + '"><span class="stabck">' + icon('checklist') +
      '</span><span class="stabn">' + esc(name) + '</span><span class="dot stabdot ' + dot + '"></span><span class="srt">' + esc(word) + '</span></button></div>';
  };
  const allOn = !!(all && all.open);
  // the lead tabs are from the last checklist answer: a lead tab that was open then is not open beside All groups
  if (allOn) leadTabs = leadTabs.replaceAll('class="stab sub on"', 'class="stab sub"').replaceAll(' aria-current="true"', '');
  return (all ? tab('data-dock-all', 'All groups', 'The chat for all project groups', all.info, allOn) : '') + groups.map((g) =>
    tab('data-dock-group="' + escA(g) + '"', g, 'The conductor of ' + g, (by.get(g) || {}).conductor, g === pick && !leadOpen && !allOn) +
      (g === pick ? leadTabs : '')).join('');
}

/** Tells if the dock is on screen: a group exists (body.ckdock) and the screen is wider than 600 px. */
export function dockOn() {
  return !!dock.el && document.body.classList.contains('ckdock') && !(window.matchMedia && matchMedia(NARROW).matches);
}

/** Sets the width of the dock to `px` (0: the CSS default), within DOCK_MIN and DOCK_MAX of the window; `save` keeps it. */
function setDockWidth(px, save) {
  const w = px ? Math.round(Math.max(DOCK_MIN, Math.min(px, window.innerWidth * DOCK_MAX))) : 0;
  dock.el.style.width = w ? w + 'px' : '';
  setDividerValue(dock.split, widthShare(dock.el.offsetWidth));
  if (save) try { localStorage.setItem(DOCK_W_KEY, String(w)); } catch {}
}

/**
 * For a drag of a pane divider that starts now (shell/panes.js): gives { push, done }, or null when the dock is not on
 * screen. push(over) makes the dock `over` px narrower than at the start, never under DOCK_MIN (0 or less: the start
 * width), so a drag to the right that the panes cannot take goes on into the dock. done() saves a changed width.
 */
export function dockPush() {
  if (!dockOn() || !dock.el.offsetWidth) return null;
  const w0 = dock.el.offsetWidth, had = dock.el.style.width;
  return {
    push: (over) => { if (over > 0) setDockWidth(w0 - over); else if (dock.el.style.width !== had) { dock.el.style.width = had; setDividerValue(dock.split, widthShare(dock.el.offsetWidth)); } },
    done: () => { if (dock.el.style.width !== had) setDockWidth(dock.el.offsetWidth, true); },
  };
}

/**
 * Makes the dock and its divider at the right end of the page row (.wrap) and binds them. operations: the checklist
 * operations (esc, escA, ckGroups, ckPick, state, watchChat) and what the checklist panel gives: `pickGroup(g)`,
 * `pickLead(lead)` and `pickAll()` for a click on a tab, and `allOpen(pick)`, true while the tab All groups is open.
 */
export function initDock(operations) {
  ctx = operations;
  const wrap = typeof document !== 'undefined' && document.querySelector ? document.querySelector('.wrap') : null;
  if (!wrap || dock.el) return;
  const split = document.createElement('div');
  split.className = 'csplit'; split.id = 'dsplit'; split.tabIndex = 0;
  split.setAttribute('role', 'separator'); split.setAttribute('aria-orientation', 'vertical');
  split.setAttribute('aria-label', 'Divider between the page and the conductors');
  split.title = 'Drag to resize the conductors. Double-click: default width.';
  // a div, not a section: the page CSS gives every section the padding of the page card
  const el = document.createElement('div');
  el.id = 'ckdock'; el.setAttribute('aria-label', 'Conductors');
  // the parts of a pane (page/js/shell/panes.js): the tab row, then the "Needs you now" card and the chat card under it
  el.innerHTML = '<div class="ptabs"><nav class="stabs" aria-label="Conductors"></nav></div>' +
    '<div class="dmain"><section class="dck"><div class="dbody"></div></section><div class="dsep" hidden></div>' +
    '<div class="dchat" role="region" hidden aria-label="Conductor chat"></div></div>';
  wrap.append(split, el);
  Object.assign(dock, { el, split, tabs: el.querySelector('.stabs'), ck: el.querySelector('.dck'), body: el.querySelector('.dbody') });
  dock.pn = { chat: el.querySelector('.dchat'), csplit: el.querySelector('.dsep'), ch: null };
  setDividerValue(split, 0);   // min 0, max 100, now: setDockWidth() sets the share
  try { setDockWidth(+localStorage.getItem(DOCK_W_KEY) || 0); } catch {}
  split.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const right = el.getBoundingClientRect().right;
    let moved = false;
    const move = (ev) => { moved = true; setDockWidth(right - ev.clientX); };
    document.body.classList.add('dragging'); split.classList.add('on');
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', () => {
      document.removeEventListener('pointermove', move);
      document.body.classList.remove('dragging'); split.classList.remove('on');
      if (moved) setDockWidth(el.offsetWidth, true);
    }, { once: true });
  });
  split.addEventListener('dblclick', () => setDockWidth(0, true));
  // the bar between the "Needs you now" card and the chat: a drag sets the card's share of the height (shell/stack-split.js)
  const sep = dock.pn.csplit;
  sep.setAttribute('role', 'separator'); sep.setAttribute('aria-orientation', 'horizontal'); sep.tabIndex = 0;
  sep.setAttribute('aria-label', 'Divider between Needs you now and the chat');
  sep.title = 'Drag to resize Needs you now and the chat. Double-click: default height.';
  setDividerValue(sep, 0);
  loadStackTop('dock');
  sep.addEventListener('pointerdown', (e) => { if (e.button) return; e.preventDefault(); stackDrag(sep, 'dock'); });
  sep.addEventListener('dblclick', () => setStackTop(0, true, 'dock'));
  sep.addEventListener('keydown', (e) => { if (stackKey(sep, e.key, 'dock')) e.preventDefault(); });
  split.addEventListener('keydown', (e) => {
    if (!/^Arrow(Left|Right)$/.test(e.key)) return;
    e.preventDefault();
    setDockWidth(el.offsetWidth + (e.key === 'ArrowLeft' ? 40 : -40), true);
  });
  window.addEventListener('resize', () => setDividerValue(split, widthShare(el.offsetWidth)));
  dock.tabs.addEventListener('click', (e) => {
    const t = e.target.closest ? e.target : null;
    const b = t && t.closest('[data-dock-group]');
    if (b) return ctx.pickGroup(b.dataset.dockGroup);
    if (t && t.closest('[data-dock-all]')) return ctx.pickAll();
    // ✕ of an open idle or closed lead shows the conductor; a lead tab shows its lead chat
    if (t && t.closest('[data-closelead]')) return ctx.pickLead(null);
    const l = t && t.closest('[data-lead]');
    if (l) ctx.pickLead({ project: l.dataset.lead, slug: l.dataset.slot });
  });
  ctx.watchChat?.(el);
}

/**
 * Paints the dock for the groups of the state: body.ckdock while a group exists, and the tabs (only a changed row).
 * The tab All groups shows when a chatsInfo has `all`; while it is open the dock has the class `allon` (its chat fills the
 * dock). Gives the picked group, or null with no group.
 */
export function paintDock() {
  if (!dock.el) return null;
  const groups = ctx.ckGroups(ctx.state || []);
  const was = document.body.classList.contains('ckdock');
  document.body.classList.toggle('ckdock', groups.length > 0);
  if (!groups.length) return null;
  if (!was) setDividerValue(dock.split, widthShare(dock.el.offsetWidth));   // a hidden dock has no width to measure
  const pick = ctx.ckPick(groups);
  const infos = (ctx.state || []).map((p) => p && p.chatsInfo).filter((i) => i && i.group);
  const mine = leads.group === pick;
  const info = (infos.find((i) => i.all) || {}).all, all = info ? { info, open: !!ctx.allOpen?.(pick) } : null;
  dock.el.classList.toggle('allon', !!(all && all.open));
  const h = dockTabsHtml(groups, infos, pick, ctx.esc, ctx.escA, mine ? leads.h : '', mine && leads.open, all);
  if (dock.tabs._h !== h) { dock.tabs._h = h; dock.tabs.innerHTML = h; }
  return pick;
}

/**
 * Sets the lead tabs `h` (ckChatTabsHtml() of view.js) of the group `group` in the dock row, and `open` true when one of
 * them is the open chat, then paints the row again. The tabs show only while `group` is the picked group.
 */
export function setDockLeads(h, open, group) {
  Object.assign(leads, { h: h || '', open: !!open, group });
  paintDock();
}
