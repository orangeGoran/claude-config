// On a phone the open side bar covers the plan view, so renderDetail() hides it for each item that the owner opens.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initPlanDetail, renderDetail } from './plan-detail.js';
import { initActivityBar, showSideBar } from '../../page/js/shell/activity-bar.js';
import { routerState } from '../../page/js/shell/router.js';

/** A small fake page with the side bar on screen; gives the body classes. */
function fakePage(narrow) {
  const classes = new Set();
  const el = { setAttribute() {}, removeAttribute() {}, addEventListener() {} };
  globalThis.document = { body: { classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)), contains: (c) => classes.has(c) } }, querySelector: () => null };
  globalThis.matchMedia = (q) => ({ matches: narrow && q === '(max-width:600px)' });
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.MutationObserver = class { observe() {} };
  routerState.pageNow = 'dashboard';
  initActivityBar({ byId: () => el, view: { $: () => el }, boardOn: false });
  showSideBar();
  assert.equal(classes.has('sidehide'), false, 'the side bar is on screen');
  return classes;
}

/** Calls renderDetail() for `key`; the side bar hides before anything draws, so the draw stops at its first operation. */
async function open(loadPlan, key) {
  const stop = new Error('stop'), view = {};
  initPlanDetail({ view, selected: key, panes: null, applyView() { throw stop; } });
  await assert.rejects(renderDetail(loadPlan, view), (e) => e === stop);
}

test('a phone: an item that the owner opens hides the side bar; a state tick and an empty view keep it', async () => {
  const classes = fakePage(true);
  await open(false, 'demo/plan');
  assert.equal(classes.has('sidehide'), false, 'a state tick');
  await open(true, null);
  assert.equal(classes.has('sidehide'), false, 'no item');
  await open(true, 'demo/plan');
  assert.equal(classes.has('sidehide'), true, 'the opened item is on screen');
});

test('a wide window: an item that the owner opens keeps the side bar', async () => {
  const classes = fakePage(false);
  await open(true, 'demo/plan');
  assert.equal(classes.has('sidehide'), false);
});

test('a phone: an item that is a tab of the other pane hides the side bar too', async () => {
  const classes = fakePage(true), view = {}, opened = [];
  initPlanDetail({ view, selected: 'demo/plan', panes: { owner: () => 'pane 2', open: (pane, key) => { opened.push(pane + ' ' + key); } } });
  await renderDetail(true, view);
  assert.deepEqual(opened, ['pane 2 demo/plan']);
  assert.equal(classes.has('sidehide'), true);
});
