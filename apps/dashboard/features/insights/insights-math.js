// The sums of the Insights page. Pure functions (no document, no localStorage).
// `page/js/main.js` and `features/insights/insights-math.test.mjs` import them.
export const INS_DAY = 864e5;
/** Gives the page of a URL: /insights, /groups or /dashboard by the path; on / a query means the Dashboard, else the stored page (first visit: Insights). */
export function pageFromUrl(pathname, search, stored) {
  if (pathname === '/insights') return 'insights';
  if (pathname === '/groups') return 'groups';
  if (pathname === '/dashboard') return 'dashboard';
  if (search && search !== '?') return 'dashboard';
  return stored === 'dashboard' || stored === 'groups' ? stored : 'insights';
}
/** Gives the date of a run in ms: `launched`, else `ended` (NaN when neither parses). */
export function insDate(r) { return Date.parse(r.launched || r.ended); }
/** Gives local 00:00 in ms of a 'YYYY-MM-DD' text, `add` days later (NaN for another text). */
export function insDayStart(text, add = 0) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text || '');
  return m ? new Date(+m[1], m[2] - 1, +m[3] + add).getTime() : NaN;
}
/** Gives the 'YYYY-MM-DD' text of the local day of `t`. */
export function insDayText(t) {
  const d = new Date(t);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
/** The period presets of the period button, in menu order: [days value, name]. 'custom' is the range picked in the calendar. */
export const INS_PRESETS = [[1, 'Today'], [7, 'Last 7 days'], [30, 'Last 30 days'], ['week', 'This week'], ['lastweek', 'Last week'], ['month', 'This month'], ['lastmonth', 'Last month'], ['year', 'This year'], [0, 'All time']];
/**
 * Gives the period { from, to } in ms of the filter `f`, or null for all time (days 0, or a custom period with a bad date).
 * days 1, 7 or 30: the last days to `now`, today included, from local 00:00 of the first day. 'week', 'month', 'year': from local 00:00 of the first day (a week starts on
 * Monday) to `now`. 'lastweek', 'lastmonth': the whole week or month before. 'custom': local 00:00 of `f.from` to the end of the day `f.to`; a reversed pair is swapped.
 */
export function insSpan(f, now) {
  const d = new Date(now), y = d.getFullYear(), mo = d.getMonth();
  const mon = d.getDate() - (d.getDay() + 6) % 7;   // the day of the month of this Monday
  if (f.days === 'week') return { from: new Date(y, mo, mon).getTime(), to: now };
  if (f.days === 'lastweek') return { from: new Date(y, mo, mon - 7).getTime(), to: new Date(y, mo, mon).getTime() };
  if (f.days === 'month') return { from: new Date(y, mo, 1).getTime(), to: now };
  if (f.days === 'lastmonth') return { from: new Date(y, mo - 1, 1).getTime(), to: new Date(y, mo, 1).getTime() };
  if (f.days === 'year') return { from: new Date(y, 0, 1).getTime(), to: now };
  if (f.days !== 'custom') return f.days ? { from: new Date(y, mo, d.getDate() - f.days + 1).getTime(), to: now } : null;
  const a = f.from <= f.to ? f.from : f.to, b = f.from <= f.to ? f.to : f.from;
  const from = insDayStart(a), to = insDayStart(b, 1);
  return Number.isNaN(from) || Number.isNaN(to) ? null : { from, to };
}
export const INS_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** Gives the short text of a local day: "3 Nov", with the year when it is not the year of `now` ("3 Nov 2025"). */
export function insDayShort(t, now) {
  const d = new Date(t);
  return d.getDate() + ' ' + INS_MON[d.getMonth()] + (d.getFullYear() === new Date(now).getFullYear() ? '' : ' ' + d.getFullYear());
}
/** Gives the text of the period button { label, sub }: the preset name and its days ("Last 30 days", "31 Oct – 29 Nov"), or the custom days as the label. */
export function insPeriodText(f, now) {
  const span = insSpan(f, now), days = span ? insDayShort(span.from, now) + ' – ' + insDayShort(Math.min(span.to, now) - 1, now) : '';
  const preset = INS_PRESETS.find(([v]) => v === f.days);
  if (preset) return { label: preset[1], sub: days };
  return { label: days || 'All time', sub: '' };
}
/**
 * Gives the period one step before (dir -1) or after (dir 1) the filter `f`, or null when there is none (all time, or a step that starts after today).
 * A week preset steps by a Monday-to-Sunday week, a month preset (or a custom whole month) by a month, 'year' (or a custom whole year) by a year,
 * any other period by its own length in days. The last day stops at today. A result that is a preset period gives that preset, else { days: 'custom', from, to }.
 */
export function insShift(f, dir, now) {
  const span = insSpan(f, now);
  if (!span) return null;
  const today = insDayText(now), a = new Date(span.from), last = new Date(insDayStart(insDayText(Math.min(span.to, now) - 1)));
  const y = a.getFullYear(), mo = a.getMonth(), da = a.getDate();
  const endOfMonth = new Date(last.getFullYear(), last.getMonth() + 1, 0).getDate();
  const wholeMonth = da === 1 && last.getFullYear() === y && last.getMonth() === mo && (last.getDate() === endOfMonth || insDayText(last) === today);
  const wholeYear = da === 1 && mo === 0 && last.getFullYear() === y && ((last.getMonth() === 11 && last.getDate() === 31) || insDayText(last) === today);
  let from, to;
  if (f.days === 'week' || f.days === 'lastweek') { from = new Date(y, mo, da + 7 * dir); to = new Date(y, mo, da + 7 * dir + 6); }
  else if (f.days === 'year' || (f.days === 'custom' && wholeYear)) { from = new Date(y + dir, 0, 1); to = new Date(y + dir, 11, 31); }
  else if (f.days === 'month' || f.days === 'lastmonth' || (f.days === 'custom' && wholeMonth)) { from = new Date(y, mo + dir, 1); to = new Date(y, mo + dir + 1, 0); }
  else {
    const n = Math.round((last.getTime() - span.from) / INS_DAY) + 1;
    from = new Date(y, mo, da + n * dir); to = new Date(y, mo, da + n * dir + n - 1);
  }
  const ft = insDayText(from.getTime()), tt = insDayText(to.getTime()) > today ? today : insDayText(to.getTime());
  if (ft > today) return null;
  const preset = INS_PRESETS.find(([v]) => v && (() => {
    const s = insSpan({ days: v }, now);
    return insDayText(s.from) === ft && insDayText(Math.min(s.to, now) - 1) === tt;
  })());
  return preset ? { days: preset[0] } : { days: 'custom', from: ft, to: tt };
}
/** Gives the whole days of a period (the length that the KPI sub lines name), or 0 for all time. */
export const insSpanDays = (span) => (span ? Math.round((span.to - span.from) / INS_DAY) : 0);
/** Gives the runs of the period `span` (null is all time) whose project is not in `off`. */
export function insPick(runs, { span, off }) {
  return runs.filter((r) => { const t = insDate(r); return !off.includes(r.project) && (!span || (t > span.from && t <= span.to)); });
}
/** Gives the runs of the period of the same length just before `span`, or null for all time. */
export function insPrevious(runs, { span, off }) {
  if (!span) return null;
  const to = span.from, from = to - (span.to - span.from);
  return runs.filter((r) => { const t = insDate(r); return !off.includes(r.project) && t > from && t <= to; });
}
/** Gives the median of the numbers; a null is left out; no number left gives null. */
export function insMedian(values) {
  const v = values.filter((x) => typeof x === 'number' && Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}
/** Gives the token count of a run: input, cache write, cache read and output together, or null when the run has no token data. */
export const insTokens = (r) => (r.tokens ? (r.tokens.input || 0) + (r.tokens.cacheWrite || 0) + (r.tokens.cacheRead || 0) + (r.tokens.output || 0) : null);
/** Gives the value of an entry in the metric 'usd' (the cost of a run), 'tokens' (insTokens) or 'plans' (1: one plan item of insPlanItems); null when there is no data. */
export const insVal = (r, metric) => (metric === 'plans' ? 1 : metric === 'tokens' ? insTokens(r) : r.cost ?? null);
/** Gives a whole-number text, or '–' for null. */
export const insCount = (v) => (v == null ? '–' : String(Math.round(v)));
/** Gives the number text of the metric: insTok for 'tokens', insCount for 'plans', else insUsd. */
export const insFmt = (metric) => (metric === 'tokens' ? insTok : metric === 'plans' ? insCount : insUsd);
/** Gives the sum of the runs `rs` in the metric 'usd', 'tokens' or 'plans' (insVal); a run with no data counts 0. */
export const insSum = (rs, metric = 'usd') => rs.reduce((s, r) => s + (insVal(r, metric) || 0), 0);
/** Gives the share text "<n>% of the runs" of `n` in `d`, or '' when `d` is 0. */
export const insPct = (n, d) => (d ? Math.round((n / d) * 100) + '% of the runs' : '');
/**
 * Gives the KPI tiles [{ k, v, s }] of the runs `rs` in the metric 'usd' or 'tokens', with `prev` (the period before, or null) for the Spend and Runs sub lines.
 * `chats` ({ now, prev }: the chat entries of the period and of the period before, `prev` null when the chat log does not cover that period)
 * adds the chats to the first tile: its value is runs + chats and its sub line gives the two parts. Without `chats` the tile counts the runs only.
 */
export function insKpis(rs, prev, days, metric = 'usd', chats = null) {
  const fmt = insFmt(metric), tok = metric === 'tokens';
  const runSpend = insSum(rs, metric), chatSpend = chats ? insSum(chats.now || [], metric) : 0;
  const spend = runSpend + chatSpend;
  // the comparison takes the chats only when the chat log covers the period before; else it compares the runs and says so
  const both = !!chats && !!chats.prev;
  let spendSub = 'all time', runsSub = 'all time';
  if (prev) {
    const before = 'the ' + days + ' days before';
    if (!prev.length && !(both && chats.prev.length)) spendSub = runsSub = 'no earlier period';
    else {
      const p = insSum(prev, metric) + (both ? insSum(chats.prev, metric) : 0), cur = both ? spend : runSpend;
      spendSub = (chats && !both ? 'runs ' : '') + (p ? (cur >= p ? '+' : '-') + Math.abs(Math.round(((cur - p) / p) * 100)) + '% vs ' + before : fmt(0) + ' ' + before);
      runsSub = prev.length + ' ' + before;
    }
  }
  if (chats) spendSub = 'runs ' + fmt(runSpend) + ' · chats ' + fmt(chatSpend) + ' · ' + spendSub;
  const costs = rs.map((r) => insVal(r, metric)), mins = rs.map((r) => r.minutes);
  const withCost = costs.filter((c) => c != null).length, withMin = mins.filter((m) => m != null).length;
  const mc = insMedian(costs), mm = insMedian(mins);
  const prs = rs.filter((r) => r.pr).length, failed = rs.filter((r) => r.outcome === 'failed').length;
  const open = rs.filter((r) => r.outcome === 'running').length;
  return [
    { k: tok ? 'Tokens' : 'Spend', v: fmt(spend), s: spendSub, ...(chats ? { hint: 'Pipeline runs and dashboard chats together' } : {}) },
    { k: 'Runs', v: String(rs.length), s: runsSub },
    { k: tok ? 'Median tokens per run' : 'Median cost per run', v: mc == null ? '–' : fmt(mc), s: withCost + (tok ? ' with token data' : ' with cost data') },
    { k: 'Median run time', v: mm == null ? '–' : insMin(mm), s: withMin + ' with time data' },
    { k: 'Draft PRs opened', v: String(prs), s: insPct(prs, rs.length) },
    { k: 'Failed runs', v: String(failed), s: [insPct(failed, rs.length), open ? open + ' ended without a result' : ''].filter(Boolean).join(' · ') },
  ];
}
/** Gives the start of the week of `t` in ms: Monday 00:00, local time. */
export function insWeekStart(t) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}
/** Gives the start of the day, week (Monday) or month of `t` in local time, `add` steps later. Date parts, not ms, so a daylight-saving change keeps 00:00. */
export function insStep(t, unit, add = 0) {
  const d = new Date(unit === 'week' ? insWeekStart(t) : t);
  if (unit === 'month') return new Date(d.getFullYear(), d.getMonth() + add, 1).getTime();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + add * (unit === 'week' ? 7 : 1)).getTime();
}
/** Gives the chart step of a period of `days` whole days: a day up to 31, a week up to 183, else a month (the bars stay between about 7 and 31). */
export const insUnit = (days) => (days <= 31 ? 'day' : days <= 183 ? 'week' : 'month');
/**
 * Gives one entry per day, week or month [{ start, by: { project: value }, total, runs }] (value: the cost, or the tokens for metric 'tokens'), empty ones too, from the step of `from`
 * (null: of the first run) to the step of `end`. No run and no `from` gives [].
 */
