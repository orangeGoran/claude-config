import { routerState } from '../../page/js/shell/router.js';
import { scopeHas } from '../../page/js/shell/scope.js';
import { esc } from '../../page/js/text.js';
import { INS_DAY, INS_PRESETS, INS_MON, insDayStart, insDayText, insDayShort, insSpan, insShift, insFilter, insGroupOff, insGroupOn, insOff, insToggle, insFreeHue } from './insights-math.js';

let ctx;
export const insState = { insData: null, insErr: null, insReq: 0, insTable: false, insLookDrawn: null, insPrDrawn: null, insHidden: [], insF: { days: 30, off: [] }, insMetric: 'usd', INS_METRICS: [['usd', '$'], ['tokens', 'Tokens'], ['plans', 'Plans']], insCal: { month: 0, pending: null } };
try { insState.insF = insFilter(localStorage.getItem('dash-insights')); } catch {}
export const saveInsF = () => { try { localStorage.setItem('dash-insights', JSON.stringify(insState.insF)); } catch {} };
// the view of Insights: 'usd' (the cost), 'tokens' or 'plans' (plans created and the PR flow); saved apart from the filter
try { const v = localStorage.getItem('dash-insights-metric'); if (insState.INS_METRICS.some(([k]) => k === v)) insState.insMetric = v; } catch {}
/**
 * Loads GET /api/insights and draws it. An answer of an older request is dropped; an answer while Insights does not show is kept, not drawn.
 * A failed load shows its error only while no data came yet: a failed 60-second reload keeps the numbers on the page.
 */
export async function loadInsights() {
  const n = ++insState.insReq;
  if (!insState.insData) ctx.renderInsights();
  let data;
  try {
    const res = await fetch('/api/insights');
    data = await res.json().catch(() => null);
    if (!res.ok || !data || !Array.isArray(data.runs)) throw new Error((data && data.error) || 'HTTP ' + res.status);
  } catch (e) {
    if (n !== insState.insReq) return;
    insState.insErr = String((e && e.message) || e);
    if (routerState.pageNow === 'insights' && !insState.insData) ctx.renderInsights();
    return;
  }
  if (n !== insState.insReq) return;
  insState.insData = data; insState.insErr = null;
  if (routerState.pageNow === 'insights') ctx.renderInsights();
}
// the chip names: every registered project, then every project that is only in the run log
export function insNames() {
  const names = (insState.insData.projects || []).map((p) => p.name);
  for (const r of insState.insData.runs) if (!names.includes(r.project)) names.push(r.project);
  return names;
}
// the chip names that show: the names of insNames() that the header project pick holds (a run-log-only project shows only with All projects)
export const insChipNames = () => insNames().filter((n) => scopeHas(ctx.projScope, n, ctx.state));
// the hidden chips of insState.insF.off that the pick does not show (`names`: the chips that show): a chip click inside a pick keeps them hidden
export const insOffOutside = (names) => { const all = insNames(); return insState.insF.off.filter((n) => !names.includes(n) && all.includes(n)); };
// the key of the PR data of the plans, the pick and the groups of the projects: refreshOnce draws Insights again when it changes
// (Waiting for you, PR to merge; a project that joins or leaves the picked group changes the chips)
export const insPrKey = () => ctx.projScope + '#' + ctx.state.map((s) => s.name + ':' + (s.group || '')).join(',') + '#' +
  ctx.plans.map((p) => p.key + ':' + (p.archived ? 'a' : '') + ':' +
  (p.pr ? [p.pr.number, p.pr.state, p.pr.isDraft, p.pr.createdAt, p.pr.mergedAt].join(',') : '')).join('|');
