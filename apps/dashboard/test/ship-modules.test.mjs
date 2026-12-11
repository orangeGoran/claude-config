// Unit tests for the Ship sidebar modules, with made-up data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { esc } from '../page/js/text.js';
import * as tree from '../page/js/ship/plan-tree.js';
import * as rows from '../page/js/ship/plan-rows.js';
import * as plans from '../page/js/ship/plans.js';
import * as menu from '../page/js/ship/left-menu.js';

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