export function insBuckets(rs, unit, from, end, metric = 'usd') {
  const ts = rs.map(insDate).filter((t) => !Number.isNaN(t));
  if (from == null) { if (!ts.length) return []; from = Math.min(...ts); }
  const out = [], at = new Map(), last = insStep(end, unit);
  for (let s = insStep(from, unit); s <= last; s = insStep(s, unit, 1)) {
    const e = { start: s, by: {}, total: 0, runs: 0 };
    out.push(e); at.set(s, e);
  }
  for (const r of rs) {
    const e = at.get(insStep(insDate(r), unit));
    if (!e) continue;
    const v = insVal(r, metric) || 0;
    e.by[r.project] = (e.by[r.project] || 0) + v;
    e.total += v;
    e.runs += r.turns ?? 1;
  }
  return out;
}
/** The chat kinds of the chat usage log, in the order of the Chats panels: [kind, name, hue]. */
export const INS_CHAT_KINDS = [['plan', 'Plan chats', 210], ['planning', 'Planning chats', 280], ['project', 'Project chats', 150],
  ['conductor', 'Conductor', 30], ['lead', 'Lead chats', 340], ['global', 'All groups chat', 60]];
/** Gives the name of a chat kind ('Plan chats' for 'plan'), or the kind itself when it is not known. */
export const insChatName = (kind) => (INS_CHAT_KINDS.find(([k]) => k === kind) || [kind, kind])[1];
/**
 * Gives the chat entries of the period `span` (null: all time) whose project is in `shown`; a conductor entry (no project)
 * shows when `groupShown(group)` is true; an entry of the chat for all groups (no project, no group) shows when a project is shown.
 */
