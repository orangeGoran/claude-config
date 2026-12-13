// Tests of the chat timeline: the fold of a long tool output and of a long owner message, the tool step markup and its CSS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const SRC = readFileSync(new URL('./stream.js', import.meta.url), 'utf8');
const CSS = readFileSync(new URL('./panel.css', import.meta.url), 'utf8');
const PANEL = readFileSync(new URL('./panel.js', import.meta.url), 'utf8');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const cut = (start, end) => { const a = SRC.indexOf(start); return SRC.slice(a, SRC.indexOf(end, a)); };
const { toolOutHtml, YOU_FOLD } = new Function('esc', cut('const YOU_FOLD', 'function chatItemHtml(') + '; return { toolOutHtml, YOU_FOLD };')(esc);

test('a short tool output shows in full', () => {
  const out = Array.from({ length: 12 }, (_, n) => 'line ' + (n + 1)).join('\n');
  assert.equal(toolOutHtml(out, 3, false), '<pre class="out">' + out + '</pre>');
});

test('a long tool output shows its first 4 and last 4 lines, with the count of the rest between them', () => {
  const out = Array.from({ length: 40 }, (_, n) => 'line ' + (n + 1)).join('\n');
  const h = toolOutHtml(out, 7, false);
  assert.match(h, /^<pre class="out">line 1\nline 2\nline 3\nline 4<\/pre>/);
  assert.match(h, /<button class="tmore" data-tmore="7">32 more lines<\/button>/);
  assert.match(h, /<pre class="out">line 37\nline 38\nline 39\nline 40<\/pre>$/);
  assert.doesNotMatch(h, /line 5\n/);
  assert.equal(toolOutHtml(out, 7, true), '<pre class="out">' + out + '</pre>', 'opened once, it stays in full');
  assert.match(toolOutHtml('<b>\n'.repeat(20), 1, false), /&lt;b&gt;/, 'the output is escaped');
});

test('a long owner message folds; a short one does not', () => {
  assert.equal(YOU_FOLD('Please fix the tests, Ana Example'), false);
  assert.equal(YOU_FOLD('x'.repeat(361)), true);
  assert.equal(YOU_FOLD('a\nb\nc\nd\ne\nf'), true);
  assert.equal(YOU_FOLD(undefined), false);
});

test('a tool step shows its plain description and a state dot, and starts closed', () => {
  assert.match(SRC, /'<span class="tdesc">' \+ esc\(it\.desc \|\| it\.sum\) \+ '<\/span>'/);
  assert.match(SRC, /const state = it\.k === 'tool' \? \(!it\.done \? 'run' : it\.err \? 'err' : 'ok'\) : ''/);
  // closed unless the owner opened it: only c.open gives the open attribute
  assert.match(SRC, /const open = c\.open\.has\(it\.i\) \? ' open' : '';/);
  // the dot colours win over the base dot rule (same #clog scope)
  for (const k of ['ok', 'err', 'run']) assert.match(CSS, new RegExp('#clog \\.tdot\\.' + k + ' \\{'));
  assert.match(CSS, /\.tdot \{ display:none; \}/, 'the run log pane shows no dots');
});

test('the send button sits in the bottom row of the one message box', () => {
  assert.match(PANEL, /<span class="crowgap"><\/span>' \+\s*'<button id="cgo" class="csend"/);
  assert.match(CSS, /\.cinw > \.crow \{[^}]*flex-wrap:nowrap/);
  assert.match(PANEL, /'Queue another message\. The agent reads it after this step\.' : CHAT_HINT/);
});
