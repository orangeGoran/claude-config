// Tests of the [you] step checkboxes of an agent answer (owner-steps.js) and their wiring in the chat.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ownerStepNumbers, ownerStepsHtml, ownerStepsKey, loadOwnerSteps, saveOwnerStep } from './owner-steps.js';
import { md } from '../../page/js/markdown.js';

const SRC = 'Still open for you:\n\n1. [you] Paste the link\n2. [you] Raise the limit to 5\n3. [conductor] Run sprint-merge (after 2).\n4. [you] Merge #404 (after 3).\n\nReply go all.';

test('only the numbered [you] steps count, with their own numbers', () => {
  assert.deepEqual(ownerStepNumbers(SRC), [1, 2, 4]);
  assert.deepEqual(ownerStepNumbers('- [you] a bullet\n1. no tag\n'), []);
});

test('each [you] step gets a box with its number; a saved one is ticked; [conductor] steps stay plain', () => {
  const h = ownerStepsHtml(md(SRC), SRC, [2]);
  assert.equal((h.match(/class="ostepbox"/g) || []).length, 3);
  assert.match(h, /data-ostep="1"(?! checked)[^>]*> <span class="ostept">Paste the link/);
  assert.match(h, /<li class="ostep done"><input type="checkbox" class="ostepbox" data-ostep="2" checked/);
  // Only the box ticks the step: no label wraps the text, so a click on the text (to copy it) does not tick it.
  assert.doesNotMatch(h, /<label/);
  assert.match(h, /data-ostep="4"[^>]*> <span class="ostept">Merge/);
  assert.match(h, /<li>\[conductor\] Run sprint-merge/);
  assert.doesNotMatch(h, /\[you\]/);
});

test('a read-only session gets disabled boxes, and a text with no [you] step stays as md() gave it', () => {
  assert.match(ownerStepsHtml(md(SRC), SRC, [], true), /data-ostep="1" disabled/);
  const plain = md('1. one\n2. two');
  assert.equal(ownerStepsHtml(plain, '1. one\n2. two', []), plain);
});

test('a tick is saved per answer and gives "N done"; taking it back gives "N not done"', () => {
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  try {
    const key = ownerStepsKey('acme/conductor', 'sess-1', 7);
    assert.equal(saveOwnerStep(key, 2, true), '2 done');
    assert.equal(saveOwnerStep(key, 1, true), '1 done');
    assert.deepEqual(loadOwnerSteps(key), [1, 2]);
    assert.equal(saveOwnerStep(key, 2, false), '2 not done');
    assert.deepEqual(loadOwnerSteps(key), [1]);
    assert.deepEqual(loadOwnerSteps(ownerStepsKey('acme/conductor', 'sess-1', 8)), []);
  } finally { delete globalThis.localStorage; }
});

test('the agent row draws the boxes and the chat log sends the tick', () => {
  const stream = readFileSync(new URL('./stream.js', import.meta.url), 'utf8');
  const panel = readFileSync(new URL('./panel.js', import.meta.url), 'utf8');
  assert.match(stream, /ownerStepsHtml\(c\.p && c\.p\.all \? linkCardsHtml\(it\.text, md, !!c\.view\) : md\(it\.text\), it\.text, loadOwnerSteps\(ownerStepsKey\(c\.key, c\.view \|\| c\.session, it\.i\)\), !!c\.view\)/);
  assert.match(panel, /closest\('input\.ostepbox'\)[\s\S]{0,400}chatSendMsg\(c, saveOwnerStep\(ownerStepsKey\(c\.key, c\.session, row\.dataset\.i\), \+box\.dataset\.ostep, box\.checked\), undefined, undefined, \{ stay: true \}\)/);
  const index = readFileSync(new URL('../index.mjs', import.meta.url), 'utf8');
  assert.match(index, /'owner-steps\.js'/);
});
