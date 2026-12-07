import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanOrder, rankOf, byOrder, firstBlocker, pruneOrder, ORDER_MAX } from '../start-order.mjs';
import { moveNext } from '../page/js/start-order.js';

test('cleanOrder keeps valid keys, each one time, at most ORDER_MAX', () => {
  assert.deepEqual(cleanOrder(['a/x', 'a/x', 'bad', 'b/y/z', 3, '../x', 'b/y']), ['a/x', 'b/y']);
  assert.deepEqual(cleanOrder(null), []);
  assert.deepEqual(cleanOrder('a/x'), []);
  assert.equal(cleanOrder(Array.from({ length: ORDER_MAX + 5 }, (_, i) => 'p/s' + i)).length, ORDER_MAX);
});

test('rankOf gives the place, or Infinity', () => {
  assert.equal(rankOf(['a/x', 'b/y'], 'b/y'), 1);
  assert.equal(rankOf(['a/x'], 'c/z'), Infinity);
  assert.equal(rankOf(null, 'c/z'), Infinity);
});

test('byOrder puts the ordered items first and keeps the input order of the rest', () => {
  const list = [{ k: 'p/a' }, { k: 'p/b' }, { k: 'p/c' }, { k: 'p/d' }];
  assert.deepEqual(byOrder(list, (x) => x.k, ['p/c', 'p/a']).map((x) => x.k), ['p/c', 'p/a', 'p/b', 'p/d']);
  assert.deepEqual(byOrder(list, (x) => x.k, []).map((x) => x.k), ['p/a', 'p/b', 'p/c', 'p/d']);
});

test('firstBlocker gives the first ready key before the plan, and skips keys that cannot start', () => {
  const order = ['p/a', 'p/b', 'p/c'];
  assert.equal(firstBlocker(order, new Set(['p/a', 'p/c']), 'p/c'), 'p/a');
  // p/a is held (not ready): it does not hold p/b
  assert.equal(firstBlocker(order, new Set(['p/b']), 'p/b'), null);
  assert.equal(firstBlocker(order, new Set(['p/a', 'p/b']), 'p/a'), null);
  // a plan that is not in the order waits for every ready ordered plan
  assert.equal(firstBlocker(order, new Set(['p/b']), 'q/new'), 'p/b');
  assert.equal(firstBlocker(order, new Set(), 'q/new'), null);
  assert.equal(firstBlocker([], new Set(['p/a']), 'q/new'), null);
});

test('pruneOrder keeps only the waiting keys, in order', () => {
  assert.deepEqual(pruneOrder(['p/a', 'p/b', 'p/c'], new Set(['p/c', 'p/a'])), ['p/a', 'p/c']);
});

test('moveNext moves a key past its screen neighbour', () => {
  const keys = ['p/a', 'p/b', 'p/c', 'p/d'];
  assert.deepEqual(moveNext(keys, 'p/c', 'p/b', 'up'), ['p/a', 'p/c', 'p/b', 'p/d']);
  assert.deepEqual(moveNext(keys, 'p/a', 'p/b', 'down'), ['p/b', 'p/a', 'p/c', 'p/d']);
  // under a project pick only the shown keys change places, among their own places: hidden keys keep theirs
  assert.deepEqual(moveNext(keys, 'p/d', 'p/b', 'up', ['p/b', 'p/d']), ['p/a', 'p/d', 'p/c', 'p/b']);
  assert.deepEqual(moveNext(keys, 'p/b', 'p/d', 'down', ['p/b', 'p/d']), ['p/a', 'p/d', 'p/c', 'p/b']);
  assert.deepEqual(moveNext(keys, 'p/d', 'p/a', 'up', ['p/a', 'p/c', 'p/d']), ['p/d', 'p/b', 'p/a', 'p/c']);
  // a hidden key cannot be moved or be the target
  assert.deepEqual(moveNext(keys, 'p/c', 'p/b', 'up', ['p/b', 'p/d']), keys);
  assert.deepEqual(moveNext(keys, 'p/x', 'p/a', 'up'), keys);
  assert.deepEqual(moveNext(keys, 'p/a', 'p/a', 'up'), keys);
  assert.notEqual(moveNext(keys, 'p/a', 'p/a', 'up'), keys);
});
