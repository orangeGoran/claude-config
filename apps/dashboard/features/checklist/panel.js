import { bindHandover } from '../merge-handover/handover.js';
import { openPeek, peekSyncSteps, bindCkSearch, ckSearch } from './peek.js';
import { dock, dockOn, initDock, paintDock, setDockLeads } from './dock.js';
import { initLeadHistory, openLeadHistory } from './lead-history.js';
import { initShadowView, openShadowView } from './shadow-view.js';
import { setIconText } from '../../page/js/icons.js';
import { markOpenPlan } from './open-mark.js';
import { ckTabKey, isCkKey } from '../../page/js/shell/ck-tab.js';

let ctx;
export function initChecklistPanel(operations) { ctx = operations;
  ctx.byId('grpdlg').addEventListener('click', (e) => { if (e.target.id === 'grpdlg') e.currentTarget.close(); });
  // the conductor dock at the right edge (dock.js): a group tab picks its group and shows its conductor, a lead tab
  // (`{ project, slug }`, null: the conductor) shows that lead chat of the picked group
  initDock({ get state() { return ctx.state; }, ckGroups: ctx.ckGroups, ckPick: ctx.ckPick, esc: ctx.esc, escA: ctx.escA, watchChat: ctx.watchChat,
    pickGroup: (g) => { ctx.ckChat = null; pickGroup(g); dock.body._ck = null; showDockChat(); },
    pickLead: (lead) => { ctx.ckChat = lead; ctx.ckChatGroup = ctx.ckPick(ctx.ckGroups(ctx.state)); dock.body._ck = null; showDockChat(); },
    pickAll: showAllChat, allOpen: (pick) => !!ctx.ckChat?.all && ctx.ckChatGroup === pick });
  // the Lead history dialog of the conductor bar: its rows and the chat that a row opens
  initLeadHistory({ esc: ctx.esc, escA: ctx.escA, projPill: (p) => ctx.projPill(p), post: (u, b) => ctx.post(u, b), refresh: () => ctx.refresh(),
    find: (k) => ctx.find(k), openSession: (k) => ctx.openSession(k) });
  // the Shadow dialog of the conductor bar: the conductor's actions next to the shadow's, per batch
  initShadowView({ esc: ctx.esc, escA: ctx.escA, post: (u, b) => ctx.post(u, b) });
 }
/** Marks the open plan in "Needs you now" of the conductor dock. renderList() calls it: the open plan can be another one. */
function markDockPlan() { if (dockOn()) markOpenPlan(dock.body, ctx.selected); }
/** Makes `g` the group of the checklist and saves it in this browser. */
function pickGroup(g) { ctx.checkGroup = g; try { localStorage.setItem('dash-check-group', g); } catch {} }
/**
 * Paints the checklist for the owner and puts the cursor in the box of the chat that the conductor dock shows (the
 * conductor or a lead chat). A tab of the dock, a conductor or lead row of the Chats view and "Reply in chat" call it.
 * The drawer of a phone has no dock chat: there it only paints.
 */
async function showDockChat() {
  await renderChecklist(true);
  if (!ckDrawer()) dock.pn?.ch?.$('cin')?.focus({ preventScroll: true });
}
/**
 * Shows the chat for all groups in the conductor dock (its tab All groups, its row of the Chats view). It is kept as an
 * open lead chat is: `ctx.ckChat = { all: true }` for the picked group, so a conductor, a lead chat or another group leaves
 * it. On a screen of 600 px or less the dock is hidden, and it does nothing.
 */
function showAllChat() {
  if (window.matchMedia && matchMedia('(max-width: 600px)').matches) return;
  ctx.ckChat = { all: true };
  ctx.ckChatGroup = ctx.ckPick(ctx.ckGroups(ctx.state));
  if (dock.body) dock.body._ck = null;
  showDockChat();
}

