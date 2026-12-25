import { ARCHIVE_ICON } from '../../page/js/chat-archive.js';
import { setReview } from '../../page/js/shell/view.js';
import { icon } from '../../page/js/icons.js';
import { planFactsHtml } from './plan-head.js';
import { hideSideNarrow } from '../../page/js/shell/activity-bar.js';
let ctx;
export function initPlanDetail(operations) { ctx = operations; }

/** Draws the open item (`ctx.selected`) into the view `v` (shell/view.js): the plan, its PR tabs, a worktree, an upgrade
 *  or a project chat head. A view that has no focus (the other pane, shell/panes.js) draws its own key `v.key`.
 *  `loadPlan` loads the plan text and the PR again. */
/** Draws the checklist tab `p` (shell/ck-tab.js) into the view `v`: the sprints of its group (the head with the search
 *  box, the sprint pills, the sprint cards, the history and the goals). "Needs you now" and the conductor chat are in the
 *  conductor dock (features/checklist/dock.js), so the tab has no chat of its own. The focused view paints through
 *  renderChecklist() (`byUser`: the owner opened it, so it paints a new answer) and makes the tab's group the dock's group.
 *  A view without the focus keeps its last drawing; it paints again when its pane gets the focus (shell/panes.js focusPane()). */
function drawChecklistTab(p, v, focused, byUser) {
  v.prDraw = null;
  setReview(v, false);
  ctx.markDetailProject(null, v);
  const d = v.root;
  if (!(d.firstElementChild && d.firstElementChild.classList.contains('ckmain'))) {
    d.innerHTML = '<div class="ckmain"><span class="dim">loading…</span></div>';
    d._ck = null;
  }
  if (!focused) return ctx.panes?.syncChat(v, null);
  ctx.syncChat(null);
  ctx.checkGroup = p.ckGroup;   // renderChecklist() paints the group of ckPick(): the group of this tab
  ctx.drawHdTabs(null, v);
  ctx.renderChecklist(byUser);
}

