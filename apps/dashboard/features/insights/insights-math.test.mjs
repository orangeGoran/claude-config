// Unit tests of apps/dashboard/features/insights/insights-math.js, the sums of the Insights page (a browser module that
// page/js/main.js imports), with a fixed local "now" and made-up runs.
//
//   node --test apps/dashboard/features/insights/insights-math.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as insM from './insights-math.js';

const MOD_FILE = new URL('./insights-math.js', import.meta.url);
const APP_FILE = new URL('../../page/js/main.js', import.meta.url);

const INS_NOW = new Date(2026, 10, 26, 23, 59).getTime();
const daysAgo = (d) => new Date(INS_NOW - d * 864e5).toISOString();
const insRun = (o) => ({ project: 'demo-api', slug: 'run', launched: null, ended: null, mode: 'pr', outcome: 'needs-you',
  pr: null, results: 1, cost: 1, phases: {}, minutes: 10, ...o });

// the import statement of the module in main.js: { names, rest } (rest: main.js without that statement)
const appImport = () => {
  const app = readFileSync(APP_FILE, 'utf8');
  const re = /const \{([^}]*)\} = FEATURE_PAGES\.insights \|\| \{\};/;
  const m = re.exec(app);
  assert.ok(m, "main.js reads FEATURE_PAGES.insights");
  return { names: m[1].split(',').map((s) => s.trim().split(/\s*=/)[0]).filter((n) => n in insM), rest: app.replace(re, '') };
};