// a screen of 600 px or less has no room for the right area: there the checklist opens in the drawer (full width)
const CK_DRAWER = 'checklist';
const ckDrawer = () => ctx.byId('logpane').classList.contains('open') && ctx.byId('logtitle').textContent === CK_DRAWER;
/**
 * Shows the checklist of `group` (or of the group of the pick, or the group picked last). On a wide screen the sprints
 * of that group open as a tab of the focused pane (`ck:<group>`, page/js/shell/ck-tab.js), as a plan opens, and the
 * conductor dock (dock.js) picks that group: its "Needs you now" and its chat. A pick of a project outside the group, or of
 * another group, becomes the group, so the tab shows. With `tab` false only the dock picks the group (a conductor or lead
 * chat row, a group pick): no tab opens and the panes keep their items. On a screen of 600 px or less the dock is hidden,
 * and the whole checklist opens in the drawer (full width). Each show starts with no query.
 */
function showChecklist(group, tab = true) {
  clearTimeout(ckSearch.timer); ckSearch.q = '';
  const groups = ctx.ckGroups(ctx.state);
  const own = ctx.projScope.startsWith('group:') ? ctx.projScope.slice(6) : ctx.projScope ? (ctx.state.find((s) => s.name === ctx.projScope) || {}).group : null;
  const g = groups.includes(group) ? group : groups.includes(own) ? own : ctx.ckPick(groups);
  if (!g) return;
  pickGroup(g);
  if (window.matchMedia && matchMedia('(max-width: 600px)').matches && groups.length) {
    ctx.closeLog(); ctx.selected = null; ctx.boardOn = false;
    ctx.applyView();
    ctx.renderList();
    setIconText(ctx.byId('logtitle'), 'checklist', CK_DRAWER);
    ctx.byId('logpane').classList.add('open');
    ctx.byId('logbody').innerHTML = '<div class="ckmain"><span class="dim">loading…</span></div>';
    ctx.byId('logbody')._ck = null;
    renderChecklist(true);
    // the plan is closed: its view, its chat and its window title go too, so closing the drawer shows no old plan
    ctx.markDetailProject(null); ctx.syncChat(null); ctx.drawHdTabs(null); ctx.drawSessionTabs(); ctx.paintMergedCard(null);
    document.body.classList.remove('review');
    ctx.byId('detail')._ck = null; ctx.byId('detail').innerHTML = '<span class="dim">Select a plan on the left.</span>';
    ctx.syncUrl();
    return;
  }
  if (dock.body) dock.body._ck = null;
  if (!tab) { ctx.renderList(); showDockChat(); return; }   // the group bar of the dock's group is marked
  ctx.closeLog(); ctx.boardOn = false;
  ctx.setPage('dashboard');   // the tab is a part of Ship: from Stats it switches back
  // a pick that does not hold the group becomes the group, so the tab and the sidebar show it (renderDetail draws it)
  if (ctx.projScope && ctx.projScope !== 'group:' + g && own !== g) ctx.scopeSet('group:' + g);
  const key = ckTabKey(g);
  if (ctx.selected === key) { ctx.byId('detail')._ck = null; ctx.renderList(); renderChecklist(true); return; }
  ctx.openSession(key);   // the tab: renderDetail adds it and draws it (drawChecklistTab of features/plans/plan-detail.js)
}
/**
 * Shows the sprint `name` of group `group` in the checklist tab of that group: it picks the sprint (its pill in the tab)
 * and opens the tab. A click on a sprint row of the sidebar calls it.
 */
function showSprint(group, name) {
  ctx.ckSprintPick = name;
  showChecklist(group);
}
/**
 * Gives the places that show the checklist of group `pick` now, as [body, part] pairs: the drawer of a phone (the whole
 * checklist), else the conductor dock (dock.js, "Needs you now") and the checklist tab of the focused pane when it shows
 * that group (the sprints). The checklist tab of a pane without the focus keeps its last drawing.
 */
