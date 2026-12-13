// The tiny markdown renderer of the page: headings, lists, tables, fences, links, #issues and PR pictures.
// `mdState.issues` is the issues address of one repo, or a function (number, text before it) that gives the address.
// `mdState.prImg` is `{ project, number, repo }` while a PR body is drawn. A caller that changes a field puts the old value back.
// `page/js/main.js` and the tests import it.
import { BT, esc } from './text.js';
import { icon } from './icons.js';

/**
 * The emoji that a Markdown text (a plan, a report, a PR body) uses for a page control, by the name of its line icon
 * in `icons.js`. The page draws the icon in their place, so a text looks like the page; the Markdown file keeps the emoji.
 * Example: `the 🧪 Test line drawer` → the `test` icon, then ` Test line drawer`.
 */
export const EMOJI_ICONS = Object.freeze({
  '🧪': 'test', '💬': 'chat', '📄': 'report', '▶': 'play', '⏸': 'pause', '⋯': 'more', '⚡': 'bolt',
  '⚠': 'warn', 'ℹ': 'info', '🔒': 'lock', '🔔': 'bell', '🔕': 'bellOff', '🗑': 'trash', '🔍': 'scout',
});
const EMOJI_RE = new RegExp('(' + Object.keys(EMOJI_ICONS).join('|') + ')️?', 'gu');

/** The shared state that inline() reads when it is called: `issues` (the #123 links) and `prImg` (the PR pictures). */
export const mdState = { issues: '', prImg: null };

/**
 * Gives the HTML of one line of Markdown: inline code, PR pictures, bold, links and #issues.
 * It reads `mdState.issues` (the #123 links) and `mdState.prImg` (the PR pictures) when it is called.
 */
