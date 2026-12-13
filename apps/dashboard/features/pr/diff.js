import { dividerAttrs } from '../../page/js/shell/divider-value.js';

let ctx;
export function initDiff(operations) { ctx = operations; }

// unified diff (gh pr diff) -> [{ path, st: M|A|D|R, hunks: [{ head, lines: [[kind, old, new, text]] }] }]
export function parseDiff(txt) {
  const files = []; let f = null, h = null, o = 0, nn = 0, body = [];
  const done = () => { if (f) { f.hash = hashStr(body.join('\n')); body = []; } };
  for (const line of txt.split('\n')) {
    if (line.startsWith('diff --git ')) {
      done();
      f = { path: line.slice(line.lastIndexOf(' b/') + 3), st: 'M', hunks: [], add: 0, del: 0, n: 0 };
      files.push(f); h = null; continue;
    }
    if (!f) continue;
    if (!h) {
      if (line.startsWith('new file mode')) f.st = 'A';
      else if (line.startsWith('deleted file mode')) f.st = 'D';
      else if (line.startsWith('rename to ')) { f.st = 'R'; f.path = line.slice(10); }
      else if (line.startsWith('Binary files')) f.binary = true;
      else if (line === 'GitHub sends no patch for this file') f.noPatch = true;
    }
    const m = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (m) { h = { head: line, lines: [], o: +m[1], n: +m[2] }; f.hunks.push(h); o = +m[1]; nn = +m[2]; body.push(line); continue; }
    if (!h) continue;
    const k = line[0];
    if (k === '+') { h.lines.push(['+', null, nn++, line.slice(1)]); f.add++; }
    else if (k === '-') { h.lines.push(['-', o++, null, line.slice(1)]); f.del++; }
    else if (k === ' ') h.lines.push([' ', o++, nn++, line.slice(1)]);
    else continue;   // "\ No newline at end of file"
    f.n++; body.push(line);
  }
  done();
  return files;
}
function hashStr(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
const KIND = { '+': 'a', '-': 'd', ' ': '' };
// the whole file: the head version's unchanged lines around the hunks, as one hunk with no header
export function fullHunks(f, text) {
  const lines = text.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  const out = [];
  let nn = 1, delta = 0;   // delta = old line number minus new, for unchanged lines
  const same = (upTo) => { for (; nn < upTo; nn++) out.push([' ', nn + delta, nn, lines[nn - 1]]); };
  for (const hk of f.hunks) {
    // a side with 0 lines ("-10,0" or "+12,0") names the line before the change, not the first one
    const oldN = hk.lines.filter((l) => l[1] != null).length, newN = hk.lines.filter((l) => l[2] != null).length;
    same(newN ? hk.n : hk.n + 1);
    out.push(...hk.lines);
    nn = newN ? hk.n + newN : hk.n + 1;
    delta = (oldN ? hk.o + oldN : hk.o + 1) - nn;
  }
  same(lines.length + 1);
  return [{ head: null, lines: out }];
}
/** The window width at or below which Files changed shows its narrow layout (the same as the 600 px blocks of the page CSS). */
export const NARROW_DIFF = '(max-width:600px)';
/**
 * Tells if the window is narrow (600 px or less). Without matchMedia (node, an old browser) the window is wide.
 * @param {{ matchMedia?: (q: string) => { matches: boolean } }} win the window, for example a fake in a test
 * @returns {boolean} true when the window is 600 px wide or less
 */
export function narrowDiff(win = globalThis) {
  return typeof win.matchMedia === 'function' && !!win.matchMedia(NARROW_DIFF).matches;
}
/**
 * Calls cb each time the window crosses 600 px. Without matchMedia it does nothing.
 * @param {() => void} cb the function to call, for example a redraw of Files changed
 * @param {{ matchMedia?: (q: string) => MediaQueryList }} win the window, for example a fake in a test
 * @returns {() => void} a function that removes the listener
 */
export function watchNarrow(cb, win = globalThis) {
  if (typeof win.matchMedia !== 'function') return () => {};
  const mq = win.matchMedia(NARROW_DIFF), fn = () => cb();
  mq.addEventListener('change', fn);
  return () => mq.removeEventListener('change', fn);
}
export function diffHtml(f) {
  // at 600 px or less two columns cannot be read: one column, and the saved pick stays
  const { esc } = ctx; const diffSplit = ctx.diffSplit && !narrowDiff();
  const cell = (cls, num, t) => '<td class="ln ' + cls + '">' + (num == null ? '' : num) + '</td><td class="' + cls + '">' +
    esc(t == null ? '' : t) + '</td>';
  // fixed layout takes its widths from the first row, a colspan hunk header — so set them here
  let h = (diffSplit ? '<div class="dwrap">' : '') +
    '<table class="dtab' + (diffSplit ? ' split' : '') + '"><colgroup>' +
    (diffSplit ? '<col class="lnc"><col class="dlc"><col class="lnc"><col>' : '<col class="lnc"><col class="lnc"><col>') + '</colgroup>';
  for (const hk of f.hunks) {
    if (hk.head) h += '<tr class="hk"><td colspan="' + (diffSplit ? 4 : 3) + '">' + esc(hk.head) + '</td></tr>';
    if (!diffSplit) {
      for (const [k, o, nw, t] of hk.lines)
        h += '<tr><td class="ln ' + KIND[k] + '">' + (o == null ? '' : o) + '</td>' + cell(KIND[k], nw, t) + '</tr>';
      continue;
    }
    // side by side: a run of removed lines sits next to the run of added lines after it
    let dels = [], adds = [];
    const flush = () => {
      for (let j = 0; j < Math.max(dels.length, adds.length); j++) {
        const a = dels[j], b = adds[j];
        h += '<tr>' + (a ? cell('d', a[1], a[3]) : cell('e')) + (b ? cell('a', b[2], b[3]) : cell('e')) + '</tr>';
      }
      dels = []; adds = [];
    };
    for (const l of hk.lines) {
      if (l[0] === '-') { if (adds.length) flush(); dels.push(l); }
      else if (l[0] === '+') adds.push(l);
      else { flush(); h += '<tr>' + cell('', l[1], l[3]) + cell('', l[2], l[3]) + '</tr>'; }
    }
    flush();
  }
  return h + '</table>' + (diffSplit ? '<div class="dsplit" role="separator" aria-orientation="vertical" tabindex="0"' + dividerAttrs(ctx.diffRatio ?? 0.5) + ' ' +
    'aria-label="Divider between the two sides" title="Drag to resize the two sides. Double-click: equal halves."></div></div>' : '');
}
/** Loads the diff of the PR of plan p (again when `force`) and draws Files changed into the view `vw`, then its local layer. */
export async function drawFiles(p, force, vw = ctx.view) {
  const { prDiff, drawFilesView, loadLocal } = ctx;
  const sig = vw.prDraw;
  let df = prDiff[p.key];
  if (force || !df || df.from !== JSON.stringify(p.pr)) {
    const r = await (await fetch('/api/pr-diff?project=' + encodeURIComponent(p.project) + '&number=' + encodeURIComponent(p.pr.number))).json();
    df = prDiff[p.key] = r.ok ? { files: parseDiff(r.diff), from: JSON.stringify(p.pr) }
      : { error: r.output || r.error, from: JSON.stringify(p.pr) };
  }
  if (vw.prDraw !== sig) return;
  drawFilesView(p, vw);
  // the local layer comes after: a slow git (a fetch) must not keep the PR's files off the screen
  if (await loadLocal(p) && vw.prDraw === sig && vw.$('prview')) drawFilesView(p, vw);
}
