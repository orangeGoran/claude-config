import { routerState } from './router.js';
import { esc } from '../text.js';
import { scopeHas, scopeRecentAdd, scopeRecentShown, scopeToUrl, scopeMenu, scopeMuted, muteNames } from './scope.js';
import { icon, setIconText } from '../icons.js';
import { prMerged } from '../ship/plan-rows.js';

let ctx, answer, selectionLive, renderList, byId, refresh;
// the recent picks of the owner, newest first: the header shows them as one-click chips, Ctrl+` goes to the first one
export let scopeRecent = [];
try { const r = JSON.parse(localStorage.getItem('dash-scope-recent') || '[]'); if (Array.isArray(r)) scopeRecent = r.filter((x) => typeof x === 'string'); } catch {}
const MUTE_MAX = 100;   // the most names that one POST /api/mute takes (MUTE_MAX in server.mjs; a test keeps them equal)
let muteBusy = false;   // one bell save at a time from this page
let muteLocal = {};     // name → { on, at }: the bell saves of the last 15 s, which refreshOnce() keeps over an older answer
/**
 * Mutes (`on`) or unmutes the registered projects `names` through POST /api/mute. While the save is on its way,
 * every bell and every sidebar 🔕 is disabled. On success the page state and the open picker change at once.
 */
async function muteSave(names, on) {
  const { state } = ctx;
  if (muteBusy || !names.length) return;
  muteBusy = true;
  const focused = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.mute : undefined;
  const btns = () => document.querySelectorAll('[data-mute], [data-unmute]');
  btns().forEach((b) => { b.disabled = true; });
  try {
    // POST /api/mute takes at most MUTE_MAX names: a larger group goes in parts; `done` holds the saved names
    let r = { ok: true };
    const done = [];
    for (let i = 0; r.ok && i < names.length; i += MUTE_MAX) {
      const part = names.slice(i, i + MUTE_MAX);
      try {
        r = await answer(await fetch('/api/mute', { method: 'POST',
          headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projects: part, mute: on }) }));
      } catch (e) { r = { ok: false, output: 'Cannot save the mute: ' + String((e && e.message) || e) }; }
      if (r.ok) done.push(...part);
    }
    if (done.length) {
      for (const s of state) {
        if (!done.includes(s.name)) continue;
        if (on) s.mute = true; else delete s.mute;
        muteLocal[s.name] = { on, at: Date.now() };
      }
      if (!selectionLive()) renderList();
      if (byId('scopemenu').matches(':popover-open')) drawScopeMenu();
    }
    if (!r.ok) alert('⚠️ ' + (r.error || r.output || 'Cannot save the mute.'));
  } finally {
    muteBusy = false;
    btns().forEach((b) => { b.disabled = false; });
    // a disabled button loses the focus: give it back to the bell that had it
    if (focused != null) [...document.querySelectorAll('[data-mute]')].find((el) => el.dataset.mute === focused)?.focus();
    setTimeout(refresh, 1200);
  }
}

export { muteSave, muteLocal, muteBusy };
/**
 * Sets the pick, saves it, and draws the picker, the sidebar, the tabs and the Board again. It opens and closes nothing.
 * On Insights and Groups, the pick also goes into the waiting Dashboard query (routerState.dashSearch), so Ship does not bring back the old pick;
 * a waiting plan outside the pick leaves that query, as an open plan outside the pick closes.
 */