function ckTargets(pick) {
  if (ckDrawer()) return [[ctx.byId('logbody'), 'all']];
  const out = [];
  if (dockOn() && dock.body) out.push([dock.body, 'now']);
  const d = ctx.byId('detail');
  if (pick && ctx.selected === ckTabKey(pick) && !ctx.boardOn && d && d.firstElementChild && d.firstElementChild.classList.contains('ckmain')) out.push([d, 'sprint']);
  return out;
}
/**
 * Paints the checklist into its places (ckTargets()): "Needs you now" in the conductor dock (dock.js), the sprints in the
 * checklist tab of the focused pane, or the whole checklist in the drawer on a narrow screen. One GET /api/ledger serves all.
 * `byUser` is true for a call the owner caused (a group bar click, an edit): it always paints a new answer.
 * A refresh tick paints only a changed answer, never over a text selection or a focused engine select of a sprint card.
 * A paint keeps the focus on the same engine select or merge setting box of a sprint card (the blur of one select calls
 * it with `byUser`, so Tab to the next control shows a waiting answer at once).
 */
async function renderChecklist(byUser) {
  // a word whose box left the page (a redraw by another view) can get no compositionend: it ends here, else no paint comes again
  if (ckSearch.composing && ckSearch.box && !ckSearch.box.isConnected) ckSearch.composing = false;
  // while an input method builds a word in the search box, a tick paints nothing (compositionend paints)
  if (!byUser && ckSearch.composing) return;
  const drawer = ckDrawer();
  // the dock follows the groups of each state, also while the drawer shows the checklist
  const dockPick = paintDock();
  // the last group is gone: the dock hides, and its chat stream closes
  if (!dockPick && dock.pn?.ch) ctx.syncChat(null, dock.pn);
  const groups = ctx.ckGroups(ctx.state);
  const pick = dockPick || ctx.ckPick(groups);
  if (!pick) return;   // renderEmptyDetail shows how to make a group
  if (!ckTargets(pick).length) return;
  // the owner asked: every place paints the new answer
  if (byUser) ckTargets(pick).forEach(([b]) => { b._ck = null; });
  // a query belongs to the group it was typed in: another group opens with no query, in the tab the owner picked
  if (ckSearch.group !== pick) { if (ckSearch.group != null) { clearTimeout(ckSearch.timer); ckSearch.q = ''; } ckSearch.group = pick; }
  // a tick waits for the request on its way only when that request asks for the same groups and pick;
  // else (a group was removed or added) it starts a newer one, so the old answer can no longer paint
  // the chat that the dock shows: the lead chat or All groups the owner opened in this group, else the conductor chat of the group
  if (ctx.ckChat && ctx.ckChatGroup !== pick) ctx.ckChat = null;
  const dockChat = () => (ctx.ckChat && ctx.ckChat.all ? { key: 'all:groups/global', all: true, slug: 'global' }
    : ctx.ckChat ? { key: 'lead:' + ctx.ckChat.project + '/' + ctx.ckChat.slug, lead: ctx.ckChat.project, slug: ctx.ckChat.slug }
    : { key: 'group:' + pick + '/conductor', group: pick, slug: 'conductor' });
  // the chat shows at once and loads its messages while GET /api/ledger runs: its key does not need the answer
  // (the answer only checks that a lead slot still exists). The drawer of a phone has no room for it.
  if (!drawer) ctx.syncChat(dockChat(), dock.pn);
  const want = groups.join(',') + '|' + pick;
  if (!byUser && ctx.ckBusy && ctx.ckPending === want) return;
  const gen = ++ctx.ckGen;
  const paint = (body, h) => {
    const top = body.scrollTop;
    // the cursor stays in the search box at the same place over a paint
    const box = document.activeElement && document.activeElement.id === 'ckq' ? document.activeElement : null;
    const sel = box ? [box.selectionStart, box.selectionEnd] : null;
    // the focus stays on the same engine select of a sprint card over a paint (the step and the sprint name it), and on
    // the same merge setting box (the sprint names it): Tab from the last select goes to that box
    const FOOT = 'select[data-sprint-engine], input[data-sprint-auto]';
    const footKey = (el) => [el.dataset.sprintEngine, el.dataset.sprint, el.dataset.sprintAuto, el.dataset.project].join('|');
    const foot = document.activeElement && document.activeElement.matches && document.activeElement.matches(FOOT)
      && body.contains(document.activeElement) ? document.activeElement : null;
    const footAt = foot ? footKey(foot) : null;
    body.innerHTML = '<div class="ckmain">' + h + '</div>';
    body.scrollTop = top;
    const nb = sel && body.querySelector('#ckq');
    // preventScroll: a box scrolled out of view keeps the place the owner scrolled to
    if (nb) { nb.focus({ preventScroll: true }); try { nb.setSelectionRange(sel[0], sel[1]); } catch {} }
    const ne = footAt && [...body.querySelectorAll(FOOT)].find((el) => footKey(el) === footAt);
    if (ne && !ne.disabled) ne.focus({ preventScroll: true });
  };
  let text = '', err = '';
  // a counter, not a flag: an older request that ends must not let a tick start over the owner's request
  ctx.ckBusy++;
  ctx.ckPending = want;
  try {
    const r = await fetch('/api/ledger?group=' + encodeURIComponent(pick) + '&stale=1');
    text = await r.text();
    if (!r.ok) { try { err = JSON.parse(text).error || ''; } catch {} err = err || 'HTTP ' + r.status; }
  } catch (e) { err = String(e.message || e); } finally { ctx.ckBusy--; }
  const targets = ckTargets(pick);
  if (gen !== ctx.ckGen || !targets.length) return;
  if (err) {
    // an error does not replace the search box while an input method builds a word: compositionend asks again
    if (ckSearch.composing) return;
    for (const [body] of targets) { body._ck = null; paint(body, '<div class="ckv"><div class="bad">Cannot read the checklist: ' + ctx.esc(err) + '</div></div>'); }
    return;
  }
  const d = JSON.parse(text);
  peekSyncSteps(d.sprints);   // ‹ › of the peek read the newest sprints; an open peek updates its place and ‹ ›
  // the lead chat shown stays only while the pick is the same group and its slot is one of the group's leads;
  // All groups stays while the pick is the same group and a chatsInfo of the state has `all`
  if (ctx.ckChat && (ctx.ckChatGroup !== pick || !(ctx.ckChat.all ? ctx.state.some((s) => s.chatsInfo && s.chatsInfo.all)
    : ((d.conductor && d.conductor.leads) || []).some((l) => l.project === ctx.ckChat.project && (l.lead || ctx.LEAD_SLUG) === ctx.ckChat.slug)))) ctx.ckChat = null;
  const key = want + '|' + (ctx.ckChat && ctx.ckChat.all ? 'all' : ctx.ckChat ? ctx.ckChat.project + '/' + ctx.ckChat.slug : '') + '|' + ckSearch.q + '|' + text;
  // the conductor chat (or a lead chat the owner opened) shows in the dock under "Needs you now", on every page.
  // It was bound before the request: this call changes it only when the shown lead slot is gone or the owner picked
  // another chat while the request ran (syncChat() keeps a chat with the same key)
  if (!drawer) ctx.syncChat(dockChat(), dock.pn);
  if (!drawer && dock.body) paintCkChats(d.conductor && { ...d.conductor, trusted: (d.questions && d.questions.trusted) || [] }, pick, dock.body);
  for (const [body, part] of targets) paintPart(body, part);
  /** Paints the part `part` of the checklist (checklistHtml()) into `body` and binds its controls. */
  function paintPart(body, part) {
  if (key === body._ck || (!byUser && ctx.selectionIn(body))) return;
  // an answer that arrives while an input method builds a word is not painted: compositionend paints the newest one
  if (ckSearch.composing) return;
  // a tick does not close an open engine select of a sprint card: the select's blur paints what waited (bindSprintBox()),
  // also when Tab moved the focus to the next engine select. A window in the background has no open select: a tick
  // paints there, so the checklist is not old when the owner comes back (paint() keeps the focus on the select)
  const focused = document.activeElement;
  if (!byUser && focused && focused.matches && focused.matches('select[data-sprint-engine]') && body.contains(focused) && document.hasFocus()) return;
  body._ck = key;
  paint(body, ctx.checklistHtml(d, ctx.ckChat && ctx.ckChat.all ? null : ctx.ckChat, part));
  markOpenPlan(body, ctx.selected);
  body.querySelectorAll('[data-lead]').forEach((btn) => btn.addEventListener('click', () => {
    // a button with no data-slot (the sprint's Open <project> lead) opens slot 1; data-lead="" is the Conductor button
    ctx.ckChat = btn.dataset.lead ? { project: btn.dataset.lead, slug: btn.dataset.slot || ctx.LEAD_SLUG } : null;
    ctx.ckChatGroup = pick;
    body._ck = null;
    renderChecklist(true);
  }));
  // Allow / Deny of a lead chat's permission card, from its "asks you" card (the same answer as in the lead chat)
  body.querySelectorAll('[data-ck-perm]').forEach((btn) => btn.addEventListener('click', async () => {
    const d = btn.dataset;
    btn.disabled = true;
    try {
      const r = await ctx.post('/api/chat/answer', { lead: d.p, slug: d.s, id: d.id, allow: d.ckPerm === '1' });
      if (r && r.ok === false && r.output) alert('⚠️ ' + r.output);
    } catch (e) { alert('⚠️ Cannot send the answer: ' + String((e && e.message) || e)); }
    body._ck = null;
    renderChecklist(true);
  }));
  bindHandover(body, pick, d.merge, { post: (...a) => ctx.post(...a), renderChecklist });
  // a pill of "Needs you now" shows one kind of item (or all of them)
  body.querySelectorAll('[data-ck-you-tab]').forEach((btn) => btn.addEventListener('click', () => {
    ctx.ckYouTab = btn.dataset.ckYouTab;
    body._ck = null;
    renderChecklist(true);
  }));
  // "Reply in chat" of the conductor's message: the conductor chat shows in the dock, with the cursor in its box
  body.querySelectorAll('[data-ck-reply]').forEach((btn) => btn.addEventListener('click', () => {
    ctx.ckChat = null;
    body._ck = null;
    showDockChat();
  }));
  // a fold keeps its state over the refresh; a view tab (or "Open sprint") shows its view of the checklist
  body.querySelectorAll('details[data-ckfold]').forEach((el) => el.addEventListener('toggle', () => ctx.ckFolds.set(el.dataset.ckfold, el.open)));
  // a view tab or a sprint pill click while a query is set clears the query; a word that an input method still builds
  // ends too, else no paint comes and the box keeps the text of a query that is gone
  const dropQuery = () => {
    if (!ckSearch.q.trim()) return false;
    clearTimeout(ckSearch.timer);
    ckSearch.q = ''; ckSearch.composing = false; body._ck = null;
    return true;
  };
  body.querySelectorAll('[data-ckspr]').forEach((b) => b.addEventListener('click', () => { dropQuery(); ctx.ckShowSprint(body, b.dataset.ckspr); }));
  body.querySelector('#ckEdit')?.addEventListener('click', async () => {
    // post() shows only `output`: a 400 { error } or a failed request must not end without a word
    try {
      const r = await ctx.post('/api/ledger/open', { group: pick });
      if (r && r.error) alert('⚠️ ' + r.error);
    } catch (e) { alert('⚠️ Cannot open the ledger: ' + String((e && e.message) || e)); }
    body._ck = null;
    renderChecklist(true);
  });
  body.querySelectorAll('[data-sopen]').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault(); e.stopPropagation();
    const openFull = (k) => { if (drawer) ctx.closeLog(); ctx.selected = k; ctx.renderList(); ctx.renderDetail(true); };
    // a PR number of a Merge row opens the plan on its Plan tab
    if (a.dataset.ptab && ctx.prTab) ctx.prTab[a.dataset.sopen] = a.dataset.ptab;
    // a plan link of a sprint table row opens the peek; the other plan links open the full page
    if (a.dataset.peekSprint) openPeek(body, a.dataset.sopen, a.dataset.peekSprint, openFull);
    else openFull(a.dataset.sopen);
  }));
  // a ticket number of a Merge row opens its sprint in the checklist tab
  body.querySelectorAll('[data-ck-tk-sprint]').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault(); e.stopPropagation();
    if (drawer) ctx.closeLog();
    showSprint(pick, a.dataset.ckTkSprint);
  }));
  ctx.bindJumpCard(body);
  ctx.bindSprintBox(body, pick);
  bindCkSearch(body, () => { body._ck = null; renderChecklist(true); });
  }
}
/**
 * Paints the lead tabs (ckChatTabsHtml()) of the conductor `K` of group `pick` into the tab row of the dock (dock.js),
 * right after the group tab, and the conductor bar (`ckcond`, only in the conductor chat) into the row `ckchats` (data-c)
 * above the chat: the state, the switch and ⚙ on one line. While the settings popover is open, the bar does not paint
 * or move (that would close the popover).
 */
