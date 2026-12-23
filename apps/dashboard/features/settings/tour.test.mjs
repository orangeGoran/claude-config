// The tour on a phone: the side bar and the plan view do not show together, so each step shows the part it points at.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { endTour, initTour, tourGo, tourState } from './tour.js';
import { initActivityBar } from '../../page/js/shell/activity-bar.js';
import { routerState } from '../../page/js/shell/router.js';

test('the tour on a phone: the list step and the launch bar step show the side bar, the plan step hides it; also with Back', () => {
  const classes = new Set(), asked = [];
  const el = () => ({ style: {}, classList: { add() {}, remove() {} }, offsetWidth: 200, offsetHeight: 100,
    setAttribute() {}, removeAttribute() {}, addEventListener() {}, focus() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 100, bottom: 100 }) });
  const els = {}, byId = (id) => { asked.push(id); return (els[id] ??= el()); };
  globalThis.document = { body: { classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)), contains: (c) => classes.has(c) } },
    querySelector: (q) => { asked.push(q); return ['aside', '.launchbar'].includes(q) ? el() : null; } };
  globalThis.matchMedia = (q) => ({ matches: q === '(max-width:600px)' });
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.MutationObserver = class { observe() {} };
  globalThis.addEventListener ??= () => {};
  Object.assign(globalThis, { innerWidth: 390, innerHeight: 800 });
  routerState.pageNow = 'dashboard';
  initActivityBar({ byId, view: { $: byId }, boardOn: false });
  initTour({ byId, esc: (s) => s, setPage() {}, syncUrl() {}, renderList() {}, renderDetail() {}, IS_MAC: true });
  assert.equal(classes.has('sidehide'), true, 'a phone starts with the side bar hidden');

  /** Goes `d` steps; gives whether the side bar shows after it, and checks that the step asked for its part. */
  const go = (d, part) => {
    asked.length = 0;
    tourGo(d);
    assert.ok(asked.includes(part), 'the step points at ' + part);
    return !classes.has('sidehide');
  };
  tourState.tourStep = 0;
  assert.equal(go(1, 'aside'), true, 'the list step');
  assert.equal(go(1, 'detail'), false, 'the plan step');
  assert.equal(go(1, '.launchbar'), true, 'the launch bar step');
  assert.equal(go(-1, 'detail'), false, 'Back to the plan step');
  assert.equal(go(-1, 'aside'), true, 'Back to the list step');
  endTour();
  assert.equal(tourState.tourStep, -1);
});
