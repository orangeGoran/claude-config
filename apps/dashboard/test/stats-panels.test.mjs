// Unit tests for the Insights panel modules, with made-up data.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { insState } from '../page/js/stats/filters.js';
import { insEmpty, insDay, insStepName, insChartName } from '../page/js/stats/panel-kit.js';
import { insWeekPanel } from '../page/js/stats/weeks.js';
import { insChatFrom, insChatCostFrom, insChatLook, insChatKindPanel } from '../page/js/stats/chat-kinds.js';
import { insPhasePanel } from '../page/js/stats/phases.js';
import { insProjPanel, insPlanProjPanel } from '../page/js/stats/projects.js';
import { insPrPanel } from '../page/js/stats/pull-requests.js';
import { insTopPanel } from '../page/js/stats/top.js';
import { insSpeedPanel } from '../page/js/stats/speed.js';
import { insRoundPanel } from '../page/js/stats/quality.js';

const date = new Date(2026, 10, 16, 12).getTime();
const look = () => '--ph:205';
const bad = '<b>x</b>';
const escaped = (html) => {
  assert.match(html, /&lt;b&gt;x&lt;\/b&gt;/);
  assert.doesNotMatch(html, /<b>x<\/b>/);
};
afterEach(() => { insState.insMetric = 'usd'; insState.insTable = false; insState.insData = null; });

test('panel kit formats dates and selects the chart name', () => {
  assert.equal(insDay(date), '16 Nov');
  assert.equal(insStepName(date, 'month', new Date(2027, 0, 1).getTime()), 'Nov 2026');
  assert.equal(insChartName(), 'Spend');
  insState.insMetric = 'tokens'; assert.equal(insChartName(), 'Tokens');
  insState.insMetric = 'plans'; assert.equal(insChartName(), 'Plans created');
});

test('weeks renders a chart and table, an empty period, and escapes project names', () => {
  const names = ['demo-api', 'demo-web', bad];
  const rows = [{ start: date, runs: 3, total: 6, by: { 'demo-api': 2, 'demo-web': 3, [bad]: 1 } }];
  const chart = insWeekPanel(rows, names, look);
  assert.match(chart, /aria-label="Spend per week"/);
  assert.match(chart, /demo-api: \$2\.00/);
  assert.match(chart, /demo-web: \$3\.00/);
  escaped(chart);
  insState.insTable = true;
  const table = insWeekPanel(rows, names, look);
  assert.match(table, /<th>demo-api<\/th>/);
  assert.match(table, /<th>demo-web<\/th>/);
  escaped(table);
  assert.equal(insWeekPanel([], names, look), insEmpty);
});

test('chat kinds renders totals and escapes names; empty chats have their own message', () => {
  const html = insChatKindPanel([{ name: 'Chat', value: 3, turns: 2, share: 0.75 },
    { name: bad, value: 1, turns: 1, share: 0.25 }], 4, 2, date, date);
  assert.match(html, /2 turns/);
  assert.match(html, /chats \$4\.00 · pipeline runs \$2\.00/);
  assert.match(html, /tokens only/);
  escaped(html);
  assert.match(insChatKindPanel([], 0, 0, date, null), /No chat turns/);
  assert.match(insChatLook('unknown'), /^--ph:210$/);
  insState.insData = { chats: [] };
  assert.equal(insChatFrom(), Infinity);
  insState.insData = { chats: [{ ended: new Date(date).toISOString(), cost: 1 }] };
  assert.equal(insChatFrom(), new Date(2026, 10, 16).getTime());
  assert.equal(insChatCostFrom(), new Date(2026, 10, 16).getTime());
});

test('phases renders cost and share, empty data, and escaped names', () => {
  const html = insPhasePanel([{ name: 'Implement', cost: 4, share: 0.8 }, { name: bad, cost: 1, share: 0.2 }]);
  assert.match(html, /Implement<\/span>.*\$4\.00 · 80%/);
  escaped(html);
  assert.equal(insPhasePanel([]), insEmpty);
});

test('project panels render both views, empty data, and escaped names', () => {
  const row = { runs: 2, spend: 4, median: 2, prs: 1, failed: 0 };
  const html = insProjPanel([{ name: 'demo-api', ...row }, { name: 'demo-web', ...row }, { name: bad, ...row }], look);
  assert.match(html, /demo-api/); assert.match(html, /demo-web/); escaped(html);
  assert.equal(insProjPanel([], look), insEmpty);
  const plans = { plans: 2, opened: 2, merged: 1, closed: 1 };
  const planHtml = insPlanProjPanel([{ name: 'demo-api', ...plans }, { name: bad, ...plans }], look);
  assert.match(planHtml, /50%/); escaped(planHtml);
  assert.match(insPlanProjPanel([], look), /No plans or PRs/);
});

test('PR flow renders outcomes and activity, or its empty message', () => {
  const flow = { opened: 3, openedMerged: 1, stillOpen: 1, openedClosed: 1, merged: 1, closed: 1 };
  const html = insPrPanel(flow, [{ start: date, opened: 3, merged: 1, closed: 1 }], 'week');
  assert.match(html, /3 PRs opened: 1 merged, 1 open, 1 closed without merge/);
  assert.match(html, /Opened 3/);
  assert.match(insPrPanel({ opened: 0, merged: 0, closed: 0 }, [], 'week'), /No PR activity/);
});

test('top runs render a plan and tooltip, empty data, and escaped text', () => {
  const html = insTopPanel([{ slug: 'plan by Ana Example', project: 'demo-api', cost: 4, minutes: 20,
    launched: date, big: { name: bad, cost: 3 }, pr: { number: 12 } },
  { slug: bad, project: 'demo-web', cost: 1, minutes: 5 }], look);
  assert.match(html, /plan by Ana Example/); assert.match(html, /demo-api/); assert.match(html, /demo-web/);
  assert.match(html, /Draft PR #12/); escaped(html);
  assert.equal(insTopPanel([], look), insEmpty);
});

test('speed renders durations and phase bars, empty phases, and escaped phase names', () => {
  const times = { median: 60, n: 1 };
  const html = insSpeedPanel(times, times, [{ name: bad, median: 20, max: 30, n: 1 }]);
  assert.match(html, /Launch to PR/); assert.match(html, /PR to merge/);
  assert.match(html, /median of 1 run/); escaped(html);
  assert.match(insSpeedPanel({ median: null, n: 0 }, { median: null, n: 0 }, []), /No runs in this period/);
});

test('quality round labels escape data when imported directly', () => {
  escaped(insRoundPanel({ of: 1, have: 1, bars: [{ k: bad, n: 1 }] }));
});