export async function renderDetail(loadPlan, v = ctx.view) {
  const { applyView, routerState, setPage, find, detailSig, scopeOpenSwitch, scopeSet, syncUrl, paintMergedCard, renderEmptyDetail, tabsPreview, tabsOpen, scopeHas, saveTabs, touchTab, drawSessionTabs, markDetailProject, mdState, planIssues, prTab, localOnly, syncChat, drawHdTabs, renderProjectChatDetail, renderPrTab, renderLocalTab, renderWtDetail, renderUpgradeDetail, modeOf, esc, outOf, escA, autoChips, planOpen, byId, projPill, inline, filesBtn, moreOpen, STATUSES, TAG_SUGGESTIONS, mergedLine, fastLaneSwitch, bindPrTabs, saveMetaFor, pickMode, renderBar, renderList, laneSaves, openLauncherSetup, starting, inLine, openLog, post, cleanupRun, clearRun, notStarted, showLaunchError, openRunLink, scoutAct, VSC_OPEN, lineWhy, waitsForAnswer, afterLaunch, startNow, laneSaved, picked, archive, slotWaiting, prData, drawBarAction, drawPr, busy, loadPr, planCache, md, copyText, ticketUrl } = ctx;
  // the focused view draws the open item (ctx.selected) and does the page-wide work; a pane without the focus
  // (shell/panes.js) draws the key of its own view and leaves the URL, the tabs, the pick and the chat of the page alone
  const focused = v === ctx.view, key = focused ? ctx.selected : v.key;
  // the owner opened an item (not a state tick): on a phone the open side bar covers it
  if (focused && loadPlan && key) hideSideNarrow();
  // 4A: a tab lives in one pane. A key that is a tab of the other pane opens there; this pane keeps its open item
  const owner = focused && ctx.panes?.owner(key);
  if (owner) return ctx.panes.open(owner, key, loadPlan, v.key ?? null);
  if (focused) {
    applyView();
    // every way to open a plan ends here: a plan opened from Insights switches to the Dashboard
    if (key && routerState.pageNow !== 'dashboard') setPage('dashboard');
  }
  v.key = key ?? null;
  const p = find(key);
  v.sig = detailSig(key, p);   // a state tick skips the next drawing while this stays the same
  ctx.panes?.mark(v, p);
  if (!focused) {
    if (!p) return ctx.panes?.empty(v);
  } else {
    // a plan of another project (an alert, a link, the palette, Back) switches the pick to its project; a redraw of the
    // same plan never does. Before syncUrl(), so the URL holds the new pick
    // a checklist tab picks its group, as showChecklist() does (all projects and a project of the group keep the pick)
    const sw = !p ? null : p.kind === 'ck' ? (ctx.projScope && ctx.projScope !== 'group:' + p.ckGroup && (ctx.state.find((s) => s.name === ctx.projScope) || {}).group !== p.ckGroup ? 'group:' + p.ckGroup : null)
      : scopeOpenSwitch(ctx.projScope, ctx.scopeKey, p.key, p.project, ctx.state);
    ctx.scopeKey = p ? p.key : null;
    if (sw !== null) scopeSet(sw);
    syncUrl();
    if (!p) { ctx.tabPreviewNext = false; paintMergedCard(null); return renderEmptyDetail(undefined, v); }
    // every way to open a plan ends here, so this one place adds its tab
    const was = ctx.sessionTabs, wasPreview = ctx.previewTab, look = ctx.tabPreviewNext;
    ctx.tabPreviewNext = false;
    // a preview tab that the pick hides stays open as a kept tab: the next look must not close it out of sight
    const pv = ctx.previewTab && find(ctx.previewTab);
    if (look && pv && !scopeHas(ctx.projScope, pv.project, ctx.state)) ctx.previewTab = null;
    // a checklist tab is pinned (features/tabs/session-tabs.js): never a preview tab, so a look cannot replace it
    if (look && p.kind !== 'ck') ({ tabs: ctx.sessionTabs, preview: ctx.previewTab } = tabsPreview(ctx.sessionTabs, ctx.previewTab, p.key));
    else ctx.sessionTabs = tabsOpen(ctx.sessionTabs, p.key);
    if (ctx.sessionTabs !== was || ctx.previewTab !== wasPreview) saveTabs();
    touchTab(p.key);
    drawSessionTabs();
    paintMergedCard(p);
  }
  if (p.kind === 'ck') return drawChecklistTab(p, v, focused, !!loadPlan);
  markDetailProject(p.project, v);
  mdState.issues = planIssues(p.project, p.issuesUrl);
  let tab = prTab[p.key] || 'plan';
  // the Ask tab is now the chat panel: an old ?tab=ask link opens it beside the diff
  if (tab === 'ask') prTab[p.key] = tab = p.pr ? 'files' : 'plan';
  if (tab === 'pr') prTab[p.key] = tab = 'plan';   // the plan and its PR are one tab
  if (tab !== 'plan' && !p.pr && !(tab === 'files' && localOnly(p))) tab = 'plan';
  // the window title follows the focused pane only
  if (focused) { syncChat(p); drawHdTabs(p, v); } else ctx.panes?.syncChat(v, p);
  // a project chat: its header, or Files (the files the chat changed in the repo root)
  if (p.kind === 'chat') { if (tab === 'files') return renderLocalTab(p, v); v.prDraw = null; return renderProjectChatDetail(p, v); }
  if (tab !== 'plan') return p.pr ? renderPrTab(p, tab, loadPlan, v) : renderLocalTab(p, v);
  v.prDraw = null;
  if (p.kind === 'wt') return renderWtDetail(p, loadPlan, v);
  if (p.kind === 'upgrade') return renderUpgradeDetail(p, loadPlan, v);
  // a proposal launches nothing until it is confirmed and planned
  const launcherModes = p.status !== 'proposed' && !p.hasPipeline && !p.archived
    ? ((p.launchers || []).length ? `
    <div class="modes"><b>Launcher:</b>
      ${p.launchers.map((l, i) => '<label><input type="radio" name="m" value="' + i + '" ' +
        (String(modeOf(p)) === String(i) ? 'checked' : '') + '>' +
        esc(l.label || 'launcher ' + (i + 1)) + '</label>').join('')}
      <button data-v="editL">${icon('settings')}edit launchers</button></div>` : `
    <div class="modes"><b>No launcher configured for ${esc(p.project)} yet.</b>
      <button data-v="editL" class="primary">${icon('settings')}Set up launcher</button></div>`)
    : '';
  const pipelineModes = p.status !== 'proposed' && p.hasPipeline && !p.archived &&
    ((!p.run && !p.live) || (!p.live && outOf(p) === 'failed')) ? `
    <div class="modes"><b>Where to stop:</b>
      ${(p.modes || []).map((m) => '<label><input type="radio" name="m" value="' + escA(m.id) + '" ' +
        (modeOf(p) === m.id ? 'checked' : '') + '>' + esc(m.label) + '</label>').join('')}</div>` : '';
  const withPr = !!p.pr;
  const badges = '<div class="badges">' + autoChips(p) + '</div>';
  const lastStep = p.run && p.run.lastEvent ? '<div class="laststep">last: ' + esc(p.run.lastEvent.slice(0, 200)) + '</div>' : '';
  // the usage limit that stopped or changed the run (runLimit() of core/watch.mjs)
  const limitLine = p.run && p.run.limit ? '<div class="laststep">' + icon('warn') + esc(p.run.limit) + '</div>' : '';
  // why the auto-resume after that limit does not start now (the row field resumeHeld, #394)
  const resumeLine = p.resumeHeld && !p.live ? '<div class="laststep">auto-resume waits: ' + esc(p.resumeHeld) + '</div>' : '';
  // why a plan that is ready does not start now (a plan in line says it on its In line button)
  const waitLine = !p.run && !p.launch && slotWaiting(p) ? '<div class="laststep">not started: ' + esc(lineWhy(p)) + '</div>' : '';
  // the sprint and the tickets of the plan (its Sprint and Tickets lines) under the title (planFactsHtml() of ./plan-head.js)
  const tickets = (p.tickets || []).map((t) => ({ t, url: ticketUrl(t, p.issuesUrl) }));
  const planFold = '<details class="planfold" data-v="planfold" ' + (planOpen.has(p.key) ? 'open' : '') + '><summary>Show the full plan</summary>' +
    '<div class="planview"><div class="mdc" data-v="planmd">loading plan…</div></div></details>';
  v.root.innerHTML = `
    <div class="dhead"><div class="dtitle">
      <div class="crumb">${esc(p.client)} / ${projPill(p.project)}${esc(p.project)}</div>
      <div class="dname">${inline(p.title)}</div>
      <h2 class="fname dfile">${p.file}</h2></div>
      <div class="btns" data-v="actions"></div></div>
    ${planFactsHtml(p, tickets, esc, escA)}
    ${withPr ? '<div class="prtabsrow"><div class="prtabs">' + filesBtn(p) + '</div><span class="btns" data-v="ract"></span></div>'
    : (localOnly(p) ? '<div class="prtabsrow"><div class="prtabs">' + filesBtn(p) + '</div></div>' : '') + badges}
    <div data-v="morebox" ${moreOpen.has(p.key) ? '' : 'hidden'}>
    ${withPr ? badges + lastStep + limitLine + resumeLine : ''}
    <div class="metabox"><b>Status:</b>
      <select data-v="stSel"><option value="">—</option>
        ${STATUSES.map((s) => '<option ' + (p.status === s ? 'selected' : '') + '>' + s + '</option>').join('')}
      </select>
      <b>Tags:</b><span data-v="tagRow" class="chiprow">
        ${p.tags.map((t) => '<span class="chip x" data-del="' + escA(t) + '">' + esc(t) + icon('x', 'after') + '</span>').join('')}</span>
      <input data-v="tagIn" list="${v.id('tagOpts')}" placeholder="+ add tag ⏎" size="12">
      <datalist id="${v.id('tagOpts')}">${TAG_SUGGESTIONS.map((t) => '<option>' + t + '</option>').join('')}</datalist>
    </div>
    <div data-v="sessbox"></div>
    ${withPr ? planFold : ''}
    </div>
    ${mergedLine(p)}
    ${p.summary ? '<div class="summary">' + icon('idea') + esc(p.summary) + '</div>'
      : p.summarizing ? '<div class="summary dim">' + icon('spark') + 'plain-language summary is being generated…</div>' : ''}
    ${withPr ? '' : lastStep + limitLine + resumeLine}${waitLine}
    ${p.live ? '' : launcherModes}${pipelineModes}${fastLaneSwitch(p)}
    ${!p.pr && p.prError ? '<div class="ghhint">PRs are not shown: ' + esc(p.prError) + '. Run <code>' +
      (/not installed/.test(p.prError) ? 'brew install gh &amp;&amp; gh auth login' : 'gh auth login') + '</code> in a terminal.</div>' : ''}
    ${withPr ? '<div data-v="prview" class="pvpr"></div>' : planFold}`;
  setReview(v, false);
  bindPrTabs(p, v);
  v.root.querySelectorAll('.dfacts [data-tkt]').forEach((el) => el.addEventListener('click', (e) => { e.preventDefault(); openRunLink(p, el.dataset.tkt); }));
  v.root.querySelectorAll('[data-dspr]').forEach((el) => el.addEventListener('click', () => ctx.showSprint((ctx.state.find((s) => s.name === p.project) || {}).group, el.dataset.dspr)));
  v.$('planfold').addEventListener('toggle', () =>
    v.$('planfold').open ? planOpen.add(p.key) : planOpen.delete(p.key));
  v.$('stSel').addEventListener('change', () => saveMetaFor(p, v.$('stSel').value || null, p.tags));
  v.$('tagIn').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.value.trim())
      saveMetaFor(p, p.status, [...p.tags, e.target.value.trim()]);
  });
  v.root.querySelectorAll('[data-del]').forEach((el) =>
    el.addEventListener('click', () => saveMetaFor(p, p.status, p.tags.filter((t) => t !== el.dataset.del))));
  v.root.querySelectorAll('input[name=m]').forEach((el) =>
    el.addEventListener('change', () => { pickMode(p, el.value); renderBar(); renderList(); }));
  v.root.querySelectorAll('input[name=fl]').forEach((el) =>
    el.addEventListener('change', () => laneSaves.set(p.key, { project: p.project, slug: p.slug, lane: el.value })));
  const editL = v.$('editL');
  if (editL) editL.addEventListener('click', () => openLauncherSetup(p.project));
  // state-aware actions: primary buttons only; the rest behind "⋯ more"
  const A = v.$('actions');
  const moreWrap = document.createElement('span');
  moreWrap.style.cssText = 'display:none;gap:8px;flex-wrap:wrap';
  /** A button label: the icon `name` of icons.js and the text (escaped). */
  const ib = (name, text) => ({ html: icon(name) + esc(text) });
  const btn = (label, fn, cls, parent) => {
    const b = document.createElement('button');
    if (label.html) b.innerHTML = label.html; else b.textContent = label;
    if (cls) b.className = cls;
    b.addEventListener('click', fn); (parent || A).appendChild(b);
    return b;
  };
  const stt = p.live ? 'live'
    : starting(p) ? 'starting'
    : inLine(p) ? 'inline'
    : p.run ? (outOf(p) === 'needs-you' ? 'review' : 'stuck')
    : 'fresh';
  const rep = () => openLog(p.key, 'report');
  const log = () => openLog(p.key, 'log');
  const usage = () => openLog(p.key, 'run-usage');
  const vsc = () => post('/api/vscode', { project: p.project, slug: p.slug });
  const clean = () => p.hasPipeline ? cleanupRun(p) : clearRun(p);
  // ■ Stop: ends the run's processes; a pipeline run keeps its worktree and report, so ▶ Resume continues it
  const stopRun = () => confirm('Stop the run of "' + p.slug + '"?\n\nIts sessions end now. The worktree, the report and the log stay.'
    + (p.hasPipeline ? ' Resume continues the run later.' : '')) && post('/api/stop-run', { project: p.project, slug: p.slug }, true);
  const launchNow = () => post('/api/launch-generic',
    { project: p.project, slug: p.slug, launcher: +modeOf(p) }, true);
  // a held plan cannot launch (the server answers 409): its ▶ Release comes first
  const launchBtn = () => p.hold || btn(ib('play', 'Launch'), async () => {
    if (!(await laneSaved(p))) return;
    picked.delete(p.key); renderBar();
    post('/api/launch', { project: p.project, items: [{ slug: p.slug, mode: modeOf(p) }] }).then(afterLaunch);
  }, 'primary');
  // Resume continues the worktree: a stopped plan with no worktree and no PR starts again from the beginning
  const resumeBtn = (cls) => !p.worktree && !p.pr ? launchBtn()
    : btn(ib('refresh', 'Resume'), () => post('/api/resume', { project: p.project, slug: p.slug, mode: modeOf(p) }).then(afterLaunch), cls);
  if (notStarted(p)) btn(ib('warn', 'Why it didn’t start'), () => showLaunchError(p), 'danger');
  for (const l of (p.run && p.run.links) || []) {
    // the run's link to its own PR would open this tab: the GitHub button in the bar is the PR on the web
    if (p.pr && l.url.replace(/[/]+$/, '') === p.pr.url.replace(/[/]+$/, '')) continue;
    // a ticket link is a chip at the top already
    if (tickets.some(({ url }) => url && url.replace(/[/]+$/, '') === l.url.replace(/[/]+$/, ''))) continue;
    btn(l.label.replace(/^Ticket\s+(?=#)/i, ''), () => openRunLink(p, l.url), 'primary');
  }
  if (p.status === 'proposed' && !p.archived && stt === 'fresh') {
    btn(ib('check', 'Confirm: plan it'), () => scoutAct(p, 'confirm'), 'primary');
    btn(ib('x', 'Dismiss'), () => scoutAct(p, 'dismiss'), 'danger');
    btn(VSC_OPEN, vsc, null, moreWrap);
  } else if (stt === 'starting') {
    btn(ib('wait', 'Starting… setting up the worktree'), () => {}).disabled = true;
  } else if (stt === 'inline') {
    btn(ib('queue', 'In line #' + (p.launch.position || '?') + ' — ' + lineWhy(p)), () => {}).disabled = true;
    if (!p.hold) btn(ib('play', 'Start now'), () => startNow(p));
    btn(ib('x', 'Remove from line'), () => post('/api/unqueue', { project: p.project, slug: p.slug }, true), 'danger');
  } else if (p.archived) {
    btn(ib('back', 'Unarchive plan'), () => post('/api/unarchive', { project: p.project, slug: p.slug }, true));
    // an archived row has no p.run: a plan with no run log gets "(no run log)"
    if (p.hasPipeline) btn(ib('usage', 'Usage'), usage);
    btn(VSC_OPEN, vsc, null, moreWrap);
  } else if (p.hasPipeline) {
    if (stt === 'live') {
      // the worktree exists while the run works: its files are open to read in VS Code
      btn(ib('report', 'Report'), rep); btn(ib('log', 'Log'), log); btn(VSC_OPEN, vsc);
      btn(ib('stop', 'Stop'), stopRun, 'danger');
    } else if (stt === 'review') {
      btn(ib('report', 'Report'), rep); btn(ib('usage', 'Usage'), usage); btn(VSC_OPEN, vsc);
      // a run that stopped on questions continues after the answer (the skill says "the owner answers and resumes")
      if (waitsForAnswer(p)) resumeBtn('primary');
      btn(ib('log', 'Log'), log, null, moreWrap);
      btn(ib('trash', 'Clean up run'), clean, 'danger', moreWrap);
    } else if (stt === 'stuck') {
      btn(ib('report', 'Report'), rep); btn(ib('usage', 'Usage'), usage); btn(ib('log', 'Log'), log);
      resumeBtn();
      btn(VSC_OPEN, vsc, null, moreWrap);
      btn(ib('trash', 'Clean up run'), clean, 'danger', moreWrap);
    } else { // fresh: launch this one (it goes in the launch line when the queue is on), or queue it with others via the checkbox
      if (p.worktree) { btn(VSC_OPEN, vsc); btn(ib('trash', 'Clean up run'), clean, 'danger', moreWrap); }
      else {
        launchBtn();
        // a plan that waits for a run slot (a conductor go plan, met Waits for lines) can start now, past the gate
        if (!p.hold && slotWaiting(p)) btn(ib('play', 'Start now'), () => startNow(p));
        btn({ html: ARCHIVE_ICON + 'Archive plan → done/' }, () => archive(p), 'danger', moreWrap);
      }
    }
  } else {
    if (stt === 'live') {
      btn(ib('log', 'Log'), log); btn(ib('stop', 'Stop'), stopRun, 'danger'); btn(VSC_OPEN, vsc, null, moreWrap);
    } else if (stt === 'review') {
      btn(ib('log', 'Log'), log); btn(VSC_OPEN, vsc);
      btn(ib('trash', 'Clear run record'), clean, 'danger', moreWrap);
      btn({ html: ARCHIVE_ICON + 'Archive plan → done/' }, () => archive(p), 'danger', moreWrap);
    } else if (stt === 'stuck') {
      btn(ib('log', 'Log'), log);
      if ((p.launchers || []).length) btn(ib('play', 'Launch again'), launchNow);
      btn(VSC_OPEN, vsc, null, moreWrap);
      btn(ib('trash', 'Clear run record'), clean, 'danger', moreWrap);
    } else { // fresh
      if ((p.launchers || []).length) btn(ib('play', 'Launch now'), launchNow, 'primary');
      btn(VSC_OPEN, vsc, null, moreWrap);
      btn({ html: ARCHIVE_ICON + 'Archive plan → done/' }, () => archive(p), 'danger', moreWrap);
    }
  }
  // ▶ Release on a held plan (also one that ran since); ⏸ Hold on a plan that waits for a run slot (docs/plans-dashboard.md, "Launch queue")
  if (p.hold || slotWaiting(p))
    btn(p.hold ? ib('play', 'Release') : ib('pause', 'Hold'), () => {
      // a held plan leaves the ▶ Launch queued pick (the server refuses a batch with a held plan)
      if (!p.hold && picked.delete(p.key)) renderBar();
      post('/api/hold', { project: p.project, slug: p.slug, hold: !p.hold }, true);
    });
  // "⋯ more" also unfolds status, tags and session history: the plan tab opens on the summary
  const showMore = (on) => {
    moreWrap.style.display = on ? 'inline-flex' : 'none';
    v.$('morebox').hidden = !on;
    mb.innerHTML = icon('more') + (on ? 'less' : 'more');
  };
  const mb = btn(ib('more', 'more'), () => {
    moreOpen.has(p.key) ? moreOpen.delete(p.key) : moreOpen.add(p.key);
    showMore(moreOpen.has(p.key));
  });
  A.appendChild(moreWrap);
  showMore(moreOpen.has(p.key));
  // AI session history: reopen-the-chat + independent-evaluation commands
  if (p.sessions && p.sessions.length) {
    const box = document.createElement('div');
    box.className = 'metabox';
    box.style.flexDirection = 'column';
    box.style.alignItems = 'stretch';
    const last = p.sessions[p.sessions.length - 1];
    const addCmd = (label, cmd) => addCopyRow(box, label, cmd);
    addCmd('Reopen the latest session with its full history (ask it why it did things):',
      'cd ' + p.wtPath + ' && claude --resume ' + last.id);
    addCmd('Independent evaluation of what it produced (fresh reviewer, diff + transcript cross-check):',
      'cd ' + p.wtPath + ' && claude "Critically evaluate the uncommitted work here, produced '
      + 'by an automated session for the plan ' + p.file + '. Review the full diff for correctness, '
      + 'convention compliance, and test honesty (do the claimed tests exist and pass?). Then '
      + 'cross-check the transcript at ' + p.transcriptDir + '/' + last.id + '.jsonl for skipped '
      + 'steps, unverified claims, or decisions that deviate from the plan. Report findings ranked by severity."');
    const det = document.createElement('details');
    const sum = document.createElement('summary');
    sum.innerHTML = icon('history') + esc('AI session history — ' + p.sessions.length + ' session(s), latest '
      + new Date(last.mtime).toLocaleString());
    det.appendChild(sum);
    det.appendChild(box);
    v.$('sessbox').appendChild(det);
  }
  // the PR under the summary: what is loaded now, at once, so a repaint does not jump
  const prNow = () => v.key === p.key && v.$('prview') && (prTab[p.key] || 'plan') === 'plan';
  const prOld = withPr && (loadPlan || !prData[p.key] || prData[p.key].from !== JSON.stringify(p.pr));
  if (withPr && prData[p.key]) { drawBarAction(p, 'plan', v); drawPr(p, v); }
  else if (withPr) v.$('prview').innerHTML = '<div class="dim">loading PR #' + p.pr.number + '…</div>';
  if (prOld) {
    busy(true);
    loadPr(p).then(() => { if (prNow()) { drawBarAction(p, 'plan', v); drawPr(p, v); } }).finally(() => busy(false));
  }
  // full plan, folded under "Show the full plan", rendered as markdown
  if (loadPlan || !planCache[p.key])
    planCache[p.key] = await (await fetch('/api/plan?project=' + encodeURIComponent(p.project) + '&slug=' + encodeURIComponent(p.slug))).text();
  const pm = v.$('planmd');   // gone when another plan or tab opened while the text loaded
  if (pm && v.key === p.key) pm.innerHTML = md(planCache[p.key]);
}

// a label and a read-only command with a copy button, under it
export function addCopyRow(box, label, cmd) {
  const { copyText } = ctx;
  const l = document.createElement('div'); l.className = 'dim'; l.style.marginTop = '6px';
  l.textContent = label; box.appendChild(l);
  const row = document.createElement('div');
  row.style.display = 'flex'; row.style.gap = '8px';
  const inp = document.createElement('input');
  inp.readOnly = true; inp.value = cmd; inp.style.flex = '1';
  inp.style.font = '12px ui-monospace,monospace';
  inp.addEventListener('focus', () => inp.select());
  const b = document.createElement('button'); b.textContent = 'copy';
  b.addEventListener('click', async () => {
    const ok = await copyText(cmd);
    b.textContent = ok ? '✓' : 'press ⌘C';
    if (!ok) { inp.focus(); inp.select(); }   // leave it selected to copy by hand
    setTimeout(() => (b.textContent = 'copy'), 1600);
  });
  row.appendChild(inp); row.appendChild(b); box.appendChild(row);
}