function paintCkChats(K, pick, body) {
  const lead = ctx.ckChat && !ctx.ckChat.all ? ctx.ckChat : null;   // All groups is not a lead tab
  setDockLeads(ctx.ckChatTabsHtml(K, lead), !!lead, pick);
  const el = dock.pn?.ch?.$('ckchats');
  const bar = dock.pn?.ch?.$('ckcond');
  // an open settings popover keeps the bar: a move or a new paint closes it; its close paints again (bindCkCond)
  if (!bar || bar.querySelector('#ckCondSet:popover-open')) return;
  if (el && el._bar !== bar) { el._bar = bar; el.append(bar); }
  // the conductor bar is only in the conductor chat (a lead chat has no ckcond part)
  const b = ctx.ckCondBarHtml(K);
  if (el) el.hidden = !b;
  if (bar._h === b) return;
  bar._h = b;
  bar.innerHTML = b;
  bar.hidden = !b;
  bindCkCond(bar, pick, body);
}
/**
 * Binds the conductor bar `bar` of group `pick`: the on/off switch and the validation rounds post to /api/conductor and
 * paint the checklist `body` again; the fold keeps its state over a new paint.
 */
function bindCkCond(bar, pick, body) {
  const save = async (data, what) => {
    try {
      const r = await ctx.post('/api/conductor', { group: pick, ...data });
      if (r && r.error) alert('⚠️ ' + r.error);
    } catch (e) { alert('⚠️ Cannot save the ' + what + ': ' + String((e && e.message) || e)); }
    body._ck = null;
    renderChecklist(true);
  };
  const cond = bar.querySelector('#ckCond'), rounds = bar.querySelector('#ckRounds');
  if (cond) cond.addEventListener('change', () => save({ on: cond.checked }, 'conductor switch'));
  if (rounds) rounds.addEventListener('change', () => save({ maxRounds: rounds.value === 'ask' ? null : +rounds.value }, 'validation rounds'));
  // the Lead history button: the dialog of every past lead session of the group (lead-history.js)
  bar.querySelector('[data-lh-open]')?.addEventListener('click', () => openLeadHistory(pick));
  bar.querySelector('[data-sh-open]')?.addEventListener('click', () => openShadowView(pick));
  const shadowBox = bar.querySelector('#ckShadow');
  if (shadowBox) shadowBox.addEventListener('change', () => save({ shadow: shadowBox.checked ? 'codex' : null }, 'shadow switch'));
  const leadAuto = bar.querySelector('#ckLeadAuto');
  if (leadAuto) leadAuto.addEventListener('change', () => save({ leadAuto: leadAuto.checked }, 'lead chat mode'));
  // the token limit: thousands in the field, tokens in the post; the server refuses a value out of its range
  const fresh = bar.querySelector('#ckFresh');
  if (fresh) fresh.addEventListener('change', () => {
    const k = Number(fresh.value);
    if (fresh.value === '' || !Number.isFinite(k)) return;
    return save({ freshAtTokens: Math.round(k * 1000) }, 'token limit');
  });
  const boardBtn = bar.querySelector('#ckBoard');
  // the board form: Cancel changes nothing, an empty answer removes the board; a refused save shows in the form
  if (boardBtn) boardBtn.addEventListener('click', () => openBoardForm(pick, boardBtn.dataset.board || '', async (board) => {
    try {
      const r = await ctx.post('/api/conductor', { group: pick, board });
      if (r && r.error) return r.error;
    } catch (e) { return 'Cannot save the board: ' + String((e && e.message) || e); }
    body._ck = null;
    renderChecklist(true);
    return '';
  }));
  // the PO logins form: Cancel changes nothing, an empty answer removes them all; a refused save shows in the form
  const trustBtn = bar.querySelector('#ckTrusted');
  if (trustBtn) trustBtn.addEventListener('click', () => openTrustedForm(pick, trustBtn.dataset.trusted || '', async (logins) => {
    try {
      const r = await ctx.post('/api/questions/trusted', { group: pick, trustedLogins: logins });
      if (!r || !r.ok) return (r && (r.error || r.output)) || 'Cannot save the PO logins.';
    } catch (e) { return 'Cannot save the PO logins: ' + String((e && e.message) || e); }
    body._ck = null;
    renderChecklist(true);
    return '';
  }));
  bar.querySelectorAll('details[data-ckfold]').forEach((el) => el.addEventListener('toggle', () => ctx.ckFolds.set(el.dataset.ckfold, el.open)));
  // the settings popover opens under its ⚙ button, right-aligned to it; when it closes, the bar paints the news it held back
  const set = bar.querySelector('#ckCondSet'), gear = bar.querySelector('.ck-cond-gear');
  if (set && gear) {
    set.addEventListener('beforetoggle', (e) => {
      if (e.newState !== 'open') return;
      const r = gear.getBoundingClientRect();
      set.style.top = Math.round(r.bottom + 4) + 'px';
      set.style.right = Math.max(8, Math.round(window.innerWidth - r.right)) + 'px';
    });
    set.addEventListener('toggle', (e) => { if (e.newState === 'closed') { bar._h = null; const row = bar.parentElement; if (row) row._h = null; renderChecklist(true); } });
  }
}
/**
 * Opens the board form of `group` (#boarddlg, built like #grpdlg): one field with the board `current` as owner/number.
 * Save gives the trimmed text, or null for an empty field, to `save`, which gives '' when it saved or the error text to
 * show in the form. Cancel and Esc close it and save nothing. The group and the board are escaped.
 */