export function insChatPick(chats, { span, shown, groupShown }) {
  return (chats || []).filter((c) => {
    const t = insDate(c);
    if (span && !(t > span.from && t <= span.to)) return false;
    if (c.kind === 'global') return shown.length > 0;
    return c.project ? shown.includes(c.project) : !!c.group && groupShown(c.group);
  });
}
/** Gives one row per chat kind with data [{ kind, name, turns, value, share }] in the metric 'usd' or 'tokens', in the order of INS_CHAT_KINDS. */
export function insChatKinds(cs, metric = 'usd') {
  const rows = INS_CHAT_KINDS.map(([kind, name]) => {
    const own = cs.filter((c) => c.kind === kind);
    return { kind, name, turns: own.reduce((s, c) => s + (c.turns || 0), 0), value: insSum(own, metric) };
  }).filter((r) => r.turns);
  const total = rows.reduce((s, r) => s + r.value, 0);
  return rows.map((r) => ({ ...r, share: total ? r.value / total : 0 }));
}
/**
 * Gives one row per Claude account [{ account, value, runs, chats, share }] of the runs `rs` and the chat entries `cs`,
 * in the metric 'usd' or 'tokens'. A run adds its value times `share` ($) or `tokenShare` (tokens) of each entry of its
 * `accounts` (no `accounts`: all of it to the account null, Unknown); a chat entry adds its value to its `account`.
 * `runs` and `chats` count the runs and the chat entries of an account. Only rows with a value above 0, largest first
 * (on a tie, by account id, Unknown last); `share` is the part of the total.
 */
