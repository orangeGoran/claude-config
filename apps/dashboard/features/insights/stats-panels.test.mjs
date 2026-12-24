// Unit tests for the Insights panel modules, with made-up data.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { insState, initInsightsFilters } from './filters.js';
import { insEmpty, insDay, insStepName, insChartName } from './panel-kit.js';
import { insWeekPanel } from './weeks.js';
import { insChatFrom, insChatCostFrom, insChatLook, insChatKindPanel } from './chat-kinds.js';
import { insPhasePanel } from './phases.js';
import { insProjPanel, insPlanProjPanel } from './projects.js';
import { insPrPanel } from './pull-requests.js';
import { insTopPanel } from './top.js';
import { insSpeedPanel } from './speed.js';
import { insRoundPanel } from './quality.js';
import { insAccountLabel, insAccountLooks, insAccountPanel, insAccountCell } from './account-panel.js';
import { insScrollKeep, initInsightsPage, renderInsights } from './page.js';
import { accountLabel } from '../../core/accounts.mjs';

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

test('the Chats title says since when the chat log runs, and names no day while the log is empty', (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: date });
  const saved = { document: globalThis.document, insF: insState.insF };
  t.after(() => { globalThis.document = saved.document; insState.insF = saved.insF; });
  globalThis.document = { activeElement: null };
  const el = { innerHTML: '', addEventListener() {}, contains: () => false };
  const ctx = { byId: () => el, escA: (x) => String(x), projLook: () => ({ style: '--ph:205' }), projLookKey: '', projScope: '', ckGroups: () => [],
    state: [{ name: 'demo-api', group: '' }], plans: [] };
  initInsightsFilters(ctx); initInsightsPage(ctx);
  const title = (days, chats) => {
    insState.insF = { days, off: [] };
    insState.insData = { projects: [{ name: 'demo-api', group: '' }], runs: [], chats };
    renderInsights();
    assert.doesNotMatch(el.innerHTML, /Invalid Date|NaN/);
    return /<h2>(Chats: [^<]*)<\/h2>/.exec(el.innerHTML)[1];
  };
  const chat = (ended) => ({ ended: new Date(ended).toISOString(), kind: 'plan', project: 'demo-api', cost: 1 });
  for (const days of [30, 0]) {   // 0 is all time
    assert.doesNotMatch(title(days, []), /since/, String(days));
    assert.match(title(days, [chat(date)]), / \(since 16 Nov\)$/, String(days));
  }
  assert.doesNotMatch(title(30, [chat(date - 60 * 864e5), chat(date)]), /since/, 'the log covers the whole period');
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

