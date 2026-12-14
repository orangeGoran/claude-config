// The search marks: hitRegex() of page/js/ship/plan-rows.js finds the searched words in a shown text, as the search does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../page/js/ship/plan-rows.js', import.meta.url), 'utf8').replaceAll('export ', '');
const cut = (from, to) => src.slice(src.indexOf(from), src.indexOf(to));
const hitRegex = new Function(cut('const squash =', 'const matchesFields =') + cut('const prLinkOf =', '/** Gives the key of the plan') +
  cut('const hitRegex =', '/** Puts each hit') + 'return hitRegex;')();
const hits = (q, text) => [...text.matchAll(hitRegex(q))].map((m) => m[0]);

test('the search marks find each typed word, also across dashes and in any case', () => {
  assert.deepEqual(hits('1114', '20261211-214314-api-keys-screen-1114.md'), ['1114']);
  assert.deepEqual(hits('casenotfound', '20261111-195633-security-case-not-found.md'), ['case-not-found']);
  assert.deepEqual(hits('API keys', 'Api-Keys screen'), ['Api', 'Keys']);
  assert.deepEqual(hits('#248', '#248 draft'), ['248']);
});

test('the search marks find nothing for an empty search or a pasted PR link', () => {
  assert.equal(hitRegex('   '), null);
  assert.equal(hitRegex('https://github.com/example/demo/pull/12'), null);
});
