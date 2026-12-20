// Tests of the chat timeline: the previews of tool steps (output, new file, change), the fold of a long owner message, and the CSS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const SRC = readFileSync(new URL('./stream.js', import.meta.url), 'utf8');
const CSS = readFileSync(new URL('./panel.css', import.meta.url), 'utf8');
const PANEL = readFileSync(new URL('./panel.js', import.meta.url), 'utf8');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const cut = (start, end) => { const a = SRC.indexOf(start); return SRC.slice(a, SRC.indexOf(end, a)); };
const { toolOutHtml, YOU_FOLD, numberedHtml, diffHtml, fileLabel, PREVIEW_TOOLS } = new Function('esc', cut('const YOU_FOLD', 'function chatItemHtml(') +
  '; return { toolOutHtml, YOU_FOLD, numberedHtml, diffHtml, fileLabel, PREVIEW_TOOLS };')(esc);

test('a short tool output shows in full', () => {
  const out = Array.from({ length: 10 }, (_, n) => 'line ' + (n + 1)).join('\n');
  assert.equal(toolOutHtml(out, 3, false), '<pre class="out">' + out + '</pre>');
});

test('a long tool output shows its first 3 and last 4 lines, with the count of the rest between them', () => {
  const out = Array.from({ length: 40 }, (_, n) => 'line ' + (n + 1)).join('\n');
  const h = toolOutHtml(out, 7, false);
  assert.match(h, /^<pre class="out">line 1\nline 2\nline 3<\/pre>/);
  assert.match(h, /<button class="tmore" data-tmore="7">33 more lines<\/button>/);
  assert.match(h, /<pre class="out">line 37\nline 38\nline 39\nline 40<\/pre>$/);
  assert.doesNotMatch(h, /line 4\n/);
  assert.equal(toolOutHtml(out, 7, true), '<pre class="out">' + out + '</pre>', 'opened once, it stays in full');
  assert.match(toolOutHtml('<b>\n'.repeat(20), 1, false), /&lt;b&gt;/, 'the output is escaped');
});

test('a long owner message folds to two lines; a short one does not', () => {
  assert.equal(YOU_FOLD('Please fix the tests, Ana Example'), false);
  assert.equal(YOU_FOLD('x'.repeat(161)), true);
  assert.equal(YOU_FOLD('a\nb\nc'), true);
  assert.equal(YOU_FOLD(undefined), false);
});

test('a new file shows its first 6 lines with numbers and the count of the rest', () => {
  const text = Array.from({ length: 30 }, (_, n) => 'row ' + (n + 1)).join('\n');
  const h = numberedHtml(text, 212, 4, false);
  assert.match(h, /^<pre class="tin tnum tcut"><span class="tl1"><span class="tln">1<\/span>row 1<\/span><span class="tl1">/);
  assert.match(h, /<span class="tln">6<\/span>row 6<\/span><\/pre>/);
  assert.doesNotMatch(h, /row 7/);
  assert.match(h, /data-tmore="4">206 more lines</, 'the count comes from the full file, not from the cut text');
  const all = numberedHtml(text, 212, 4, true);
  assert.match(all, /^<pre class="tin tnum">.*<span class="tln">30<\/span>row 30<\/span><\/pre>$/, 'the whole file wraps (no tcut)');
  assert.doesNotMatch(all, /tmore/);
  assert.doesNotMatch(numberedHtml('a\nb', 2, 1, false), /tmore/, 'a short file has no button');
});

test('an Edit shows the old lines and the new lines side by side, 8 lines each', () => {
  const h = diffHtml('- old one\n- <old two>\n+ new one', 2, false);
  assert.match(h, /<pre class="tside del"><span class="tl1"><span class="tsg">−<\/span>old one<\/span><span class="tl1"><span class="tsg">−<\/span>&lt;old two&gt;<\/span><\/pre>/);
  assert.match(h, /<pre class="tside add"><span class="tl1"><span class="tsg">\+<\/span>new one<\/span><\/pre>/);
  assert.doesNotMatch(h, /tmore/);
  const long = Array.from({ length: 11 }, (_, n) => '+ n' + n).join('\n');
  assert.match(diffHtml(long, 2, false), /<pre class="tside add tcut">[\s\S]*data-tmore="2">3 more lines</, 'a cut preview ends long lines in …');
  assert.match(diffHtml(long, 2, true), /<pre class="tside add">[\s\S]*n10<\/span><\/pre>/);
});

