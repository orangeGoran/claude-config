// Unit tests for the Ship sidebar modules, with made-up data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { esc } from '../../page/js/text.js';
import * as tree from './plan-tree.js';
import * as rows from '../../page/js/ship/plan-rows.js';
import * as plans from '../../page/js/ship/plans.js';
import * as menu from './left-menu.js';
import * as board from '../../page/js/ship/board.js';

const parent = { key: 'example-app/parent', slug: 'parent', kids: { done: 1, total: 2 } };
const first = { key: 'example-app/a', slug: 'a', parent: 'parent', live: true };
const second = { key: 'example-app/b', slug: 'b', parent: 'parent', chatWaits: true };

test('plan tree orders children, draws guides and handles an empty list', () => {
  assert.deepEqual(tree.planRows([], new Set(), null, false, new Set()), []);
  const result = tree.planRows([parent, second, first], new Set(), null, false, new Set());
  assert.deepEqual(result.map((r) => [r.p.slug, r.depth, r.shown, r.drawn, r.rails]), [
    ['parent', 0, 2, 2, []], ['a', 1, 0, 0, [true]], ['b', 1, 0, 0, [false]],
  ]);
  assert.equal(tree.treeGuides(result[0]), '');
  assert.match(tree.treeGuides(result[1]), /class="tg-t"/);
  assert.match(tree.treeGuides(result[2]), /class="tg-l"/);
  assert.match(tree.kidChips(parent, result[0], true), /1\/2 done/);
  assert.equal(tree.kidChips(first, result[1], true), '');
});

test('folded parent counts hidden running, asking and queued children', () => {
  const result = tree.planRows([parent, first, second], new Set([parent.key]), null, false, new Set([second.key]));
  assert.equal(result.length, 1);
  assert.deepEqual(result[0].hidden, { running: 1, asks: 1, queued: 1 });
  const html = tree.kidChips(parent, result[0], false);
  assert.match(html, /aria-expanded="false"/);
  assert.match(html, /1 running/);
  assert.match(html, /asks you/);
  assert.match(html, /1 queued/);
});

test('a search keeps the parent chain of a matching child as context rows', () => {
  const grand = { key: 'example-app/g', slug: 'g' };
  const mid = { key: 'example-app/m', slug: 'm', parent: 'g' };
  const kid = { key: 'example-app/k', slug: 'k', parent: 'm' };
  const other = { key: 'example-app/o', slug: 'o' };
  const pool = [grand, mid, kid, other];
  const result = tree.planRows([kid], new Set([grand.key]), null, true, new Set(), pool);
  assert.deepEqual(result.map((r) => [r.p.slug, r.depth, !!r.context]), [['g', 0, true], ['m', 1, true], ['k', 2, false]]);
  assert.deepEqual(tree.planRows([kid], new Set(), null, true, new Set()).map((r) => [r.p.slug, r.depth]), [['k', 0]]);
  assert.deepEqual(tree.planRows([other], new Set(), null, true, new Set(), pool).map((r) => r.p.slug), ['o']);
});

test('done only shows every archived plan and hides the open plans', () => {
  const plansList = [{ key: 'example-app/open', slug: '20261201-open', project: 'example-app', archived: false, tags: [] },
    { key: 'example-app/old', slug: '20261101-old', project: 'example-app', archived: true, tags: [] }];
  rows.initPlanRows({ byId: () => ({ value: '' }), plans: plansList, ups: [], projScope: '', state: [], selected: null });
  globalThis.localStorage = { setItem() {} };
  try {
    rows.setDoneOnly(false);
    assert.deepEqual(rows.visiblePlans().map((p) => p.slug), ['20261201-open']);
    assert.deepEqual(rows.archivedMatches(), []);
    rows.setDoneOnly(true);
    assert.deepEqual(rows.visiblePlans(), []);
    assert.deepEqual(rows.archivedMatches().map((p) => p.slug), ['20261101-old']);
  } finally { rows.setDoneOnly(false); delete globalThis.localStorage; }
});

