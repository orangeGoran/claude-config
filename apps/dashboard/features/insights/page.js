import { esc } from '../../page/js/text.js';
import { INS_DAY, insDate, insSpan, insPeriodText, insShift, insSpanDays, insPick, insPrevious, insKpis, insUnit, insBuckets, insPhases, insProjects, insGroupOn, insOff, insPlanItems, insPrRows, insPrFlow, insPrBuckets, insPlanKpis, insPlanProjects, insTop, insPhaseMinutes, insLaunchToPr, insPrToMerge, insHave, insRounds, insFindings, insReverts, INS_CHAT_KINDS, insChatName, insChatPick, insChatKinds, insSum, insAccounts } from './insights-math.js';
import { insAccountLooks, insAccountPanel } from './account-panel.js';
import { insState, insNames, insChipNames, insPrKey, insGroups, insLook } from './filters.js';
import { insEmpty, insDay, insStepName, insChartName } from './panel-kit.js';
import { insWeekPanel } from './weeks.js';
import { insChatFrom, insChatCostFrom, insChatLook, insChatKindPanel } from './chat-kinds.js';
import { insPhasePanel } from './phases.js';
import { insProjPanel, insPlanProjPanel } from './projects.js';
import { insPrPanel } from './pull-requests.js';
import { insTopPanel } from './top.js';
import { insSpeedPanel } from './speed.js';
import { insRoundPanel, insFindPanel, insRevertPanel } from './quality.js';
import { icon } from '../../page/js/icons.js';

let ctx;
/** Wires the Insights page to its shared page values. */
export function initInsightsPage(operations) {
  ctx = operations;
// the week tooltip: the week, its runs and the spend per project
ctx.byId('insights').addEventListener('pointermove', (e) => {
  const tip = ctx.byId('insights').querySelector('.instip');
  if (!tip) return;
  const g = e.target.closest && e.target.closest('[data-tip]');
  if (!g) { tip.hidden = true; return; }
  tip.textContent = g.dataset.tip;
  tip.hidden = false;
  tip.style.left = Math.min(e.clientX + 12, innerWidth - tip.offsetWidth - 8) + 'px';
  tip.style.top = (e.clientY + 14) + 'px';
});
ctx.byId('insights').addEventListener('pointerleave', () => { const tip = ctx.byId('insights').querySelector('.instip'); if (tip) tip.hidden = true; });
}

/**
 * Gives a function that puts the keyboard focus and the scroll place back on the scroll table `fa` after a redraw of `el`,
 * or null when `fa` is no scroll table. The table is found by the place of its panel: a view always draws the same panels.
 */
export function insScrollKeep(el, fa) {
  if (!fa?.classList?.contains('instscroll')) return null;
  const at = [...el.querySelectorAll('.inspanel')].indexOf(fa.closest('.inspanel')), left = fa.scrollLeft;
  return () => {
    const box = el.querySelectorAll('.inspanel')[at]?.querySelector('.instscroll');
    if (!box) return;
    box.focus({ preventScroll: true });
    box.scrollLeft = left;
  };
}

/**
 * Draws the Insights page from insState.insData and insState.insF: the period and the chips, the KPI row and the panels. Before the first
 * answer it shows "loading…", or the error of the failed load. A focused period, chip, Table button or scroll table keeps the focus.
 */