function openBoardForm(group, current, save) {
  const D = ctx.byId('boarddlg');
  D.innerHTML = '<form id="boardform" class="grpform"><h3 id="boarddlgt">GitHub board of ' + ctx.esc(group) + '</h3>' +
    '<label class="grpf-name">Board <input id="boardval" maxlength="60" placeholder="owner/number" autocomplete="off" spellcheck="false" value="' +
      ctx.escA(current) + '" aria-describedby="boardhint"></label>' +
    '<p class="hint" id="boardhint">The owner and the number of a GitHub Projects board, for example example/1. Empty: no board.</p>' +
    '<p class="bad" id="boarderr" hidden></p>' +
    '<div class="grpf-acts"><button type="button" id="boardcancel">Cancel</button><button class="primary" type="submit">Save</button></div></form>';
  ctx.byId('boardcancel').addEventListener('click', () => D.close());
  ctx.byId('boardform').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = await save(ctx.byId('boardval').value.trim() || null);
    const errEl = ctx.byId('boarderr');
    if (err) { errEl.textContent = err; errEl.hidden = false; return; }
    D.close();
  });
  D.showModal();
  ctx.byId('boardval').select();
}
/**
 * Opens the PO logins form of `group` in #boarddlg (built like openBoardForm()): one field with the logins `current`
 * (comma separated). Save gives the list of logins (split at spaces, commas and semicolons) to `save`, which gives ''
 * when it saved or the error text to show in the form. Cancel and Esc close it and save nothing. All text is escaped.
 */
