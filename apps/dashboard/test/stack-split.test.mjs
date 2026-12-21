// The plan view above its chat (page/js/shell/stack-split.js): the share of a drag, and the saved share on the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
const props = new Map(), cls = new Set();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
globalThis.document = { body: { style: { setProperty: (k, v) => props.set(k, v), removeProperty: (k) => props.delete(k) },
  classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c) } } };
const { stackShare, setStackTop, loadStackTop, stackHost, STACK_MIN, STACK_MAX } = await import('../page/js/shell/stack-split.js');

test('stackShare: the pointer place as a share of the row, inside the limits', () => {
  assert.equal(stackShare(300, 100, 800), 25, '200 px of 800 px');
  assert.equal(stackShare(90, 100, 800), STACK_MIN, 'above the row');
  assert.equal(stackShare(1000, 100, 800), STACK_MAX, 'below the row: the chat keeps some height');
  assert.equal(stackShare(100 + 800 / 3, 100, 800), 33.3, 'rounded to 0.1');
});

test('setStackTop saves the share and loadStackTop puts it back; 0 goes back to the default layout', () => {
  setStackTop(40, true);
  assert.deepEqual([props.get('--stack-top'), cls.has('stacktop'), store.get('dash-stack-top')], ['40%', true, '40']);
  setStackTop(0);
  assert.equal(cls.has('stacktop'), false);
  loadStackTop();
  assert.equal(props.get('--stack-top'), '40%', 'the saved share comes back');
  store.set('dash-stack-top', '99');
  loadStackTop();
  assert.equal(props.get('--stack-top'), STACK_MAX + '%', 'a bad saved share stays inside the limits');
  setStackTop(0, true);
  assert.deepEqual([props.has('--stack-top'), cls.has('stacktop'), store.has('dash-stack-top')], [false, false, false]);
});

test('the dock stack has its own share, key, property and class', () => {
  setStackTop(30, true);
  setStackTop(60, true, 'dock');
  assert.deepEqual([props.get('--stack-top'), props.get('--dock-top'), cls.has('docktop'), store.get('dash-dock-top'), store.get('dash-stack-top')], ['30%', '60%', true, '60', '30']);
  setStackTop(0, false, 'dock');
  loadStackTop('dock');
  assert.equal(props.get('--dock-top'), '60%', 'the saved dock share comes back');
  setStackTop(0, true, 'dock'); setStackTop(0, true);
  assert.deepEqual([cls.has('docktop'), store.has('dash-dock-top'), cls.has('stacktop')], [false, false, false]);
});

test('each split pane has its own plan share: a drag in the right pane does not move the left pane', () => {
  const pane = (n) => {
    const p = new Map(), c = new Set();
    return { p, c, dataset: { pane: String(n) }, style: { setProperty: (k, v) => p.set(k, v), removeProperty: (k) => p.delete(k) },
      classList: { add: (x) => c.add(x), remove: (x) => c.delete(x) } };
  };
  const left = pane(0), right = pane(1);
  const bar = { closest: (sel) => (sel === '.pane' ? right : null) };
  assert.equal(stackHost(bar), right, 'the bar of the right pane sizes the right pane');
  assert.equal(stackHost(bar, 'dock'), document.body, 'the dock keeps the body');
  setStackTop(25, true, 'plan', right);
  assert.deepEqual([right.p.get('--stack-top'), right.c.has('stacktop'), store.get('dash-stack-top-1')], ['25%', true, '25']);
  assert.deepEqual([left.p.has('--stack-top'), left.c.has('stacktop'), store.has('dash-stack-top'), props.has('--stack-top')], [false, false, false, false]);
  setStackTop(70, true, 'plan', left);
  const right2 = pane(1), left2 = pane(0);
  loadStackTop('plan', right2); loadStackTop('plan', left2);
  assert.deepEqual([left2.p.get('--stack-top'), right2.p.get('--stack-top')], ['70%', '25%'], 'each pane gets its own saved share back');
  setStackTop(0, true, 'plan', left); setStackTop(0, true, 'plan', right);
  assert.deepEqual([store.has('dash-stack-top'), store.has('dash-stack-top-1')], [false, false]);
});