export function renderInsights() {
  const { byId, escA, projLook, plans } = ctx;
  const el = byId('insights');
  if (!insState.insData) {
    el.innerHTML = insState.insErr ? '<div class="insmsg">Cannot load Insights: ' + esc(insState.insErr) + '</div>' : '<div class="insmsg dim">loading…</div>';
    return;
  }
  const fa = el.contains(document.activeElement) ? document.activeElement : null;
  const focusSel = !fa ? null : fa.dataset.days != null ? '[data-days="' + fa.dataset.days + '"]'
    : fa.dataset.proj != null ? '[data-proj="' + CSS.escape(fa.dataset.proj) + '"]'
    : fa.dataset.group != null ? '[data-group="' + CSS.escape(fa.dataset.group) + '"]'
    : fa.dataset.insmetric != null ? '[data-insmetric="' + fa.dataset.insmetric + '"]'
    : fa.dataset.insstep != null ? '[data-insstep="' + fa.dataset.insstep + '"]'
    : fa.id === 'insPerBtn' ? '#insPerBtn' : fa.hasAttribute('data-instable') ? '[data-instable]' : null;
  const scrollBack = insScrollKeep(el, fa);
  projLook(''); insState.insLookDrawn = ctx.projLookKey; insState.insPrDrawn = insPrKey();
  // the chips are the projects of the header pick; the colours come from the whole list
  const all = insNames(), names = insChipNames();
  const off = insOff(insState.insF.off, names);   // every chip off: all turn on
  insState.insHidden = [...off, ...all.filter((n) => !names.includes(n))];
  const shown = names.filter((n) => !off.includes(n)), look = (n) => insLook(n, all);
  const now = Date.now(), days = insState.insF.days, runs = insState.insData.runs, span = insSpan(insState.insF, now);
  const rs = insPick(runs, { span, off: insState.insHidden }), prev = insPrevious(runs, { span, off: insState.insHidden });
  // the chat turns of the period: the projects that are on, and a conductor when a project of its group is on
  const groupShown = (g) => (insState.insData.projects || []).some((p) => p.group === g && shown.includes(p.name));
  const cs = insChatPick(insState.insData.chats, { span, shown, groupShown });
  const cFrom = insChatFrom();
  // the chat turns of the period before (for the first KPI tile), or null when the chat log starts after that period began
  const prevSpan = span ? { from: span.from - (span.to - span.from), to: span.from } : null;
  const chatPrev = prevSpan && cFrom <= prevSpan.from ? insChatPick(insState.insData.chats, { span: prevSpan, shown, groupShown }) : null;
  // the plans of the PR panels: only the projects that have a chip (the chips are the projects of the pick). A project that came
  // after the last /api/insights answer has no chip yet, so it shows from the next load, as in every other panel
  const pickPlans = plans.filter((p) => names.includes(p.project));
  // the period button: the preset name and its days; it opens #insperpop (the presets and the range calendar)
  const pt = insPeriodText(insState.insF, now);
  const step = (dir) => { const nx = insShift(insState.insF, dir, now);
    return '<button class="insarrow" data-insstep="' + dir + '" aria-label="' + (dir < 0 ? 'Previous period' : 'Next period') + '"' +
      (nx ? ' title="' + escA(Object.values(insPeriodText(nx, now)).filter(Boolean).join(': ')) + '"' : ' disabled') + '>' + (dir < 0 ? '‹' : '›') + '</button>'; };
  const per = step(-1) + '<button id="insPerBtn" class="insperbtn" popovertarget="insperpop" aria-haspopup="true" title="Pick the period">' +
    '<b>' + esc(pt.label) + '</b>' + (pt.sub ? '<span class="dim">' + esc(pt.sub) + '</span>' : '') + '<span class="dim">' + icon('chevDown', 'solo') + '</span></button>' + step(1);
  // the group chips: a click shows only the projects of the group, a second click shows all projects again
  const grps = insGroups(names).map(([g, members]) => { const on = insGroupOn(off, names, members);
    return '<button class="insgrp' + (on ? ' on' : '') + '" data-group="' + escA(g) + '" aria-pressed="' + on + '" title="' +
      escA(members.join(', ')) + '">' + esc(g) + '</button>'; }).join('');
  const chips = names.map((n) => '<button class="inschip pcx' + (off.includes(n) ? '' : ' on') + '" style="' + escA(look(n)) +
    '" data-proj="' + escA(n) + '" aria-pressed="' + !off.includes(n) + '"><span class="insdot"></span>' + esc(n) + '</button>').join('');
  // the chart step follows the length of the period (all time: from the first run of the period to now)
  const end = span ? Math.min(span.to, now) - 1 : now, firstRun = Math.min(...rs.map(insDate).filter((t) => !Number.isNaN(t)), end);
  const unit = insUnit(Math.round((end - (span ? span.from : firstRun)) / INS_DAY));   // whole days: a daylight-saving hour does not count
  // the Plans view: the plans created and the PR flow of the period, from the plan file names and the PR lists
  const projs = insState.insData.projects || [], plansView = insState.insMetric === 'plans';
  const pitems = plansView ? insPlanItems(projs, { span, off: insState.insHidden }) : [], prRows = plansView ? insPrRows(projs, insState.insHidden) : [];
  const pstart = span ? span.from : Math.min(...pitems.map(insDate), ...prRows.map((r) => r.open).filter((t) => !Number.isNaN(t)), end);
  const punit = plansView && !span ? insUnit(Math.round((end - pstart) / INS_DAY)) : unit;
  const flow = plansView ? insPrFlow(prRows, span) : null;
  const tiles = plansView
    ? insPlanKpis(pitems, span ? insPlanItems(projs, { span: { from: span.from - (span.to - span.from), to: span.from }, off: insState.insHidden }) : null,
      flow, prRows.filter((r) => r.state === 'OPEN').length, insSpanDays(span))
    : insKpis(rs, prev, insSpanDays(span), insState.insMetric, { now: cs, prev: chatPrev });
  const kpis = tiles.map((t) => '<div class="inskpi"' + (t.hint ? ' title="' + escA(t.hint) + '"' : '') + '><div class="k">' + esc(t.k) + '</div><div class="v">' +
    esc(t.v) + '</div><div class="s dim">' + esc(t.s) + '</div></div>').join('');
  const panel = (cls, title, body, extra = '') => '<section class="inspanel ' + cls + '"><div class="insph"><h2>' + esc(title) +
    '</h2>' + extra + '</div>' + body + '</section>';
  // the quality panels: review rounds, findings and revert checks of the runs, each with "<have> of <of> runs have this data"
  const qr = insRounds(rs), qf = insFindings(rs), qv = insReverts(rs);
  // the Accounts panel and the Account cell of "Most expensive runs" share one colour map (also in the Plans view)
  const accRows = insAccounts(rs, cs, insState.insMetric === 'tokens' ? 'tokens' : 'usd'), accLooks = insAccountLooks(accRows),
    acctNames = insState.insData.accountNames || {};
  const sub = (q) => '<span class="dim">' + esc(insHave(q.have, q.of)) + '</span>';
  const tbl = '<button class="insmini" data-instable aria-pressed="' + insState.insTable + '">' + (insState.insTable ? 'Chart' : 'Table') + '</button>';
  // the $ / Tokens / Plans switch (Cost by phase stays in dollars: the run log has no tokens per phase)
  const met = '<div class="insmet" role="group" aria-label="Show">' + insState.INS_METRICS.map(([v, n]) =>
    '<button data-insmetric="' + v + '" aria-pressed="' + (insState.insMetric === v) + '"' + (insState.insMetric === v ? ' class="on"' : '') + '>' + n + '</button>').join('') + '</div>';
  el.innerHTML = '<div class="insbar"><div class="insper-g" role="group" aria-label="Period">' + per + '</div>' + met +
    (grps ? '<div class="inschips" role="group" aria-label="Groups">' + grps + '</div>' : '') +
    '<div class="inschips" role="group" aria-label="Projects">' + (chips || '<span class="dim">No project of this pick is in the run log or the registry.</span>') + '</div></div>' +
    (runs.length ? '' : '<p class="insmsg">The run log is empty. Run <code>node apps/dashboard/insights.mjs --migrate</code> once to add the old runs.</p>') +
    '<div class="inskpis">' + kpis + '</div><div class="insgrid">' +
    (plansView
      ? panel('w8', 'Plans created per ' + punit, pitems.length ? insWeekPanel(insBuckets(pitems, punit, pstart, end, 'plans'), shown, look, punit)
        : '<p class="dim insnone">No plans created in this period.</p>', tbl) +
        panel('w4', 'PR flow', insPrPanel(flow, insPrBuckets(prRows, punit, pstart, end), punit)) +
        panel('w7', 'Projects', insPlanProjPanel(insPlanProjects(shown, pitems, prRows, span), look))
      : panel('w8', insChartName() + ' per ' + unit, insWeekPanel(rs.length ? insBuckets(rs, unit, span ? span.from : null, end, insState.insMetric) : [], shown, look, unit), tbl) +
        panel('w4', 'Cost by phase', insPhasePanel(insPhases(rs))) +
        panel('w8', 'Chats: ' + insChartName().toLowerCase() + ' per ' + unit + (Number.isFinite(cFrom) && cFrom > (span ? span.from : -Infinity) ? ' (since ' + insDay(cFrom) + ')' : ''), cs.length
          ? insWeekPanel(insBuckets(cs.map((c) => ({ ...c, project: insChatName(c.kind) })), unit, Math.max(cFrom, span ? span.from : -Infinity), end, insState.insMetric),
            INS_CHAT_KINDS.map(([, n]) => n), insChatLook, unit, 'turn')
          : '<p class="dim insnone">No chat turns in this period. The dashboard counts the chats from ' + esc(Number.isFinite(cFrom) ? insDay(cFrom) : 'now on') + '.</p>', tbl) +
        panel('w4', 'Chats by kind', insChatKindPanel(insChatKinds(cs, insState.insMetric), insSum(cs, insState.insMetric),
          insSum(rs.filter((r) => insDate(r) >= cFrom), insState.insMetric), Math.max(cFrom, span ? span.from : -Infinity),
          cs.some((c) => c.backfill) && insChatCostFrom())) +
        panel('w7', 'Projects', insProjPanel(insProjects(rs, shown, insState.insMetric), look)) +
        panel('w5', 'Accounts', insAccountPanel(accRows, acctNames, accLooks))) +
    panel('w6', 'Most expensive runs', insTopPanel(insTop(rs), look, acctNames, accLooks)) +
    panel('w6', 'Speed', insSpeedPanel(insLaunchToPr(rs, plans), insPrToMerge(pickPlans, { span, off: insState.insHidden }), insPhaseMinutes(rs))) +
    panel('w4', 'Review rounds', insRoundPanel(qr), sub(qr)) +
    panel('w4', 'Findings', insFindPanel(qf), sub(qf)) +
    panel('w4', 'Revert checks', insRevertPanel(qv), sub(qv)) +
    '</div><div class="instip" hidden></div>';
  if (focusSel) el.querySelector(focusSel)?.focus({ preventScroll: true });
  scrollBack?.();
}