export function inline(s) {
  // \u0000 marks the parts kept below (and md() marks fences with \u0001): a text never brings its own
  s = esc((s || '').replace(/\u0000/g, ''));
  const codeRe = new RegExp(BT + '([^' + BT + ']+)' + BT, 'g');
  const parts = []; // protect inline code from further replacement
  s = s.replace(codeRe, (m, c) => { parts.push('<code>' + c + '</code>'); return '\u0000' + (parts.length - 1) + '\u0000'; });
  // esc() leaves " as it is: a link target escapes it, so a URL from a PR title or an agent cannot leave href="…"
  const href = (u) => u.replace(/"/g, '&quot;');
  // a PR body picture: inline through /api/pr-image when the allow rule passes, else a link with its alt text.
  // The result is kept like inline code, so the bold, link and #123 steps never change it.
  // an address (and the alt text, an attribute too) ends at a mark, so a kept part or a fence never lands in an attribute
  if (mdState.prImg) s = s.replace(/!\[([^\]\u0001]*)\]\((https?:[^)\s"'\u0000\u0001]+)\)/g, (m, alt, u) => {
    const raw = u.replace(/&amp;/g, '&');
    const src = prImgSrc(raw);
    const altText = alt.replace(/\u0000(\d+)\u0000/g, (x, i) => parts[+i].replace(/^<code>|<\/code>$/g, ''));
    parts.push(src
      ? '<img class="primg" loading="lazy" src="' + src + '" alt="' + altText.replace(/"/g, '&quot;') + '" data-orig="' + href(u) + '">'
      : '<a href="' + href(u) + '" target="_blank">' + (altText || u) + '</a>');
    return '\u0000' + (parts.length - 1) + '\u0000';
  });
  // an emoji of a page control becomes its line icon (inline code keeps the emoji); kept like inline code, so no later step
  // writes into the SVG. 'solo': the text already has its space after the emoji.
  s = s.replace(EMOJI_RE, (m, e) => { parts.push(icon(EMOJI_ICONS[e], 'solo')); return '\u0000' + (parts.length - 1) + '\u0000'; });
  s = s.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
  // a finished link is kept like inline code, so the bare-address and #123 steps never write a second tag into its href or its text
  const links = new Set();
  const keepPart = (h) => { parts.push(h); links.add(parts.length - 1); return '\u0000' + (parts.length - 1) + '\u0000'; };
  // the kept links put back (one level: inline code and pictures inside stay marked, as in the text before links were kept)
  const unkeepLinks = (x) => x.replace(/\u0000(\d+)\u0000/g, (m, i) => (links.has(+i) ? parts[+i] : m));
  // the text before a mark is a kept link: the later steps see it as the '>' of its closing </a>, as before the links were kept
  const afterLink = (before) => { const k = before.match(/\u0000(\d+)$/); return !!k && links.has(+k[1]); };
  s = s.replace(/\[([^\]]+)\]\((https?:[^)\s"'\u0000\u0001]+)\)/g, (m, t, u) => keepPart('<a href="' + href(u) + '" target="_blank">' + t + '</a>'));
  s = s.replace(/(^|[^"'>=\w])(https?:\/\/[^\s<"'\u0000\u0001]+)/g, (m, pre, u, off, all) =>
    pre === '\u0000' && afterLink(all.slice(0, off)) ? m : pre + keepPart('<a href="' + href(u) + '" target="_blank">' + u + '</a>'));
  // mdState.issues is the issues address of one repo, or a function (number, text before it) that gives the address or ''.
  // The function gets the text before it with the kept links put back, so a repo name in a link text or a bare address counts.
  if (mdState.issues) s = s.replace(/(^|[\s(>\u0000])#(\d{1,6})\b/g, (m, pre, n, off, all) => {
    if (pre === '\u0000' && !afterLink(all.slice(0, off))) return m;
    const u = typeof mdState.issues === 'function' ? mdState.issues(+n, unkeepLinks(all.slice(0, off))) : mdState.issues + n;
    return u ? pre + '<a href="' + href(u) + '" target="_blank">#' + n + '</a>' : m;
  });
  // a kept link can hold the mark of a code part in its text: put the parts back until none is left (a part holds only earlier marks)
  const unkeepAll = (x) => x.replace(/\u0000(\d+)\u0000/g, (m, i) => (links.has(+i) ? unkeepAll(parts[+i]) : parts[+i]));
  return unkeepAll(s);
}
/**
 * Gives the same-origin address of a PR body picture (`/api/pr-image?...`, with `&amp;` for the HTML attribute),
 * or '' when no PR is drawn or the address is outside the allow rule. The rule is the twin of prImageTarget()
 * in apps/dashboard/pr-images.mjs: user-attachments of GitHub, or a file of the PR's own repo (mdState.prImg.repo).
 */
export function prImgSrc(url) {
  if (!mdState.prImg || typeof url !== 'string' || url.length > 2048 || url.indexOf('\\') >= 0) return '';
  let u;
  try { u = new URL(url); } catch { return ''; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return '';
  const m = url.match(/^https:\/\/[^/?#]+(\/[^?#]*)?([?#][\s\S]*)?$/i);
  if (!m || !m[1]) return '';
  const rest = m[2] || '', segs = [];
  for (const raw of m[1].slice(1).split('/')) {
    if (!raw) return '';
    let s;
    try { s = decodeURIComponent(raw); } catch { return ''; }
    if (!/^[\w.-]+$/.test(s) || s === '.' || s === '..') return '';
    segs.push(s);
  }
  const own = String(mdState.prImg.repo || '').split('/');
  const ownOk = own.length === 2 && own[0] && own[1] && segs.length > 1 &&
    segs[0].toLowerCase() === own[0].toLowerCase() && segs[1].toLowerCase() === own[1].toLowerCase();
  let ok = false;
  if (u.hostname === 'github.com' && segs[0] === 'user-attachments')
    ok = segs.length === 3 && segs[1] === 'assets' && /^[0-9a-f-]{36}$/.test(segs[2]) && !rest;
  else if (u.hostname === 'github.com')
    ok = ownOk && segs.length >= 5 && (segs[2] === 'raw' || segs[2] === 'blob') && (!rest || rest === '?raw=true');
  else if (u.hostname === 'raw.githubusercontent.com') ok = ownOk && segs.length >= 4 && !rest;
  return ok ? '/api/pr-image?project=' + encodeURIComponent(mdState.prImg.project) + '&amp;number=' + encodeURIComponent(mdState.prImg.number) +
    '&amp;src=' + encodeURIComponent(url) : '';
}
/**
 * Gives the HTML of a Markdown text: headings, lists, tables, quotes, fences (a mermaid fence in a .mmd box) and the lines of inline().
 * breaks: a single newline is a line break, as GitHub shows PR and issue text. In this mode a line
 * `<details><summary>…</summary>` opens a fold and a line `</details>` closes it, as on GitHub.
 * It reads `mdState` through inline().
 */
export function md(src, breaks) {
  src = (src || '').replace(/[\u0000\u0001]/g, '');   // the marks of the fences and kept parts are never text
  const fences = [];
  // the regex is built from a string: '\\s' gives \s
  const fenceRe = new RegExp(BT + BT + BT + '([^\\n]*)\\n([\\s\\S]*?)' + BT + BT + BT, 'g');
  src = src.replace(fenceRe, (m, lang, code) => {
    // a mermaid block keeps its code here; drawMermaid puts the drawing above it
    fences.push(lang.trim().toLowerCase() === 'mermaid'
      ? '<div class="mmd"><pre><code>' + esc(code) + '</code></pre></div>'
      : '<pre><code>' + esc(code) + '</code></pre>');
    return '\u0001' + (fences.length - 1) + '\u0001';
  });
  const out = []; let list = null, para = [], tbl = null, folds = 0;
  const flushPara = () => {
    if (para.length) out.push('<p>' + (breaks ? para.map(inline).join('<br>') : inline(para.join(' '))) + '</p>');
    para = [];
  };
  const flushList = () => { if (list) { out.push('</' + list + '>'); list = null; } };
  const flushTbl = () => {
    if (!tbl) return;
    const rows = tbl.filter((r) => !/^\s*\|?[\s:|-]+\|?\s*$/.test(r));
    out.push('<table>' + rows.map((r, i) => {
      const cells = r.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split('|');
      const tag = i === 0 ? 'th' : 'td';
      return '<tr>' + cells.map((c) => '<' + tag + '>' + inline(c.trim()) + '</' + tag + '>').join('') + '</tr>';
    }).join('') + '</table>');
    tbl = null;
  };
  for (const raw of src.split('\n')) {
    const line = raw.replace(/\s+$/, '');
    let m;
    if (/^\s*\|/.test(line)) { flushPara(); flushList(); (tbl = tbl || []).push(line); continue; }
    flushTbl();
    if ((m = line.match(/^(#{1,4})\s+(.*)$/))) {
      flushPara(); flushList();
      out.push('<h' + m[1].length + '>' + inline(m[2]) + '</h' + m[1].length + '>');
    } else if (/^\s*(---+|\*\*\*+)\s*$/.test(line)) { flushPara(); flushList(); out.push('<hr>');
    } else if ((m = line.match(/^\s*[-*]\s+(.*)$/))) {
      flushPara(); if (list !== 'ul') { flushList(); out.push('<ul>'); list = 'ul'; }
      out.push('<li>' + inline(m[1]) + '</li>');
    } else if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) {
      flushPara(); if (list !== 'ol') { flushList(); out.push('<ol>'); list = 'ol'; }
      out.push('<li>' + inline(m[1]) + '</li>');
    } else if (breaks && (m = line.match(/^\s*<details>\s*<summary>(.*?)<\/summary>$/))) {
      flushPara(); flushList(); out.push('<details class="mdfold"><summary>' + inline(m[1]) + '</summary>'); folds++;
    } else if (breaks && folds && /^\s*<\/details>$/.test(line)) { flushPara(); flushList(); out.push('</details>'); folds--;
    } else if ((m = line.match(/^>\s?(.*)$/))) {
      flushPara(); flushList(); out.push('<blockquote>' + inline(m[1]) + '</blockquote>');
    } else if (!line.trim()) { flushPara(); flushList();
    } else if (/^\u0001\d+\u0001$/.test(line.trim())) { flushPara(); flushList(); out.push(line.trim());
    } else { para.push(line.trim()); }
  }
  flushPara(); flushList(); flushTbl();
  while (folds-- > 0) out.push('</details>');
  return out.join('\n').replace(/\u0001(\d+)\u0001/g, (m, i) => fences[+i]);
}
/**
 * Gives the HTML of an answer that is still arriving: it finishes the marks the answer left open
 * (a fence, inline code, bold), so # or ** never show on the way. It reads `mdState` through md().
 */
export function mdLive(src) {
  const fence = BT + BT + BT;
  if ((src.split(fence).length - 1) % 2) return md(src + '\n' + fence);
  const cut = src.lastIndexOf('\n') + 1;
  let last = src.slice(cut);
  // only a mark so far: its text has not come yet
  if (new RegExp('^\\s*(#{1,4}|-{1,2}|\\*{1,2}|>|\\d+[.)]?|' + BT + '{1,2})\\s*$').test(last)) return md(src.slice(0, cut));
  // a closing fence with no newline after it yet is not an open inline code mark
  if (!last.trim().startsWith(fence) && (last.split(BT).length - 1) % 2) last += BT;
  const stars = () => (last.replace(new RegExp(BT + '[^' + BT + ']*' + BT, 'g'), '').split('**').length - 1) % 2;
  if (stars()) { last = last.replace(/\*+$/, ''); if (stars()) last += '**'; }
  return md(src.slice(0, cut) + last);
}
/**
 * Gives one key for each fold title, in the order of the titles: the title and its count so far.
 * Two folds with the same title ("Why, with an example") get different keys, so a repaint can open each one again.
 * Example: ['Why', 'Why', 'More'] gives ['Why\n1', 'Why\n2', 'More\n1'].
 */
export function foldKeys(titles) {
  const seen = new Map();
  return titles.map((t) => { const n = (seen.get(t) || 0) + 1; seen.set(t, n); return t + '\n' + n; });
}