test('a file path shows the file name first and its folder dimmed', () => {
  assert.equal(fileLabel('.plans/a.md'), '<span class="tfile">a.md</span> <span class="tdir">.plans</span>');
  assert.equal(fileLabel('README.md'), '<span class="tfile">README.md</span>');
});

test('only the newest Bash, Write or Edit step opens with a preview; the other steps start closed', () => {
  for (const n of ['Bash', 'Write', 'Edit']) assert.equal(PREVIEW_TOOLS.test(n), true, n);
  for (const n of ['Read', 'Grep', 'Agent', 'Skill']) assert.equal(PREVIEW_TOOLS.test(n), false, n);
  assert.match(SRC, /const auto = preview && it\.i === c\.tail && !\(c\.shut && c\.shut\.has\(it\.i\)\);/);
  assert.match(SRC, /const shown = it\.k === 'tool' && \(c\.open\.has\(it\.i\) \|\| auto\) \? ' open' : '';/);
  assert.match(SRC, /if \(how !== 'old'\) c\.tail = r\.total - 1;/, 'the newest item is set before the items draw');
  // only a click of the owner counts: the click toggles after the listener, so the new state is the other one
  assert.match(PANEL, /if \(!d\.open\) \{ c\.open\.add\(i\); c\.shut\.delete\(i\); \} else \{ c\.open\.delete\(i\); c\.shut\.add\(i\); \}/, 'an open or a close of the owner is kept');
  assert.doesNotMatch(PANEL, /addEventListener\('toggle'/, 'a page open does not count as an open of the owner');
  // a file outside the project (an absolute or a ~ path) is not in Files changed: no view-in-diff button
  assert.match(SRC, /it\.sum && !\/\^\[\/~\]\/\.test\(it\.sum\) && \(c\.p\.pr/);
  assert.match(SRC, /const state = it\.k === 'tool' \? \(!it\.done \? 'run' : it\.err \? 'err' : 'ok'\) : ''/);
  // the dot colours win over the base dot rule (same chat-log scope)
  for (const k of ['ok', 'err', 'run']) assert.match(CSS, new RegExp('\\[data-c="clog"\\] \\.tdot\\.' + k + ' \\{'));
  assert.match(CSS, /\.tdot \{ display:none; \}/, 'the run log pane shows no dots');
});

test('the send button sits in the bottom row of the one message box', () => {
  assert.match(PANEL, /<span class="crowgap"><\/span>' \+\s*'<button data-c="cgo" class="csend"/);
  assert.match(CSS, /\.cinw > \.crow \{[^}]*flex-wrap:nowrap/);
  assert.match(PANEL, /'Queue another message\. The agent reads it after this step\.' : CHAT_HINT/);
});

test('the answer before the next message (or at the end) has no dot and no line, and keeps the place where it streamed', () => {
  assert.match(CSS, /\[data-c="citems"\] > \.amsg\.agent\.tl:has\(\+ \.cyou\), \[data-c="citems"\] > \.amsg\.agent\.tl:last-child \{ background:none; \}/);
  assert.match(CSS, /\[data-c="citems"\] > \.amsg\.agent\.tl:has\(\+ \.cyou\) > \.tdot, \[data-c="citems"\] > \.amsg\.agent\.tl:last-child > \.tdot \{ display:none; \}/);
});

test('the working line has no timeline line to it; the step before it ends its line at its dot', () => {
  assert.match(CSS, /\[data-c="clog"\] \.tl\.cwork \{ background:none; \}/);
  assert.match(CSS, /\[data-c="clog"\] \.tl:has\(\+ \.cwork\), \[data-c="citems"\]:has\(\+ \[data-c="clive"\] > \.cwork:first-child\) > \.tl:last-child \{ background-size:1px 14px; \}/);
  // the working line is the last row of the live end, so a new step lands before it
  assert.match(SRC, /sentHtml\(c\.sent\.slice\(cut\)\) \+\s*\(st\.busy && !\(st\.waits \|\| \[\]\)\.length \? '<div class="aend cwork tl">'/);
});

test('a failed command shows its exit code; a code block of an answer has a copy icon', () => {
  assert.match(SRC, /it\.err \? '<span class="texit">' \+ esc\(\(\/\^Exit code \\d\+\/\.exec\(it\.out \|\| ''\) \|\| \['Failed'\]\)\[0\]\)/);
  const exit = (out) => (/^Exit code \d+/.exec(out || '') || ['Failed'])[0];
  assert.equal(exit('Exit code 2\nno such file'), 'Exit code 2');
  assert.equal(exit('permission denied'), 'Failed');
  assert.match(SRC, /'<button class="ccopy ccode" data-copycode="1" title="Copy this block" aria-label="Copy this block">' \+ icon\('copy', 'solo'\)/);
  assert.match(PANEL, /b\.innerHTML = icon\(ok \? 'check' : 'x', 'solo'\);/);
  assert.match(CSS, /\.cpre > \.ccode \{ opacity:\.75;/, 'shown without hover');
});

test('a finished step shows its time only when it took 1 s or more', () => {
  assert.match(SRC, /it\.end && it\.at && new Date\(it\.end\) - new Date\(it\.at\) >= 1000 \? '<span class="ttook">'/);
});

test('a hover over a step line or its open box shows when it started, and while it runs says so', () => {
  const atTitle = new Function('escA', 'clock', 'took', cut('const atTitle', '// a click on the chip') + '; return atTitle;')(
    (s) => s, (at) => at.slice(11, 19), (ms) => Math.floor(ms / 1000) + 's');
  const at = '2026-12-13T17:48:56Z';
  assert.equal(atTitle({ k: 'tool', at, done: false }), ' title="Started 17:48:56, still running"');
  assert.equal(atTitle({ k: 'tool', at, end: '2026-12-13T17:49:08Z', done: true }), ' title="Started 17:48:56, finished 17:49:08 (12s)"');
  assert.equal(atTitle({ k: 'note', at }), ' title="17:48:56"');
  assert.equal(atTitle({ k: 'tool' }), '');
  assert.match(SRC, /'<div class="tbox"' \+ atTitle\(it\) \+ '>'/, 'the open box carries the same hover text');
});

test('an event message never folds, also when it is long', () => {
  assert.match(SRC, /const fold = it\.k === 'you' && YOU_FOLD\(it\.text\) && !isEventMsg\(c\.p, it\.text\) \?/);
});

test('a long message of the owner shows whole until the owner folds it, and a repaint keeps the fold', () => {
  assert.match(SRC, /\(c\.shut && c\.shut\.has\('y' \+ it\.i\) \? ' cfold' : ' cfold open'\)/);
  assert.match(PANEL, /on \? c\.shut\.delete\('y' \+ f\.dataset\.fold\) : c\.shut\.add\('y' \+ f\.dataset\.fold\);/);
});

test('a folded message with a pasted image still shows its first lines: the fold clamps the text, not the card', () => {
  assert.match(SRC, /'<div class="cytext">' \+/, 'the text of an owner message has its own box');
  assert.match(CSS, /\.amsg\.you\.cfold:not\(\.open\) \.cytext \{[^}]*-webkit-line-clamp:2;[^}]*overflow:hidden;/);
  assert.doesNotMatch(CSS, /\.amsg\.you\.cfold:not\(\.open\) \{[^}]*max-height/, 'a height cap on the card lets a 160 px image hide the text');
});

test('a new item closes the step that opened as the newest one, unless the owner opened it', () => {
  const closeOldSteps = new Function(cut('function closeOldSteps(', 'function chatItemHtml(') + '; return closeOldSteps;')();
  const step = (i) => ({ dataset: { i: String(i) }, open: true, auto: true, removeAttribute() { this.auto = false; } });
  const old = step(4), mine = step(5), newest = step(7);
  const box = { querySelectorAll: (sel) => (assert.equal(sel, 'details.ctool[data-auto][open]'), [old, mine, newest]) };
  closeOldSteps(box, { tail: 7, open: new Set([5]) });
  assert.deepEqual([old.open, old.auto], [false, false], 'the older auto step closes');
  assert.equal(mine.open, true, 'a step the owner opened stays open');
  assert.equal(newest.open, true, 'the newest step stays open');
});

test('while the owner reads higher up, the old previews stay open, so the text does not jump; they close at the end', () => {
  const closeOldSteps = new Function(cut('function closeOldSteps(', 'function chatItemHtml(') + '; return closeOldSteps;')();
  const step = (i) => ({ dataset: { i: String(i) }, open: true, auto: true, removeAttribute() { this.auto = false; } });
  const old = step(4), newest = step(7);
  const box = { querySelectorAll: () => [old, newest] };
  closeOldSteps(box, { tail: 7, open: new Set(), follow: false });
  assert.deepEqual([old.open, old.auto], [true, true], 'no close while the owner is scrolled up');
  closeOldSteps(box, { tail: 7, open: new Set(), follow: true });
  assert.deepEqual([old.open, old.auto], [false, false], 'back at the end, the old preview closes');
  assert.equal(newest.open, true);
});
