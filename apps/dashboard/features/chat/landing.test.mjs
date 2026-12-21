import { test } from 'node:test';
import assert from 'node:assert/strict';
import { liveBlocks } from './landing.js';

const block = (id, text = 'answer ' + id) => ({ id, text });

test('a block stays in the live area when an event drops it before the list holds it', () => {
  // the delta brought the answer; then the state at the turn end has an empty landing list, but the history has not loaded
  const kept = liveBlocks([], [block(101)], 100);
  assert.deepEqual(liveBlocks(kept, [], 100), [block(101)]);
});

test('a block leaves the live area when the list holds it', () => {
  assert.deepEqual(liveBlocks([block(101)], [], 101), []);
});

test('blocks of several events show once each, in id order', () => {
  assert.deepEqual(liveBlocks([block(102), block(101)], [block(101), block(103)], 100).map((l) => l.id), [101, 102, 103]);
});

test('no kept blocks and no landing list give an empty live area', () => {
  assert.deepEqual(liveBlocks(undefined, undefined, 0), []);
});
