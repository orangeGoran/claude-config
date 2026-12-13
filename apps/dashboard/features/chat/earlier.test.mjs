// Tests of the earlier sessions of a conductor chat (earlier.js): the steps between sessions, the bar and the wiring.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { earlierStep, earlierBarHtml } from './earlier.js';

const LIST = [{ id: 'cccc3333-x', at: 3000 }, { id: 'bbbb2222-x', at: 2000 }, { id: 'aaaa1111-x', at: 1000 }];
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const time = (at) => 'T' + at;

test('Older steps back from the live session to the oldest, and Newer steps forward to the live session', () => {
  assert.equal(earlierStep(LIST, null, 'older'), 'cccc3333-x');
  assert.equal(earlierStep(LIST, 'cccc3333-x', 'older'), 'bbbb2222-x');
  assert.equal(earlierStep(LIST, 'aaaa1111-x', 'older'), 'aaaa1111-x');
  assert.equal(earlierStep(LIST, 'aaaa1111-x', 'newer'), 'bbbb2222-x');
  assert.equal(earlierStep(LIST, 'cccc3333-x', 'newer'), null);
  assert.equal(earlierStep(LIST, null, 'newer'), null);
  assert.equal(earlierStep([], null, 'older'), null);
});

test('the bar names the shown session, its time and place, and has no Older at the oldest', () => {
  assert.equal(earlierBarHtml(LIST, null, time, esc), '');
  assert.equal(earlierBarHtml(LIST, 'gone', time, esc), '');
  const h = earlierBarHtml(LIST, 'bbbb2222-x', time, esc);
  assert.match(h, /Earlier session bbbb2222 · last message T2000 · 2 of 3 · read-only/);
  assert.match(h, /data-earlier="older" title/);
  assert.match(h, /Back to live/);
  assert.match(earlierBarHtml(LIST, 'aaaa1111-x', time, esc), /data-earlier="older" disabled/);
});

test('only a conductor chat gets the button and the bar, and a shown session hides the box to type in', () => {
  const panel = readFileSync(new URL('./panel.js', import.meta.url), 'utf8');
  const stream = readFileSync(new URL('./stream.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('./panel.css', import.meta.url), 'utf8');
  assert.match(panel, /\(p\.group \? '<button data-c="cearlier"/);
  assert.match(panel, /\(p\.group \? '<div class="cview" data-c="cview"/);
  assert.match(stream, /if \(how === 'new' && c\.view\) return;/);
  assert.match(stream, /'&view=' \+ encodeURIComponent\(c\.view\)/);
  assert.match(css, /\.cviewing \[data-c="clive"\], \.cviewing \.cbox/);
});