export function scopeSet(v) {
  ctx.projScope = v; ctx.saveScope();
  if (routerState.pageNow !== 'dashboard') {
    const q = new URLSearchParams(routerState.dashSearch), wp = q.get('sel') && ctx.find(q.get('sel'));
    q.set('proj', scopeToUrl(v));
    if (wp && !scopeHas(v, wp.project, ctx.state)) for (const k of ['sel', 'tab', 'file']) q.delete(k);
    routerState.dashSearch = '?' + q;
  }
  drawScopeBtn(); ctx.renderList(); ctx.drawSessionTabs(); ctx.renderBoard(); ctx.renderBar(); ctx.renderChatSide();
  if (routerState.pageNow === 'insights' && ctx.insData) ctx.renderInsights();   // the chips and every panel but Quota follow the pick
  if (routerState.pageNow === 'groups') ctx.renderGroups();
}
/**
 * Sets the pick that the owner made (a picker row, ✕, "+N other"). An open plan outside the pick closes: the first tab
 * of the pick opens, else nothing (on the Board, the panel closes). A group pick shows its checklist, except on the Board.
 */
export function setProjScope(v) {
  ctx.scopePush = true;
  scopeRecent = scopeRecentAdd(scopeRecentAdd(scopeRecent, ctx.projScope), v);
  try { localStorage.setItem('dash-scope-recent', JSON.stringify(scopeRecent)); } catch {}
  const was = ctx.selected, p = ctx.selected && ctx.find(ctx.selected);
  if (p && !scopeHas(v, p.project, ctx.state))
    ctx.selected = ctx.boardOn ? null : ctx.tabsShown(ctx.sessionTabs, (k) => !!ctx.find(k) && scopeHas(v, ctx.find(k).project, ctx.state))[0] || null;
  ctx.applyView();
  scopeSet(v);
  // a group pick also makes its group the group of the conductor dock (features/checklist/dock.js)
  if (v.startsWith('group:')) ctx.showChecklist(v.slice(6), false);
  if (ctx.selected) ctx.renderDetail(ctx.selected !== was); else ctx.renderEmptyDetail();
}
/** Draws the picker label, its ✕, the search placeholder and the ⚡ button for the pick. */
export function drawScopeBtn() {
  const b = ctx.byId('scopeBtn');
  if (!b) return;
  const s = ctx.projScope, g = s.startsWith('group:') ? s.slice(6) : null;
  b.innerHTML = !s ? 'All projects' : g ? icon('checklist') + esc(g) : ctx.projPill(s) + ' ' + esc(s);
  b.title = !s ? 'All projects. Click to show one project or one group' : (g ? 'Group ' + g : s) + '. Click to pick another';
  b.closest('.scopebox')?.classList.toggle('on', !!s);
  ctx.byId('scopeClr').hidden = !s;
  const rc = ctx.byId('scopeRecent');
  if (rc) rc.innerHTML = scopeRecentShown(scopeRecent, s, ctx.state).map((v, i) => {
    const rg = v.startsWith('group:') ? v.slice(6) : null;
    const name = rg ? 'group ' + rg : v;
    return '<span class="scoperc"><button class="hdbtn scoperc-go" data-recent="' + ctx.escA(v) + '" title="' + ctx.escA((rg ? 'Group ' + rg : v) + (i ? '' : ' (Ctrl+`)')) + '">' +
      (rg ? icon('checklist') + esc(rg) : ctx.projPill(v) + ' ' + esc(v)) + '</button>' +
      '<button class="hdbtn scoperc-x" data-recent-drop="' + ctx.escA(v) + '" title="' + ctx.escA('Remove ' + name + ' from the recent picks') + '" aria-label="' + ctx.escA('Remove ' + name + ' from the recent picks') + '">×</button></span>';
  }).join('');
  ctx.byId('q').placeholder = s ? 'search in ' + (g || s) + '…' : 'search plans, archived too…';
  const sa = ctx.byId('suggestAll');
  if (s && !g) {
    const e = ctx.state.find((x) => x.name === s);
    setIconText(sa, 'bolt', ctx.projLook(s).short);
    sa.disabled = !(e && e.hasLanes);
    sa.title = e && e.hasLanes ? 'Suggest a parallel launch batch for ' + s
      : s + ' has no lane checker (.claude/scripts/plan-lanes.mjs), so no batch can be suggested';
  } else {
    sa.disabled = ctx.lanesAllBusy;
    setIconText(sa, 'bolt', ctx.lanesAllBusy ? '…' : 'All');
    sa.title = 'Suggest one parallel launch batch across all projects';
  }
}
let scopeMenuQ = '';   // the text in the picker's filter box
/** Fills the picker menu: a filter box, then the rows of scopeMenu() with a ✓ on the pick and their counts. */
export function drawScopeMenu() {
  const M = ctx.byId('scopemenu');
  const q = scopeMenuQ.trim().toLowerCase();
  const rows = scopeMenu(ctx.state).filter((r) => r.kind === 'client' || !q || (r.kind === 'all' ? 'all projects' : r.label).toLowerCase().includes(q))
    // a client name shows only above a project or group row that is left
    .filter((r, i, a) => r.kind !== 'client' || (a[i + 1] && a[i + 1].kind !== 'client'));
  const counts = (v) => {
    const ps = ctx.plans.filter((p) => scopeHas(v, p.project, ctx.state));
    const wait = ps.filter((p) => !p.live && !p.launch && ctx.outOf(p) === 'needs-you' && !prMerged(p)).length, run = ps.filter((p) => p.live).length;
    return (wait ? '<span class="chip ok" title="waiting on you">' + icon('check') + wait + '</span>' : '') +
      (run ? '<span class="chip live" title="running">' + icon('dot') + run + '</span>' : '');
  };
  const row = (r) => r.kind === 'client' ? '<div class="scopecl">' + esc(r.label) + '</div>'
    : '<button class="scoperow ' + r.kind + (r.indent ? ' ind' : '') + (r.value === ctx.projScope ? ' cur' : '') + '" data-scope="' + ctx.escA(r.value) + '"' +
      (r.value === ctx.projScope ? ' aria-current="true"' : '') + ' title="' + ctx.escA(r.kind === 'all' ? 'All projects' : r.kind === 'group' ? 'Group ' + r.label + ': ' + r.repos + (r.repos === 1 ? ' repo' : ' repos') : r.label) + '">' +
      '<span class="scopeck">' + (r.value === ctx.projScope ? icon('check', 'solo') : '') + '</span>' +
      (r.kind === 'all' ? '<span class="scopen">All projects</span>'
        : r.kind === 'group' ? '<span class="scopen">' + icon('checklist') + esc(r.label) + '</span><span class="dim scoperepos">' + r.repos + (r.repos === 1 ? ' repo' : ' repos') + '</span>'
        : ctx.projPill(r.value) + '<span class="scopen">' + esc(r.label) + '</span>') +
      '<span class="scopecnt">' + counts(r.value) + '</span></button>';
  // a project or group row gets a 🔔 that mutes its alerts; "All projects" has none (the ⋯ menu switch does that)
  const bell = (r) => {
    const muted = scopeMuted(r.value, ctx.state);
    const title = muted ? 'Alerts muted for ' + r.label + ': no sound, no notification. Click to turn them on'
      : r.kind === 'group' ? 'Mute the alerts of every repo in ' + r.label : 'Mute the alerts of ' + r.label;
    return '<button class="scopebell" data-mute="' + ctx.escA(r.value) + '" aria-pressed="' + muted + '"' + (ctx.muteBusy ? ' disabled' : '') +
      ' title="' + ctx.escA(title) + '" aria-label="' + ctx.escA(title) + '">' + icon(muted ? 'bellOff' : 'bell', 'solo') + '</button>';
  };
  const line = (r) => r.kind === 'client' ? row(r) : '<div class="scopeline">' + row(r) + (r.kind === 'all' ? '' : bell(r)) + '</div>';
  let list = M.querySelector('.scoperows');
  if (!list) {
    M.innerHTML = '<input class="scopeq" type="search" autocomplete="off" spellcheck="false" placeholder="Filter projects…" aria-label="Filter projects">' +
      '<div class="scoperows"></div>';
    list = M.querySelector('.scoperows');
  }
  // a redraw for a state tick gives the focus back to the row or the bell that had it
  const act = list.contains(document.activeElement) ? document.activeElement : null;
  const had = act ? act.dataset.scope : null, hadBell = act ? act.dataset.mute : null;
  list.innerHTML = rows.some((r) => r.kind !== 'client') ? rows.map(line).join('') : '<div class="scopecl">No match</div>';
  if (had != null) [...list.querySelectorAll('[data-scope]')].find((el) => el.dataset.scope === had)?.focus();
  if (hadBell != null) [...list.querySelectorAll('[data-mute]')].find((el) => el.dataset.mute === hadBell)?.focus();
}

