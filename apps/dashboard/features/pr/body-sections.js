let ctx;
export function initPrBodySections(operations) { ctx = operations; }

export const savePrSec = () => { try { localStorage.setItem('dash-pr-sections', JSON.stringify(ctx.prSecOpen)); } catch {} };
/** Tells if the section `title` starts open: the viewer's saved choice, else open. Only own keys count (`toString` too). */
export const prSecIsOpen = (title) => Object.hasOwn(ctx.prSecOpen, title) ? !!ctx.prSecOpen[title] : true;
/**
 * Splits a PR body into items in body order, or gives null when no top-level line is
 * `<summary>Checks and details</summary>` (an older body: drawPr() keeps the old layout).
 * Items: `{ kind: 'text', src }`, `{ kind: 'sec', title, src, dec }` (a top-level `## ` section),
 * `{ kind: 'checks', text }` (a top-level `Checks: ` line) and `{ kind: 'fold', title, src }` (a top-level
 * `<details>` block). Fenced code and the inside of a fold are never split. No line moves, so the task boxes
 * keep the order of taskLines() in routes/github.mjs.
 */
export function prSections(body) {
  const lines = String(body || '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/\s+$/, ''));
  const fenceRe = new RegExp('^\\s*' + ctx.BT + ctx.BT + ctx.BT);
  const OPEN = /^<details\b[^>]*>/, CLOSE = /^<\/details>/, SUM = /^<summary>([\s\S]*?)<\/summary>/;
  // inComment: the lines after the line that opens a multi-line HTML comment, up to the line that closes it
  // (the same lines that taskLines() in routes/github.mjs skips): they never split, so render() drops the whole comment
  const CMT_OPEN = '<!-' + '-', CMT_CLOSE = '-' + '->', CMT_ONE = /<!-{2}[\s\S]*?-{2}>/g;
  // opens: a line that opens a multi-line comment; it is text too, so its heading or tag never splits the body.
  // A line that closes a comment and opens the next one keeps the comment going, as in taskLines().
  const inFence = [], inComment = [], opens = []; let fence = false, comment = false;
  const opensAfter = (s) => s.replace(CMT_ONE, '').includes(CMT_OPEN);
  lines.forEach((l, i) => {
    if (comment) {
      inComment[i] = true;
      const end = l.indexOf(CMT_CLOSE);
      if (end >= 0) comment = opensAfter(l.slice(end + 3));
      return;
    }
    if (fenceRe.test(l)) { fence = !fence; inFence[i] = true; return; }
    inFence[i] = fence;
    if (!fence && opensAfter(l)) comment = opens[i] = true;
  });
  // <details> pairs, outside fences and comments; a stray </details> or an opener with no match is text
  const closeOf = {}, stack = [];
  lines.forEach((l, i) => {
    if (inFence[i] || inComment[i] || opens[i]) return;
    const t = l.trim();
    if (OPEN.test(t)) stack.push(i);
    else if (CLOSE.test(t) && stack.length) closeOf[stack.pop()] = i;
  });
  const mark = lines.findIndex((l) => l.includes('<!-' + '- decision-sheet:start'));
  const items = []; let cur = null, decDone = false, found = false;
  const add = (l) => { if (!cur) { cur = { kind: 'text', src: [] }; items.push(cur); } cur.src.push(l); };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i], t = l.trim();
    if (inFence[i] || inComment[i] || opens[i]) { add(l); continue; }
    if (t === '<summary>Checks and details</summary>') found = true;
    // only a <details> at the start of the line is a fold of the body; an indented one (the "Why, with an
    // example" fold of a Needs you question) stays in its section, and md() draws it there
    if (closeOf[i] != null && l === t) {
      const end = closeOf[i], inner = [];
      let title = (t.replace(OPEN, '').trim().match(SUM) || [])[1];
      for (let k = i + 1; k < end; k++) {
        const s = lines[k].trim();
        if (title == null && !inFence[k] && !inComment[k] && SUM.test(s)) { title = s.match(SUM)[1]; continue; }
        inner.push(lines[k]);
      }
      title = title == null ? 'Details' : title.replace(CMT_ONE, '').trim();
      if (title === 'Checks and details') found = true;
      items.push({ kind: 'fold', title, src: inner });
      cur = null; i = end; continue;
    }
    if (/^## /.test(l)) {
      const dec = !decDone && mark >= 0 && i > mark;
      if (dec) decDone = true;
      // a one-line comment in the title or the Checks: line is hidden, as render() hides it in the text
      cur = { kind: 'sec', title: l.slice(3).replace(CMT_ONE, '').trim(), src: [], dec };
      items.push(cur); continue;
    }
    if (l.startsWith('Checks: ')) { items.push({ kind: 'checks', text: l.replace(CMT_ONE, '').trim() }); cur = null; continue; }
    add(l);
  }
  if (!found) return null;
  return items.map((it) => it.src ? { ...it, src: it.src.join('\n') } : it);
}
/** Gives the tone of the `Checks:` line: 'bad' (a failure), 'warn' (a skip), 'ok' (all passed) or 'dim'. */
export function checksTone(text) {
  if (/\bfailed\b/i.test(text)) return 'bad';
  if (/\bskipped\b/i.test(text)) return 'warn';
  if (/^Checks: all passed\b/.test(text)) return 'ok';
  return 'dim';
}
/**
 * Makes the renderer of PR body parts: `render(src)` drops HTML comments, draws Markdown and turns each
 * GitHub task box into a numbered checkbox (disabled when the PR is not open). The numbers run on over
 * all calls, in call order, as the server counts the boxes; `count()` gives how many there are.
 */