test('insights-math.js is pure: no import, no document, no window, no localStorage in its code', () => {
  const code = readFileSync(MOD_FILE, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(code, /^\s*import\b|\bimport\s*\(/m);
  for (const word of ['document', 'window', 'localStorage']) assert.doesNotMatch(code, new RegExp('\\b' + word + '\\b'), word);
});

test('main.js imports each export of insights-math.js that it uses, and only exports', () => {
  const { names, rest } = appImport();
  const exported = Object.keys(insM);
  for (const n of names) assert.ok(exported.includes(n), n + ' is imported but not exported (the browser stops at a missing export)');
  for (const n of exported) {
    // a use is the bare name, not a property (`x.name`)
    if (new RegExp('(^|[^\\w$.])' + n + '\\b').test(rest)) assert.ok(names.includes(n), n + ' is used in main.js but not imported');
  }
});

test('main.js declares no name that insights-math.js exports (a second declaration is a SyntaxError in a module)', () => {
  const { rest } = appImport();
  for (const n of Object.keys(insM)) {
    assert.doesNotMatch(rest, new RegExp('\\b(function\\*?|const|let|var|class)\\s+' + n + '\\b'), n);
  }
});

test('the page: pageFromUrl picks Insights, Groups or the Dashboard from the path, the query and the page used last', async () => {
  const { pageFromUrl } = insM;
  for (const [args, want] of [
    [['/groups', '', null], 'groups'],
    [['/groups', '?sel=demo/x', 'dashboard'], 'groups'],
    [['/', '', 'groups'], 'groups'],
    [['/', '?sel=demo/x', 'groups'], 'dashboard'],
    [['/dashboard', '', 'groups'], 'dashboard'],
    [['/insights', '', null], 'insights'],
    [['/dashboard', '', 'insights'], 'dashboard'],
    [['/', '', null], 'insights'],
    [['/', '', 'dashboard'], 'dashboard'],
    [['/', '', 'junk'], 'insights'],
    [['/', '?sel=demo/x', 'insights'], 'dashboard'],
    [['/', '?view=board', null], 'dashboard'],
    [['/insights', '?sel=demo/x', 'dashboard'], 'insights'],
  ]) assert.equal(pageFromUrl(...args), want, args.join(' '));
});

test('the page: insPick, insPrevious and insKpis sum the runs of the period', async () => {
  const m = insM;
  const runs = [
    insRun({ slug: 'a', launched: daysAgo(2) }),
    insRun({ slug: 'b', project: 'demo-web', launched: null, ended: daysAgo(10) }),
    insRun({ slug: 'c', launched: daysAgo(40) }),
  ];
  const span = (f) => m.insSpan({ off: [], ...f }, INS_NOW);
  const pick = (f, off = []) => m.insPick(runs, { span: span(f), off }).map((r) => r.slug);
  assert.deepEqual(pick({ days: 7 }), ['a']);
  assert.deepEqual(pick({ days: 30 }), ['a', 'b'], 'a run with launched null is dated by ended');
  assert.deepEqual(pick({ days: 0 }), ['a', 'b', 'c']);
  assert.deepEqual(pick({ days: 0 }, ['demo-web']), ['a', 'c']);
  assert.equal(m.insPrevious(runs, { span: span({ days: 0 }), off: [] }), null);
  assert.deepEqual(m.insPrevious(runs, { span: span({ days: 7 }), off: [] }).map((r) => r.slug), ['b'], 'only the runs 7–14 days old');
  // a custom period: from 00:00 of the first day to the end of the last day, both days in
  const c = (from, to) => ({ days: 'custom', from, to });
  const s1 = span(c('2026-11-16', '2026-11-23'));
  assert.deepEqual(s1, { from: new Date(2026, 10, 16).getTime(), to: new Date(2026, 10, 24).getTime() });
  assert.equal(m.insSpanDays(s1), 8);
  assert.deepEqual(pick(c('2026-11-16', '2026-11-23')), ['b'], 'the run of 16 Nov is in, the one of 24 Nov is after the period');
  assert.deepEqual(pick(c('2026-11-16', '2026-11-24')), ['a', 'b'], 'the last day counts to its end');
  assert.deepEqual(span(c('2026-11-23', '2026-11-16')), s1, 'a reversed pair is swapped');
  assert.deepEqual(pick(c('2026-11-20', '2026-11-20')), [], 'one day');
  assert.equal(span(c('2026-11-16', 'bad')), null, 'a bad date is all time');
  assert.deepEqual(m.insPrevious(runs, { span: span(c('2026-11-25', '2026-11-26')), off: [] }).map((r) => r.slug), ['a'], 'the 2 days before: 23 and 24 Nov');
  assert.deepEqual(m.insPrevious(runs, { span: s1, off: [] }), [], 'the 8 days before 16 Nov');
  assert.equal(m.insDayText(new Date(2026, 0, 5, 23, 30).getTime()), '2026-01-05');
  // the calendar presets: this month and this year run to now, last month is the whole month before
  assert.deepEqual(span({ days: 'month' }), { from: new Date(2026, 10, 1).getTime(), to: INS_NOW });
  assert.deepEqual(span({ days: 'lastmonth' }), { from: new Date(2026, 9, 1).getTime(), to: new Date(2026, 10, 1).getTime() });
  assert.deepEqual(span({ days: 'year' }), { from: new Date(2026, 0, 1).getTime(), to: INS_NOW });
  assert.equal(m.insSpanDays(span({ days: 'lastmonth' })), 31);
  assert.deepEqual(pick({ days: 'lastmonth' }), ['c'], 'the run of 17 Oct');
  assert.deepEqual(m.insPrevious(runs, { span: span({ days: 'month' }), off: [] }).map((r) => r.slug), ['c'], 'the 26 days before 1 Nov');
  // the text of the period button
  assert.deepEqual(m.insPeriodText({ days: 30 }, INS_NOW), { label: 'Last 30 days', sub: '28 Oct – 26 Nov' });
  assert.deepEqual(m.insPeriodText({ days: 'lastmonth' }, INS_NOW), { label: 'Last month', sub: '1 Oct – 31 Oct' });
  assert.deepEqual(m.insPeriodText({ days: 0 }, INS_NOW), { label: 'All time', sub: '' });
  assert.deepEqual(m.insPeriodText(c('2026-11-03', '2026-11-14'), INS_NOW), { label: '3 Nov – 14 Nov', sub: '' });
  assert.deepEqual(m.insPeriodText(c('2025-12-20', '2026-01-04'), INS_NOW), { label: '20 Dec 2025 – 4 Jan', sub: '' }, 'another year shows its year');
  assert.deepEqual(m.insPeriodText(c('2026-11-03', 'bad'), INS_NOW), { label: 'All time', sub: '' });
  assert.equal(m.insDayStart('2026-03-31', 1), new Date(2026, 3, 1).getTime(), 'the next day crosses the month');
  // the week presets: a week starts on Monday (INS_NOW is Thursday 26 Nov)
  assert.deepEqual(span({ days: 'week' }), { from: new Date(2026, 10, 23).getTime(), to: INS_NOW });
  assert.deepEqual(span({ days: 'lastweek' }), { from: new Date(2026, 10, 16).getTime(), to: new Date(2026, 10, 23).getTime() });
  assert.deepEqual(m.insPeriodText({ days: 'lastweek' }, INS_NOW), { label: 'Last week', sub: '16 Nov – 22 Nov' });
  // the ‹ › steps: a week, a month, a year or the own length; a preset period gives its preset; no step past today
  const sh = (f, dir) => m.insShift({ off: [], ...f }, dir, INS_NOW);
  assert.deepEqual(sh({ days: 'week' }, -1), { days: 'lastweek' });
  assert.deepEqual(sh({ days: 'lastweek' }, -1), c('2026-11-09', '2026-11-15'));
  assert.deepEqual(sh({ days: 'lastweek' }, 1), { days: 'week' });
  assert.equal(sh({ days: 'week' }, 1), null, 'next week starts after today');
  assert.deepEqual(sh({ days: 'month' }, -1), { days: 'lastmonth' });
  assert.deepEqual(sh({ days: 'lastmonth' }, -1), c('2026-09-01', '2026-09-30'));
  assert.deepEqual(sh(c('2026-09-01', '2026-09-30'), 1), { days: 'lastmonth' }, 'a custom whole month steps by a month');
  assert.deepEqual(sh({ days: 'year' }, -1), c('2025-01-01', '2025-12-31'));
  assert.deepEqual(sh(c('2025-01-01', '2025-12-31'), 1), { days: 'year' });
  assert.deepEqual(sh({ days: 7 }, -1), c('2026-11-13', '2026-11-19'));
  assert.deepEqual(sh(c('2026-11-13', '2026-11-19'), 1), { days: 7 }, 'the next 7 days are the Last 7 days preset');
  assert.equal(sh({ days: 7 }, 1), null);
  assert.deepEqual(sh(c('2026-11-03', '2026-11-14'), 1), c('2026-11-15', '2026-11-26'), 'own length; the last day stops at today');
  assert.equal(sh({ days: 0 }, -1), null, 'all time has no step');
  // Today: from 00:00 today to now; ‹ gives yesterday, and › from yesterday gives Today again
  assert.deepEqual(span({ days: 1 }), { from: new Date(2026, 10, 26).getTime(), to: INS_NOW });
  assert.deepEqual(sh({ days: 1 }, -1), c('2026-11-25', '2026-11-25'));
  assert.deepEqual(sh(c('2026-11-25', '2026-11-25'), 1), { days: 1 });
  assert.equal(sh({ days: 1 }, 1), null);

  const rs = [
    insRun({ cost: 3.75, minutes: 30, pr: { number: 7, url: 'https://github.test/o/r/pull/7' } }),
    insRun({ cost: 1.25, minutes: null, outcome: 'failed' }),
    insRun({ cost: null, minutes: 12, outcome: 'running' }),
  ];
  const k = (tiles) => Object.fromEntries(tiles.map((t) => [t.k, t]));
  const t = k(m.insKpis(rs, [insRun({ cost: 2.5 })], 30));
  assert.equal(t.Spend.v, '$5.00');
  assert.equal(t.Spend.s, '+100% vs the 30 days before');
  assert.equal(t.Runs.v, '3');
  assert.equal(t['Median cost per run'].v, '$2.50', 'the null cost is left out');
  assert.equal(t['Median run time'].v, '21 min');
  assert.equal(t['Draft PRs opened'].v, '1');
  assert.equal(t['Failed runs'].v, '1');
  assert.match(t['Failed runs'].s, /33% of the runs/);
  assert.match(t['Failed runs'].s, /1 ended without a result/);
  assert.equal(k(m.insKpis(rs, [], 30)).Spend.s, 'no earlier period');
  const none = k(m.insKpis([], null, 0));
  assert.equal(none['Median cost per run'].v, '–');
  assert.equal(none.Spend.v, '$0.00');
});

test('the page: the Tokens metric sums input, cache and output tokens in the KPIs, the buckets and the projects', async () => {
  const m = insM;
  const tk = (n) => ({ input: n, cacheWrite: n, cacheRead: 8 * n, output: n });   // 11 × n tokens
  const rs = [
    insRun({ slug: 'a', launched: new Date(2026, 10, 24, 9).toISOString(), cost: 2, tokens: tk(100000) }),
    insRun({ slug: 'b', project: 'demo-web', launched: new Date(2026, 10, 25, 9).toISOString(), cost: 4, tokens: tk(1000000) }),
    insRun({ slug: 'c', launched: new Date(2026, 10, 25, 10).toISOString(), cost: 1, tokens: null }),
  ];
  const k = (tiles) => Object.fromEntries(tiles.map((t) => [t.k, t]));
  const tok = k(m.insKpis(rs, [insRun({ tokens: tk(1000000) })], 7, 'tokens'));
  assert.equal(tok.Tokens.v, '12.1M', '1.1M + 11M; a run with no token data counts 0');
  assert.equal(tok.Tokens.s, '+10% vs the 7 days before');
  assert.equal(tok['Median tokens per run'].v, '6M', 'the median of 1.1M and 11M');
  assert.equal(tok['Median tokens per run'].s, '2 with token data');
  assert.equal(k(m.insKpis(rs, null, 0)).Spend.v, '$7.00', 'the default metric stays dollars');
  // the chats join the first tile: the value is runs + chats, the sub line gives both parts
  const chat = (n, cost = null) => ({ launched: rs[0].launched, kind: 'lead', turns: 1, cost, tokens: tk(n) });
  const all = k(m.insKpis(rs, [insRun({ tokens: tk(1000000) })], 7, 'tokens', { now: [chat(1000000)], prev: [chat(100000)] }));
  assert.equal(all.Tokens.v, '23.1M', '12.1M of the runs + 11M of the chat');
  assert.equal(all.Tokens.s, 'runs 12.1M · chats 11M · +91% vs the 7 days before', '23.1M against 11M + 1.1M');
  assert.equal(all.Tokens.hint, 'Pipeline runs and dashboard chats together');
  assert.equal(all['Median tokens per run'].v, '6M', 'the run tiles stay runs only');
  const noPrev = k(m.insKpis(rs, [insRun({ tokens: tk(1000000) })], 7, 'tokens', { now: [chat(1000000)], prev: null }));
  assert.equal(noPrev.Tokens.s, 'runs 12.1M · chats 11M · runs +10% vs the 7 days before', 'no chat log for the period before: the runs are compared');
  assert.equal(k(m.insKpis(rs, null, 0, 'usd', { now: [chat(1, 0.5), chat(1)], prev: null })).Spend.v, '$7.50', 'a chat with no cost counts 0');
  const days = m.insBuckets(rs, 'day', new Date(2026, 10, 24).getTime(), INS_NOW, 'tokens');
  assert.deepEqual(days.map((d) => d.total), [1100000, 11000000, 0]);
  assert.deepEqual(days[1].by, { 'demo-web': 11000000, 'demo-api': 0 });
  const pj = m.insProjects(rs, ['demo-api', 'demo-web'], 'tokens');
  assert.deepEqual(pj.map((p) => [p.name, p.spend, p.median]), [['demo-web', 11000000, 11000000], ['demo-api', 1100000, 1100000]]);
  assert.deepEqual([950, 12345, 106300000, 1.2e9, 1000, null].map(m.insTok), ['950', '12.3K', '106.3M', '1.2B', '1K', '–']);
});

test('the page: the Plans view counts the plans created and the PR flow of the period', async () => {
  const m = insM;
  const at = (d, h = 10) => new Date(2026, 10, d, h).toISOString();
  const projects = [
    { name: 'demo-api', created: ['20261124-090000', '20261125-120000', '20261102-080000', 'bad'], prs: [
      { state: 'MERGED', createdAt: at(24, 9), closedAt: at(24, 15) },    // opened and merged in the period, 6 h
      { state: 'OPEN', createdAt: at(25), closedAt: null },
      { state: 'CLOSED', createdAt: at(10), closedAt: at(25) },           // opened before, closed without merge in the period
    ] },
    { name: 'demo-web', created: ['20261126-080000'], prs: [{ state: 'MERGED', createdAt: at(23, 0), closedAt: at(26, 0) }] },   // 72 h
  ];
  assert.equal(m.insStampTime('20261124-090000'), new Date(2026, 10, 24, 9).getTime());
  assert.ok(Number.isNaN(m.insStampTime('bad')));
  const span = m.insSpan({ days: 7 }, INS_NOW);   // 20–26 Nov
  const items = m.insPlanItems(projects, { span, off: [] });
  assert.deepEqual(items.map((i) => i.project), ['demo-api', 'demo-api', 'demo-web'], 'the plan of 2 Nov and the bad stamp are out');
  assert.equal(m.insPlanItems(projects, { span, off: ['demo-web'] }).length, 2, 'a hidden project is left out');
  assert.equal(m.insPlanItems(projects, { span: null, off: [] }).length, 4, 'all time');
  const rows = m.insPrRows(projects, []);
  const f = m.insPrFlow(rows, span);
  assert.deepEqual({ ...f, mergeHours: undefined }, { opened: 3, openedMerged: 2, stillOpen: 1, openedClosed: 0, merged: 2, closed: 1, mergeHours: undefined });
  assert.equal(f.mergeHours, 39, 'the median of 6 h and 72 h');
  const days = m.insPrBuckets(rows, 'day', new Date(2026, 10, 23).getTime(), INS_NOW);
  assert.deepEqual(days.map((d) => [d.opened, d.merged, d.closed]), [[1, 0, 0], [1, 1, 0], [1, 0, 1], [0, 1, 0]]);
  assert.deepEqual(m.insBuckets(items, 'day', new Date(2026, 10, 24).getTime(), INS_NOW, 'plans').map((d) => d.total), [1, 1, 1]);
  const k = Object.fromEntries(m.insPlanKpis(items, [{ project: 'demo-api' }], f, 1, 7).map((t) => [t.k, t]));
  assert.equal(k['Plans created'].v, '3');
  assert.equal(k['Plans created'].s, '+200% vs the 7 days before');
  assert.equal(k['PRs opened'].s, '1 of them still open');
  assert.equal(k['PRs merged'].s, '67% of the closed PRs');
  assert.equal(k['Closed without merge'].v, '1');
  assert.equal(k['Median time to merge'].v, '39 h');
  assert.equal(k['PRs open now'].v, '1');
  assert.equal(Object.fromEntries(m.insPlanKpis(items, null, f, 1, 0).map((t) => [t.k, t]))['Plans created'].s, 'all time');
  assert.deepEqual(m.insPlanProjects(['demo-api', 'demo-web'], items, rows, span),
    [{ name: 'demo-api', plans: 2, opened: 2, merged: 1, closed: 1 }, { name: 'demo-web', plans: 1, opened: 1, merged: 1, closed: 0 }]);
  assert.deepEqual([null, 0.5, 5, 47.6, 60].map(m.insHours), ['–', '<1 h', '5 h', '48 h', '2.5 d']);
  assert.equal(m.insCount(2.4), '2');
});

test('the page: insPhases and insProjects', async () => {
  const m = insM;
  const ph = m.insPhases([
    insRun({ phases: { implement: { cost: 2, wall: 1, active: 1 }, test: { cost: 1, wall: 1, active: 1 }, verify: { cost: null, wall: 1, active: 1 } } }),
    insRun({ phases: { implement: { cost: 1, wall: 1, active: 1 } } }),
  ]);
  assert.deepEqual(ph, [{ name: 'implement', cost: 3, share: 0.75 }, { name: 'test', cost: 1, share: 0.25 }]);

  const rows = m.insProjects([insRun({ cost: 3 }), insRun({ cost: 1, outcome: 'failed', pr: { number: 2, url: 'https://github.test/o/r/pull/2' } })],
    ['demo-web', 'demo-api']);
  assert.deepEqual(rows, [
    { name: 'demo-api', runs: 2, spend: 4, median: 2, prs: 1, failed: 1 },
    { name: 'demo-web', runs: 0, spend: 0, median: null, prs: 0, failed: 0 },
  ]);

});

test('the page: the saved filter and the project chips (insFilter, insOff, insToggle)', async () => {
  const m = insM;
  assert.deepEqual(m.insFilter(null), { days: 30, off: [] }, 'the default: 30 days, all projects on');
  assert.deepEqual(m.insFilter('{"days":7,"off":["demo-web",3,null]}'), { days: 7, off: ['demo-web'] });
  assert.deepEqual(m.insFilter('{"days":0}'), { days: 0, off: [] }, 'All is 0');
  assert.deepEqual(m.insFilter('{"days":14,"off":"demo-web"}'), { days: 30, off: [] }, 'a bad value falls back');
  assert.deepEqual(m.insFilter('not json'), { days: 30, off: [] });
  assert.deepEqual(m.insFilter('null'), { days: 30, off: [] });
  assert.deepEqual(m.insFilter('{"days":"custom","from":"2026-11-01","to":"2026-11-20"}'), { days: 'custom', from: '2026-11-01', to: '2026-11-20', off: [] });
  assert.deepEqual(m.insFilter('{"days":"custom","from":"2026-11-01"}'), { days: 30, off: [] }, 'a custom period needs both dates');
  assert.deepEqual(m.insFilter('{"days":"custom","from":"1 Nov","to":"2026-11-20"}'), { days: 30, off: [] });
  for (const v of ['month', 'lastmonth', 'year']) assert.deepEqual(m.insFilter(JSON.stringify({ days: v })), { days: v, off: [] }, v);
  assert.deepEqual(m.INS_PRESETS.map(([, n]) => n), ['Today', 'Last 7 days', 'Last 30 days', 'This week', 'Last week', 'This month', 'Last month', 'This year', 'All time']);
  const names = ['demo-api', 'demo-web', 'gone-demo'];
  assert.deepEqual(m.insOff(['demo-web', 'removed-demo'], names), ['demo-web'], 'a name that is not a chip is ignored');
  assert.deepEqual(m.insOff(names, names), [], 'every chip off: all turn on');
  assert.deepEqual(m.insOff([], []), []);
  assert.deepEqual(m.insToggle([], names, 'demo-web'), ['demo-web'], 'a click turns a chip off');
  assert.deepEqual(m.insToggle(['demo-web'], names, 'demo-web'), [], 'a second click turns it on');
  assert.deepEqual(m.insToggle(['demo-api', 'demo-web'], names, 'gone-demo'), ['demo-api', 'demo-web'], 'the last chip that is on stays on');
  assert.deepEqual(m.insToggle(['removed-demo'], names, 'demo-api'), ['demo-api'], 'an old name is dropped');
  // a group chip: only the projects of the group, and it shows as on only while exactly they are on
  const grp = ['demo-api', 'demo-web'];
  assert.deepEqual(m.insGroupOff(names, grp), ['gone-demo']);
  assert.deepEqual(m.insGroupOff(names, ['other-demo']), [], 'a group with no chip shows all');
  assert.equal(m.insGroupOn(['gone-demo'], names, grp), true);
  assert.equal(m.insGroupOn([], names, grp), false, 'all on is not the group');
  assert.equal(m.insGroupOn(['gone-demo', 'demo-web'], names, grp), false, 'a part of the group is not the group');
});

test('the page: insUsd, insMin and insMedian', async () => {
  const m = insM;
  assert.equal(m.insUsd(0), '$0.00');
  assert.equal(m.insUsd(3.756), '$3.76');
  assert.equal(m.insUsd(12.4), '$12');
  assert.equal(m.insUsd(1234.5), '$1,235');
  assert.equal(m.insMin(0.5), '<1 min');
  assert.equal(m.insMin(21), '21 min');
  assert.equal(m.insMin(75), '1 h 15 min');
  assert.equal(m.insMin(119.6), '2 h 0 min');
  assert.equal(m.insMedian([3, null, 1]), 2);
  assert.equal(m.insMedian([]), null);
  assert.equal(m.insMedian([null]), null);
});

test('the page: insDur gives the duration text of the Speed panel', async () => {
  const m = insM;
  const min = 60e3, h = 60 * min;
  assert.equal(m.insDur(null), '–');
  assert.equal(m.insDur(30e3), '<1 min');
  assert.equal(m.insDur(40e3), '<1 min');
  assert.equal(m.insDur(21 * min), '21 min');
  assert.equal(m.insDur(3 * h + 10 * min), '3 h 10 min');
  assert.equal(m.insDur(59.6 * min), '1 h 0 min', 'the whole minutes are rounded before the hours split');
  assert.equal(m.insDur(52 * h), '2 d 4 h');
  assert.equal(m.insDur(47.9 * h), '2 d 0 h', 'the whole hours are rounded before the days split');
});

test('the page: insTop lists the most expensive runs with their most expensive phase', async () => {
  const m = insM;
  const rs = [insRun({ slug: 'one', cost: 1 }), insRun({ slug: 'none', cost: null }),
    insRun({ slug: 'five', cost: 5, phases: { implement: { cost: 2 }, test: { cost: 3 }, unattributed: { cost: null } } }),
    insRun({ slug: 'three', cost: 3, pr: { number: 7 } }),
    ...Array.from({ length: 9 }, (_, i) => insRun({ slug: 'small' + i, cost: 0.5 }))];
  const top = m.insTop(rs);
  assert.equal(top.length, 8);
  assert.deepEqual(top.slice(0, 3).map((t) => t.cost), [5, 3, 1]);
  assert.ok(!top.some((t) => t.slug === 'none'), 'a run with no cost is left out');
  assert.deepEqual(top[0].big, { name: 'test', cost: 3 });
  assert.equal(top[1].big, null, 'a run with phases: {} has no most expensive phase');
  assert.deepEqual(top[1].pr, { number: 7 });
  assert.equal(m.insTop(rs, 2).length, 2);
  // the null-cost run is left out by the cost filter, not only by the cut to 8
  assert.deepEqual(m.insTop([insRun({ slug: 'none', cost: null }), insRun({ slug: 'one', cost: 1 })]).map((t) => t.slug), ['one']);
  // the account split goes with the run; a run with no split gives null
  const split = [{ account: 'acct-demo-1', share: 1, tokenShare: 1 }];
  const withAcc = m.insTop([insRun({ slug: 'a', cost: 2, accounts: split }), insRun({ slug: 'b', cost: 1 })]);
  assert.deepEqual(withAcc.map((t) => t.accounts), [split, null]);
});

test('insAccounts: the runs split by their account shares, Unknown, the chats added, the same total', () => {
  const m = insM;
  const tok = (n) => ({ input: n, cacheWrite: 0, cacheRead: 0, output: 0 });
  const rs = [
    insRun({ slug: 'split', cost: 10, tokens: tok(1000), accounts: [{ account: 'acct-demo-1', share: 0.7, tokenShare: 0.9 }, { account: 'acct-demo-2', share: 0.3, tokenShare: 0.1 }] }),
    insRun({ slug: 'old', cost: 2, tokens: tok(500), accounts: null }),
  ];
  const cs = [{ kind: 'plan', account: 'acct-demo-2', cost: 1, tokens: tok(100), turns: 3 }, { kind: 'lead', account: null, cost: 0.5, tokens: tok(50), turns: 1 }];
  const usd = m.insAccounts(rs, cs, 'usd');
  assert.deepEqual(usd.map((r) => [r.account, Math.round(r.value * 100) / 100, r.runs, r.chats]),
    [['acct-demo-1', 7, 1, 0], ['acct-demo-2', 4, 1, 1], [null, 2.5, 1, 1]]);
  assert.ok(Math.abs(usd.reduce((s, r) => s + r.share, 0) - 1) < 1e-9);
  assert.ok(Math.abs(usd.reduce((s, r) => s + r.value, 0) - (m.insSum(rs) + m.insSum(cs))) < 0.01, 'the account values add up to the total');
  // the Tokens view uses tokenShare
  const t = m.insAccounts(rs, cs, 'tokens');
  assert.deepEqual(t.map((r) => [r.account, Math.round(r.value)]), [['acct-demo-1', 900], [null, 550], ['acct-demo-2', 200]]);
  // three accounts whose stored units add up to 10000: the sum stays the run cost within $0.01
  const three = [insRun({ cost: 9.99, accounts: [{ account: 'acct-demo-1', share: 0.3334, tokenShare: 0.3334 },
    { account: 'acct-demo-2', share: 0.3333, tokenShare: 0.3333 }, { account: 'acct-demo-3', share: 0.3333, tokenShare: 0.3333 }] })];
  const r3 = m.insAccounts(three, [], 'usd');
  assert.equal(r3.length, 3);
  assert.ok(Math.abs(r3.reduce((s, r) => s + r.value, 0) - 9.99) < 0.01);
  // a row with no value is left out; nothing gives []
  assert.deepEqual(m.insAccounts([insRun({ cost: 0, accounts: null })], [], 'usd'), []);
  assert.deepEqual(m.insAccounts([], [], 'usd'), []);
});

test('the page: insPhaseMinutes gives the median wall minutes per phase', async () => {
  const m = insM;
  const rs = [
    insRun({ phases: { implement: { wall: 20 }, test: { wall: 5 }, unattributed: { cost: 1, wall: null } } }),
    insRun({ phases: { implement: { wall: 10 } } }),
    insRun({ phases: { implement: { wall: 0 } } }),
  ];
  assert.deepEqual(m.insPhaseMinutes(rs), [{ name: 'implement', median: 15, n: 2, max: 20 }, { name: 'test', median: 5, n: 1, max: 5 }]);
  assert.deepEqual(m.insPhaseMinutes([]), []);
});

test('the page: insLaunchToPr takes the PR open time of the plan, not the end of the run', async () => {
  const m = insM;
  const run = (slug, o = {}) => insRun({ slug, launched: '2026-11-20T10:00:00Z', ended: '2026-11-20T11:30:00Z', pr: { number: 7 }, ...o });
  const plan = (slug, pr) => ({ key: 'demo-api/' + slug, project: 'demo-api', slug, pr });
  const rs = [run('good'), run('nopr', { pr: null }), run('nolaunch', { launched: null }), run('carried'), run('nocreated'), run('before'), run('noplan')];
  const plans = [
    plan('good', { number: 7, createdAt: '2026-11-20T10:49:00Z' }),
    plan('nopr', { number: 7, createdAt: '2026-11-20T10:49:00Z' }),
    plan('nolaunch', { number: 7, createdAt: '2026-11-20T10:49:00Z' }),
    plan('carried', { number: 8, createdAt: '2026-11-20T10:49:00Z' }),
    plan('nocreated', { number: 7, createdAt: null }),
    plan('before', { number: 7, createdAt: '2026-11-20T09:59:00Z' }),
  ];
  assert.deepEqual(m.insLaunchToPr(rs, plans), { median: 49 * 60e3, n: 1 });
  assert.deepEqual(m.insLaunchToPr([], plans), { median: null, n: 0 });
});

test('the page: insPrToMerge times the merged plan PRs by their merge date', async () => {
  const m = insM;
  const span = m.insSpan({ days: 30 }, INS_NOW);
  const plan = (project, pr) => ({ key: project + '/x', project, slug: 'x', pr });
  const plans = [
    plan('demo-api', { number: 5, state: 'MERGED', createdAt: '2026-11-10T11:00:00Z', mergedAt: '2026-11-12T11:00:00Z' }),
    plan('demo-web', { number: 6, state: 'OPEN', createdAt: '2026-11-10T11:00:00Z', mergedAt: null }),
    plan('demo-web', { number: 7, state: 'MERGED', mergedAt: '2026-11-12T11:00:00Z' }),
    plan('demo-web', { number: 8, state: 'MERGED', createdAt: daysAgo(42), mergedAt: daysAgo(40) }),
    { key: 'demo-web/y', project: 'demo-web', slug: 'y', pr: null },
  ];
  assert.deepEqual(m.insPrToMerge(plans, { span, off: [] }), { median: 2 * 864e5, n: 1 });
  assert.equal(m.insPrToMerge(plans, { span: null, off: [] }).n, 2);
  // a merge time before the open time is a bad record: it is left out
  const bad = plan('demo-api', { number: 10, state: 'MERGED', createdAt: '2026-11-15T11:00:00Z', mergedAt: '2026-11-14T11:00:00Z' });
  assert.deepEqual(m.insPrToMerge([...plans, bad], { span, off: [] }), { median: 2 * 864e5, n: 1 });
  assert.equal(m.insPrToMerge(plans, { span, off: ['demo-api'] }).n, 0);
  const edge = (t) => [plan('demo-api', { number: 9, state: 'MERGED', createdAt: new Date(t - 3600e3).toISOString(), mergedAt: new Date(t).toISOString() })];
  assert.equal(m.insPrToMerge(edge(span.from), { span, off: [] }).n, 0, 'a merge exactly at the start is out (the insPick rule)');
  assert.equal(m.insPrToMerge(edge(span.to), { span, off: [] }).n, 1, 'a merge exactly at the end is in');
});

test('the page: the quality sums insHave, insRounds, insFindings and insReverts', async () => {
  const m = insM;
  assert.equal(m.insHave(1, 2), '1 of 2 runs have this data');
  const noField = insRun({});
  delete noField.rounds;
  assert.deepEqual(m.insRounds([insRun({ rounds: 2 }), insRun({ rounds: 1 }), insRun({ rounds: 2 }), insRun({ rounds: null }), noField]),
    { have: 3, of: 5, bars: [{ k: 1, n: 1 }, { k: 2, n: 2 }] });
  assert.deepEqual(m.insRounds([insRun({ rounds: 0 })]), { have: 0, of: 1, bars: [] }, 'rounds 0 does not count');
  assert.deepEqual(m.insFindings([insRun({ findings: { fixed: 1, deferred: 1, decided: 0, other: 1 } }),
    insRun({ findings: { fixed: 2, deferred: 0, decided: 1, other: 0 } }), insRun({ findings: null })]),
  { have: 2, of: 3, fixed: 3, deferred: 1, decided: 1, other: 1 });
  assert.deepEqual(m.insFindings([insRun({ findings: { fixed: 1 } })]), { have: 1, of: 1, fixed: 1, deferred: 0, decided: 0, other: 0 }, 'a missing count is 0');
  const a = insRun({ revert: { killed: 4, survived: 1, invalid: 0 } }), b = insRun({ revert: { killed: 0, survived: 0, invalid: 2 } });
  assert.deepEqual(m.insReverts([a, b]), { have: 2, of: 2, killed: 4, survived: 1, invalid: 2, rate: 0.8 });
  assert.deepEqual(m.insReverts([b]), { have: 1, of: 1, killed: 0, survived: 0, invalid: 2, rate: null });
  assert.deepEqual(m.insReverts([]), { have: 0, of: 0, killed: 0, survived: 0, invalid: 0, rate: null });
});

test('insChatPick, insChatKinds and insBuckets: the chat turns of a period by kind', () => {
  const m = insM;
  const chat = (o) => ({ project: 'demo-api', group: 'demo', kind: 'plan', slug: 'p1', launched: daysAgo(1), turns: 2, cost: 1,
    tokens: { input: 10, cacheWrite: 0, cacheRead: 0, output: 0 }, ...o });
  const cs = [chat({}), chat({ kind: 'planning', cost: 3 }), chat({ project: 'demo-web', cost: 5 }),
    chat({ project: null, kind: 'conductor', cost: 4 }), chat({ launched: daysAgo(40), cost: 9 })];
  const span = { from: INS_NOW - 30 * 864e5, to: INS_NOW };
  const picked = m.insChatPick(cs, { span, shown: ['demo-api'], groupShown: (g) => g === 'demo' });
  assert.deepEqual(picked.map((c) => c.cost), [1, 3, 4]);   // not demo-web (chip off), not the old one
  assert.deepEqual(m.insChatPick(cs, { span: null, shown: [], groupShown: () => false }), []);
  assert.deepEqual(m.insChatKinds(picked).map((r) => [r.kind, r.name, r.turns, r.value, r.share]),
    [['plan', 'Plan chats', 2, 1, 0.125], ['planning', 'Planning chats', 2, 3, 0.375], ['conductor', 'Conductor', 2, 4, 0.5]]);
  assert.deepEqual(m.insChatKinds(picked, 'tokens').map((r) => r.value), [10, 10, 10]);
  assert.equal(m.insChatName('lead'), 'Lead chats');
  // a chat entry counts its turns in the bar; a run counts 1
  const b = m.insBuckets([...picked.map((c) => ({ ...c, project: m.insChatName(c.kind) })), insRun({ launched: daysAgo(1) })], 'day', null, INS_NOW);
  assert.equal(b.at(-2).runs, 7);   // one day before now
  assert.equal(b.at(-2).by['Planning chats'], 3);
});

test('insChatPick: the chat for all groups shows with one project shown, and not with none', () => {
  const all = { project: null, group: null, kind: 'global', slug: 'global', launched: daysAgo(1), turns: 1, cost: 2, tokens: { input: 1, cacheWrite: 0, cacheRead: 0, output: 0 } };
  const pick = (shown, span = null) => insM.insChatPick([all], { span, shown, groupShown: () => false });
  assert.deepEqual(pick(['demo-api']), [all]);
  assert.deepEqual(pick([]), []);
  assert.deepEqual(pick(['demo-api'], { from: INS_NOW - 36e5, to: INS_NOW }), [], 'the period counts for it too');
  assert.deepEqual(insM.insChatKinds([all]).map((r) => [r.kind, r.name, r.value]), [['global', 'All groups chat', 2]]);
});

test('insPlanUsage: the card text and tooltip of the tokens of a plan', () => {
  assert.equal(insM.insPlanUsage(null), null);
  assert.equal(insM.insPlanUsage({ tokens: 0, cost: null, run: null, chat: null }), null);
  const u = insM.insPlanUsage({ tokens: 4000000, cost: 6.1, run: { tokens: 3100000, cost: 6.1 }, chat: { tokens: 900000, cost: null, turns: 1 } });
  assert.equal(u.text, '4M tok · $6.10');
  assert.match(u.title, /Pipeline run: 3\.1M tokens, \$6\.10/);
  assert.match(u.title, /Plan chat: 900K tokens, no cost data \(1 turn\)/);
  assert.match(u.title, /only the parts with cost data/);
  assert.equal(insM.insPlanUsage({ tokens: 950, cost: null, run: { tokens: 950, cost: null }, chat: null }).text, '950 tok', 'no cost: tokens only');
  assert.match(insM.insPlanUsage({ tokens: 950, cost: null, run: { tokens: 950, cost: null, live: true }, chat: null }).title, /Pipeline run so far: 950 tokens/, 'a live run');
});
