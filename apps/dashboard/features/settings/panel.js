import { openLauncherSetup } from './launcher.js';
import { setReview } from '../../page/js/shell/view.js';
import { ARCHIVE_ICON, setChatArchived } from '../../page/js/chat-archive.js';
import { engineCardHtml, changedEngines } from '../../page/js/engine-card.js';
import { budgetCardHtml, saveBudget } from '../../page/js/budget-card.js';
import { workersCardHtml, workersInnerHtml, switchChanges, saveSwitches, startOrder, moveName, ranksOf, rankChanges, saveRanks, shownName } from '../../page/js/workers-card.js';
import { sharesCardHtml, sharesInnerHtml, slotTexts, moveGroup, sharesChanged, groupName } from '../launch/shares-card.js';
import { openAddWorker } from './add-worker.js';
import { icon, setIconText } from '../../page/js/icons.js';
let ctx;
let byId, esc, escA, projPill, inline, chatTime, mergedLine, bindPrTabs, filesBtn, md, drawBarAction, drawPr, busy, loadPr, post, closeSession, refresh, setBack, addCopyRow, projAutoHex, projLook, closeLog, openGuide, dropLogForm, goHome;
/** Wires the settings panel to the page operations. */
export function initSettings(operations) { ctx = operations; ({ byId, esc, escA, projPill, inline, chatTime, mergedLine, bindPrTabs, filesBtn, md, drawBarAction, drawPr, busy, loadPr, post, closeSession, refresh, setBack, addCopyRow, projAutoHex, projLook, closeLog, openGuide, dropLogForm, goHome } = operations); byId('settingsbtn').addEventListener('click', openSettings); }
// --- settings panel: edit the project registry from the app ---
// the "bootstrap update" chip of an outdated project: it starts the unattended upgrade
// (POST /api/bootstrap-upgrade) and then shows the state of that run
export function bootstrapUpgradeChip(project, sp) {
  return bootstrapRunChip(project, sp, sp.bootstrapRun || null);
}
/** Gives the buttons of the last upgrade run on the project row, also when the project is up to date:
 *  📄 opens its report, 💬 opens its Claude session as a chat. */
export function bootstrapRunButtons(project, sp) {
  const run = sp.bootstrapRun || null, up = sp.upgradeChat || null;
  // the run report (upgrade-run.mjs writes it when a run ends): the result and the command that continues the Claude session
  const report = run && /^[0-9a-f]{16}$/.test(String(run.hash)) && ['pr', 'committed', 'failed'].includes(run.state)
    ? '<button class="pbtn" data-bsreport="' + escA(project) + '" data-hash="' + escA(run.hash) +
      '" title="the upgrade report and the command that continues its Claude session" aria-label="Upgrade report">' + icon('log', 'solo') + '</button>' : '';
  // an archived upgrade chat (its PR is merged or closed) is in the archived list only
  const chat = up && !up.archived ? '<button class="pbtn' + (up.chatting ? ' live' : '') + '" data-upchat="' + escA(project + '/' + up.slug) +
    '" title="Chat with the Claude session of the upgrade run (' + escA(up.hash) + ')" aria-label="Upgrade chat">' + icon('chat', 'solo') + '</button>' : '';
  return report + chat;
}
/** Shows the upgrade run of an upgrade chat item like a worktree: its PR (the same PR view and Files tab),
 *  where it ran, and its run report. The chat panel beside it is the run's Claude session. */
