import { esc } from '../../page/js/text.js';

// --- The word rule of the chat text search: one pure module for the server (chat-search.mjs) and the page (chats-side.js),
// so the server match and the page marks agree. No DOM, no Node module. Guide: docs/plans-dashboard.md, "Chats side view".

/** The shortest trimmed search text that searches the chat text. */
const MIN_CHARS = 3;
/** The longest snippet, without the … marks. */
const SNIP_MAX = 160;
/** The most characters of a long line that a snippet keeps before its hit. */
const SNIP_LEAD = 12;
/** A word start: no letter or digit just before it. */
const START = '(?<![\\p{L}\\p{N}])';
/** Gives the text with each special character of a regular expression escaped, so it matches literally. */
const lit = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Gives true when the text holds a letter or a digit. */
const hasWordChar = (s) => /[\p{L}\p{N}]/u.test(s);

/**
 * Gives the words of the search text q and their patterns, built once per search: `{ words, phrase, res, phraseRe }`.
 * The words are q split on white space; a word with no letter or digit is dropped. A trimmed q with fewer than 3
 * characters, or with no word left, gives `words: []` (no hits). Each pattern matches its word literally, case-insensitive,
 * at a word start. `phrase` is the kept words joined by one space. Example: `did  not -- start` gives the words
 * `did`, `not`, `start` and the phrase `did not start`; `fix(chat)` gives one word that matches the text `fix(chat)`.
 */
export function chatWords(q) {
  const t = String(q || '').trim();
  const words = t.length < MIN_CHARS ? [] : t.split(/\s+/).filter(hasWordChar);
  if (!words.length) return { words: [], phrase: '', res: [], phraseRe: null };
  const phrase = words.join(' ');
  return { words, phrase, res: words.map((w) => new RegExp(START + lit(w), 'iu')), phraseRe: new RegExp(START + lit(phrase), 'iu') };
}

/**
 * Gives how one message text hits the search w (from chatWords()): 2 when it holds the phrase (each run of white space
 * counts as one space), 1 when it holds every word at a word start, 0 when not (also for a search with no word).
 * Example: with `chatWords('did not start')`, `It did not\nstart.` gives 2, `start: did it? not yet` gives 1, `cannot start` gives 0.
 */
export function chatRecordHit(text, w) {
  const t = String(text || '');
  if (!w || !w.words.length || !w.res.every((re) => re.test(t))) return 0;
  return w.phraseRe.test(t.replace(/\s+/g, ' ')) ? 2 : 1;
}

/**
 * Gives one line of the message text for a hit row: the line that holds the first hit of the longest word (the first
 * one of equal length), cut to 160 characters around that hit at a space, with … at each cut end. The window starts at
 * most 12 characters before the hit, so the hit shows near the start of a row that cuts the line (near the line end the
 * snippet is shorter). When the 160-character window has no space at a cut end (a long URL), it cuts there hard. words:
 * the words of chatWords(). Gives the first non-empty line when no word hits. Example: a 400-character line with `start`
 * in the middle gives `…old slug start because …`.
 */
export function chatSnippet(text, words) {
  const t = String(text || '');
  const longest = (words || []).reduce((a, w) => (w.length > a.length ? w : a), '');
  const m = longest ? new RegExp(START + lit(longest), 'iu').exec(t) : null;
  if (!m) return (t.split('\n').map((l) => l.trim()).find(Boolean) || '').slice(0, SNIP_MAX);
  const lineStart = t.lastIndexOf('\n', m.index - 1) + 1;
  const nl = t.indexOf('\n', m.index);
  const line = t.slice(lineStart, nl < 0 ? t.length : nl);
  const at = m.index - lineStart, hitEnd = at + m[0].length;
  if (line.length <= SNIP_MAX) return line.trim();
  // a window of 160 characters that starts a short way before the hit, kept inside the line: the row cuts the line
  // at its end with an ellipsis, so a hit in the middle of the window would not show in a narrow list
  let from = Math.max(0, at - SNIP_LEAD);
  // near the line end the window is shorter, not moved back: the hit stays near its start
  let to = Math.min(line.length, from + SNIP_MAX);
  // cut at a space inside the window; with no space there, the hard cut stays
  if (from > 0) { const sp = line.indexOf(' ', from); if (sp >= 0 && sp < at) from = sp + 1; }
  if (to < line.length) { const sp = line.lastIndexOf(' ', to); if (sp >= hitEnd && sp > from) to = sp; }
  return (from > 0 ? '…' : '') + line.slice(from, to).trim() + (to < line.length ? '…' : '');
}

/**
 * Gives the HTML of a snippet with the words of the search q marked: the word hits are found in the raw text with the
 * rule of chatRecordHit(), hits that overlap or touch are merged, then each part is escaped by itself and only the hits
 * are wrapped in `<mark class="qhit">`. So a mark never lands inside an escape such as `&amp;`. Example: `not now` with
 * q `no not` gives `<mark class="qhit">not</mark> <mark class="qhit">no</mark>w`.
 */
export function markChatSnippet(snippet, q) {
  const s = String(snippet || '');
  const w = chatWords(q);
  const spans = [];
  for (const word of w.words) {
    // a snippet can cut a very long word: then its visible first part is marked
    const re = new RegExp(START + '(?:' + lit(word) + (word.length > SNIP_MAX - SNIP_LEAD ? '|' + lit(word.slice(0, SNIP_MAX - SNIP_LEAD)) : '') + ')', 'giu');
    for (let m = re.exec(s); m; m = re.exec(s)) {
      spans.push([m.index, m.index + m[0].length]);
      if (!m[0].length) re.lastIndex++;
    }
  }
  spans.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const merged = [];
  for (const sp of spans) {
    const last = merged[merged.length - 1];
    if (last && sp[0] <= last[1]) last[1] = Math.max(last[1], sp[1]);
    else merged.push([sp[0], sp[1]]);
  }
  let out = '', at = 0;
  for (const [a, b] of merged) {
    out += esc(s.slice(at, a)) + '<mark class="qhit">' + esc(s.slice(a, b)) + '</mark>';
    at = b;
  }
  return out + esc(s.slice(at));
}