function openTrustedForm(group, current, save) {
  const D = ctx.byId('boarddlg');
  D.innerHTML = '<form id="trustform" class="grpform"><h3 id="boarddlgt">PO logins of ' + ctx.esc(group) + '</h3>' +
    '<label class="grpf-name">Logins <input id="trustval" maxlength="400" placeholder="ana-po, ben-po" autocomplete="off" spellcheck="false" value="' +
      ctx.escA(current) + '" aria-describedby="trusthint"></label>' +
    '<p class="hint" id="trusthint">GitHub logins, comma separated. Their 1A / 1B answers on a ticket count and go to the conductor, also when GitHub does not show them as members of the repo. Empty: none.</p>' +
    '<p class="bad" id="trusterr" hidden></p>' +
    '<div class="grpf-acts"><button type="button" id="trustcancel">Cancel</button><button class="primary" type="submit">Save</button></div></form>';
  ctx.byId('trustcancel').addEventListener('click', () => D.close());
  ctx.byId('trustform').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = await save(ctx.byId('trustval').value.split(/[\s,;]+/).filter(Boolean));
    const errEl = ctx.byId('trusterr');
    if (err) { errEl.textContent = err; errEl.hidden = false; return; }
    D.close();
  });
  D.showModal();
  ctx.byId('trustval').select();
}
/**
 * Opens the "Group these repos" form for the projects of `client` that have no group: a name and one ticked box per project.
 * Create saves the group through POST /api/registry (the save of ⚙ Settings) and shows the new checklist.
 */