export function insAccounts(rs, cs, metric = 'usd') {
  const rows = new Map();
  const row = (account) => {
    const key = account ?? null;
    if (!rows.has(key)) rows.set(key, { account: key, value: 0, runs: 0, chats: 0 });
    return rows.get(key);
  };
  const part = metric === 'tokens' ? 'tokenShare' : 'share';
  for (const r of rs || []) {
    const v = insVal(r, metric) || 0;
    const parts = Array.isArray(r.accounts) && r.accounts.length ? r.accounts : [{ account: null, share: 1, tokenShare: 1 }];
    for (const a of parts) {
      const x = row(a.account);
      x.value += v * (a[part] ?? 0);
      x.runs++;
    }
  }
  for (const c of cs || []) {
    const x = row(c.account);
    x.value += insVal(c, metric) || 0;
    x.chats++;
  }
  const list = [...rows.values()].filter((x) => x.value > 0);
  const total = list.reduce((s, x) => s + x.value, 0);
  return list.sort((a, b) => b.value - a.value || (a.account === null) - (b.account === null)
    || String(a.account).localeCompare(String(b.account)))
    .map((x) => ({ ...x, share: total ? x.value / total : 0 }));
}
/** Gives the cost per phase [{ name, cost, share }] over the phase names of the runs, largest first; a null cost is left out. */
export function insPhases(rs) {
  const sum = {};
  for (const r of rs) for (const [name, p] of Object.entries(r.phases || {})) {
    if (!p || p.cost == null) continue;
    sum[name] = (sum[name] || 0) + p.cost;
  }
  const total = Object.values(sum).reduce((a, b) => a + b, 0);
  return Object.entries(sum).map(([name, cost]) => ({ name, cost, share: total ? cost / total : 0 })).sort((a, b) => b.cost - a.cost);
}
/** Gives one row per project name [{ name, runs, spend, median, prs, failed }] of the runs `rs`, largest spend first; spend and median are in the metric 'usd' or 'tokens'. */
export function insProjects(rs, names, metric = 'usd') {
  return names.map((name) => {
    const own = rs.filter((r) => r.project === name);
    return { name, runs: own.length, spend: insSum(own, metric), median: insMedian(own.map((r) => insVal(r, metric))),
      prs: own.filter((r) => r.pr).length, failed: own.filter((r) => r.outcome === 'failed').length };
  }).sort((a, b) => b.spend - a.spend);
}
/** Gives a dollar text: two decimals under $10, else whole dollars with thousands marks. */
export function insUsd(v) {
  if (v == null) return '–';
  return Math.abs(v) < 10 ? '$' + v.toFixed(2) : '$' + Math.round(v).toLocaleString('en-US');
}
/** Gives a token count text: "950", "12.3K", "106.3M" or "1.2B". */
export function insTok(v) {
  if (v == null) return '–';
  const a = Math.abs(v);
  for (const [n, u] of [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']]) if (a >= n) return (v / n).toFixed(1).replace(/\.0$/, '') + u;
  return String(Math.round(v));
}
/** Gives a minutes text: "<1 min", "21 min" or "1 h 15 min" (the whole minutes are rounded before the hours split). */
export function insMin(m) {
  if (m == null) return '–';
  if (m < 1) return '<1 min';
  const r = Math.round(m);
  return r < 60 ? r + ' min' : Math.floor(r / 60) + ' h ' + (r % 60) + ' min';
}
/**
 * Gives the saved filter { days, off } from the text of localStorage dash-insights: days a value of INS_PRESETS (else 30), off only strings.
 * days 'custom' also needs `from` and `to` as 'YYYY-MM-DD' texts, and the filter then keeps them.
 */
export function insFilter(raw) {
  const f = { days: 30, off: [] };
  let s = {};
  try { s = JSON.parse(raw || '{}') || {}; } catch {}
  if (INS_PRESETS.some(([v]) => v === s.days)) f.days = s.days;
  else if (s.days === 'custom' && !Number.isNaN(insDayStart(s.from)) && !Number.isNaN(insDayStart(s.to))) Object.assign(f, { days: 'custom', from: s.from, to: s.to });
  if (Array.isArray(s.off)) f.off = s.off.filter((n) => typeof n === 'string');
  return f;
}
/** Gives the hidden names that show only the group: every chip name that is not in `members`. A group with no chip gives [] (all on). */
export function insGroupOff(names, members) {
  return names.some((n) => members.includes(n)) ? names.filter((n) => !members.includes(n)) : [];
}
/** Tells if the chips show exactly the group: the names that are on are the members that have a chip. */
export function insGroupOn(off, names, members) {
  const on = names.filter((n) => !off.includes(n));
  return on.length > 0 && on.length === names.filter((n) => members.includes(n)).length && on.every((n) => members.includes(n));
}
/** Gives the hidden names that count now: a name that is not a chip is ignored, and when every chip is off, all turn on. */
export function insOff(off, names) {
  const o = off.filter((n) => names.includes(n));
  return names.length && o.length >= names.length ? [] : o;
}
/** Gives the hidden names after a click on the chip `name`: it turns on or off, but the last chip that is on stays on. */
export function insToggle(off, names, name) {
  const o = insOff(off, names);
  if (o.includes(name)) return o.filter((n) => n !== name);
  return names.filter((n) => !o.includes(n)).length > 1 ? [...o, name] : o;
}
// the hues for projects that are only in the run log: PROJ_HUES (a copy: this module imports nothing from main.js), then hues between them (no red, yellow or green)
export const INS_EXTRA_HUES = [205, 320, 25, 170, 265, 290, 185, 235, 340, 305, 250, 220, 275, 195];
/**
 * Gives the hue of the k-th project that is only in the run log (k from 0). `used` holds the hues of the registered projects.
 * It takes the k-th hue of INS_EXTRA_HUES that no registered project has. When all are in use, it starts again at the first free one.
 */
export function insFreeHue(used, k) {
  const free = INS_EXTRA_HUES.filter((h) => !used.includes(h));
  const list = free.length ? free : INS_EXTRA_HUES;
  return list[k % list.length];
}
/** Gives local ms of a plan file stamp 'YYYYMMDD-HHMMSS', or NaN for another text. */
export function insStampTime(s) {
  const m = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})$/.exec(s || '');
  return m ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime() : NaN;
}
/** Tells if the time `t` is in the period `span` (null: all time); NaN is never in it. The same rule as insPick: after `from`, up to `to`. */
export const insIn = (t, span) => !Number.isNaN(t) && (!span || (t > span.from && t <= span.to));
/** Gives one item { project, launched } per plan created in the period `span` (null: all time) of the projects not in `off`; insBuckets counts them with the metric 'plans'. */
export function insPlanItems(projects, { span, off }) {
  const out = [];
  for (const p of projects) if (!off.includes(p.name)) for (const st of p.created || []) {
    const t = insStampTime(st);
    if (insIn(t, span)) out.push({ project: p.name, launched: new Date(t).toISOString() });
  }
  return out;
}
/** Gives the PR rows [{ project, state, open, close }] of the projects not in `off`: open and close in ms (close is NaN while the PR is open). */
export function insPrRows(projects, off) {
  const out = [];
  for (const p of projects) if (!off.includes(p.name)) for (const r of p.prs || [])
    out.push({ project: p.name, state: r.state, open: Date.parse(r.createdAt), close: Date.parse(r.closedAt) });
  return out;
}
/**
 * Gives the PR flow of the period `span` (null: all time). opened: the PRs created in it, and of those openedMerged, stillOpen and openedClosed
 * (their state now). merged and closed: the PRs closed in it, with and without a merge. mergeHours: the median hours from open to merge of `merged`, or null.
 */
