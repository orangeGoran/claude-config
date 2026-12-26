import { ARCHIVE_ICON } from '../chat-archive.js';
import { icon } from '../icons.js';
import { markHits, prMerged } from './plan-rows.js';
let ctx;
export function initPlans(operations) { ctx = operations; }

let lastItemClick = {};
export const itemHtml = (p, withProject, row = ctx.ROW0) => `
    <div class="item ${ctx.selected === p.key ? 'sel' : ''} ${p.archived ? 'arch' : ''} ${row.context ? 'ctxrow' : ''} ${row.depth ? 'kid' : ''} ${row.drawn ? 'popen' : ''} ${ctx.dotClass(p)}" data-key="${p.key}"${row.depth || row.drawn ? ' style="--kd:' + row.depth + '"' : ''}${ctx.selected === p.key ? ' aria-current="true"' : ''}>${ctx.treeGuides(row)}
      <input type="checkbox" aria-label="queue this plan" data-check="${p.key}" ${ctx.picked.has(p.key) ? 'checked' : ''}
             ${p.live || ctx.starting(p) || ctx.inLine(p) || p.worktree || p.archived || p.hold ? 'disabled' : ''}>
      <div class="t">
        <div class="name">${p.pr ? ctx.prNumChip(p.pr) : ''}${ctx.selected === p.key ? ctx.openMark : ''}${withProject ? ctx.projPill(p.project) : ''}${p.file}</div>
        <div class="chiprow">
          ${ctx.kidChips(p, row, !ctx.foldedParents.has(p.key))}
          ${ctx.STATUSES.includes(p.status) ? '<span class="chip st">' + ctx.esc(p.status) + '</span>' : ''}
          ${p.tags.map((t) => '<span class="chip">' + ctx.esc(t) + '</span>').join('')}
          ${ctx.autoChips({ ...p, pr: null }) /* the PR number starts the name line */}
          ${ctx.picked.has(p.key) ? '<span class="chip st">' + icon('play') + ctx.esc(modeLabel(p)) + '</span>' : ''}
        </div>
      </div>
      <div class="dot ${ctx.dotClass(p)}"></div>
    </div>`;
export function modeLabel(p) {
  if (p.hasPipeline) return ctx.modeOf(p);
  const l = (p.launchers || [])[+ctx.modeOf(p)];
  return l ? (l.label || 'launcher ' + (+ctx.modeOf(p) + 1)) : 'no launcher';
}
// ---- worktrees section: worktrees a Claude Code session made itself, with their PR and sessions ----
export const ago = (t) => {
  const s = Math.max(0, (Date.now() - new Date(t).getTime()) / 1000);
  return s < 60 ? 'just now' : s < 3600 ? Math.round(s / 60) + 'm ago' : s < 86400 ? Math.round(s / 3600) + 'h ago'
    : Math.round(s / 86400) + 'd ago';
};
// `all`: every project, not only the pick
export function visibleWts(all) {
  const q = ctx.byId('q').value.toLowerCase();
  return ctx.wts.filter((w) => (all || ctx.scopeHas(ctx.projScope, w.project, ctx.state)) && (!q.trim() || ctx.matchesFields([w.name, w.branch, w.title, w.project, ctx.projLook(w.project).short, w.client, w.pr ? '#' + w.pr.number : ''], q)));
}
const agentChip = (w) => w.agent === 'working' ? '<span class="chip live">' + icon('dot') + 'agent working</span>'
  : w.agent === 'idle' ? '<span class="chip" title="the last session wrote ' + ctx.escA(new Date(w.lastActive).toLocaleString()) +
    '">agent idle · ' + ago(w.lastActive) + '</span>' : '';
// inRow: the sidebar row, where the PR number starts the name line
export const wtChips = (w, inRow) => agentChip(w) + (w.pr ? (inRow ? '' : ctx.prChip(w.pr)) : '<span class="chip">no PR</span>') +
  (w.dirty ? '<span class="chip warn" title="files changed and not committed">' + w.dirty + ' uncommitted</span>' : '');
const wtItemHtml = (w) => `
    <div class="item wtrow ${ctx.selected === w.key ? 'sel' : ''} ${w.agent === 'working' ? 'live' : ''}" data-key="${ctx.escA(w.key)}"${ctx.selected === w.key ? ' aria-current="true"' : ''}>
      <div class="t">
        <div class="name">${w.pr ? ctx.prNumChip(w.pr) : ''}${ctx.selected === w.key ? ctx.openMark : ''}${ctx.esc(w.name)}</div>
        <div class="sub" title="${ctx.escA(w.title)}">${ctx.esc(w.title)}</div>
        <div class="chiprow">${wtChips(w, true)}</div>
      </div>
      <div class="dot ${w.agent === 'working' ? 'live' : ''}"></div>
    </div>`;
const wtSectionHtml = (proj, list) => {
  if (!list.length) return '';
  const closed = ctx.collapsedProjects.has('wt:' + proj);
  const working = list.filter((w) => w.agent === 'working').length;
  return '<div class="wthead" data-wtfold="' + ctx.escA(proj) + '" title="Worktrees made outside the plans, with their PRs">' +
    '<span class="chev">' + icon(closed ? 'chevRight' : 'chevDown', 'solo') + '</span>Worktrees' +
    (working ? '<span class="chip live">' + icon('dot') + working + '</span>' : '') +
    '<span class="cnt">' + list.length + '</span></div>' + (closed ? '' : list.map(wtItemHtml).join(''));
};