test('accounts: the panel bars and labels, escaped names, the split cell, one colour per account in both', () => {
  const rows = [{ account: 'acct-demo-1', value: 7, runs: 1, chats: 0, share: 0.7 }, { account: 'acct-demo-2', value: 2, runs: 1, chats: 2, share: 0.2 },
    { account: null, value: 1, runs: 1, chats: 0, share: 0.1 }];
  const names = { 'acct-demo-2': { email: 'ana@example.test', org: 'Demo Org', plan: 'Max' } };
  const looks = insAccountLooks(rows);
  assert.equal(looks[null], '--pc:var(--dot)', 'Unknown gets the plain dot colour');
  assert.notEqual(looks['acct-demo-1'], looks['acct-demo-2']);
  const html = insAccountPanel(rows, names, looks);
  assert.equal((html.match(/class="inshb"/g) || []).length, 3, 'one bar per row');
  assert.match(html, /Account acct-dem</);
  assert.match(html, /ana@example\.test \(Max\)/);
  assert.match(html, />Unknown</);
  assert.match(html, /runs 1 · chats 2/);
  assert.deepEqual([...html.matchAll(/<span class="v">([^<]*)</g)].map((m) => m[1]), ['$7.00 · 70%', '$2.00 · 20%', '$1.00 · 10%']);
  assert.deepEqual([...html.matchAll(/<i style="width:([^"]*)"/g)].map((m) => m[1]), ['100.0%', '28.6%', '14.3%'], 'the bars follow the largest value');
  assert.match(html, /Account id acct-dem…/);
  assert.match(html, /estimated part for each account/);
  // a long label is cut on the row: the tooltip starts with the full label; the rows sit in the wider-label box
  assert.match(html, /data-tip="ana@example\.test \(Max\)\nruns 1 · chats 2/);
  assert.match(html, /data-tip="Unknown\nruns 1 · chats 0"/);
  assert.match(html, /^<div class="insacctp"><div class="inshb"/);
  assert.match(insAccountPanel([], names, looks), /No usage/);
  // a name with markup and a quote is escaped in the label and in the tooltip
  const evil = { 'acct-demo-1': { email: bad + '"q', plan: null } };
  const evilPanel = insAccountPanel(rows.slice(0, 1), evil, looks);
  escaped(evilPanel);
  // the cell has the label in its title attribute: the quote is escaped there
  const evilCell = insAccountCell([{ account: 'acct-demo-1', share: 1 }], evil, looks);
  escaped(evilCell);
  assert.match(evilCell, /title="&lt;b&gt;x&lt;\/b&gt;&quot;q"/);
  // the label rule of the page and accountLabel() of the server agree
  for (const id of [null, 'acct-demo-1', 'acct-demo-2']) assert.equal(insAccountLabel(id, names), accountLabel(id, names), String(id));
  assert.equal(insAccountLabel('acct-demo-3', { 'acct-demo-3': { email: 'ana@example.test', plan: null } }), 'ana@example.test');
  // the cell of a split run: two dots and a split bar of .pcx parts, with the colours of the panel
  const cell = insAccountCell([{ account: 'acct-demo-1', share: 0.75 }, { account: 'acct-demo-2', share: 0.25 }], names, looks);
  assert.equal((cell.match(/<span class="pcx insdot"/g) || []).length, 2);
  assert.match(cell, /class="insacct"/);
  assert.equal((cell.match(/<i class="pcx"/g) || []).length, 2);
  assert.deepEqual([...cell.matchAll(/;width:([^"]*)"/g)].map((m) => m[1]), ['75.0%', '25.0%'], 'the split bar follows the shares');
  for (const id of ['acct-demo-1', 'acct-demo-2']) {
    assert.ok(html.includes('style="' + looks[id] + '"'), id + ' in the panel');
    assert.ok(cell.includes('style="' + looks[id] + '"'), id + ' in the cell');
  }
  assert.equal(insAccountCell([{ account: 'acct-demo-1', share: 1 }], names, looks).includes('insacct'), false, 'one account: no split bar');
  assert.equal(insAccountCell(null, names, looks), '');
  // the top runs table: the Account column with the cell, and the two-argument call still draws
  const top = insTopPanel([{ slug: 'run-a', project: 'demo-api', cost: 4, minutes: 20, accounts: [{ account: 'acct-demo-1', share: 0.75 }, { account: 'acct-demo-2', share: 0.25 }] }], look, names, looks);
  assert.match(top, /<th>Account<\/th>/);
  assert.match(top, /class="insacct"/);
  assert.match(insTopPanel([{ slug: 'run-b', project: 'demo-api', cost: 1, minutes: 5 }], look), /<td><\/td>/);
});

test('the scroll tables of Insights can take the keyboard focus (axe scrollable-region-focusable)', () => {
  const rows = [{ name: 'demo-api', runs: 1, spend: 1, median: 1, prs: 0, failed: 0, plans: 1, opened: 0, merged: 0, closed: 0 }];
  assert.match(insTopPanel([{ slug: 'run-a', project: 'demo-api', cost: 1, minutes: 5 }], look), /^<div class="instscroll" tabindex="0">/);
  assert.match(insProjPanel(rows, look), /^<div class="instscroll" tabindex="0">/);
  assert.match(insPlanProjPanel(rows, look), /^<div class="instscroll" tabindex="0">/);
  insState.insTable = true;
  assert.match(insWeekPanel([{ start: date, runs: 1, total: 1, by: { 'demo-api': 1 } }], ['demo-api'], look), /^<div class="instscroll" tabindex="0">/);
});

test('a redraw of Insights keeps the focus and the scroll place of a focused scroll table', () => {
  // two panels with a scroll table each; each draw() makes new elements, as a redraw does
  const draw = () => [0, 1].map(() => {
    const panel = { querySelector: () => panel.box };
    panel.box = { scrollLeft: 0, focused: null, classList: { contains: (c) => c === 'instscroll' }, closest: () => panel, focus(o) { this.focused = o; } };
    return panel;
  });
  let panels = draw();
  const el = { querySelectorAll: () => panels };
  panels[1].box.scrollLeft = 40;
  const back = insScrollKeep(el, panels[1].box);
  panels = draw();
  back();
  assert.deepEqual(panels[1].box.focused, { preventScroll: true });
  assert.equal(panels[1].box.scrollLeft, 40);
  assert.equal(panels[0].box.focused, null, 'the other table does not take the focus');
  panels[1].querySelector = () => null;
  assert.doesNotThrow(back, 'the panel has no table after the redraw');
  assert.equal(insScrollKeep(el, null), null);
  assert.equal(insScrollKeep(el, { classList: { contains: () => false } }), null, 'a button has its own rule');
});

test('insights.css: the Accounts label column and the phone layout of the bar rows and the split bar', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('./insights.css', import.meta.url), 'utf8');
  assert.match(css, /\.insacctp \.inshb \{ grid-template-columns:minmax\(70px, 45%\) 1fr auto; \}/);
  const phone = css.slice(css.indexOf('@media (max-width:520px)'));
  assert.match(phone, /\.inshb \.bar \{ grid-column:1 \/ -1; grid-row:2; \}/);
  assert.match(phone, /\.insacct \{ display:flex; width:32px; margin:3px 0 0 auto; \}/);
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