export function renderUpgradeDetail(p, loadPr0, v = ctx.view) {
  const withPr = !!p.pr;
  v.root.innerHTML = `
    <div class="dhead"><div class="dtitle">
      <div class="crumb">${esc(p.client)} / ${projPill(p.project)}${esc(p.project)} / bootstrap upgrade</div>
      <h2 class="fname">${esc(p.slug)}</h2>
      <div class="subtitle">${inline(p.title)}</div></div>
      <div class="btns" data-v="actions"></div></div>
    ${withPr ? '<div class="prtabsrow"><div class="prtabs">' + filesBtn(p) + '</div><span class="btns" data-v="ract"></span></div>' : ''}
    <div class="metabox" style="flex-direction:column;align-items:stretch;gap:4px">
      <div><b>Session:</b> <code>${esc(p.session)}</code>${p.endedAt ? ' <span class="dim">· the run ended ' + esc(chatTime(p.endedAt)) + '</span>' : ''}</div>
      <div><b>Run folder:</b> <code>${esc(p.runDir)}</code> <span class="dim">${p.runFolderGone ? '(cleaned by the OS: the chat makes it again, empty)' : '(current/, stage/, merged/, decisions.json)'}</span></div>
      ${p.wtPath ? '<div><b>Worktree:</b> <code>' + esc(p.wtPath) + '</code></div>' : ''}
      ${p.branch ? '<div><b>Branch:</b> <code>' + esc(p.branch) + '</code></div>' : ''}
    </div>
    <div data-v="sessbox"><details data-v="upreport"><summary>${icon('log')}Run report</summary><div class="mdc"><div class="dim">loading report…</div></div></details></div>
    ${!withPr && p.prError ? '<div class="ghhint">PRs are not shown: ' + esc(p.prError) + '.</div>' : ''}
    ${mergedLine(p)}
    ${withPr ? '<div data-v="prview" class="pvpr"></div>'
      : '<div class="summary dim">No PR for <code>' + esc(p.branch || p.slug) + '</code>' + (p.state === 'failed' ? ': the run failed.' : ' yet.') + '</div>'}`;
  setReview(v, false);
  bindPrTabs(p, v);
  const key = p.key;
  fetch('/api/report?project=' + encodeURIComponent(p.project) + '&slug=' + encodeURIComponent(p.slug))
    .then((r) => (r.ok ? r.text() : '')).catch(() => '').then((t) => {
      const box = v.key === key && v.$('upreport');
      if (!box) return;   // another item opened meanwhile
      // the PR view shows the PR body, and the chat is the session: the report keeps only the run facts
      const facts = t.replace(/^# .*\n/, '').replace(/\n## (Continue the Claude session|PR body)[\s\S]*$/, '').trim();
      box.querySelector('.mdc').innerHTML = facts ? md(facts) : '<div class="dim">No report for this run.</div>';
    });
  if (!withPr) return;
  const prNow = () => v.key === p.key && v.$('prview') && (ctx.prTab[p.key] || 'plan') === 'plan';
  const prOld = loadPr0 || !ctx.prData[p.key] || ctx.prData[p.key].from !== JSON.stringify(p.pr);
  if (ctx.prData[p.key]) { drawBarAction(p, 'plan', v); drawPr(p, v); }
  else v.$('prview').innerHTML = '<div class="dim">loading PR #' + p.pr.number + '…</div>';
  if (prOld) {
    busy(true);
    loadPr(p).then(() => { if (prNow()) { drawBarAction(p, 'plan', v); drawPr(p, v); } }).finally(() => busy(false));
  }
}
/** Shows a project chat of the ⌘N sheet: ‹ Back, its title (cut, full on hover), Files and Archive (or Unarchive). The chat panel under it is the chat. */
export function renderProjectChatDetail(p, v = ctx.view) {
  // one compact row: Back, the title and Archive. The project pill and the start time are in the chat header below
  v.root.innerHTML = `
    <div class="dhead pchead">
      <button type="button" data-v="pcBack" class="pcback" title="Close the chat. Its tab stays in the top bar.">‹ Back</button>
      <h2 class="fname pctitle" title="${escA(p.title || '')}">${esc(p.title)}</h2>
      <div class="prtabs" data-v="pcFiles" hidden>${filesBtn(p)}</div>
      <div class="btns" data-v="actions">${p.archived
        ? '<button data-v="pcArch" data-arch="0" title="Show this chat in 💬 Chats again">' + icon('unarchive') + 'Unarchive</button>'
        : '<button data-v="pcArch" data-arch="1" title="Move this chat to Archived in 💬 Chats. The transcript stays.">' + ARCHIVE_ICON + 'Archive chat</button>'}</div></div>`;
  setReview(v, false);
  bindPrTabs(p, v);
  // the Files button shows once the chat has changed a file: the count comes from the repo root
  const showFiles = () => {
    const L = ctx.prLocal[p.key], box = v.$('pcFiles');
    if (v.key !== p.key || !box) return;
    box.hidden = !(L && L.d.ok && !L.d.none && L.base.length);
    ctx.drawHdTabs(p, v);
  };
  showFiles();
  ctx.loadLocal(p).then(showFiles);
  v.$('pcBack').addEventListener('click', () => goHome());
  v.$('pcArch').addEventListener('click', () => setChatArchived(p, v.$('pcArch').dataset.arch === '1', { post, closeSession, refresh }));
}
/**
 * Gives the run strip group of the bootstrap upgrade run of project `sp`, or null when the strip does not show it:
 * 'live' (it runs), 'bad' (it failed and the project is still outdated, or its open PR is of older templates:
 * `stale: true`) or 'ok' (its draft PR waits for a review, or the PR is merged and the main checkout needs a pull).
 * It uses the same rules as bootstrapRunChip; only the STALE row is the strip's own (the chip then offers a new run).
 * @returns {{ group: 'live' | 'bad' | 'ok', sub: string, stale?: true } | null}
 */
export function upgradeStripOf(sp) {
  const run = sp && sp.bootstrapRun;
  if (!run) return null;
  if (run.state === 'running') return { group: 'live', sub: run.step ? 'step ' + run.step : '' };
  if (sp.bootstrap !== 'outdated') return null;   // the project is up to date: an old run needs nothing
  if (run.state === 'failed') return { group: 'bad', sub: 'FAILED: ' + (run.error || 'see the report') };
  if (run.state === 'pr' && run.pr && run.hash === sp.bootstrapHash && run.prState === 'MERGED')
    return { group: 'ok', sub: 'PR MERGED — pull the main checkout (git pull)' };
  if (run.state === 'pr' && run.pr && run.hash === sp.bootstrapHash && run.prState !== 'CLOSED')
    return { group: 'ok', sub: 'PR OPEN — ' + run.pr.url };
  // an open PR of older templates: a new run opens a newer PR and closes this one
  if (run.state === 'pr' && run.pr && /^[0-9a-f]{16}$/.test(String(run.hash)) && /^[0-9a-f]{16}$/.test(String(sp.bootstrapHash))
    && run.hash !== sp.bootstrapHash && run.prState === 'OPEN')
    return { group: 'bad', sub: 'STALE — the templates or the answers changed since PR #' + run.pr.number + '. Start the upgrade again.', stale: true };
  return null;
}
export function bootstrapRunChip(project, sp, run) {
  if (run && run.state === 'running')
    return '<span class="chip warn" title="the upgrade runs in a worktree (step ' + escA(run.step || '') + ')">upgrading…</span>';
  if (run && run.state === 'pr' && run.pr && run.hash === sp.bootstrapHash && run.prState !== 'CLOSED' && run.prState !== 'MERGED') {
    // the run's chat shows the PR (body, Files tab) beside its Claude session: the chip opens it there;
    // with no chat for this run, the chip opens the PR on GitHub
    const up = sp.upgradeChat;
    if (up && !up.archived && up.hash === run.hash)
      return '<span class="chip warn x" data-upchat="' + escA(project + '/' + up.slug) + '" title="open the upgrade: its PR and the chat with its Claude session">upgrade PR #' +
        esc(String(run.pr.number)) + '</span>';
    return '<a class="chip warn x" data-bspr="1" href="' + escA(run.pr.url) + '" target="_blank" rel="noopener" title="open the draft PR of the upgrade">upgrade PR #' +
      esc(String(run.pr.number)) + '</a>';
  }
  // merged on GitHub, not pulled yet: a new run would fail ("push or pull .claude/bootstrap.json first")
  if (run && run.state === 'pr' && run.pr && run.hash === sp.bootstrapHash && run.prState === 'MERGED')
    return '<span class="chip warn" title="upgrade PR #' + escA(String(run.pr.number)) +
      ' is merged: pull the main checkout (git pull)">upgrade merged — pull</span>';
  if (run && run.state === 'failed')
    return '<span class="chip bad x" data-bsupgrade="' + escA(project) + '" title="' + escA(run.error || 'the upgrade failed') +
      ' — click to start again">upgrade failed</span>';
  return '<span class="chip warn x" data-bsupgrade="' + escA(project) + '" title="upgrade in a worktree and open a draft PR">bootstrap update' + icon('play', 'after') + '</span>';
}
/**
 * The "Collect template updates" chip of the collector repo's card (sp.bootstrapCollect, only on that card):
 * 📄 opens the report of the last run once it ended; the chip shows the run, its PR, a failure to retry,
 * a run to resume (bc.resume), or the newest pending wave to collect (POST /api/bootstrap-collect).
 */
export function bootstrapCollectChip(project, sp) {
  const bc = sp.bootstrapCollect;
  if (!bc) return '';
  const run = bc.run || null, wave = bc.wave || null;
  // the report slug: from the branch, or (a run that failed before it picked its branch) the round-1 slug of its wave
  const m = run && (/^auto\/bootstrap-collect-([0-9a-f]{16}(?:-\d+)?)$/.exec(String(run.branch || '')) || /^([0-9a-f]{16})$/.exec(String(run.hash || '')));
  const report = m && ['pr', 'committed', 'failed', 'same'].includes(run.state)
    ? '<button class="pbtn" data-bsreport="' + escA(project) + '" data-hash="' + escA(m[1]) + '" data-kind="bootstrap-collect"' +
      ' title="the collector report: the projects behind each alias and the updates left out" aria-label="Collector report">' + icon('log', 'solo') + '</button>' : '';
  let chip = '';
  if (run && run.state === 'running')
    chip = '<span class="chip warn" title="the collector runs in a worktree (step ' + escA(run.step || '') + ')">collecting…</span>';
  else if (run && run.state === 'pr' && run.pr && run.prState !== 'MERGED' && run.prState !== 'CLOSED')
    chip = '<a class="chip warn x" data-bspr="1" href="' + escA(run.pr.url) + '" target="_blank" rel="noopener" title="open the draft PR of the collector">collect PR #' +
      esc(String(run.pr.number)) + '</a>';
  // a retry repeats the wave of the failed run (its own hash), else the newest pending wave
  else if (run && run.state === 'failed')
    chip = '<span class="chip bad x" data-bscollect="' + escA(/^[0-9a-f]{16}$/.test(String(run.hash || '')) ? run.hash : wave ? wave.hash : '') + '" title="' + escA(run.error || 'the collector failed') +
      ' — click to start again">collect failed</span>';
  // the last run left its branch unfinished (for example committed, not pushed): a start resumes it first
  else if (bc.resume)
    chip = '<span class="chip warn x" data-bscollect="' + escA(wave ? wave.hash : '') + '" title="the last collector run left ' +
      escA(String(run && run.branch || 'its branch')) + ' unfinished: a click publishes it or records its PR">resume collect' + icon('play', 'after') + '</span>';
  else if (wave)
    chip = '<span class="chip warn x" data-bscollect="' + escA(wave.hash) + '" title="write the template updates of ' + escA(String(wave.projects)) +
      ' project' + (wave.projects === 1 ? '' : 's') + ' into the templates and open one draft PR">Collect template updates (' + esc(String(wave.updates)) + ')' + icon('play', 'after') + '</span>';
  return report + chip;
}
/** Opens the report of an upgrade run (or, with kind 'bootstrap-collect', a collector run) in the side pane, with a copy row for the command that continues its Claude session. */
export async function openUpgradeReport(project, hash, kind = 'bootstrap-upgrade') {
  ctx.logKey = null;   // no 5 s reload: the report does not change after the run ended
  setBack(null);
  const title = (kind === 'bootstrap-collect' ? 'collector report: [' : 'upgrade report: [') + project + '] ' + hash;
  byId('logtitle').textContent = title;
  byId('logpane').classList.add('open');
  const el = byId('logbody');
  el._raw = null;
  el.innerHTML = '<div class="setup">loading report…</div>';
  const t = await (await fetch('/api/report?project=' + encodeURIComponent(project) + '&slug=' + encodeURIComponent(kind + '-' + hash))).text();
  if (byId('logtitle').textContent !== title) return;   // another pane opened meanwhile
  el.innerHTML = '<div class="mdc logmd">' + md(t) + '</div>';
  const cmd = (t.match(/^mkdir -p .* && claude --resume [0-9a-f-]+$/m) || [])[0];
  if (cmd) {
    const box = document.createElement('div');
    box.className = 'metabox'; box.style.flexDirection = 'column'; box.style.alignItems = 'stretch';
    addCopyRow(box, 'Continue the Claude session of this upgrade in a terminal:', cmd);
    el.prepend(box);
  }
}
// true while the settings form shows edits that are not saved yet
export let settingsDirty = () => false;
/** Opens the settings form. When the form is already open with unsaved edits, it keeps the form and does not load it again. */
export async function openSettings() {
  if (byId('logpane').classList.contains('open') && byId('saveReg') && settingsDirty()) return;
  ctx.logKey = null;
  setBack(null);
  setIconText(byId('logtitle'), 'settings', 'settings — projects');
  byId('logpane').classList.add('open');
  byId('logbody').innerHTML = '<div class="setup">loading registry…</div>';
  const [reg, gi, ei, line, wk, gs] = await Promise.all([
    fetch('/api/registry').then((r) => r.json()),
    // the launch queue's cap (docs/plans-dashboard.md, "Launch queue"), with no gate check; null when it cannot be read
    fetch('/api/launch-gate').then((r) => (r.ok ? r.json() : null)).catch(() => null),
    // the engine per pipeline step (docs/plans-dashboard.md, "Engine per pipeline step"); null when it cannot be read
    fetch('/api/engines').then((r) => (r.ok ? r.json() : null)).catch(() => null),
    // the test core budget and the test line now (docs/plans-dashboard.md, "Test line"); null when it cannot be read
    fetch('/api/test-line').then((r) => (r.ok ? r.json() : null)).catch(() => null),
    // the test workers and their on/off switch (docs/plans-dashboard.md, "Test workers"); null when it cannot be read
    fetch('/api/workers').then((r) => (r.ok ? r.json() : null)).catch(() => null),
    // the group order and the weights (docs/plans-dashboard.md, "Slot shares of the groups"); null when it cannot be read
    fetch('/api/group-shares').then((r) => (r.ok ? r.json() : null)).catch(() => null),
  ]);
  // _orig remembers the saved name so "Edit launchers" works even mid-rename
  const rows = reg.map((e) => ({ ...e, _orig: e.name }));
  const savedRows = JSON.stringify(rows);
  // kept outside render(), which runs again on edits
  let gateMax = gi ? gi.maxRuns : null, gateSaved = gateMax;
  let gateQuota = gi ? gi.quotaPct ?? null : null, gateQuotaSaved = gateQuota;
  let engines = ei ? { ...ei.engines } : null, enginesSaved = JSON.stringify(engines);
  // the test core budget: null on the form means the default (an empty field or ↺ default)
  let budgetVal = line ? line.saved : null, budgetSaved = budgetVal;
  // text that is not a number reads as an empty value (null), so it can equal the saved default: still an edit
  const budgetBadInput = () => { const tb = line && byId('testBudget'); return !!(tb && tb.validity.badInput); };
  // the test worker switches (name → true when off): the saved map follows each saved post, the form map the boxes
  // no prototype: a worker named __proto__ or constructor is a plain key
  const offSaved = Object.create(null), offNow = Object.create(null);
  // the order of test parts: the saved places (name → place or null) and the form state { mode, order }
  const rankSaved = Object.create(null);
  const wkNames = [];
  for (const x of wk && Array.isArray(wk.workers) ? wk.workers : []) {
    offSaved[x.name] = offNow[x.name] = !!x.off;
    rankSaved[x.name] = x.rank ?? null;
    wkNames.push(x.name);
  }
  // This Mac is one more name of the order (no on/off box)
  if (wkNames.length && typeof wk.hereName === 'string') {
    wkNames.push(wk.hereName);
    rankSaved[wk.hereName] = wk.hereRank ?? null;
  }
  const ord = startOrder(wk);
  const rankNow = () => ranksOf(ord, wkNames);
  // the places shown when the form opened: an order file with no place for This Mac shows it at place 1, and a gap in
  // the places of the file is closed by the form; both are no edit of the owner. Only a Save after
  // an edit of the order posts places. It compares with rankSaved, so it then also posts these places
  let rankOpen = rankNow();
  // true while a Save of the order did not end well: the next Save posts the places that are left
  let rankPending = false;
  const rankDirty = () => rankPending || rankChanges(rankOpen, rankNow()).length > 0;
  const workersDirty = () => switchChanges(offSaved, offNow).length > 0 || rankDirty();
  /**
   * Binds the workers card inside `root` (the form, or #twInner after a move): the boxes, the order select and the
   * move buttons. A change of the select or a move draws #twInner again; #twLive reads out the new place.
   */
  const bindWorkers = (root) => {
    if (!wk || !Array.isArray(wk.workers)) return;
    root.querySelectorAll('input[data-worker]').forEach((el) =>
      el.addEventListener('change', () => { offNow[el.dataset.worker] = !el.checked; }));
    const redraw = () => { byId('twInner').innerHTML = workersInnerHtml(wk, offNow, ord); bindWorkers(byId('twInner')); };
    // after a new worker connected the form loads again, unless it has edits (openSettings() then keeps it)
    byId('twAdd').addEventListener('click', () => openAddWorker({ byId, esc }, openSettings));
    // no worker yet: the card has no order select
    byId('twMode')?.addEventListener('change', (e) => { ord.mode = e.target.value; redraw(); byId('twMode').focus?.(); });
    root.querySelectorAll('button[data-wmove]').forEach((el) => el.addEventListener('click', () => {
      const name = el.dataset.wname, dir = el.dataset.wmove;
      ord.order = moveName(ord.order, name, dir === 'up' ? -1 : 1);
      redraw();
      // the focus stays on the moved worker: the same button, or the other one at an end of the list
      const btns = [...byId('twInner').querySelectorAll('button[data-wmove]')].filter((b) => b.dataset.wname === name);
      const same = btns.find((b) => b.dataset.wmove === dir);
      (same && !same.disabled ? same : btns.find((b) => b.dataset.wmove !== dir))?.focus?.();
      byId('twLive').textContent = shownName(wk, name) + ' moved to place ' + (ord.order.indexOf(name) + 1) + ' of ' + ord.order.length + '.';
    }));
  };
  // the slot shares: the saved list and the form list `[{ group, weight }]`; [] when they cannot be read (no card)
  const copyShares = (list) => list.map(({ group, weight }) => ({ group, weight }));
  let sharesSaved = copyShares(gs && Array.isArray(gs.groups) ? gs.groups : []), sharesNow = copyShares(sharesSaved);
  // the slots follow the limit in the form; with no answer of /api/launch-gate, the limit of /api/group-shares
  const shareLimit = () => (gi ? gateMax : gs?.maxRuns);
  /** Draws #gsInner again, after a move or an edit of the run limit, and binds it. */
  const redrawShares = () => {
    if (!sharesNow.length) return;
    byId('gsInner').innerHTML = sharesInnerHtml(sharesNow, shareLimit());
    bindShares(byId('gsInner'));
  };
  /**
   * Binds the card of the slot shares inside `root` (the form, or #gsInner after a redraw). A weight field changes only
   * the slot texts, so it keeps its focus; a move draws #gsInner again, and #gsLive reads out the new place.
   */
  const bindShares = (root) => {
    root.querySelectorAll('input[data-gsw]').forEach((el) => el.addEventListener('input', () => {
      sharesNow.find((g) => g.group === el.dataset.gsw).weight = el.value === '' ? null : Number(el.value);
      const texts = slotTexts(sharesNow, shareLimit());
      root.querySelectorAll('[data-gsslots]').forEach((t) => { t.textContent = texts.get(t.dataset.gsslots); });
    }));
    root.querySelectorAll('button[data-gsmove]').forEach((el) => el.addEventListener('click', () => {
      const name = el.dataset.gsname, dir = el.dataset.gsmove;
      sharesNow = moveGroup(sharesNow, name, dir === 'up' ? -1 : 1);
      redrawShares();
      // the focus stays on the moved group: the same button, or the other one at an end of the list
      const btns = [...byId('gsInner').querySelectorAll('button[data-gsmove]')].filter((b) => b.dataset.gsname === name);
      const same = btns.find((b) => b.dataset.gsmove === dir);
      (same && !same.disabled ? same : btns.find((b) => b.dataset.gsmove !== dir))?.focus?.();
      byId('gsLive').textContent = groupName(name) + ' moved to place ' + (sharesNow.findIndex((g) => g.group === name) + 1) + ' of ' + sharesNow.length + '.';
    }));
  };
  settingsDirty = () => JSON.stringify(rows) !== savedRows || gateMax !== gateSaved ||
    gateQuota !== gateQuotaSaved || JSON.stringify(engines) !== enginesSaved || sharesChanged(sharesSaved, sharesNow) ||
    workersDirty() || (!!line && budgetVal !== budgetSaved) || budgetBadInput();
  const render = () => {
    let h = '<div class="setup">';
    h += '<p class="hint">Stored in <code>~/.claude/pipeline-projects.json</code> · paths may start with ~ · ' +
      'changes appear in the list within seconds.</p>';
    if (gi) h += '<div class="pcard"><div class="pcard-body">' +
      '<span class="flabel">Runs at the same time (all projects)</span>' +
      '<input type="number" id="gateMax" min="1" max="50" step="1" value="' + escA(String(gateMax)) + '" aria-label="runs at the same time, all projects">' +
      '<span class="flabel">Hold at Claude or Codex usage (%)</span>' +
      '<input type="number" id="gateQuota" min="50" max="100" step="1" value="' + escA(String(gateQuota ?? '')) + '" aria-label="Hold at Claude or Codex usage (%)">' +
      // the hint is the card's foot (as the budget and engine cards): in the grid it would sit in the narrow label column
      '</div><div class="pcard-foot">New runs wait while the Claude 5-hour or weekly usage is at or above this value. ' +
      'Codex steps run on Claude while the Codex usage is at or above it.</div></div>';
    h += sharesCardHtml(sharesNow, shareLimit());
    if (line) h += budgetCardHtml(line, budgetVal);
    h += workersCardHtml(wk, offNow, ord);
    if (ei) h += engineCardHtml({ ...ei, engines });
    h += '<p class="hint"><b>How launching works:</b> if a repo contains ' +
      '<code>.claude/scripts/auto-pipeline.sh</code>, the dashboard detects it automatically and launches ' +
      'that project\u2019s plans through it (⚡ the script\u2019s own modes, worktrees, reports) — nothing to ' +
      'configure. Repos without it launch plans via the launcher commands you set up per project ' +
      '(⚙ Edit launchers below).</p>';
    rows.forEach((e, i) => {
      const ln = (e.launchers || []).length;
      h += '<div class="pcard">';
      h += '<div class="pcard-head">' +
        '<input type="text" data-f="name" data-i="' + i + '" value="' + escA(e.name || '') +
          '" placeholder="Project name" size="20" aria-label="project name">' +
        '<input type="text" data-f="client" data-i="' + i + '" value="' + escA(e.client || '') +
          '" placeholder="Client" size="12" aria-label="client">' +
        '<input type="text" data-f="group" data-i="' + i + '" value="' + escA(e.group || '') + '" placeholder="Group" size="12" maxlength="40" list="grplist" aria-label="group" title="group — repos that share work get one checklist">' +
        '<input type="text" data-f="watchSubmodules" data-i="' + i + '" value="' + escA([].concat(e.watchSubmodules || []).join(', ')) + '" placeholder="Watch submodules" size="14" aria-label="watch submodules" title="submodule paths to watch, for example contracts — the ☑ Checklist proposes a jump when one is behind">' +
        '<button class="rmbtn" data-rm="' + i + '">Remove</button></div>';
      h += '<div class="pcard-body">' +
        '<span class="flabel">Repo root</span>' +
        '<input type="text" class="mono" data-f="root" data-i="' + i + '" value="' + escA(e.root || '') +
          '" placeholder="~/Workspace/client/repo">' +
        '<span class="flabel">Plans folder</span>' +
        '<input type="text" class="mono" data-f="plansDir" data-i="' + i + '" value="' + escA(e.plansDir || '') +
          '" placeholder="default: &lt;repo root&gt;/.plans">' +
        '<span class="flabel">Done folder</span>' +
        '<input type="text" class="mono" data-f="doneDir" data-i="' + i + '" value="' + escA(e.doneDir || '') +
          '" placeholder="default: &lt;plans folder&gt;/done">' +
        // color + tag on the plan cards; empty means automatic (see projLook)
        '<span class="flabel">Look</span><span class="plook">' +
          '<input type="color" data-col="' + i + '" value="' + escA(e.color || projAutoHex(e._orig || '')) +
            '" aria-label="project color" title="project color on cards and the plan header">' +
          '<input type="text" data-f="short" data-i="' + i + '" value="' + escA(e.short || '') + '" maxlength="12"' +
            ' placeholder="' + escA(e._orig ? projLook(e._orig).short : 'tag') + '" aria-label="short tag">' +
          (e.color ? '<button class="pbtn" data-colauto="' + i + '" title="go back to the automatic color">' + icon('undo') + 'auto</button>'
            : '<span class="dim">auto</span>') + '</span>' +
        '</div>';
      h += '<div class="pcard-foot">' +
        (e._hasPipeline
          ? icon('bolt') + 'launches via its own auto-pipeline.sh, in the modes it offers — launchers not needed' +
            // on by default: only false is stored (registry autoUpdatePrs)
            ' · <label title="After a PR merges, the dashboard merges the base into the other open auto/ PRs, sets the next version and pushes">' +
            '<input type="checkbox" data-upd="' + i + '"' + (e.autoUpdatePrs === false ? '' : ' checked') +
            '> update open auto/ PRs after a merge</label>' +
            // off by default: only true is stored (registry testWorkers)
            ' · <label><input type="checkbox" data-tw="' + i + '"' + (e.testWorkers === true ? ' checked' : '') +
            '> send waiting test runs to test workers</label>'
          : ln + ' launcher' + (ln === 1 ? '' : 's') +
            (e._orig ? ' · <button class="pbtn" data-lset="' + escA(e._orig) + '">' + icon('settings') + 'Edit launchers</button>'
                     : ' · save the project first, then configure launchers')) + '</div>';
      h += '</div>';
    });
    h += '<div class="setupbar"><button id="addProj" title="find repos on this machine and add them, with readiness checks">' +
      icon('plus') + 'Add project</button><button class="pbtn" id="addManual" title="a blank project card: type name, client and paths yourself">' +
      'or type the paths</button>' +
      '<span style="flex:1"></span><button class="primary" id="saveReg">Save changes</button></div>' +
      // the Group boxes suggest the groups that exist, so a typo does not start a second group
      '<datalist id="grplist">' + [...new Set(rows.map((r) => r.group).filter(Boolean))].sort()
        .map((g) => '<option value="' + escA(g) + '">').join('') + '</datalist></div>';
    byId('logbody').innerHTML = h;
    byId('logbody').querySelectorAll('input[data-f]').forEach((el) =>
      el.addEventListener('input', () => { rows[+el.dataset.i][el.dataset.f] = el.value; }));
    byId('logbody').querySelectorAll('input[data-col]').forEach((el) =>
      el.addEventListener('change', () => { rows[+el.dataset.col].color = el.value; render(); }));
    byId('logbody').querySelectorAll('input[data-upd]').forEach((el) =>
      el.addEventListener('change', () => {
        if (el.checked) delete rows[+el.dataset.upd].autoUpdatePrs;
        else rows[+el.dataset.upd].autoUpdatePrs = false;
      }));
    byId('logbody').querySelectorAll('input[data-tw]').forEach((el) =>
      el.addEventListener('change', () => {
        if (el.checked) rows[+el.dataset.tw].testWorkers = true;
        else delete rows[+el.dataset.tw].testWorkers;
      }));
    bindWorkers(byId('logbody'));
    bindShares(byId('logbody'));
    byId('logbody').querySelectorAll('[data-colauto]').forEach((el) =>
      el.addEventListener('click', () => { delete rows[+el.dataset.colauto].color; render(); }));
    byId('logbody').querySelectorAll('[data-rm]').forEach((el) =>
      el.addEventListener('click', () => {
        const nm = rows[+el.dataset.rm].name || 'this project';
        if (!confirm('Remove "' + nm + '" from the dashboard?\n\nThe repo and its plans are untouched — only the registry entry goes away.')) return;
        rows.splice(+el.dataset.rm, 1); render();
      }));
    // the same window as the top-bar "＋ Add project"; unsaved edits here would be lost, so ask first
    byId('addProj').addEventListener('click', () => {
      if (settingsDirty() && !confirm('Leave settings without saving your changes?')) return;
      closeLog(); openGuide(1);
    });
    byId('addManual').addEventListener('click', () => {
      rows.push({ name: '', client: '', root: '', plansDir: '', launchers: [] }); render();
    });
    byId('logbody').querySelectorAll('[data-lset]').forEach((el) =>
      el.addEventListener('click', () => openLauncherSetup(el.dataset.lset, openSettings)));
    const gm = byId('gateMax');
    if (gm) gm.addEventListener('input', () => { gateMax = gm.value === '' ? null : Number(gm.value); redrawShares(); });
    const gq = byId('gateQuota');
    if (gq) gq.addEventListener('input', () => { gateQuota = gq.value === '' ? null : Number(gq.value); });
    const tb = byId('testBudget');
    if (tb) {
      tb.addEventListener('input', () => { budgetVal = tb.value === '' ? null : Number(tb.value); });
      byId('testBudgetDefault').addEventListener('click', () => { budgetVal = null; render(); });
      // the drawer takes the side pane: unsaved edits here would be lost, so ask first (as ＋ Add project)
      byId('testLineOpen').addEventListener('click', () => {
        if (settingsDirty() && !confirm('Leave settings without saving your changes?')) return;
        byId('testLineBtn').click();
      });
    }
    byId('logbody').querySelectorAll('select[data-engine]').forEach((el) =>
      el.addEventListener('change', () => { engines[el.dataset.engine] = el.value; }));
    byId('saveReg').addEventListener('click', async () => {
      // text that is not a number reads as an empty value: saveBudget() stops, so it does not save the default by mistake
      if (line) {
        const ok = await saveBudget({ badInput: !!(tb && tb.validity.badInput), cores: line.cores, saved: budgetSaved,
          value: budgetVal, post, alert: (m) => alert(m) });
        if (!ok) return;
        budgetSaved = budgetVal;
      }
      // each switch the server saved updates the saved map at once, so a retry posts only the names still different
      if (!await saveSwitches({ changes: switchChanges(offSaved, offNow), post, alert: (m) => alert(m),
        saved: (name, on) => { offSaved[name] = !on; } })) return;
      rankPending = rankDirty();
      if (!await saveRanks({ changes: rankPending ? rankChanges(rankSaved, rankNow()) : [], post, alert: (m) => alert(m),
        saved: (name, rank) => { rankSaved[name] = rankOpen[name] = rank; } })) return;
      rankOpen = rankNow();
      rankPending = false;
      if (gi && (gateMax !== gateSaved || gateQuota !== gateQuotaSaved)) {
        // only the keys changed on this form: the server keeps the other key, so a value saved in another window stays
        const gateBody = {};
        if (gateMax !== gateSaved) gateBody.maxRuns = gateMax;
        if (gateQuota !== gateQuotaSaved) gateBody.quotaPct = gateQuota;
        const g = await post('/api/launch-gate', gateBody);
        if (!g.ok) { if (!g.output) alert('⚠️ ' + (g.error || 'The run limit was not saved.')); return; }
        gateMax = gateSaved = g.maxRuns ?? gateMax;
        gateQuota = gateQuotaSaved = g.quotaPct ?? gateQuota;
      }
      if (sharesChanged(sharesSaved, sharesNow)) {
        // the saved list is the new start state at once, so a later part that fails does not post it again
        const groups = copyShares(sharesNow);
        const s = await post('/api/group-shares', { groups });
        if (!s.ok) { if (!s.output) alert('⚠️ ' + (s.error || 'The slot shares were not saved.')); return; }
        sharesSaved = groups;
      }
      if (ei && JSON.stringify(engines) !== enginesSaved) {
        // only the steps changed on this form: the server merges, so a step saved in another window keeps its value
        const e = await post('/api/engines', { engines: changedEngines(JSON.parse(enginesSaved), engines) });
        if (!e.ok) { if (!e.output) alert('⚠️ ' + (e.error || 'The engines were not saved.')); return; }
        enginesSaved = JSON.stringify(engines);
      }
      const r = await post('/api/registry', { projects: rows });
      // the saved form leaves the pane: its edited fields are no unsent work for appStatus()
      if (r.ok) { dropLogForm(); closeLog(); refresh(); }
    });
  };
  render();
}