test('row status helpers distinguish live, starting, queued, conductor and failed states', () => {
  rows.initPlanRows({ OUT_CLASS: { done: 'ok' }, outOf: () => 'done', escA: esc });
  for (const [plan, dot, chip] of [
    [{ live: true }, 'live', /running/],
    [{ launch: { state: 'starting' } }, 'warn', /starting/],
    [{ launch: { state: 'queued', position: 2 } }, 'warn', /in line #2/],
    [{ go: true }, 'warn', /queued/],
    [{ launch: { state: 'failed' } }, 'bad', /didn’t start/],
    [{ run: { status: 'done' } }, 'ok', /done/],
    [{}, '', /^$/],
  ]) {
    assert.equal(rows.dotClass(plan), dot);
    assert.match(rows.autoChips(plan), chip);
  }
  assert.ok(rows.starting({ launch: { state: 'starting' } }));
  assert.ok(rows.notStarted({ launch: { state: 'failed' } }));
  assert.ok(rows.inLine({ launch: { state: 'queued' } }));
  assert.ok(rows.goWaits({ go: true }));
  assert.equal(rows.waitsStart({ live: true, go: true }), false);
});

test('a long run status chip ends with an ellipsis and keeps the full status in its title', () => {
  rows.initPlanRows({ OUT_CLASS: { failed: 'bad' }, outOf: () => 'failed', escA: esc });
  const status = 'BLOCKED: permission denied for git submodule update';
  const html = rows.autoChips({ run: { status } });
  assert.match(html, /class="chip rst bad"/);
  assert.match(html, new RegExp('title="' + status + '"'));
  assert.match(html, />BLOCKED: permission denied for git submod…</);
  const short = rows.autoChips({ run: { status: 'BLOCKED: lost session — the run process (pid 22) is gone; Resume' } });
  assert.match(short, />BLOCKED: lost session</, 'the part before the dash, no ellipsis');
  assert.doesNotMatch(short, /…</);
});

test('row helpers read current context values through getters', () => {
  let current = [{ key: 'first', go: true }];
  rows.initPlanRows({ get plans() { return current; } });
  assert.deepEqual(rows.startKeys(), ['first']);
  current = [{ key: 'second', go: true }];
  assert.deepEqual(rows.startKeys(), ['second']);
});

test('plan item renders project, selection and escaped tag; modes use current context', () => {
  let selected = null;
  let mode = 'full';
  const ctx = {
    get selected() { return selected; }, ROW0: tree.ROW0, picked: new Set(), foldedParents: new Set(),
    dotClass: () => '', treeGuides: tree.treeGuides, starting: () => false, inLine: () => false,
    openMark: 'OPEN', projPill: (p) => `<span>${esc(p)}</span>`, kidChips: tree.kidChips,
    STATUSES: [], esc, autoChips: () => '', modeOf: () => mode,
  };
  plans.initPlans(ctx);
  const plan = { key: 'example-app/plan', project: 'example-app', client: 'Ana Example',
    file: 'plan.md', title: '<b>Title</b>', tags: ['<b>Title</b>'], hasPipeline: true };
  let html = plans.itemHtml(plan, true);
  assert.match(html, /example-app/);
  assert.match(html, /&lt;b&gt;Title&lt;\/b&gt;/);
  assert.doesNotMatch(html, /<b>Title<\/b>/);
  assert.doesNotMatch(html, /aria-current/);
  selected = plan.key;
  html = plans.itemHtml(plan, true);
  assert.match(html, /aria-current="true"/);
  assert.equal(plans.modeLabel(plan), 'full');
  mode = '1';
  assert.equal(plans.modeLabel({ launchers: [{ label: 'First' }, { label: 'Second' }] }), 'Second');
  assert.equal(plans.modeLabel({ launchers: [{}, {}] }), 'launcher 2');
  assert.equal(plans.modeLabel({ launchers: [] }), 'no launcher');
});

test('group fold cycles and group bar displays counts with escaped names', () => {
  const closed = new Set(), names = ['example-app', 'example-web'];
  assert.equal(menu.groupFold('team', [], closed), 'open');
  assert.equal(menu.groupFoldNext('team', names, closed), 'min');
  assert.deepEqual([...closed], names);
  assert.equal(menu.groupFoldNext('team', names, closed), 'hide');
  const html = menu.groupBarHtml('<team>', { tickets: 2, needsYou: 1 }, true, 'hide', 2);
  assert.match(html, /&lt;team&gt;/);
  assert.match(html, /2 tickets · 2 repos hidden/);
  assert.match(html, /1 needs you/);
  assert.match(html, /aria-pressed="true"/);
  assert.equal(menu.groupFoldNext('team', names, closed), 'open');
  assert.equal(closed.size, 0);
});

test('a click on the group bar expands or shrinks the group', () => {
  const closed = new Set(), names = ['example-app', 'example-web'];
  assert.equal(menu.groupFoldToggle('team', names, closed), 'hide');
  assert.equal(menu.groupFoldToggle('team', names, closed), 'open');
  assert.equal(closed.size, 0);
  names.forEach((n) => closed.add(n));
  assert.equal(menu.groupFoldToggle('team', names, closed), 'open');
  assert.equal(closed.size, 0);
  assert.match(menu.groupBarHtml('team', {}, false, 'open'), /title="Open the checklist of team and hide its projects"/);
  assert.match(menu.groupBarHtml('team', {}, false, 'hide'), /and show its projects/);
});

test('the Done button turns "Done only" on and off and draws the list again', () => {
  const handlers = {}, el = (id) => ({ addEventListener: (type, f) => { handlers[id] = f; } });
  const doneOnly = { on: false };
  let draws = 0;
  menu.initLeftMenu({ byId: el, state: [], renderList: () => draws++, renderBoard() {}, doneOnly, setDoneOnly: (v) => { doneOnly.on = v; } });
  handlers.doneOnly();
  assert.equal(doneOnly.on, true);
  handlers.doneOnly();
  assert.equal(doneOnly.on, false);
  assert.equal(draws, 2);
  // main.js must hand the Done state to the left menu, not only to the plan list
  const main = readFileSync(new URL('../../page/js/main.js', import.meta.url), 'utf8');
  assert.match(main.slice(main.indexOf('initLeftMenu({'), main.indexOf('});', main.indexOf('initLeftMenu({'))), /doneOnly, setDoneOnly/);
});

test('saveCollapsed serializes the current set to localStorage', () => {
  const previous = globalThis.localStorage;
  const writes = [];
  globalThis.localStorage = { setItem: (key, value) => writes.push([key, value]) };
  try {
    menu.collapsedProjects.clear();
    menu.collapsedProjects.add('example-app');
    menu.collapsedProjects.add('grp:team');
    menu.saveCollapsed();
    assert.deepEqual(writes, [['dash-collapsed', '["example-app","grp:team"]']]);
  } finally {
    menu.collapsedProjects.clear();
    if (previous === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previous;
  }
});

test('markAnswered counts each unread answer; markUnread marks by hand; both save the marks', () => {
  const previous = globalThis.localStorage;
  const store = {};
  globalThis.localStorage = { setItem: (key, value) => { store[key] = value; } };
  try {
    const k = 'demo/chat-unread-test';
    rows.markAnswered(k, true); rows.markAnswered(k, true);
    assert.deepEqual([rows.chatAnswered.has(k), rows.chatUnread.get(k)], [true, 2], 'two answers: count 2');
    assert.equal(JSON.parse(store['dash-chat-unread'])[k], 2);
    rows.markUnread(k, true);
    assert.equal(rows.chatUnread.get(k), 2, 'marking an unread chat unread keeps its count');
    rows.markAnswered(k, false);
    assert.deepEqual([rows.chatAnswered.has(k), rows.chatUnread.has(k)], [false, false], 'read: no mark, no count');
    assert.ok(!JSON.parse(store['dash-chat-answered']).includes(k));
    rows.markUnread(k, true);
    assert.deepEqual([rows.chatAnswered.has(k), rows.chatUnread.get(k)], [true, 1], 'marked unread by hand: count 1');
    rows.markUnread(k, false);
    assert.equal(rows.chatAnswered.has(k), false);
  } finally {
    if (previous === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previous;
  }
});

test('plansWaiting and drawPlansBtn: the plans of the pick in Needs you; red when a chat asks', () => {
  const els = { plansN: { textContent: '', className: '', hidden: true }, plansBusy: { hidden: true }, actPlans: { title: '' } };
  const ctx = { byId: (id) => els[id], outOf: (p) => p.out || '', projScope: '', state: [{ name: 'acme' }, { name: 'solo' }], plans: [] };
  board.initBoard(ctx);
  ctx.plans = [
    { key: 'acme/a', project: 'acme', out: 'needs-you' },
    { key: 'acme/b', project: 'acme', chatWaits: 1 },
    { key: 'acme/c', project: 'acme', live: true, chatWaits: 1 },
    { key: 'acme/d', project: 'acme', out: 'needs-you', archived: true },
    { key: 'acme/e', project: 'acme', out: 'needs-you', pr: { state: 'MERGED' } },
    { key: 'solo/f', project: 'solo', out: 'needs-you' },
  ];
  assert.deepEqual(board.plansWaiting(ctx.plans, '', ctx.state), { needs: 3, asks: 1, running: 1 }, 'a, b, f; a running (c), archived or merged plan does not wait');
  assert.deepEqual(board.plansWaiting(ctx.plans, 'solo', ctx.state), { needs: 1, asks: 0, running: 0 }, 'the project pick');
  board.drawPlansBtn();
  assert.deepEqual([els.plansN.textContent, els.plansN.className, els.plansN.hidden], ['3', 'chip bad', false]);
  assert.match(els.actPlans.title, /^Plans: 3 wait for you \(1 ask for a permission\) · 1 running · /);
  assert.equal(els.plansBusy.hidden, false, 'a plan runs: the working dots, beside the count');
  ctx.projScope = 'solo';
  board.drawPlansBtn();
  assert.deepEqual([els.plansN.textContent, els.plansN.className, els.plansBusy.hidden], ['1', 'chip unread', true], 'no run in the solo pick: no dots');
  ctx.plans = [];
  board.drawPlansBtn();
  assert.equal(els.plansN.hidden, true, 'nothing waits: no badge');
  assert.match(els.actPlans.title, /^Plans · show or hide/);
});

test('grpSprintsHtml: the live sprints of a group as sidebar rows, active first, the open sprint marked', () => {
  const sprints = [
    { name: 'later', status: 'proposed', ticketsDone: 0, ticketsTotal: 2 },
    { name: 'tw', status: 'active', ticketsDone: 1, ticketsTotal: 4 },
    { name: 'held', status: 'paused', ticketsDone: 3, ticketsTotal: 3 },
  ];
  const h = menu.grpSprintsHtml('shop', sprints, 'held');
  assert.match(h, /^<div class="grpspr" role="list" aria-label="Sprints of shop">/);
  assert.deepEqual([...h.matchAll(/data-grpspr="([^"]+)"/g)].map((m) => m[1]), ['tw', 'held', 'later'], 'active, paused, proposed');
  const row = (n) => h.slice(h.indexOf('data-grpspr="' + n + '"') - 40, h.indexOf('</button>', h.indexOf('data-grpspr="' + n + '"')));
  assert.match(row('tw'), /ck-sdot ok/);
  assert.match(row('tw'), /width:25\.0%/, '1 of 4 done');
  assert.match(row('tw'), /<span class="grpscnt">1\/4<\/span>/);
  assert.doesNotMatch(row('tw'), /chip/, 'an active sprint shows no state chip');
  assert.match(row('held'), /class="grpsrow on"/, 'the open sprint is marked');
  assert.match(row('held'), /aria-current="true"/);
  assert.match(row('later'), /<span class="chip warn">proposed<\/span>/);
  assert.match(h, /data-grpspr-of="shop"/, 'each row names its group');
  // no checklist tab open (cur null): no row is marked; a pick that is no live sprint marks the first row, as the tab shows it
  assert.doesNotMatch(menu.grpSprintsHtml('shop', sprints, null), /grpsrow on/);
  assert.match(menu.grpSprintsHtml('shop', sprints, 'gone'), /class="grpsrow on" role="listitem" data-grpspr="tw"/);
  assert.equal(menu.grpSprintsHtml('shop', [], 'tw'), '', 'no live sprint: no rows');
  assert.equal(menu.grpSprintsHtml('shop', undefined, null), '');
  assert.ok(!menu.grpSprintsHtml('<g>', [{ name: '<b>', status: 'active' }], null).includes('<b>'), 'the names are escaped');
});
