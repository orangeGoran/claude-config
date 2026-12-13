import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SPINNER_VERBS, VERB_MS, spinnerVerb } from './spinner-verbs.js';

test('the verb list holds unique, non-empty verbs', () => {
  assert.ok(SPINNER_VERBS.length > 200);
  assert.equal(new Set(SPINNER_VERBS).size, SPINNER_VERBS.length);
  assert.ok(SPINNER_VERBS.every((v) => typeof v === 'string' && v.trim() === v && v.length > 0));
});

test('spinnerVerb keeps one verb for VERB_MS, then picks another one', () => {
  const t = 1000 * VERB_MS;
  const first = spinnerVerb(t, () => 0.5);
  assert.equal(first, SPINNER_VERBS[Math.floor(0.5 * SPINNER_VERBS.length)]);
  assert.equal(spinnerVerb(t + VERB_MS - 1, () => 0.1), first, 'same slot keeps the verb');
  // the next slot with the same random number never shows the same verb twice in a row
  const next = spinnerVerb(t + VERB_MS, () => 0.5);
  assert.notEqual(next, first);
  assert.ok(SPINNER_VERBS.includes(next));
  assert.ok(SPINNER_VERBS.includes(spinnerVerb(t + 2 * VERB_MS, () => 0.9999999)));
});

test('the chat working line shows a spinner verb', () => {
  const src = readFileSync(new URL('./stream.js', import.meta.url), 'utf8');
  assert.match(src, /'<span class="cverb">' \+ spinnerVerb\(\) \+ '…<\/span>/);
  assert.match(src, /querySelectorAll\('\.cwork \.cverb'\)/);
  assert.match(readFileSync(new URL('../index.mjs', import.meta.url), 'utf8'), /'spinner-verbs\.js'/);
});
