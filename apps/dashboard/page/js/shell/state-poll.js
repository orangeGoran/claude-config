import { applyMuteLocal } from './scope.js';
import { applyArchiveLocal, archiveLocal, pinLocal } from '../chat-archive.js';

let ctx;
// the X-State-Sig of ctx.lastStateRaw, and the answer of an unchanged state
let shownSig = '';
const SAME = '{"same":true}';
/** Connects ctx.state polling to the page. */
export function initStatePoll(context) { ctx = context; }

// A cold /api/state builds every plan in every project and can take ~9s — far longer
// than the 5s tick. Without this guard the ticks pile up and their responses can land
// out of order, repainting the list from a stale payload.
export async function refresh() {
  if (ctx.ticking) return;
  ctx.ticking = true;
  try { await refreshOnce(); } finally { ctx.ticking = false; }
}
export async function refreshOnce() {
  const { connMsg, byId, selectionLive, muteLocal, scopeValid, scopeHas, scopeFor, knownPr, byLastActive, detailTyping, drawScopeBtn, renderChatSide, drawScopeMenu, checkAlerts, revealInSide, renderList, scrollToSelected, tabsPrune, find, drawSessionTabs, paletteOpen, paletteDraw, detailSig, renderDetail, renderEmptyDetail, renderBoard, routerState, projLook, insState, insPrKey, renderInsights, openGuide, renderBar, paintSync, loadLog, renderChecklist } = ctx;
  const { saveScope, saveTabs } = ctx;
  // This used to be a bare unguarded await on fetch('/api/state'). A rejected
  // fetch (the server restarts under launchd --watch) or any non-200 made the very
  // first refresh() throw, so renderList() never ran even once and the page sat on
  // its static markup — an empty sidebar that looks exactly like "no plans".
  let raw, sig = shownSig;
  try {
    // the last finished build at once; the server makes a new one in the background for the next tick
    // `since` names the state that the page shows: when nothing changed, the answer is one line
    const res = await fetch('/api/state?stale=1' + (ctx.lastStateRaw && shownSig ? '&since=' + shownSig : ''));
    if (!res.ok) throw new Error('HTTP ' + res.status);
    raw = await res.text();
    if (raw === SAME) raw = ctx.lastStateRaw;
    else sig = res.headers?.get('x-state-sig') || '';
  } catch (e) {
    connMsg('reconnecting… ' + String((e && e.message) || e));
    if (!ctx.firstPaint) byId('side').innerHTML =
      '<div class="dim" style="padding:14px">waiting for the server…</div>';
    return; // leave ctx.lastStateRaw alone: a failed tick must not suppress the next good one
  }
  byId('clock').textContent = new Date().toLocaleTimeString();
  // Most ticks carry a byte-identical payload, and repainting one of those is
  // pure destruction: it rebuilds the whole list and detail pane and throws away
  // the user's selection. Repaint only on a real change, and if something is
  // selected right now, leave it alone and take the change on a later tick.
  // The very first paint always goes through — there is nothing to protect yet,
  // and a stray selection must not be able to leave the dashboard blank.
  if (raw !== ctx.lastStateRaw && (!ctx.firstPaint || !selectionLive())) {
    let next;
    try {
      next = JSON.parse(raw);
      if (!Array.isArray(next)) throw new Error('expected an array of projects');
    } catch (e) {
      // e.g. the 500 path returning {error}. Report it and keep lastStateRaw unset,
      // so a later good payload still repaints instead of being deduped away.
      connMsg('bad /api/state payload — ' + String((e && e.message) || e));
      return;
    }
    ctx.state = next;
    // a bell save of the last 15 s wins over an answer that started before it, until the server state agrees
    applyMuteLocal(ctx.state, muteLocal, Date.now());
    // an archive click of the last 15 s wins the same way, so the row does not jump back
    applyArchiveLocal(ctx.state, archiveLocal, Date.now());
    applyArchiveLocal(ctx.state, pinLocal, Date.now(), 'pinned');
    // a picked project or group that is gone falls back to all projects; the next syncUrl() replaces the URL
    const sv = scopeValid(ctx.projScope, ctx.state);
    if (sv !== ctx.projScope) { ctx.projScope = sv; saveScope(); }
    // the open plan left the pick (its project left the picked group): the pick follows the plan, as when it opens
    const sp = ctx.selected && ctx.state.find((s) => s.plans.some((pl) => s.name + '/' + pl.slug === ctx.selected) || (s.worktrees || []).some((w) => s.name + '/' + w.slug === ctx.selected)
      || (!!s.upgradeChat && s.name + '/' + s.upgradeChat.slug === ctx.selected) || (s.chats || []).some((c) => s.name + '/' + c.slug === ctx.selected));
    if (sp && !scopeHas(ctx.projScope, sp.name, ctx.state)) { ctx.projScope = scopeFor(ctx.projScope, sp.name, ctx.state); saveScope(); }
    ctx.plans = ctx.state.flatMap((proj) => proj.plans.map((p) => ({
      ...p, pr: p.pr || knownPr[proj.name + '/' + p.slug] || null, project: proj.name, client: proj.client,
      hasPipeline: proj.hasPipeline, fastLaunch: !!proj.fastLaunch, modes: proj.modes, launchers: proj.launchers, issuesUrl: proj.issuesUrl,
      prError: proj.prError,
      // no `group` here: a row with a group is a conductor chat (chatNoPlan() of features/chat/panel.js)
      // a part of the row, so a changed count or state of the sprint draws an open plan again (detailSig())
      sprintInfo: ctx.planSprintInfo(p, (proj.chatsInfo || {}).sprints),
    })));
    // a worktree item looks like a plan to the PR tabs: key, slug ("wt.<name>"), file, title, pr
    ctx.wts = ctx.state.flatMap((proj) => (proj.worktrees || []).map((w) => {
      const key = proj.name + '/' + w.slug;
      return { ...w, kind: 'wt', key, file: w.name, title: w.pr ? w.pr.title : w.branch || w.name,
        pr: w.pr || knownPr[key] || null, worktree: true, wtPath: w.path, tags: [], status: null,
        project: proj.name, client: proj.client, issuesUrl: proj.issuesUrl, prError: proj.prError };
    }).sort((a, b) => (b.agent === 'working') - (a.agent === 'working')   // working first, then the latest active
      || (Date.parse(b.lastActive || b.committedAt) || 0) - (Date.parse(a.lastActive || a.committedAt) || 0)));
    // the chat of the last bootstrap upgrade run (💬 on the project row): an item with a session but no plan file
    // its PR (from the PR list, with state and base) gets the same PR view and Files tab as a worktree's
    ctx.ups = ctx.state.flatMap((proj) => proj.upgradeChat ? [((u, key) => ({ ...u, kind: 'upgrade', key, file: u.slug,
      title: u.pr && u.pr.title || 'bootstrap upgrade ' + u.hash.slice(0, 8), pr: (u.pr && u.pr.state ? u.pr : null) || knownPr[key] || null,
      wtPath: u.worktree, worktree: false, sessions: [{ id: u.session }], tags: [], status: null,
      project: proj.name, client: proj.client, issuesUrl: proj.issuesUrl, prError: proj.prError }))(proj.upgradeChat, proj.name + '/' + proj.upgradeChat.slug)] : []);
    // the project chats of the ⌘N sheet: a chat in the repo root with no plan file and no PR
    ctx.pcs = ctx.state.flatMap((proj) => (proj.chats || []).map((c) => ({ ...c, kind: 'chat', key: proj.name + '/' + c.slug, file: c.slug,
      worktree: false, sessions: [], tags: [], status: null, pr: null,
      project: proj.name, client: proj.client, issuesUrl: proj.issuesUrl, prError: proj.prError }))).sort(byLastActive);
    for (const p of [...ctx.plans, ...ctx.wts, ...ctx.ups, ...ctx.pcs]) if (p.pr) knownPr[p.key] = p.pr;
    // don't clobber the pane (and steal focus) while the user is typing or ticking in it; a clicked radio (the Lane switch) is no typing
    const typing = byId('detail').contains(document.activeElement) && detailTyping(document.activeElement);
    drawScopeBtn();   // the picker label and the ⚡ button follow the state
    renderChatSide();   // the 💬 count and the open Chats side view follow the state
    if (byId('scopemenu').matches(':popover-open')) drawScopeMenu();   // an open picker list keeps its counts current
    checkAlerts();
    // a link with ?sel= opens a plan that may sit in a folded project or far down the list
    const reveal = !ctx.firstPaint && ctx.selected;
    if (reveal) revealInSide(ctx.selected);
    renderList();
    if (reveal) scrollToSelected();
    // a tab goes only when its project is in the state and its plan is not; the dots follow the state
    const kept = tabsPrune(ctx.sessionTabs, (k) => !!find(k), ctx.state.map((s) => s.name));
    if (kept.length !== ctx.sessionTabs.length) { ctx.sessionTabs = kept; saveTabs(); }
    drawSessionTabs();
    if (paletteOpen()) paletteDraw(true);   // an open palette lists the plans of this state; the picked row stays picked
    // only a change of the open item draws its view again: a tick of another plan's run (its token count) does not
    if (ctx.selected && !typing) { if (detailSig(ctx.selected, find(ctx.selected)) !== ctx.lastDetailSig) renderDetail(false); }
    else if (!ctx.selected) renderEmptyDetail();
    ctx.panes?.tick();   // a pane without the focus drops its gone tabs and draws a changed open item again
    renderBoard();
    // the chip colours follow projLook() of the new state; a state with the same colours keeps the page (and its tooltip)
    if (routerState.pageNow === 'insights') { projLook(''); if (ctx.projLookKey !== insState.insLookDrawn || insPrKey() !== insState.insPrDrawn) renderInsights(); }
    if (!ctx.firstPaint && !ctx.state.length && !byId('onb').classList.contains('open')) {
      let closed = null;
      try { closed = sessionStorage.getItem('dash-guide-closed'); } catch {}
      if (!closed) openGuide(0);
    }
    renderBar();
    paintSync();
    ctx.lastStateRaw = raw;   // only once a full repaint has actually landed
    shownSig = sig;
    ctx.firstPaint = true;
  }
  connMsg('');
  if (ctx.logKey) loadLog();
  // every good tick: the chain changes with each run and PR, and an edit of ledger.md does not change /api/state
  renderChecklist();
}