// the groups of the projects (Settings → group) that have a chip: [[group, member names]], sorted by group
export function insGroups(names) {
  return ctx.ckGroups(ctx.state).map((g) => [g, ctx.state.filter((p) => p.group === g).map((p) => p.name).filter((n) => names.includes(n))])
    .filter(([, members]) => members.length);
}
// the project colour: ctx.projLook() for a registered project; a run-log-only project gets a hue that no registered project has
export function insLook(name, names) {
  const reg = (insState.insData.projects || []).length, i = names.indexOf(name);
  if (i < reg) return ctx.projLook(name).style;
  const used = names.slice(0, reg).map((n) => /--ph:(\d+)/.exec(ctx.projLook(n).style)).filter(Boolean).map((m) => +m[1]);
  return '--ph:' + insFreeHue(used, i - reg);
}
// the period popover (#insperpop, outside #insights, so the 60-second redraw does not close it): the presets on the left,
// a one-month calendar on the right. A preset applies at once; in the calendar the first click is the first day, the second
// click the last day, and then the range applies. A future day takes no click.
/** Sets the period filter, saves it, closes the popover and draws Insights again. */
export function setInsPeriod(f) {
  insState.insF = { ...insState.insF, ...f };
  if (insState.insF.days !== 'custom') { delete insState.insF.from; delete insState.insF.to; }
  saveInsF(); ctx.byId('insperpop').hidePopover(); ctx.renderInsights();
}
/** Draws the presets and the calendar of the month insState.insCal.month, with the period of insState.insF (or the first day picked) marked. */
export function renderInsPeriod() {
  const now = Date.now(), today = insDayStart(insDayText(now)), span = insSpan(insState.insF, now);
  const pre = INS_PRESETS.map(([v, n]) => '<button data-preset="' + v + '"' + (v === insState.insF.days ? ' class="cur" aria-current="true"' : '') + '>' + esc(n) + '</button>').join('');
  const m = new Date(insState.insCal.month), first = new Date(m.getFullYear(), m.getMonth(), 1).getTime(), lead = (new Date(first).getDay() + 6) % 7;
  const a = insState.insCal.pending ?? (span ? insDayStart(insDayText(span.from)) : null);
  const b = insState.insCal.pending ?? (span ? insDayStart(insDayText(Math.min(span.to, now) - 1)) : null);
  let days = '';
  for (let i = 0; i < 42; i++) {
    const t = insDayStart(insDayText(first), i - lead), d = new Date(t), inM = d.getMonth() === m.getMonth(), off = !inM || t > today;
    const cls = ['insd', off ? 'out' : '', a != null && t > a && t < b ? 'in' : '', t === a ? 'a' : '', t === b ? 'b' : '', t === today ? 'today' : ''].filter(Boolean).join(' ');
    days += off ? '<span class="' + cls + '">' + d.getDate() + '</span>'
      : '<button class="' + cls + '" data-day="' + insDayText(t) + '" aria-label="' + ctx.escA(insDayShort(t, now + 400 * INS_DAY)) + '">' + d.getDate() + '</button>';
  }
  ctx.byId('insperpop').innerHTML = '<div class="insprel">' + pre + '</div><div class="inscal"><div class="inscalhd">' +
    '<button data-mon="-1" aria-label="Previous month">‹</button><span>' + INS_MON[m.getMonth()] + ' ' + m.getFullYear() + '</span>' +
    '<button data-mon="1" aria-label="Next month"' + (first + 31 * INS_DAY > now ? ' disabled' : '') + '>›</button></div><div class="inscalg">' +
    ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((w) => '<span class="wd">' + w + '</span>').join('') + days + '</div>' +
    '<div class="dim inscalft">' + (insState.insCal.pending != null ? 'Now click the last day' : 'Click the first day, then the last day') + '</div></div>';
}

/** Wires the Insights filters to the page. */
export function initInsightsFilters(operations) {
  ctx = operations;
  setInterval(() => { if (routerState.pageNow === 'insights') loadInsights(); }, 60000);
ctx.byId('insights').addEventListener('click', (e) => {
  const c = e.target.closest('[data-proj]'), t = e.target.closest('[data-instable]'), g = e.target.closest('[data-group]');
  const st = e.target.closest('[data-insstep]'), mt = e.target.closest('[data-insmetric]');
  if (mt) {
    insState.insMetric = insState.INS_METRICS.some(([k]) => k === mt.dataset.insmetric) ? mt.dataset.insmetric : 'usd';
    try { localStorage.setItem('dash-insights-metric', insState.insMetric); } catch {}
    ctx.renderInsights();
  } else if (st) {
    const nx = insShift(insState.insF, +st.dataset.insstep, Date.now());
    if (nx) { insState.insF = { ...insState.insF, ...nx }; if (insState.insF.days !== 'custom') { delete insState.insF.from; delete insState.insF.to; } saveInsF(); ctx.renderInsights(); }
  } else if (g && insState.insData) {
    const names = insChipNames(), members = insGroups(names).find(([n]) => n === g.dataset.group)?.[1] || [];
    insState.insF.off = [...insOffOutside(names), ...(insGroupOn(insOff(insState.insF.off, names), names, members) ? [] : insGroupOff(names, members))];
    saveInsF(); ctx.renderInsights();
  } else if (c && insState.insData) {
    const names = insChipNames();
    insState.insF.off = [...insOffOutside(names), ...insToggle(insState.insF.off, names, c.dataset.proj)];   // the last chip that is on stays on
    saveInsF(); ctx.renderInsights();
  } else if (t) { insState.insTable = !insState.insTable; ctx.renderInsights(); }
});
ctx.byId('insperpop').addEventListener('toggle', (e) => {
  if (e.newState !== 'open') return;
  const now = Date.now(), span = insSpan(insState.insF, now), end = new Date(span ? Math.min(span.to, now) - 1 : now);
  insState.insCal = { month: new Date(end.getFullYear(), end.getMonth(), 1).getTime(), pending: null };
  renderInsPeriod();
  const r = ctx.byId('insPerBtn').getBoundingClientRect(), M = ctx.byId('insperpop');
  M.style.top = Math.round(r.bottom + 4) + 'px';
  M.style.left = Math.round(Math.max(8, Math.min(r.left, innerWidth - M.offsetWidth - 8))) + 'px';
});
ctx.byId('insperpop').addEventListener('click', (e) => {
  const p = e.target.closest('[data-preset]'), mon = e.target.closest('[data-mon]'), day = e.target.closest('[data-day]');
  if (p) setInsPeriod({ days: /^\d+$/.test(p.dataset.preset) ? +p.dataset.preset : p.dataset.preset });
  else if (mon) { const m = new Date(insState.insCal.month); insState.insCal.month = new Date(m.getFullYear(), m.getMonth() + +mon.dataset.mon, 1).getTime(); renderInsPeriod(); }
  else if (day) {
    if (insState.insCal.pending == null) { insState.insCal.pending = insDayStart(day.dataset.day); renderInsPeriod(); return; }
    const first = insDayText(insState.insCal.pending);
    setInsPeriod({ days: 'custom', from: first <= day.dataset.day ? first : day.dataset.day, to: first <= day.dataset.day ? day.dataset.day : first });
  }
});
}