export function insPrFlow(rows, span) {
  const opened = rows.filter((r) => insIn(r.open, span)), shut = rows.filter((r) => insIn(r.close, span));
  const merged = shut.filter((r) => r.state === 'MERGED');
  return { opened: opened.length, openedMerged: opened.filter((r) => r.state === 'MERGED').length,
    stillOpen: opened.filter((r) => r.state === 'OPEN').length, openedClosed: opened.filter((r) => r.state === 'CLOSED').length,
    merged: merged.length, closed: shut.length - merged.length, mergeHours: insMedian(merged.map((r) => (r.close - r.open) / 36e5)) };
}
/** Gives one entry per day, week or month [{ start, opened, merged, closed }] from the step of `from` to the step of `end`: a PR counts as opened in the step of its open time, as merged or closed in the step of its close time. */
export function insPrBuckets(rows, unit, from, end) {
  const out = [], at = new Map(), last = insStep(end, unit);
  for (let s = insStep(from, unit); s <= last; s = insStep(s, unit, 1)) {
    const e = { start: s, opened: 0, merged: 0, closed: 0 };
    out.push(e); at.set(s, e);
  }
  for (const r of rows) {
    const o = Number.isNaN(r.open) ? null : at.get(insStep(r.open, unit));
    if (o) o.opened++;
    const c = Number.isNaN(r.close) ? null : at.get(insStep(r.close, unit));
    if (c) c[r.state === 'MERGED' ? 'merged' : 'closed']++;
  }
  return out;
}
/** Gives an hours text: "<1 h", "5 h" (under 48 hours) or "2.5 d"; null gives '–'. */
export function insHours(h) {
  if (h == null) return '–';
  if (h < 1) return '<1 h';
  return h < 48 ? Math.round(h) + ' h' : (h / 24).toFixed(1).replace(/\.0$/, '') + ' d';
}
/** Gives the KPI tiles [{ k, v, s }] of the Plans view: the plans of the period, `prevPlans` (the period before, or null: all time), the PR flow `f`, the PRs open now and the days of the period. */
export function insPlanKpis(plans, prevPlans, f, openNow, days) {
  let sub = 'all time';
  if (prevPlans) {
    const p = prevPlans.length, before = 'the ' + days + ' days before';
    sub = p ? (plans.length >= p ? '+' : '-') + Math.abs(Math.round(((plans.length - p) / p) * 100)) + '% vs ' + before : '0 ' + before;
  }
  const ended = f.merged + f.closed;
  return [
    { k: 'Plans created', v: String(plans.length), s: sub },
    { k: 'PRs opened', v: String(f.opened), s: f.opened ? f.stillOpen + ' of them still open' : '' },
    { k: 'PRs merged', v: String(f.merged), s: ended ? Math.round((f.merged / ended) * 100) + '% of the closed PRs' : '' },
    { k: 'Closed without merge', v: String(f.closed), s: ended ? Math.round((f.closed / ended) * 100) + '% of the closed PRs' : '' },
    { k: 'Median time to merge', v: insHours(f.mergeHours), s: f.merged ? 'from open to merge' : '' },
    { k: 'PRs open now', v: String(openNow), s: 'all periods' },
  ];
}
/** Gives one row per project name [{ name, plans, opened, merged, closed }] of the Plans view, most plans first. */
export function insPlanProjects(names, plans, rows, span) {
  return names.map((name) => {
    const f = insPrFlow(rows.filter((r) => r.project === name), span);
    return { name, plans: plans.filter((p) => p.project === name).length, opened: f.opened, merged: f.merged, closed: f.closed };
  }).sort((a, b) => b.plans - a.plans || b.opened - a.opened);
}
/** Gives a duration text of `ms`: "<1 min", "21 min", "3 h 10 min" or "2 d 4 h" (the whole minutes, or the whole hours from a day, are rounded first); null gives '–'. */
export function insDur(ms) {
  if (ms == null || !Number.isFinite(ms)) return '–';
  if (ms < 60e3) return '<1 min';
  const m = Math.round(ms / 60e3);
  if (m < 60) return m + ' min';
  if (m < 1440) return Math.floor(m / 60) + ' h ' + (m % 60) + ' min';
  const h = Math.round(ms / 3600e3);
  return Math.floor(h / 24) + ' d ' + (h % 24) + ' h';
}
/** Gives the `n` runs with the highest cost [{ project, slug, cost, minutes, launched, pr, big, accounts }], highest first; a run with no cost is left out. `big` is the phase with the highest cost { name, cost }, or null; `accounts` is the account split of the run, or null. */
export function insTop(rs, n = 8) {
  return rs.filter((r) => typeof r.cost === 'number').sort((a, b) => b.cost - a.cost).slice(0, n).map((r) => {
    let big = null;
    for (const [name, p] of Object.entries(r.phases || {})) if (p && typeof p.cost === 'number' && (!big || p.cost > big.cost)) big = { name, cost: p.cost };
    return { project: r.project, slug: r.slug, cost: r.cost, minutes: r.minutes, launched: r.launched, pr: r.pr, big, accounts: r.accounts ?? null };
  });
}
/** Gives the median minutes per phase [{ name, median, n, max }] over the runs whose `wall` of that phase is above 0, largest median first. */
export function insPhaseMinutes(rs) {
  const by = {};
  for (const r of rs) for (const [name, p] of Object.entries(r.phases || {})) {
    if (!p || typeof p.wall !== 'number' || !(p.wall > 0)) continue;
    (by[name] = by[name] || []).push(p.wall);
  }
  return Object.entries(by).map(([name, w]) => ({ name, median: insMedian(w), n: w.length, max: Math.max(...w) }))
    .sort((a, b) => b.median - a.median);
}
/**
 * Gives the time from launch to PR { median (ms), n } of the runs with a PR: the plan's PR open time (`pr.createdAt`) minus `launched`.
 * A run counts only when its plan (key `project/slug` in `plans`) has a PR with the same number and an open time that is not before the launch.
 */
