// Tests of the word rule of the chat text search (features/chat/chat-words.js): words, record hits, snippets and marks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chatWords, chatRecordHit, chatSnippet, markChatSnippet } from './chat-words.js';

test('chatWords: words, phrase and patterns; short or empty searches give no words', () => {
  const w = chatWords('did not start');
  assert.deepEqual(w.words, ['did', 'not', 'start']);
  assert.equal(w.phrase, 'did not start');
  assert.equal(w.res.length, 3);
  const w2 = chatWords('  did  not -- start ');
  assert.deepEqual([w2.words, w2.phrase], [['did', 'not', 'start'], 'did not start'], 'a word with no letter or digit is dropped');
  for (const q of ['ab', '  a ', '--- !!', '', null]) assert.deepEqual(chatWords(q).words, [], 'no words for ' + JSON.stringify(q));
  const f = chatWords('fix(chat)');
  assert.deepEqual(f.words, ['fix(chat)']);
  assert.equal(chatWords('ab').phraseRe, null);
});

test('chatRecordHit: all words in one record, the phrase ranks higher, word starts only', () => {
  const w = chatWords('did not start');
  assert.equal(chatRecordHit('start: did it run? not yet', w), 1, 'every word, not the phrase');
  assert.equal(chatRecordHit('The plan did not start because …', w), 2);
  assert.equal(chatRecordHit('It did  not\nstart.', w), 2, 'white space runs count as one space');
  assert.equal(chatRecordHit('It did start', w), 0, 'a missing word');
  assert.equal(chatRecordHit('It cannot start, did it?', w), 0, 'not does not hit cannot');
  assert.equal(chatRecordHit('DID NOT START', w), 2, 'case does not count');
  assert.equal(chatRecordHit('Über alles', chatWords('über')), 2);
  assert.equal(chatRecordHit('run fix(chat) now', chatWords('fix(chat)')), 2);
  assert.equal(chatRecordHit('run fixachat) now', chatWords('fix(chat)')), 0, 'the word is literal, not a pattern');
  assert.equal(chatRecordHit('anything', chatWords('ab')), 0);
});

test('chatSnippet: the line of the longest word, cut at a space with marks, hard cut with no space, short line whole', () => {
  const text = 'first line with did\nThe second plan did not start because its Waits-for line names the old slug.\nlast';
  assert.equal(chatSnippet(text, ['did', 'not', 'start']), 'The second plan did not start because its Waits-for line names the old slug.');
  const long = 'word '.repeat(60) + 'target ' + 'more '.repeat(60);
  const s = chatSnippet(long.trim(), ['target']);
  assert.ok(s.startsWith('…') && s.endsWith('…'), s);
  const body = s.slice(1, -1);
  assert.ok(body.length <= 160, String(body.length));
  assert.ok(body.includes('target'));
  assert.ok(!body.startsWith(' ') && !body.endsWith(' '));
  assert.match(body, /^(word |target)/, 'cut at a space, not inside a word');
  assert.ok(body.indexOf('target') <= 12, 'the hit is near the start, so a row that cuts the line still shows it: ' + body);
  const late = chatSnippet('Open the drawer, ' + 'pick the run, check each step '.repeat(8) + 'zebracrossing ends it here.', ['zebracrossing']);
  assert.ok(late.startsWith('…') && late.indexOf('zebracrossing') <= 14, late);
  // the hit sits early in the URL, so the window fits in the line and has no space at either end: both cuts are hard
  const url = 'https://example.test/' + 'a'.repeat(40) + '/hit' + 'b'.repeat(235);
  assert.equal(url.length, 300);
  const u = chatSnippet('see ' + url, ['hit']);
  assert.ok(u.startsWith('…a') && u.endsWith('b…'), u);
  assert.equal(u.replace(/…/g, '').length, 160, 'a hard cut at 160 characters');
  assert.ok(u.includes('hit'));
  assert.equal(chatSnippet('short line', ['short']), 'short line');
});

test('markChatSnippet: marks in the raw text, each part escaped, overlaps merged', () => {
  assert.equal(markChatSnippet('<b>did</b> not start', 'did start'),
    '&lt;b&gt;<mark class="qhit">did</mark>&lt;/b&gt; not <mark class="qhit">start</mark>');
  assert.equal(markChatSnippet('a & b amp', 'amp'), 'a &amp; b <mark class="qhit">amp</mark>');
  assert.equal(markChatSnippet('x.*y and xzzy', 'x.*y'), '<mark class="qhit">x.*y</mark> and xzzy');
  assert.equal(markChatSnippet('not now', 'no not'), '<mark class="qhit">not</mark> <mark class="qhit">no</mark>w');
  assert.equal(markChatSnippet('cannot', 'not'), 'cannot');
  assert.equal(markChatSnippet('a <b> c', 'ab'), 'a &lt;b&gt; c', 'no words: only escaped');
});

test('markChatSnippet: a word longer than the snippet gets a mark on its visible part', () => {
  const word = 'x'.repeat(170);
  for (const text of ['see ' + word + ' end', 'some words before it, see ' + word + ' end']) {
    assert.match(markChatSnippet(chatSnippet(text, [word]), word), /<mark class="qhit">x{148}<\/mark>/);
  }
  const shown = 'y'.repeat(155);
  assert.equal(markChatSnippet(shown, shown), '<mark class="qhit">' + shown + '</mark>', 'a word that shows whole is marked whole');
});