function openGroupForm(client) {
  const names = ctx.state.filter((s) => s.client === client && !s.group).map((s) => s.name);
  const D = ctx.byId('grpdlg');
  D.innerHTML = '<form id="grpform" class="grpform"><h3 id="grpdlgt">Group these repos</h3>' +
    '<p class="dim">They get one checklist together: what needs you, each ticket across the repos, and the goals.</p>' +
    '<label class="grpf-name">Name <input id="grpname" required maxlength="40" pattern="[A-Za-z0-9._\\-]{1,40}" value="' +
      ctx.escA(ctx.groupNameFor(client)) + '" aria-describedby="grpnamehint"></label>' +
    '<p class="hint" id="grpnamehint">1 to 40 letters, digits, dots, dashes or underscores.</p>' +
    names.map((n) => '<label class="grpf-pick"><input type="checkbox" value="' + ctx.escA(n) + '" checked> ' + ctx.esc(n) + '</label>').join('') +
    '<p class="bad" id="grperr" hidden></p>' +
    '<div class="grpf-acts"><button type="button" id="grpcancel">Cancel</button><button class="primary" type="submit">Create group</button></div></form>';
  ctx.byId('grpcancel').addEventListener('click', () => D.close());
  ctx.byId('grpform').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = ctx.byId('grpname').value.trim().toLowerCase();
    const picked = [...D.querySelectorAll('.grpf-pick input:checked')].map((b) => b.value);
    const errEl = ctx.byId('grperr');
    if (!picked.length) { errEl.textContent = 'Tick at least one repo.'; errEl.hidden = false; return; }
    try {
      const r = await ctx.saveGroups(picked, name);
      if (!r.ok) { errEl.textContent = r.error || r.output || 'Cannot save the group.'; errEl.hidden = false; return; }
      // a warning of another project (for example a root that is gone) is shown, but the group is saved
      if (r.warnings && r.warnings.length) alert('⚠️ ' + r.warnings.join('\n'));
    } catch (err) { errEl.textContent = 'Cannot save the group: ' + String((err && err.message) || err); errEl.hidden = false; return; }
    D.close();
    ctx.checkGroup = name;
    try { localStorage.setItem('dash-check-group', name); } catch {}
    await ctx.refresh();
    showChecklist(name);
  });
  D.showModal();
  ctx.byId('grpname').select();
}


export { CK_DRAWER, ckDrawer, showDockChat, showAllChat, showChecklist, showSprint, renderChecklist, markDockPlan, paintCkChats, bindCkCond, openBoardForm, openTrustedForm, openGroupForm };
