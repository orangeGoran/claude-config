// Unit tests of apps/dashboard/page/js/text.js, the text helpers of the page (a browser module that page/js/main.js and
// page/js/markdown.js import), with made-up text.
//
//   node --test apps/dashboard/test/text.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as textM from '../page/js/text.js';

test('text.js: esc escapes &, < and >, keeps quotes, and gives "" for no value', () => {
  assert.equal(textM.esc('<a&b>'), '&lt;a&amp;b&gt;');
  assert.equal(textM.esc('"Ana Example"'), '"Ana Example"', 'esc keeps quotes: an attribute value uses escA()');
  assert.equal(textM.esc(''), '');
  assert.equal(textM.esc(null), '');
  assert.equal(textM.esc(undefined), '');
});

test('text.js: esc runs alone, so a harness can copy its source text', () => {
  assert.equal(new Function('return ' + textM.esc)()('<a&b>'), '&lt;a&amp;b&gt;');
});

test('text.js: BT is one backtick', () => {
  assert.equal(textM.BT, '`');
});
