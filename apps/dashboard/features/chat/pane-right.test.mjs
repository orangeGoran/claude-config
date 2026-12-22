// Tests of paneRight() and of the chat observer that sets --chatw for the toasts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paneRight, initChatPanel } from './panel.js';

test('the chat observer sets --chatw on the body, and follows the chat and the middle column', () => {
  const saved = { ResizeObserver: globalThis.ResizeObserver, document: globalThis.document, setInterval: globalThis.setInterval };
  const observed = [], props = {};
  let callback;
  const csplit = { hidden: false, offsetWidth: 6, getBoundingClientRect: () => ({ left: 968 }) };
  const els = { chat: { id: 'chat', offsetWidth: 460 }, csplit };
  const mainCol = { id: 'maincol' };
  globalThis.ResizeObserver = class { constructor(fn) { callback = fn; } observe(el) { observed.push(el.id); } };
  globalThis.document = { body: { style: { setProperty: (k, v) => { props[k] = v; } } }, documentElement: { clientWidth: 1440 }, querySelector: (s) => (s === '.maincol' ? mainCol : null), addEventListener() {} };
  globalThis.setInterval = () => 0;
  try {
    initChatPanel({ byId: (id) => els[id] });
    assert.deepEqual(observed, ['chat', 'maincol'], 'the observer follows the chat and the middle column');
    callback();
    assert.equal(props['--chatw'], '466px', 'the chat and its divider');
    assert.deepEqual(Object.keys(props), ['--chatw'], 'the side pane gets no offset');
  } finally {
    Object.assign(globalThis, saved);
  }
});

test('paneRight gives the room right of the chat divider, or 0 when the chat is hidden', () => {
  const csplit = (o) => ({ hidden: false, offsetWidth: 6, getBoundingClientRect: () => ({ left: 968 }), ...o });
  assert.equal(paneRight(csplit(), 1440), 472, 'the chat 460, the divider 6 and the .wrap padding 6');
  assert.equal(paneRight(csplit({ hidden: true }), 1440), 0, 'a hidden divider: 0');
  assert.equal(paneRight(csplit({ offsetWidth: 0 }), 1440), 0, 'a divider with no width (the chat is hidden): 0');
  assert.equal(paneRight(csplit({ getBoundingClientRect: () => ({ left: 1500 }) }), 1440), 0, 'never negative');
});