export function prTaskRender(open) {
  let n = 0;
  const render = (src) => {
    src = src.replace(/<!-{2}[\s\S]*?-{2}>/g, '');   // drop HTML comments, e.g. the decision-sheet markers
    return src.trim() ? ctx.md(src, true).replace(/<li>\[([ xX])\] /g, (m, x) => '<li class="task"><input type="checkbox" aria-label="I agree" data-task="' + (n++) + '"' +
      (x === ' ' ? '' : ' checked') + (open ? '' : ' disabled') + '>') : '';
  };
  return { render, count: () => n };
}
/**
 * Gives the HTML of the prSections() items in body order. `render(src)` is called once per text, sec and
 * fold item, in item order (the box numbers depend on it). `isOpen(title, def)` tells if a part starts open:
 * `def` is true for a section, false for a fold.
 */
export function prBodyHtml(items, render, isOpen) {
  const attr = (t) => ctx.esc(t).replace(/"/g, '&quot;');
  return items.map((it) => {
    if (it.kind === 'sec' || it.kind === 'fold') {
      const sec = it.kind === 'sec', html = render(it.src);
      return '<details class="' + (sec ? 'prsec' + (it.dec ? ' prdec' : '') : 'prfold') + '" data-sec="' + attr(it.title) + '"' +
        (isOpen(it.title, sec) ? ' open' : '') + '><summary>' + ctx.inline(it.title) + '</summary>' + (sec ? prLabelNotes(html) : html) + '</details>';
    }
    if (it.kind === 'checks') return '<div class="prchecks ' + checksTone(it.text) + '">' + ctx.inline(it.text) + '</div>';
    return it.src.trim() ? render(it.src) : '';
  }).join('');
}
/**
 * Makes the rendered HTML of a PR section easy to scan. A paragraph that starts with a bold label
 * (`**Developer note:** ...`) gets the label on its own line above the text. A run of
 * `**Customer note (<locale>):**` paragraphs shows the first one and folds the others under one line
 * that names their locales. Other HTML stays as it is.
 */
export function prLabelNotes(html) {
  const NOTE = /^<p><b>([^<]{1,60}?):<\/b>\s*([\s\S]*)<\/p>$/, LANG = /^Customer note \(([\w-]+)\)$/;
  const note = (k, v) => '<div class="prnote"><div class="prnote-k">' + k + '</div><p>' + v.replace(/^(<br>)+/, '') + '</p></div>';
  const out = []; let langs = [];
  const flush = () => {
    if (!langs.length) return;
    const [first, ...rest] = langs; langs = [];
    out.push(note(first.k, first.v));
    if (rest.length) out.push('<details class="prlangs"><summary>Customer note in ' + rest.map((r) => r.lang).join(', ') +
      '</summary>' + rest.map((r) => note(r.k, r.v)).join('') + '</details>');
  };
  for (const l of html.split('\n')) {
    const m = l.match(NOTE), g = m && m[1].match(LANG);
    if (g) { langs.push({ k: m[1], v: m[2], lang: g[1] }); continue; }
    flush();
    out.push(m ? note(m[1], m[2]) : l);
  }
  flush();
  return out.join('\n');
}
// --- end pr body sections ---