/** Wires the project picker to the page operations. */
export function initScopeMenu(operations) {
  ctx = operations;
  ({ answer, selectionLive, renderList, byId, refresh } = ctx);
// the project picker opens under its box (popovertarget on #scopeBtn), with an empty filter and the focus in it
ctx.byId('scopemenu').addEventListener('toggle', (e) => {
  if (e.newState !== 'open') return;
  const M = ctx.byId('scopemenu');
  scopeMenuQ = ''; M.innerHTML = '';
  drawScopeMenu();
  const r = ctx.byId('scopeBtn').closest('.scopebox').getBoundingClientRect();
  M.style.top = Math.round(r.bottom + 4) + 'px';
  M.style.left = Math.round(Math.max(8, Math.min(r.left, innerWidth - M.offsetWidth - 8))) + 'px';
  M.querySelector('.scopeq').focus();
});
ctx.byId('scopemenu').addEventListener('input', (e) => { if (e.target.matches('.scopeq')) { scopeMenuQ = e.target.value; drawScopeMenu(); } });
ctx.byId('scopemenu').addEventListener('click', async (e) => {
  // the 🔔 of a row mutes or unmutes; the menu stays open
  const bell = e.target.closest('[data-mute]');
  if (bell) { const v = bell.dataset.mute; await ctx.muteSave(muteNames(v, ctx.state), !scopeMuted(v, ctx.state)); return; }
  const r = e.target.closest('[data-scope]');
  if (!r) return;
  ctx.byId('scopemenu').hidePopover();
  setProjScope(r.dataset.scope);
});
// arrow keys move between the rows, Enter picks (in the filter box: the first row); Esc closes (the browser does it)
ctx.byId('scopemenu').addEventListener('keydown', (e) => {
  const rows = [...ctx.byId('scopemenu').querySelectorAll('[data-scope]')];
  // a focused 🔔 counts as its own row, so the arrows move to the row above or below it
  const act = document.activeElement;
  const i = rows.indexOf(act && act.matches('[data-mute]') ? act.closest('.scopeline')?.querySelector('[data-scope]') : act);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const j = i < 0 ? (e.key === 'ArrowDown' ? 0 : rows.length - 1) : i + (e.key === 'ArrowDown' ? 1 : -1);
    if (j < 0) ctx.byId('scopemenu').querySelector('.scopeq').focus(); else rows[Math.min(j, rows.length - 1)]?.focus();
  } else if (e.key === 'Enter' && e.target.matches('.scopeq') && rows.length) {
    e.preventDefault(); rows[0].click();
  }
});
ctx.byId('scopeClr').addEventListener('click', () => setProjScope(''));
ctx.byId('scopeRecent').addEventListener('click', (e) => {
  // × removes the pick from the recent picks; the current pick stays
  const x = e.target.closest('[data-recent-drop]');
  if (x) {
    scopeRecent = scopeRecent.filter((v) => v !== x.dataset.recentDrop);
    try { localStorage.setItem('dash-scope-recent', JSON.stringify(scopeRecent)); } catch {}
    return drawScopeBtn();
  }
  const b = e.target.closest('[data-recent]');
  if (b) setProjScope(b.dataset.recent);
});
}
