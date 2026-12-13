// Unit tests of apps/dashboard/page/js/shell/divider-value.js, the ARIA value of the dashboard dividers
// (role="separator"), with fake DOM objects and made-up widths.
//
//   node --test apps/dashboard/test/divider-value.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dividerPercent, widthShare, dividerAttrs, setDividerValue, watchPageDividers } from '../page/js/shell/divider-value.js';

async function globals(values, fn) {
  const saved = Object.fromEntries(Object.keys(values).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  try {
    for (const [key, value] of Object.entries(values)) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    return await fn();
  } finally {
    for (const [key, descriptor] of Object.entries(saved)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key];
    }
  }
}
const fakeBar = () => ({ attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } });

test('dividerPercent rounds the share to a whole percent in 0..100, and gives 0 for no number', () => {
  assert.equal(dividerPercent(0.354), 35);
  assert.equal(dividerPercent(0), 0);
  assert.equal(dividerPercent(1), 100);
  assert.equal(dividerPercent(1.7), 100);
  assert.equal(dividerPercent(-0.2), 0);
  assert.equal(dividerPercent(NaN), 0);
  assert.equal(dividerPercent(Infinity), 0);
});

test('widthShare divides by the window width, and gives 0 with no window width', async () => {
  await globals({ innerWidth: 1000 }, () => assert.equal(widthShare(250), 0.25));
  await globals({ innerWidth: 0 }, () => assert.equal(widthShare(250), 0));
  await globals({ innerWidth: 1000 }, () => {
    delete globalThis.innerWidth;
    assert.equal(widthShare(250), 0);
  });
});

test('dividerAttrs gives the three attributes as template text', () => {
  assert.equal(dividerAttrs(0.25), ' aria-valuemin="0" aria-valuemax="100" aria-valuenow="25"');
});

test('setDividerValue sets the three attributes, and does nothing for no bar', () => {
  const bar = fakeBar();
  setDividerValue(bar, 0.5);
  assert.deepEqual(bar.attrs, { 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '50' });
  assert.doesNotThrow(() => setDividerValue(null, 0.5));
});

test('watchPageDividers sets the values now, on a pane resize and on a window resize', async () => {
  const bars = { asplit: fakeBar(), csplit: fakeBar(), lsplit: fakeBar() }, tsplit = fakeBar();
  const aside = { offsetWidth: 300 }, chat = { offsetWidth: 400 }, logpane = { offsetWidth: 0 },
    ptree = { offsetWidth: 360, parentElement: { querySelector: (sel) => (sel === '.tsplit' ? tsplit : null) } };
  const els = { ...bars, chat, logpane, ptree };
  const byId = (id) => els[id] || null;
  const observed = [];
  let obsCallback, onResize;
  class FakeResizeObserver { constructor(cb) { obsCallback = cb; } observe(el) { observed.push(el); } }
  const document = { querySelector: (sel) => sel === 'aside' ? aside : null, querySelectorAll: (sel) => (sel === '[data-v="ptree"]' ? [ptree] : []) };
  const window = { addEventListener: (type, fn) => { if (type === 'resize') onResize = fn; } };
  await globals({ document, window, ResizeObserver: FakeResizeObserver, innerWidth: 1000 }, () => {
    watchPageDividers(byId);
    assert.deepEqual([bars.asplit, bars.csplit, bars.lsplit].map((b) => b.attrs['aria-valuenow']), ['30', '40', '0']);
    assert.equal(bars.asplit.attrs['aria-valuemin'], '0');
    assert.equal(bars.asplit.attrs['aria-valuemax'], '100');
    assert.deepEqual(observed, [aside, chat, logpane]);
    aside.offsetWidth = 500;
    obsCallback([{ target: aside }]);
    assert.equal(bars.asplit.attrs['aria-valuenow'], '50');
    globalThis.innerWidth = 2000;
    onResize();
    assert.equal(bars.asplit.attrs['aria-valuenow'], '25');
    globalThis.innerWidth = 1440;
    onResize();
    assert.equal(tsplit.attrs['aria-valuenow'], '25');
    globalThis.innerWidth = 720;
    onResize();
    assert.equal(tsplit.attrs['aria-valuenow'], '50', 'the tree width stays, the window width changes');
  });
});

test('watchPageDividers skips a missing divider with no throw', async () => {
  const aside = { offsetWidth: 300 }, asplit = fakeBar();
  const byId = (id) => ({ asplit, chat: { offsetWidth: 400 } })[id] || null;
  class FakeResizeObserver { observe() {} }
  const document = { querySelector: (sel) => sel === 'aside' ? aside : null };
  const window = { addEventListener: () => {} };
  await globals({ document, window, ResizeObserver: FakeResizeObserver, innerWidth: 1000 }, () => {
    assert.doesNotThrow(() => watchPageDividers(byId));
    assert.equal(asplit.attrs['aria-valuenow'], '30');
  });
});