export function insLaunchToPr(rs, plans) {
  const byKey = new Map(plans.map((p) => [p.key, p]));
  const v = [];
  for (const r of rs) {
    const l = Date.parse(r.launched), p = byKey.get(r.project + '/' + r.slug);
    if (!r.pr || Number.isNaN(l) || !p || !p.pr || p.pr.number !== r.pr.number) continue;
    const c = Date.parse(p.pr.createdAt);
    if (!Number.isNaN(c) && c >= l) v.push(c - l);
  }
  return { median: insMedian(v), n: v.length };
}
/** Gives the time from PR open to merge { median (ms), n } of the plan PRs that merged in the period `span` (null: all time), of the projects not in `off`. */
export function insPrToMerge(plans, { span, off }) {
  const v = [];
  for (const p of plans) {
    if (!p.pr || p.pr.state !== 'MERGED' || off.includes(p.project)) continue;
    const c = Date.parse(p.pr.createdAt), m = Date.parse(p.pr.mergedAt);
    if (!Number.isNaN(c) && insIn(m, span) && m >= c) v.push(m - c);
  }
  return { median: insMedian(v), n: v.length };
}
/** Gives the sub line of a quality panel: "<have> of <of> runs have this data". */
export const insHave = (have, of) => have + ' of ' + of + ' runs have this data';
/** Gives the review rounds { have, of, bars: [{ k, n }] } of the runs: one bar per round count that occurs (a number of 1 or more), smallest first. */
export function insRounds(rs) {
  const by = new Map();
  for (const r of rs) if (typeof r.rounds === 'number' && r.rounds >= 1) by.set(r.rounds, (by.get(r.rounds) || 0) + 1);
  const bars = [...by].map(([k, n]) => ({ k, n })).sort((a, b) => a.k - b.k);
  return { have: bars.reduce((s, b) => s + b.n, 0), of: rs.length, bars };
}
/** Gives the review findings { have, of, fixed, deferred, decided, other } summed over the runs that have findings; a missing count is 0. */
export function insFindings(rs) {
  const out = { have: 0, of: rs.length, fixed: 0, deferred: 0, decided: 0, other: 0 };
  for (const r of rs) {
    if (!r.findings || typeof r.findings !== 'object') continue;
    out.have++;
    for (const k of ['fixed', 'deferred', 'decided', 'other']) out[k] += Number(r.findings[k]) || 0;
  }
  return out;
}
/** Gives the revert checks { have, of, killed, survived, invalid, rate } summed over the runs that have them; rate = killed of killed + survived, null when that is 0. */
export function insReverts(rs) {
  const out = { have: 0, of: rs.length, killed: 0, survived: 0, invalid: 0, rate: null };
  for (const r of rs) {
    if (!r.revert || typeof r.revert !== 'object') continue;
    out.have++;
    for (const k of ['killed', 'survived', 'invalid']) out[k] += Number(r.revert[k]) || 0;
  }
  const valid = out.killed + out.survived;
  out.rate = valid ? out.killed / valid : null;
  return out;
}
/**
 * Gives the card text and tooltip of the token use of one plan (`usage` of planUsage() in insights.mjs):
 * `{ text: '4M tok · $6.10', title }`, the cost only when one part has a cost; a run with `live` is the run so far.
 * Gives null for no usage.
 */
export function insPlanUsage(u) {
  if (!u || !(u.tokens > 0)) return null;
  const part = (name, p, extra) => name + ': ' + insTok(p.tokens) + ' tokens' + (p.cost != null ? ', ' + insUsd(p.cost) : ', no cost data') + extra;
  const lines = ['All sessions of this plan: ' + insTok(u.tokens) + ' tokens' + (u.cost != null ? ', ' + insUsd(u.cost) : '')];
  if (u.run) lines.push(part(u.run.live ? 'Pipeline run so far' : 'Pipeline run', u.run, u.run.live ? ' (the session that runs now has its cost at its end)' : ''));
  if (u.chat) lines.push(part('Plan chat', u.chat, ' (' + u.chat.turns + (u.chat.turns === 1 ? ' turn)' : ' turns)')));
  if (u.cost != null && [u.run, u.chat].some((p) => p && p.cost == null)) lines.push('The cost counts only the parts with cost data.');
  lines.push('Not counted: the "New plan" chat, Codex, and sessions outside the dashboard.');
  return { text: insTok(u.tokens) + ' tok' + (u.cost != null ? ' · ' + insUsd(u.cost) : ''), title: lines.join('\n') };
}
