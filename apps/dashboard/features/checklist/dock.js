// dock.js — the conductor dock: a fixed column at the right edge of the page that always shows the conductors of the groups.
// It looks like a pane: a tab row (one tab per group, in the style of the plan tabs), the checklist of the picked group on
// top and its conductor chat under it, as a checklist tab in a narrow pane showed them. "Hide sprints" in the chat tab row
// hides the checklist, so the chat fills the column. No plan or project chat opens here: they open in the panes on the left.
// The dock shows only when a group exists and the screen is wider than 600 px; a phone keeps the checklist drawer.
import { icon } from '../../page/js/icons.js';
import { setDividerValue, widthShare } from '../../page/js/shell/divider-value.js';

const DOCK_W_KEY = 'dash-dock-w', DOCK_OFF_KEY = 'dash-dock-sprints-off';
/** The smallest width of the dock in px; the largest is DOCK_MAX of the window width. */
export const DOCK_MIN = 320, DOCK_MAX = 0.6;
const NARROW = '(max-width: 600px)';

let ctx;
/** The parts of the dock (initDock() makes them): `pn` is the chat place that syncChat(p, pn) of the chat feature fills. */
export const dock = { el: null, split: null, tabs: null, ck: null, body: null, pn: null, sprintsOff: false };

/** Gives the state word of a conductor `c` (the `conductor` of a chatsInfo of /api/state): asks, working, idle or off. */
export const dockState = (c) => (!c ? 'off' : c.asks ? 'asks' : c.busy ? 'working' : c.on || c.live ? 'idle' : 'off');

/**
 * Gives the HTML of the dock tabs, in the markup of the plan tabs (.stab, features/tabs/session-tabs.js): one tab per group
 * of `groups` (names, in this order) with the checklist icon, the group name and the status dot of its conductor from
 * `infos` (the chatsInfo of each group, from /api/state): red when it asks you (a permission or a message for you), blue
 * while it works, none when it is idle or off. The tab of `pick` is the open one. All text is escaped.
 * Example: dockTabsHtml(['shop'], [{ group: 'shop', conductor: { busy: true } }], 'shop', esc, escA) gives one open tab
 * with a blue dot and the hidden word "working".
 */
export function dockTabsHtml(groups, infos, pick, esc, escA) {
  const by = new Map((infos || []).map((i) => [i.group, i]));
  return groups.map((g) => {
    const c = (by.get(g) || {}).conductor, st = dockState(c), on = g === pick;
    const asks = !!(c && (c.asks || c.ask));
    const [dot, word] = asks ? ['bad', 'asks you'] : st === 'working' ? ['live', 'working'] : ['', st];
    return '<div class="stab' + (on ? ' on' : '') + '" role="presentation"><button class="stabgo" data-dock-group="' + escA(g) + '"' +
      (on ? ' aria-current="true"' : '') + ' title="' + escA('The conductor of ' + g + ': ' + word) + '"><span class="stabck">' + icon('checklist') +
      '</span><span class="stabn">' + esc(g) + '</span><span class="dot stabdot ' + dot + '"></span><span class="srt">' + esc(word) + '</span></button></div>';
  }).join('');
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
 * Makes the dock and its divider at the right end of the page row (.wrap) and binds them. operations: the checklist
 * operations (esc, escA, ckGroups, ckPick, state, watchChat) and `pickGroup(g)`, which the checklist panel gives: a tab
 * click picks its group.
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
  try { dock.sprintsOff = localStorage.getItem(DOCK_OFF_KEY) === '1'; } catch {}
  // the parts of a pane (page/js/shell/panes.js): the tab row, then the checklist card and the chat card under it
  el.innerHTML = '<div class="ptabs"><nav class="stabs" aria-label="Conductors"></nav></div>' +
    '<div class="dmain"><section class="dck"><div class="dbody"></div></section><div class="dsep" hidden></div>' +
    '<div class="dchat" role="region" hidden aria-label="Conductor chat"></div></div>';
  el.classList.toggle('nosprint', dock.sprintsOff);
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
  split.addEventListener('keydown', (e) => {
    if (!/^Arrow(Left|Right)$/.test(e.key)) return;
    e.preventDefault();
    setDockWidth(el.offsetWidth + (e.key === 'ArrowLeft' ? 40 : -40), true);
  });
  window.addEventListener('resize', () => setDividerValue(split, widthShare(el.offsetWidth)));
  dock.tabs.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-dock-group]');
    if (b) ctx.pickGroup(b.dataset.dockGroup);
  });
  ctx.watchChat?.(el);
}

/** Shows (`off` false) or hides the checklist of the dock, and saves the pick in this browser. */
export function setDockSprints(off) {
  dock.sprintsOff = !!off;
  dock.el?.classList.toggle('nosprint', dock.sprintsOff);
  try { localStorage.setItem(DOCK_OFF_KEY, dock.sprintsOff ? '1' : '0'); } catch {}
}

/**
 * Paints the dock for the groups of the state: body.ckdock while a group exists, and the tabs (only a changed row).
 * Gives the picked group, or null with no group.
 */
export function paintDock() {
  if (!dock.el) return null;
  const groups = ctx.ckGroups(ctx.state || []);
  document.body.classList.toggle('ckdock', groups.length > 0);
  if (!groups.length) return null;
  const pick = ctx.ckPick(groups);
  const infos = (ctx.state || []).map((p) => p && p.chatsInfo).filter((i) => i && i.group);
  const h = dockTabsHtml(groups, infos, pick, ctx.esc, ctx.escA);
  if (dock.tabs._h !== h) { dock.tabs._h = h; dock.tabs.innerHTML = h; }
  return pick;
}