export function renderList() {
  // pinned "running now" strip + header counters — running must be unmissable
  // launched but between sessions: report/run exists, neither done nor failed, no live process
  const isInflight = (p) => !p.live && !p.launch && ctx.outOf(p) === 'running';
  // a merged PR waits on nobody, even when its old run report says "PR OPEN" or "BLOCKED" (as boardCol in board.js)
  const isReady = (p) => !p.live && !p.launch && ctx.outOf(p) === 'needs-you' && !prMerged(p);
  const isBad = (p) => !p.live && !p.launch && ctx.outOf(p) === 'failed' && !prMerged(p);
  // the tab icon counts every project, so nothing is missed; the strip and the header counters count the pick
  ctx.setMood({ live: ctx.plans.filter((p) => p.live).length, inflight: ctx.plans.filter(isInflight).length,
    bad: ctx.plans.filter(isBad).length, ready: ctx.plans.filter(isReady).length });
  // the Plans icon counts the plans of the pick that wait for you (the Board's Needs you column)
  ctx.drawPlansBtn?.();
  // the open plan is marked in "Needs you now" of the conductor dock too
  ctx.markDockPlan?.();
  const inPick = ctx.plans.filter((p) => ctx.scopeHas(ctx.projScope, p.project, ctx.state));
  const live = inPick.filter((p) => p.live);
  const inflight = inPick.filter(isInflight);
  const ready = inPick.filter(isReady);
  // the place of a plan in the launch line
  const linePos = (p) => (ctx.inLine(p) ? p.launch.position || 0 : 0);
  // the waiting plans in the owner's start order, then the rest by their place in the line
  const startSort = (a, b) => (ctx.starting(b) ? 1 : 0) - (ctx.starting(a) ? 1 : 0) || ctx.startRank(a) - ctx.startRank(b) || linePos(a) - linePos(b);
  // ⏳ Starting: only the plans whose launcher sets up now
  const launching = inPick.filter(ctx.starting);
  // 🚦 Ready, waiting for a run slot: in line, conductor go, Waits for met and held plans (page/js/slot-wait.js)
  const waiting = inPick.filter(ctx.slotWaiting).sort(startSort);
  const failed = inPick.filter(ctx.notStarted);
  const bad = inPick.filter(isBad);
  const rs = ctx.byId('runstrip');
  // the search box narrows the strip too; the header counters above keep the full counts
  const sq = ctx.byId('q').value.toLowerCase();
  const strip = (list) => sq ? list.filter((p) => ctx.matchesQ(p, sq)) : list;
  // the bootstrap upgrade runs of the pick, as rows of the same groups (running, failed, waiting on you)
  const ups = ctx.state.filter((s) => ctx.scopeHas(ctx.projScope, s.name, ctx.state)).map((s) => ({ sp: s, u: ctx.upgradeStripOf(s) }))
    .filter((x) => x.u && (!sq || (x.sp.name + ' bootstrap upgrade').toLowerCase().includes(sq)));
  const upsOf = (g) => ups.filter((x) => x.u.group === g);
  const uLive = upsOf('live'), uBad = upsOf('bad'), uReady = upsOf('ok');
  // the lead chats that write a plan now (state `planning`): no plan file yet, so no plan row
  const planning = ctx.state.filter((s) => ctx.scopeHas(ctx.projScope, s.name, ctx.state)).flatMap((s) => (s.planning || []).map((l) => ({ ...l, project: s.name, issuesUrl: s.issuesUrl })))
    .filter((l) => !sq || (l.project + ' ' + l.lead + ' ' + l.text).toLowerCase().includes(sq));
  const sLive = strip(live), sInflight = strip(inflight), sReady = strip(ready),
    sLaunching = strip(launching), sWaiting = strip(waiting), sFailed = strip(failed), sBad = strip(bad);
  rs.className = 'runstrip' + (planning.length || sLive.length || sInflight.length || sReady.length || sBad.length || sLaunching.length || sWaiting.length || sFailed.length ||
    ups.length ? ' on' : '');
  let sh = '';
  // the tickets of the plan (its Tickets line) after the name: plain chips, a click opens the plan (its preview links them)
  const ticketChips = (p) => (p.tickets || []).map((t) => {
    const label = (t.repo ? t.repo.split('/')[1] : '') + '#' + t.number;
    return '<span class="chip tkt" title="' + ctx.escA('Ticket ' + (t.repo || '') + '#' + t.number) +
      '">' + ctx.esc(label) + '</span>';
  }).join('');
  // the sprint of the plan (its `- **Sprint**:` line, p.sprint) after the tickets
  const sprintChip = (p) => p.sprint ? '<span class="chip spr" title="' + ctx.escA('Sprint ' + p.sprint) + '">' + icon('flag') + ctx.esc(p.sprint) + '</span>' : '';
  // the lane chip shows here too, so a run that fell back to full (guard) is visible in the strip
  const stripName = (p) => (p.pr ? ctx.prNumChip(p.pr) : '') + (p.key === ctx.selected ? ctx.openMark : '') + ctx.projPill(p.project) + p.file + ticketChips(p) + sprintChip(p) + ctx.chatChip(p) + ctx.fastLaneChip(p);
  // one plan row: dot, name, the run's status line, then its buttons
  const stripRow = (p, dot, sub, acts) => '<div class="rp" data-go="' + p.key + '"><span class="dot ' + dot + '"></span>' +
    '<div class="t"><div class="n">' + stripName(p) + '</div>' +
    (sub ? '<div class="rst" title="' + ctx.escA(sub) + '">' + ctx.esc(sub) + '</div>' : '') +
    (acts ? '<div class="acts">' + acts + '</div>' : '') + '</div></div>';
  // each group is one section, so its caption sticks at the top while its rows scroll, as a project name does
  // `extra`: the bootstrap upgrade rows of the group (upRow), after its plans
  // `note`: HTML at the end of the caption line (the start order tag of Starting)
  const stripGroup = (cls, cap, list, row, extra = [], note = '') => list.length + extra.length ? '<div class="sgsec"><div class="cap ' + cls + '">' + cap +
    ' · ' + (list.length + extra.length) + note + '</div>' + '<div class="sgrp ' + cls + '">' + list.map(row).join('') + extra.map(upRow).join('') + '</div></div>' : '';
  // one upgrade row, built like a plan row (stripRow): PR chip, project pill and name (the slug of its chat),
  // the run status under it, then its buttons. A click opens the chat of the run (its Claude session), or its report.
  const upRow = ({ sp, u }) => {
    const run = sp.bootstrapRun, up = sp.upgradeChat && !sp.upgradeChat.archived && sp.upgradeChat.hash === run.hash ? sp.upgradeChat : null;
    const hasReport = /^[0-9a-f]{16}$/.test(String(run.hash)) && run.state !== 'running';
    const key = up ? sp.name + '/' + up.slug : '';
    // the upgrade opens its PR as a draft; the chat item has the PR as GitHub lists it
    const pr = up && up.pr || (run.pr && { ...run.pr, state: run.prState || 'OPEN', isDraft: run.prState !== 'MERGED' });
    const acts = (hasReport ? '<button class="mini" data-bsreport="' + ctx.escA(sp.name) + '" data-hash="' + ctx.escA(run.hash) + '">' + icon('report') + 'report</button>' : '') +
      (u.group === 'bad' && sp.issuesUrl ? '<button class="mini" data-bsupgrade="' + ctx.escA(sp.name) + '">' + icon('refresh') + 'start again</button>' : '');
    return '<div class="rp' + (key && key === ctx.selected ? ' sel' : '') + '" data-upgo="' + ctx.escA(key) + '" data-uprep="' + ctx.escA(hasReport ? sp.name : '') +
      '" data-hash="' + ctx.escA(run.hash || '') + '"><span class="dot ' + u.group + '"></span>' +
      '<div class="t"><div class="n">' + (pr && (u.group === 'ok' || u.stale) ? ctx.prNumChip(pr) : '') + (key && key === ctx.selected ? ctx.openMark : '') + ctx.projPill(sp.name) +
      'bootstrap-upgrade-' + ctx.esc(String(run.hash || '')) + (up ? ctx.chatChip({ ...up, key }) : '') + '</div>' +
      (u.sub ? '<div class="rst" title="' + ctx.escA(u.sub) + '">' + ctx.esc(u.sub) + '</div>' : '') + (u.group === 'live' ? upLive(run) : '') +
      (acts ? '<div class="acts">' + acts + '</div>' : '') + '</div></div>';
  };
  // a running upgrade: how long it runs (runTicker keeps it current) and the tokens of its Claude session so far (run.usage)
  const upLive = (run) => {
    const since = run.startedAt, us = run.usage;
    const tok = us && us.tokens > 0 ? '<span class="rtok" title="' + ctx.escA('The Claude session of this upgrade so far: ' + ctx.insTok(us.tokens) + ' tokens' +
      (us.cost != null ? ', ' + ctx.insUsd(us.cost) : '') + '. The cost of the session that runs now counts at its end.') + '">' +
      ctx.esc(ctx.insTok(us.tokens) + ' tok' + (us.cost != null ? ' · ' + ctx.insUsd(us.cost) : '')) + '</span>' : '';
    return since || tok ? '<div class="rline"><span class="rtime"' + (since ? ' data-since="' + ctx.escA(since) + '" title="' +
      ctx.escA('Started ' + new Date(since).toLocaleString()) + '"' : '') + '>' + ctx.esc(ctx.runningFor(since)) + '</span>' + tok + '</div>' : '';
  };
  const repBtn = (p) => '<button class="mini" data-rep="' + p.key + '">' + (p.hasPipeline ? icon('report') + 'report' : icon('log') + 'log') + '</button>';
  // the run's own status says what it waits for ("VERIFIED", "PR OPEN — 3 DECISIONS WAITING",
  // "BLOCKED: step 10 …"); a run that stopped blocked or failed needs you as much as a finished one
  // the time the run took (run.minutes: its sessions, without the pauses between them) closes the button line
  // then the tokens of all sessions of the plan (run.usage: the pipeline run and the plan chat)
  const tookChip = (p) => {
    const u = ctx.insPlanUsage(p.run.usage);
    const took = p.run.minutes != null ? '<span title="The run took ' + ctx.escA(ctx.minutesText(p.run.minutes)) +
      ' (the time of its sessions, without the pauses between them)">took ' + ctx.esc(ctx.minutesText(p.run.minutes)) + '</span>' : '';
    const tok = u ? '<span title="' + ctx.escA(u.title) + '">' + ctx.esc(u.text) + '</span>' : '';
    return took || tok ? '<span class="rtime">' + took + (took && tok ? ' · ' : '') + tok + '</span>' : '';
  };
  const doneRow = (dot) => (p) => stripRow(p, dot, p.run.status || '',
    (p.run.links || []).map((l) => '<button class="mini" data-url="' + ctx.escA(l.url) + '">' +
      ctx.esc(p.pr && l.url === p.pr.url ? 'Open PR #' + p.pr.number : l.label.replace(/^Ticket\s+(?=#)/i, '')) + '</button>').join('') + repBtn(p) + tookChip(p));
  // the tokens of the plan so far on a live row (run.usage: the run log that grows, and the plan chat)
  const liveTok = (p) => {
    const u = p.run && ctx.insPlanUsage(p.run.usage);
    return u ? '<span class="rtok" title="' + ctx.escA(u.title) + '">' + ctx.esc(u.text) + '</span>' : '';
  };
  // a live row: the name, then one line with the phase steps, the phase name, the running time of the last
  // session (runningFor; runTicker keeps it current) and the log button
  const liveRow = (p) => {
    const since = p.run && p.run.startedAt, ph = p.run && p.run.phase, time = ctx.runningFor(since);
    const steps = ph ? '<span class="rsteps" title="' + ctx.escA('Phase ' + ph.n + ' of ' + ph.of + ': ' + ph.name) + '">' +
      Array.from({ length: ph.of }, (_, i) => '<i class="' + (i + 1 < ph.n ? 'done' : i + 1 === ph.n ? 'now' : '') + '"></i>').join('') +
      '</span><span class="rph">' + ctx.esc(ph.name) + '</span>' : '';
    return '<div class="rp" data-go="' + p.key + '"><span class="dot live"></span><div class="t"><div class="n">' + stripName(p) + '</div>' +
      '<div class="rline">' + steps + '<span class="rtime"' + (since ? ' data-since="' + ctx.escA(since) +
      '" title="' + ctx.escA('Started ' + new Date(since).toLocaleString()) + '"' : '') + '>' + ctx.esc(time) + '</span>' + liveTok(p) +
      '<button class="mini" data-log="' + p.key + '">' + icon('log') + 'log</button></div></div></div>';
  };
  // one planning row: project pill, lead slot and tickets, the request, then how long it has been planning
  const planRow = (l) => {
    const tk = (l.tickets || []).map((t) => {
      const url = ctx.ticketUrl(t, l.issuesUrl);
      return '<span class="chip tkt"' + (url ? ' data-url="' + ctx.escA(url) + '"' : '') + '>' + ctx.esc((t.repo ? t.repo.split('/')[1] : '') + '#' + t.number) + '</span>';
    }).join('');
    return '<div class="rp" data-plead="' + ctx.escA(l.project) + '" data-pslot="' + ctx.escA(l.lead) + '" title="Open the ' + ctx.escA(l.project + ' ' + l.lead) + ' chat">' +
      '<span class="dot ' + (l.asks ? 'warn' : 'live') + '"></span><div class="t"><div class="n">' + ctx.projPill(l.project) + ctx.esc(l.lead) + tk + '</div>' +
      (l.text ? '<div class="rst" title="' + ctx.escA(l.text) + '">' + ctx.esc(l.text) + '</div>' : '') +
      '<div class="rline">' + (l.asks ? '<span class="rph">asks you</span>' : '') + '<span class="rtime"' + (l.at ? ' data-since="' + ctx.escA(l.at) +
      '" title="' + ctx.escA('Planning since ' + new Date(l.at).toLocaleString()) + '"' : '') + '>' + ctx.esc(ctx.runningFor(l.at)) + '</span></div></div></div>';
  };
  sh += planning.length ? '<div class="sgsec"><div class="cap">' + icon('edit') + 'Planning now · ' + planning.length + '</div><div class="sgrp">' + planning.map(planRow).join('') + '</div></div>' : '';
  sh += stripGroup('bc', icon('warn') + 'Didn’t start', sFailed, (p) => stripRow(p, 'bad', '', '<button class="mini" data-why="' + p.key + '">why?</button>'));
  // ↑ ↓ on each waiting row move it past the waiting row next to it on the screen (docs/plans-dashboard.md, "Start order")
  const sWait = sWaiting.filter(ctx.waitsStart);
  const ordBtns = (p) => {
    const i = sWait.indexOf(p);
    if (i < 0 || sWait.length < 2) return '';
    const b = (dir, to, label) => '<button class="mini ordbtn" data-ord="' + ctx.escA(p.key) + '" data-to="' + ctx.escA(to.key) + '" data-dir="' + dir +
      '" title="' + ctx.escA('Start ' + (dir === 'up' ? 'before ' : 'after ') + to.slug) + '" aria-label="' + ctx.escA('Move ' + p.slug + ' ' + dir) + '">' + label + '</button>';
    // the buttons show on hover and on keyboard focus only (CSS .ordb), so they take no line of the row
    return '<span class="ordb">' + (i > 0 ? b('up', sWait[i - 1], icon('arrowUp', 'solo')) : '') + (i < sWait.length - 1 ? b('down', sWait[i + 1], icon('arrowDown', 'solo')) : '') + '</span>';
  };
  // the caption tag says that the owner's order is in use; its ✕ clears it (docs/plans-dashboard.md, "Start order")
  const ordered = sWait.some((p) => p.startRank != null);
  const ordNote = ordered && sWait.length > 1 ? ' <span class="ordtag" title="Your start order: the top plan starts first. Drag a row to change it.">' + icon('updown') + 'your order' +
    '<button class="ordx" data-ordclear="1" title="Clear your order: the plans start in the line and conductor order again" aria-label="Clear your start order">' + icon('x', 'solo') + '</button></span>' : '';
  // the place of a plan in the order of all projects, so a project pick or a search does not change the numbers
  const allKeys = ordered ? ctx.startKeys() : [];
  const startText = (p) => (ordered && ctx.waitsStart(p) ? (allKeys.indexOf(p.key) + 1) + '. ' : '') + ctx.slotLabel(p);
  // ⏸ Hold on a row that is not held, ▶ Release on a held row (POST /api/hold)
  const holdBtn = (p) => '<button class="mini" data-hold="' + ctx.escA(p.key) + '" data-on="' + (p.hold ? '0' : '1') + '">' + (p.hold ? icon('play') + 'Release' : icon('pause') + 'Hold') + '</button>';
  // ▶ Start now on a row that is not held: the plan starts at once, past the launch gate (quota, run slots, gap)
  const startNowBtn = (p) => p.hold || !p.hasPipeline ? '' : '<button class="mini" data-startnow="' + ctx.escA(p.key) + '" title="Start now, past the launch gate">' + icon('play') + 'Start now</button>';
  // a waiting row can be dragged (data-drag-start); the drag code after renderList moves it
  const waitRow = (p) => {
    const html = stripRow(p, 'warn', startText(p), holdBtn(p) + startNowBtn(p));
    if (!ctx.waitsStart(p) || sWait.length < 2) return html;
    // the ↑ ↓ buttons go at the end of the row (outside its text column), the row gets the drag attributes
    return html.replace('<div class="rp" ', '<div class="rp" draggable="true" title="Drag to change the start order" data-drag-start="' + ctx.escA(p.key) + '" ')
      .replace(/<\/div><\/div>$/, '</div>' + ordBtns(p) + '</div>');
  };
  sh += stripGroup('wc', icon('wait') + 'Starting', sLaunching, (p) => stripRow(p, 'warn', 'setting up…', ''));
  sh += stripGroup('wc', icon('queue') + 'Ready, waiting for a run slot', sWaiting, waitRow, [], ordNote);
  sh += stripGroup('', icon('dot') + 'Running now', sLive, liveRow, uLive);
  sh += stripGroup('wc', icon('wait') + 'Launched, in progress', sInflight, (p) => stripRow(p, 'warn', '', repBtn(p)));
  sh += stripGroup('bc', icon('x') + 'Stopped, blocked or failed', sBad, doneRow('bad'), uBad);
  sh += stripGroup('okc', icon('check') + 'Waiting on you', sReady, doneRow('ok'), uReady);
  // a drag in the Starting list keeps its rows: the next render after the drag draws the strip
  if (ctx.startDrag) ctx.stripStale = true;
  else {
    rs.innerHTML = sh;
    markHits(rs, sq);   // the searched text is marked in the rows
    // a planning row opens its lead chat in the conductor dock of the project's group
    rs.querySelectorAll('[data-plead]').forEach((el) => el.addEventListener('click', () => {
      const sp = ctx.state.find((x) => x.name === el.dataset.plead);
      ctx.ckChat = { project: el.dataset.plead, slug: el.dataset.pslot };
      ctx.ckChatGroup = sp && sp.group;
      ctx.showChecklist(sp && sp.group, false);
    }));
    rs.querySelectorAll('[data-upgo]').forEach((el) =>
      el.addEventListener('click', () => {
        if (el.dataset.upgo) { ctx.keepTab(el.dataset.upgo); ctx.openSession(el.dataset.upgo); }
        else if (el.dataset.uprep) ctx.openUpgradeReport(el.dataset.uprep, el.dataset.hash);
      }));
    rs.querySelectorAll('[data-bsreport]').forEach((el) =>
      el.addEventListener('click', (e) => { e.stopPropagation(); ctx.openUpgradeReport(el.dataset.bsreport, el.dataset.hash, el.dataset.kind || undefined); }));
    rs.querySelectorAll('[data-bsupgrade]').forEach((el) =>
      el.addEventListener('click', async (e) => {
        e.stopPropagation(); el.textContent = 'starting…';
        await ctx.post('/api/bootstrap-upgrade', { project: el.dataset.bsupgrade }, true);
      }));
    rs.querySelectorAll('[data-go]').forEach((el) => {
      if (el.dataset.go === ctx.selected) { el.classList.add('sel'); el.setAttribute('aria-current', 'true'); }
      el.addEventListener('click', () => {
        // the clicked row is in view: the list does not scroll to the plan's row in its project section
        ctx.selected = el.dataset.go; ctx.revealInSide(ctx.selected); renderList(); ctx.renderDetail(true);
      });
    });
    rs.querySelectorAll('[data-ordclear]').forEach((el) =>
      el.addEventListener('click', async (e) => {
        e.stopPropagation();
        const r = await ctx.post('/api/start-order', { order: [] });
        if (r.ok) ctx.refresh(); else alert('⚠️ ' + (r.error || 'The start order was not cleared.'));
      }));
    rs.querySelectorAll('[data-ord]').forEach((el) =>
      el.addEventListener('click', async (e) => {
        e.stopPropagation();
        // the whole order of all projects: the rows that the picker or the search hides keep their places
        const r = await ctx.post('/api/start-order', { order: ctx.moveNext(ctx.startKeys(), el.dataset.ord, el.dataset.to, el.dataset.dir, ctx.shownStartKeys()) });
        if (r.ok) ctx.refresh(); else alert('⚠️ ' + (r.error || 'The start order was not saved.'));
      }));
    rs.querySelectorAll('[data-why]').forEach((el) =>
      el.addEventListener('click', (e) => { e.stopPropagation(); ctx.showLaunchError(ctx.find(el.dataset.why)); }));
    rs.querySelectorAll('[data-startnow]').forEach((el) =>
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const p = ctx.find(el.dataset.startnow);
        if (p) ctx.startNow(p);
      }));
    rs.querySelectorAll('[data-hold]').forEach((el) =>
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const p = ctx.find(el.dataset.hold);
        if (!p) return;
        // a held plan leaves the ▶ Launch queued pick (the server refuses a batch with a held plan)
        if (el.dataset.on === '1' && ctx.picked.delete(p.key)) ctx.renderBar();
        ctx.post('/api/hold', { project: p.project, slug: p.slug, hold: el.dataset.on === '1' }, true);
      }));
    rs.querySelectorAll('[data-log]').forEach((el) =>
      el.addEventListener('click', (e) => { e.stopPropagation(); ctx.openLog(el.dataset.log, 'log'); }));
    rs.querySelectorAll('[data-url]').forEach((el) =>
      el.addEventListener('click', (e) => {
        // a planning row has no plan: its ticket chips open the ticket
        const row = el.closest('[data-go]');
        e.stopPropagation(); ctx.openRunLink(row ? ctx.find(row.dataset.go) : null, el.dataset.url);
      }));
    rs.querySelectorAll('[data-rep]').forEach((el) =>
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const p = ctx.find(el.dataset.rep);
        ctx.openLog(el.dataset.rep, p && p.hasPipeline ? 'report' : 'log');
      }));
  }
  // grouped list: client → project → plans; project sections collapse on header click
  const vis = ctx.visiblePlans();
  // Unfiltered, every registered project shows — an empty one included, so a project
  // added a moment ago doesn't look like it failed to register.
  const filtering = ctx.byId('q').value;
  const arch = ctx.archivedMatches();
  const visWts = visibleWts();
  const shownProjs = ctx.state.filter((s) => ctx.scopeHas(ctx.projScope, s.name, ctx.state) && !ctx.doneOnly.on && (!filtering || vis.some((p) => p.project === s.name)
    || visWts.some((w) => w.project === s.name)));
  const clients = [...new Set(shownProjs.map((s) => s.client))];
  const doneBtn = ctx.byId('doneOnly');
  doneBtn.setAttribute('aria-pressed', String(ctx.doneOnly.on));
  doneBtn.classList.toggle('on', ctx.doneOnly.on);
  ctx.byId('side').innerHTML = !ctx.state.length
    ? '<div class="emptyproj" style="padding:18px 16px">No projects on the dashboard yet.<br><br>' +
      '<button class="primary" data-guide="">Get started</button></div>'
    : clients.map((c) => {
    const projNames = shownProjs.filter((s) => s.client === c).map((s) => s.name);
    const groupOf = (pr) => (ctx.state.find((s) => s.name === pr) || {}).group || '';
    // the group bar of the conductor dock's group is marked (features/checklist/dock.js)
    const ckOn = ctx.ckPick(ctx.ckGroups(ctx.state));
    // the client name is also where a dragged project leaves its group (see the drag code after renderList)
    const head = '<div class="ghead" data-client="' + ctx.escA(c) + '"><span class="gname">' + ctx.esc(c) + '</span>' + (!filtering && ctx.groupOffer(c, ctx.state)
      ? ' <button class="grpadd" data-grpadd="' + ctx.escA(c) + '" title="Put repos of ' + ctx.escA(c) +
        ' in one group: they get one checklist together">' + icon('plus') + 'Group these repos</button>' : '') + '</div>';
    // the projects of one group sit in one box under its bar, at the place of the group's first project
    const done = new Set();
    return head + projNames.map((pr) => {
      const g = groupOf(pr);
      if (!g) return card(pr);
      if (done.has(g)) return '';
      done.add(g);
      const sp = ctx.state.find((s) => s.name === pr) || {};
      const all = ctx.state.filter((s) => s.group === g).map((s) => s.name);
      const fold = ctx.groupFold(g, all, ctx.collapsedProjects);
      // a search shows its matches in a hidden group too
      const cards = fold === 'hide' && !filtering ? '' : projNames.filter((n) => groupOf(n) === g).map(card).join('');
      // the live sprints of the group, under its bar; the row of the sprint that the open checklist tab shows is marked
      const sprCur = ctx.selected === 'ck:' + g ? ctx.ckSprintPick || '' : null;
      const sprints = ctx.grpSprintsHtml(g, (sp.chatsInfo || {}).sprints, sprCur);
      return '<div class="grpbox' + (cards ? '' : ' folded') + '" data-grp="' + ctx.escA(g) + '">' + ctx.groupBarHtml(g, sp.groupInfo, ckOn === g, fold, all.length) + sprints + cards + '</div>';
    }).join('');
    function card(pr) {
      const items = vis.filter((p) => p.project === pr);
      const closed = ctx.collapsedProjects.has(pr);
      const sp = ctx.state.find((s) => s.name === pr) || {};
      const hasLanes = sp.hasLanes;
      // run counters for the whole project (not just filtered-visible plans)
      const projPlans = ctx.plans.filter((p) => p.project === pr);
      const liveN = projPlans.filter((p) => p.live).length;
      const flightN = projPlans.filter((p) => !p.live && ctx.outOf(p) === 'running').length;
      const runBadges =
        (liveN ? '<span class="chip live">' + icon('dot') + liveN + ' running</span>' : '') +
        (flightN ? '<span class="chip warn">' + icon('wait') + flightN + '</span>' : '');
      // one card per project: header, plans and worktrees end together at its bottom edge
      return '<div class="pgrp pcx"' + ctx.projStyle(pr) + '><div class="phead pcx" data-toggle="' + ctx.escA(pr) + '" draggable="true" data-drag-proj="' +
        ctx.escA(pr) + '"' + ctx.projStyle(pr) + '><span class="chev">' +
        icon(closed ? 'chevRight' : 'chevDown', 'solo') + '</span><span class="pname">' + ctx.esc(pr) + '</span>' +
        (sp.mute ? '<button class="pbtn" data-unmute="' + ctx.escA(pr) + '" title="Alerts muted for ' + ctx.escA(pr) +
          ': no sound, no notification. Click to turn them on" aria-label="Turn alerts on for ' + ctx.escA(pr) + '"' +
          (ctx.muteBusy ? ' disabled' : '') + '>' + icon('bellOff', 'solo') + '</button>' : '') +
        (hasLanes ? '<button class="pbtn" data-suggest="' + ctx.escA(pr) +
          '" title="Suggest a parallel launch batch" aria-label="Suggest a parallel launch batch">' + icon('bolt', 'solo') + '</button>' : '') +
        '<button class="pbtn" data-vscode="' + ctx.escA(pr) + '" title="Open ' + ctx.escA(sp.root) +
          ' in VS Code" aria-label="Open in VS Code">' + ctx.VSCODE_SVG + '</button>' + ctx.bootstrapRunButtons(pr, sp) + runBadges +
        (sp.setupLevel === 'red' ? '<span class="chip bad x" data-guide="' + ctx.escA(sp.root) +
          '" title="something required is missing — see what and how to fix it">needs setup</span>'
          // the unattended upgrade ends in a GitHub PR: a repo with no GitHub origin keeps the copy-prompt chip
          : sp.bootstrap === 'outdated' && sp.issuesUrl ? ctx.bootstrapUpgradeChip(pr, sp)
          : sp.bootstrap ? '<span class="chip warn x" data-bscopy="' + ctx.escA(sp.bootstrapPrompt || '') + '" title="' +
            (sp.bootstrap === 'missing' ? 'never set up with /bootstrap-project'
              : sp.bootstrap === 'error' ? 'render.mjs could not check .claude/bootstrap.json'
              : 'the bootstrap-project templates changed since the last apply — run /bootstrap-project --upgrade') +
            ' — click to copy the prompt">' + (sp.bootstrap === 'missing' ? 'needs bootstrap'
              : sp.bootstrap === 'error' ? 'bootstrap error' : 'bootstrap update') + '</span>' : '') +
        ctx.bootstrapCollectChip(pr, sp) +
        '<span class="cnt">' + items.length + ' plan' + (items.length === 1 ? '' : 's') +
        '</span></div>' + (closed ? '' : (items.length ? ctx.planRows(items, ctx.foldedParents, ctx.selected, !!filtering, ctx.picked, filtering ? projPlans : null).map((r) => itemHtml(r.p, false, r)).join('')
          : filtering ? '' : '<div class="emptyproj">' + (projPlans.length ? 'All plans are archived.'
            : 'No plans yet — add a <code>.md</code> file to <code>' + ctx.esc(sp.plansDir) + '</code>.') + '</div>') +
          wtSectionHtml(pr, visWts.filter((w) => w.project === pr))) + '</div>';
    }
  }).join('') + (arch.length ? '<div class="ghead">' + ARCHIVE_ICON + 'Archived' + (filtering ? ' — ' + arch.length + ' match' +
    (arch.length === 1 ? '' : 'es') : '') + '</div><div class="pgrp">' +
    arch.map((p) => itemHtml(p, true)).join('') + '</div>'
    : ctx.doneOnly.on ? '<div class="emptyproj" style="padding:18px 16px">No done plans' + (filtering ? ' match the search.' : ' yet.') + '</div>' : '');
  markHits(ctx.byId('side'), filtering);   // the searched text is marked in the rows
  ctx.byId('side').querySelectorAll('[data-guide]').forEach((el) =>
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      if (el.dataset.guide) ctx.onbOpenCards.add(el.dataset.guide);
      ctx.openGuide(el.dataset.guide ? 1 : 0);
    }));
  ctx.byId('side').querySelectorAll('[data-bscopy]').forEach((el) =>
    el.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!el.dataset.bscopy) { ctx.openGuide(1); return; }   // a server from before this field
      const was = el.innerHTML, ok = await ctx.copyText(el.dataset.bscopy);
      el.innerHTML = ok ? icon('check') + 'copied' : 'copy failed';
      setTimeout(() => { el.innerHTML = was; }, 1400);
    }));
  ctx.byId('side').querySelectorAll('[data-bsupgrade]').forEach((el) =>
    el.addEventListener('click', async (e) => {
      e.stopPropagation();
      el.textContent = 'starting…';
      await ctx.post('/api/bootstrap-upgrade', { project: el.dataset.bsupgrade }, true);
    }));
  // the "Collect template updates" chip of the collector repo's card (and its "collect failed" retry)
  ctx.byId('side').querySelectorAll('[data-bscollect]').forEach((el) =>
    el.addEventListener('click', async (e) => {
      e.stopPropagation();
      el.textContent = 'starting…';
      await ctx.post('/api/bootstrap-collect', el.dataset.bscollect ? { hash: el.dataset.bscollect } : {}, true);
    }));
  ctx.byId('side').querySelectorAll('[data-upchat]').forEach((el) =>
    el.addEventListener('click', (e) => { e.stopPropagation(); ctx.keepTab(el.dataset.upchat); ctx.openSession(el.dataset.upchat); }));
  ctx.byId('side').querySelectorAll('[data-bsreport]').forEach((el) =>
    el.addEventListener('click', (e) => { e.stopPropagation(); ctx.openUpgradeReport(el.dataset.bsreport, el.dataset.hash, el.dataset.kind || undefined); }));
  // the PR link opens in a new tab; the click must not fold the project card
  ctx.byId('side').querySelectorAll('[data-bspr]').forEach((el) =>
    el.addEventListener('click', (e) => e.stopPropagation()));
  ctx.byId('side').querySelectorAll('[data-ckgroup]').forEach((el) =>
    el.addEventListener('click', () => {
      const g = el.dataset.ckgroup;
      ctx.groupFoldToggle(g, ctx.state.filter((s) => s.group === g).map((s) => s.name), ctx.collapsedProjects);
      ctx.saveCollapsed(); ctx.showChecklist(g); renderList();
    }));
  // a sprint row opens its sprint in the checklist tab of its group (features/checklist/panel.js showSprint())
  ctx.byId('side').querySelectorAll('[data-grpspr]').forEach((el) =>
    el.addEventListener('click', () => ctx.showSprint(el.dataset.grpsprOf, el.dataset.grpspr)));
  ctx.byId('side').querySelectorAll('[data-grpfold]').forEach((el) =>
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const g = el.dataset.grpfold;
      ctx.groupFoldNext(g, ctx.state.filter((s) => s.group === g).map((s) => s.name), ctx.collapsedProjects);
      ctx.saveCollapsed(); renderList();
    }));
  ctx.byId('side').querySelectorAll('[data-grpadd]').forEach((el) =>
    el.addEventListener('click', (e) => { e.stopPropagation(); ctx.openGroupForm(el.dataset.grpadd); }));  ctx.byId('side').querySelectorAll('[data-suggest]').forEach((el) =>
    el.addEventListener('click', (e) => { e.stopPropagation(); ctx.openSuggest(el.dataset.suggest); }));
  ctx.byId('side').querySelectorAll('[data-vscode]').forEach((el) =>
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      ctx.post('/api/vscode-project', { project: el.dataset.vscode });
    }));
  // the 🔕 on a muted project's header turns its alerts on again; the click must not fold the project card
  ctx.byId('side').querySelectorAll('[data-unmute]').forEach((el) =>
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      ctx.muteSave([el.dataset.unmute], false);
    }));
  ctx.byId('side').querySelectorAll('.phead[data-toggle]').forEach((el) =>
    el.addEventListener('click', () => {
      const pr = el.dataset.toggle;
      ctx.collapsedProjects.has(pr) ? ctx.collapsedProjects.delete(pr) : ctx.collapsedProjects.add(pr);
      ctx.saveCollapsed(); renderList();
    }));
  // the fold button of a parent plan; the stop keeps the click from opening the parent plan
  ctx.byId('side').querySelectorAll('[data-kidfold]').forEach((el) =>
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const k = el.dataset.kidfold;
      ctx.foldedParents.has(k) ? ctx.foldedParents.delete(k) : ctx.foldedParents.add(k);
      ctx.saveFoldedParents(); renderList();
    }));
  ctx.byId('side').querySelectorAll('.wthead[data-wtfold]').forEach((el) =>
    el.addEventListener('click', () => {
      const k = 'wt:' + el.dataset.wtfold;
      ctx.collapsedProjects.has(k) ? ctx.collapsedProjects.delete(k) : ctx.collapsedProjects.add(k);
      ctx.saveCollapsed(); renderList();
    }));
  // a click opens the row in the preview tab; a double-click keeps that tab (only the box queues a plan).
  // Timed by hand because the first click re-renders the list, so the browser's dblclick never fires.
  ctx.byId('side').querySelectorAll('.item[data-key]').forEach((el) =>
    el.addEventListener('click', (e) => {
      if (e.target.dataset.check) return;
      const key = el.dataset.key, now = Date.now();
      if (ctx.sideDoubleClick(lastItemClick, key, now)) {
        lastItemClick = {};
        getSelection().removeAllRanges();
        ctx.keepTab(key);
        return;
      }
      lastItemClick = { key, at: now };
      ctx.selected = key; ctx.tabPreviewNext = true; renderList(); ctx.renderDetail(true);
    }));
  ctx.byId('side').querySelectorAll('input[data-check]').forEach((el) =>
    el.addEventListener('change', () => {
      el.checked ? ctx.picked.add(el.dataset.check) : ctx.picked.delete(el.dataset.check);
      ctx.renderBar(); renderList();
    }));
}

