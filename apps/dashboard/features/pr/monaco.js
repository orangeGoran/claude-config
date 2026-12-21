import { dividerAttrs, widthShare } from '../../page/js/shell/divider-value.js';
import { icon } from '../../page/js/icons.js';
import { importTarget } from './import-jump.js';

let ctx;
export function initMonaco(operations) { ctx = operations; }

// --- VS Code's diff view: Monaco, the editor inside VS Code, loaded from a CDN the first time
// Files changed opens. It gets the whole file at both sides, rebuilt from the head version and
// the diff (fullHunks), so no second gh call. Offline it fails once and the table above stays.
const MONACO = 'https://cdn.jsdelivr.net/npm/monaco-editor@0.52.2/min';
let monaco = null, monacoLoad = null, monacoFailed = false;   // the editor of a view is vw.mono.ed (shell/view.js)
/**
 * Saves the folded file groups of Files changed in the key `dash-closed-groups`, which main.js reads at start.
 * A blocked store (reading localStorage throws) or a full store does not stop the fold.
 * @param {Iterable<string>} groups the folded groups, for example new Set(['local'])
 * @param {() => Storage} getStore gives the store, for example () => localStorage
 */
export function saveClosedGroups(groups, getStore) {
  try { getStore().setItem('dash-closed-groups', JSON.stringify([...groups])); } catch {}
}
const corsHeads = new WeakSet();
/**
 * Makes each script that is added to the head from the CDN base load with crossorigin="anonymous".
 * Chromium mutes the errors of a cross-origin script that loads without it. Monaco's loader adds its scripts
 * with head.appendChild, so this wraps that one call of this one head. Every other node goes through unchanged.
 * A missing head, or a head that is already wrapped, is left as it is.
 * @param {{ appendChild: Function } | null | undefined} head the head element, for example document.head
 * @param {string} base the CDN base with no slash at the end, for example MONACO
 */
export function corsMonacoScripts(head, base) {
  if (!head || corsHeads.has(head)) return;
  corsHeads.add(head);
  const real = head.appendChild;
  head.appendChild = function (node) {
    if (node && typeof node === 'object' && node.tagName === 'SCRIPT' && typeof node.src === 'string' && node.src.startsWith(base + '/'))
      node.crossOrigin = 'anonymous';
    return real.call(this, node);
  };
}
/**
 * Tells if an error is Monaco's own "Canceled" error: an Error with the name and the message "Canceled",
 * whose first stack frame is a Monaco CDN script. A Monaco frame lower in the stack does not count.
 * A frame is a Chromium line (`    at fn (url)`) or a WebKit line of Shipyard (`fn@url`, also `global code@url`). Never throws.
 * @param {unknown} reason the reason of a rejection or the error of an error event
 * @returns {boolean} true only for Monaco's "Canceled" error
 */
export function isMonacoCancel(reason) {
  try {
    if (!(reason instanceof Error) || reason.name !== 'Canceled' || reason.message !== 'Canceled' || typeof reason.stack !== 'string') return false;
    const first = reason.stack.split('\n').find((l) => /^\s*at /.test(l) || /^[^@]*@\S/.test(l));
    return !!first && first.includes(MONACO + '/');
  } catch { return false; }
}
const cancelWins = new WeakSet();
/**
 * Hides Monaco's "Canceled" errors on a window: Monaco cancels its own diff work when a view is built again,
 * and that is not a page error. The listeners call preventDefault() only when isMonacoCancel() is true;
 * every other error still shows. Adds the two listeners once per window.
 * @param {{ addEventListener: Function } | null | undefined} win the window, for example window
 */
export function watchMonacoCancel(win) {
  if (!win || cancelWins.has(win)) return;
  cancelWins.add(win);
  win.addEventListener('unhandledrejection', (e) => { if (isMonacoCancel(e.reason)) e.preventDefault(); });
  win.addEventListener('error', (e) => { if (isMonacoCancel(e.error)) e.preventDefault(); });
}
function loadMonaco() {
  if (monacoLoad) return monacoLoad;
  // Chromium mutes the errors of a CDN script with no crossorigin: the guard could not see Monaco's "Canceled"
  watchMonacoCancel(window);
  corsMonacoScripts(document.head, MONACO);
  // the workers come from the CDN too; a data: URL lets them start from this page's origin
  window.MonacoEnvironment = { getWorkerUrl: () => 'data:text/javascript;charset=utf-8,' + encodeURIComponent(
    'self.MonacoEnvironment={baseUrl:"' + MONACO + '/"};importScripts("' + MONACO + '/vs/base/worker/workerMain.js");') };
  monacoLoad = new Promise((resolve, reject) => {
    setTimeout(() => reject(new Error('timeout')), 20000);
    const sc = document.createElement('script');
    sc.crossOrigin = 'anonymous';
    sc.src = MONACO + '/vs/loader.js';
    sc.onerror = reject;
    sc.onload = () => {
      window.require.config({ paths: { vs: MONACO + '/vs' } });
      window.require(['vs/editor/editor.main'], () => resolve(window.monaco), reject);
    };
    document.head.appendChild(sc);
  }).then((m) => {
    monaco = m;
    // a lone file has no project around it: type errors would be false alarms
    for (const d of [m.languages.typescript.typescriptDefaults, m.languages.typescript.javascriptDefaults])
      d.setDiagnosticsOptions({ noSemanticValidation: true, noSyntaxValidation: true, noSuggestionDiagnostics: true });
    monoTheme();
    return m;
  }, (e) => { monacoFailed = true; throw e; });
  return monacoLoad;
}
// VS Code's Dark+ / Light+ colours on the dashboard's own background
export function monoTheme() {
  const css = getComputedStyle(document.documentElement), light = document.documentElement.dataset.theme === 'light';
  const bg = css.getPropertyValue('--codebg').trim();
  monaco.editor.defineTheme('dash', { base: light ? 'vs' : 'vs-dark', inherit: true, rules: [],
    colors: bg ? { 'editor.background': bg, 'editorGutter.background': bg } : {} });
  monaco.editor.setTheme('dash');
}
const monoLang = (file) => {
  const name = file.slice(file.lastIndexOf('/') + 1).toLowerCase();
  const ext = name.includes('.') ? name.slice(name.lastIndexOf('.')) : '';
  const l = monaco.languages.getLanguages().find((x) =>
    (x.filenames || []).some((f) => f.toLowerCase() === name) || (ext && (x.extensions || []).includes(ext)));
  return l ? l.id : 'plaintext';
};
// keepLine: the line to show at the top after a width redraw (one and two columns wrap differently, so no pixel top)
// openFile(path, paths): opens a file of the diff list; Cmd+click on an import calls it
function mountMonaco(cur, keepTop, keepLine, vw, openFile) {
  const narrow = !!ctx.narrowDiff();   // 600 px or less: one column, no minimap; the saved pick stays
  const rows = (cur.full || cur.hunks).flatMap((h) => h.lines);
  const text = (skip) => rows.filter((l) => l[0] !== skip).map((l) => l[3]).join('\n');
  const lang = monoLang(cur.path);
  const models = [monaco.editor.createModel(text('+'), lang), monaco.editor.createModel(text('-'), lang)];
  const fs = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--fs')) || 1;
  const ed = monaco.editor.createDiffEditor(vw.$('mono'), {
    readOnly: true, originalEditable: false, automaticLayout: true, renderSideBySide: ctx.diffSplit && !narrow, splitViewDefaultRatio: ctx.diffRatio,
    useInlineViewWhenSpaceIsLimited: false, hideUnchangedRegions: { enabled: !ctx.diffFull && cur.hunks.length > 0 },
    wordWrap: 'on', diffWordWrap: 'on', scrollBeyondLastLine: false, fontSize: Math.round(12 * fs),
    minimap: { enabled: !narrow }, renderOverviewRuler: !narrow, ignoreTrimWhitespace: false,
  });
  // one column shows the old side as a gutter of old line numbers at the left: on a narrow window it takes the
  // room of the text (the new line numbers and the red and green lines stay)
  if (narrow) ed.getOriginalEditor().updateOptions({ lineNumbers: 'off', glyphMargin: false });
  ed.setModel({ original: models[0], modified: models[1] });
  vw.mono.ed = { dispose: () => ed.dispose(), models, getModifiedEditor: () => ed.getModifiedEditor() };
  // a repaint builds a new editor: the line dragged between the two sides is kept in diffRatio,
  // which the next editor opens with. Monaco's double-click goes back to the ratio it opened with,
  // so double-click is told to mean equal halves, as on the table's divider.
  const onSash = (e) => e.target.closest && e.target.closest('.monaco-sash.vertical');
  vw.$('mono').addEventListener('pointerdown', (e) => {
    if (!onSash(e)) return;
    ctx.monoDragging = true;
    window.addEventListener('pointerup', () => requestAnimationFrame(() => {
      ctx.monoDragging = false;
      const box = ed.getModifiedEditor().getContainerDomNode().getBoundingClientRect();
      const left = box.left - vw.$('mono')?.getBoundingClientRect().left;
      if (box.width && left > 0) ctx.setDiffRatio(left / (left + box.width), true);
    }), { capture: true, once: true });
  }, true);
  vw.$('mono').addEventListener('dblclick', (e) => {
    if (!onSash(e)) return;
    ctx.setDiffRatio(0.5, true);
    ed.updateOptions({ splitViewDefaultRatio: 0.5 });
  }, true);
  // lines selected on either side go with the next chat message, as in the VS Code extension
  for (const [e, side] of [[ed.getModifiedEditor(), 'new'], [ed.getOriginalEditor(), 'old']])
    e.onDidChangeCursorSelection((ev) => ctx.chatPickFromEditor(e, side, cur.path, ev.selection));
  // Cmd+click (Ctrl+click off a Mac) on an import or an imported name opens that file, as in VS Code.
  // Only files of the diff list open; other clicks keep Monaco's own jump inside the file.
  const mac = /Mac|iPhone|iPad/.test(navigator.platform || '');
  for (const e of [ed.getModifiedEditor(), ed.getOriginalEditor()]) {
    e.onMouseDown((ev) => {
      if (!(mac ? ev.event.metaKey : ev.event.ctrlKey) || !ev.target.position) return;
      const model = e.getModel(), to = importTarget(model.getValue(), model.getOffsetAt(ev.target.position), cur.path, openFile.paths);
      if (!to || to === cur.path) return;
      ev.event.preventDefault(); ev.event.stopPropagation();
      setTimeout(() => openFile(to), 0);   // after Monaco's own mouse work: the open disposes this editor
    });
  }
  // first diff: a new file opens at its first change, a repaint where it was
  const once = ed.onDidUpdateDiff(() => {
    once.dispose();
    const m = ed.getModifiedEditor();
    // the exact top: revealLineNearTop leaves a few lines above, so each width change moved the place up
    if (typeof keepLine === 'number') return m.setScrollTop(m.getTopForLineNumber(keepLine));
    if (keepTop != null) return m.setScrollTop(keepTop);
    const c = (ed.getLineChanges() || [])[0];
    if (c) m.revealLineNearTop(Math.max(1, c.modifiedStartLineNumber || c.modifiedEndLineNumber || 1));
  });
}
// Overview ruler at the right of a diff, like VS Code's scrollbar: a mark for every run of
// removed (left half) and added (right half) lines at its place in the file, and a box for
// the part on screen. Click or drag on it to scroll there.
const diffShown = {};   // plan key -> the file and layout last opened, so a repaint keeps the scroll
// plan key -> { view, top, line, row }: the place kept while the whole file is read again; the line (Monaco) and the
// top row (table) win over the pixel top, because a width change during the Loading paint wraps the lines again
const diffHeld = {};
const rulerObs = new ResizeObserver((es) => es.forEach((e) => e.target._ruler && e.target._ruler()));
function bindRuler(body, ruler) {
  const tab = body.querySelector('.dtab');
  const view = document.createElement('div');
  view.className = 'dview';
  const paint = () => {
    if (!ruler.isConnected) return;
    const H = ruler.clientHeight, total = body.scrollHeight;
    const t0 = body.getBoundingClientRect().top - body.scrollTop;   // where the content's top is now
    const marks = [];
    let last = {};
    for (const td of tab.querySelectorAll('td.ln.a, td.ln.d')) {
      const side = td.classList.contains('a') ? 'a' : 'd';
      const r = td.getBoundingClientRect();
      const top = (r.top - t0) / total * H, h = Math.max(2, r.height / total * H);
      const m = last[side];
      if (m && top <= m.top + m.h + 1) m.h = Math.max(m.h, top + h - m.top);
      else marks.push(last[side] = { side, top, h });
    }
    ruler.innerHTML = marks.map((m) => '<i class="' + m.side + '" style="top:' + m.top.toFixed(1) + 'px;height:' +
      m.h.toFixed(1) + 'px"></i>').join('');
    ruler.appendChild(view);
    place();
  };
  const place = () => {
    const H = ruler.clientHeight, total = body.scrollHeight;
    view.style.top = (body.scrollTop / total * H) + 'px';
    view.style.height = Math.max(8, body.clientHeight / total * H) + 'px';
  };
  const go = (e) => {
    const r = ruler.getBoundingClientRect();
    body.scrollTop = (e.clientY - r.top) / r.height * body.scrollHeight - body.clientHeight / 2;
  };
  body.addEventListener('scroll', place, { passive: true });
  ruler.addEventListener('pointerdown', (e) => {
    e.preventDefault(); go(e);
    ruler.setPointerCapture(e.pointerId);
    const mv = (ev) => go(ev);
    ruler.addEventListener('pointermove', mv);
    ruler.addEventListener('pointerup', () => ruler.removeEventListener('pointermove', mv), { once: true });
  });
  tab._ruler = paint; body._ruler = paint;
  rulerObs.observe(tab); rulerObs.observe(body);
  paint();
}
// --- the 600 px switch: Monaco reads its columns and its minimap only when it opens, so a window that crosses
// 600 px draws Files changed again. One listener per ctx and view; the reading place is kept as a line (Monaco) or as the
// line numbers of the top table row, because one and two columns wrap differently.
// the width state of a view's Files changed is in vw.files (shell/view.js): filesP (the plan drawn), narrowCtx, narrowOff,
// composingQ, widthPending, widthHold, tablePlace ({ body, o, n }: the top row of the table, read on scroll, before a
// width change) and heldPlace (the place read when a width redraw started to wait for compositionend)
// the old and the new line number of a table row (both layouts put them in the first two td.ln cells)
const rowNums = (tr) => {
  const ln = tr.querySelectorAll('td.ln');
  return ln.length < 2 ? null : { o: ln[0].textContent, n: ln[1].textContent };
};
// the rows of each drawn table, read once: a scroll asks for them once a frame, and a drawn table does not change its rows
const tableRowsOf = new WeakMap();
const tableRows = (body) => {
  const tab = body.querySelector('.dtab');
  if (!tab) return [];
  let rows = tableRowsOf.get(tab);
  if (!rows) { rows = [...tab.querySelectorAll('tr')]; tableRowsOf.set(tab, rows); }
  return rows;
};
/**
 * Finds the top row of the diff table: the first row with a line number that the top of the scroll box shows.
 * The rows are in screen order, so a binary search finds it.
 * @param {Element} body the scroll box `.pdbody`
 * @returns {{o: string, n: string} | null} the old and the new line number of that row, for example { o: '36', n: '37' }
 */
export function tableTop(body) {
  const rows = tableRows(body), top = body.getBoundingClientRect().top;
  let lo = 0, hi = rows.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (rows[mid].getBoundingClientRect().bottom > top) hi = mid; else lo = mid + 1; }
  for (let i = lo; i < rows.length; i++) { const nums = rowNums(rows[i]); if (nums && (nums.o || nums.n)) return nums; }
  return null;
}
/**
 * Scrolls the diff table so that the row with these line numbers is at the top of the scroll box.
 * The first row that has the old or the new line number wins: a side by side row of a removed and an added line
 * goes to the removed line of one column, not below the whole removed block.
 * @param {Element} body the scroll box `.pdbody`
 * @param {{o: string, n: string}} nums the line numbers that tableTop() gave
 * @returns {boolean} false when no row has these line numbers
 */
export function toTableRow(body, nums) {
  const rows = tableRows(body);
  const row = rows.find((tr) => { const r = rowNums(tr); return r && ((nums.n && r.n === nums.n) || (nums.o && r.o === nums.o)); });
  if (!row) return false;
  body.scrollTop += row.getBoundingClientRect().top - body.getBoundingClientRect().top;
  return true;
}
// the reader's place now: the top line of Monaco, or the top row of the table
function readPlace(vw) {
  const line = vw.mono.ed ? (vw.mono.ed.getModifiedEditor().getVisibleRanges()[0] || {}).startLineNumber : null;
  const v = vw.$('prview'), body = v && v.querySelector('.pdbody');
  // the media rules already changed the layout when this runs: the row read on the last scroll is the reader's place
  const row = !body || !body.querySelector('.dtab') ? null
    : vw.files.tablePlace && vw.files.tablePlace.body === body ? vw.files.tablePlace : tableTop(body);
  return { line, row };
}
function widthRedraw(vw) {
  if (!vw.files.filesP || !vw.$('ptree')) return;
  // an input method builds a word in the file search: the redraw waits for compositionend. The place is read now,
  // because the new layout scrolls and wraps the old view while it waits
  if (vw.files.composingQ) {
    if (!vw.files.widthPending) vw.files.heldPlace = readPlace(vw);
    vw.files.widthPending = true;
    return;
  }
  vw.files.widthHold = vw.files.heldPlace || readPlace(vw);
  vw.files.heldPlace = null;
  drawFilesView(vw.files.filesP, vw);
}
/** Draws Files changed of plan p (the file tree and the diff of the open file) into the prview part of the view `vw`. */
export function drawFilesView(p, vw = ctx.view) {
  const v = vw.$('prview'), df = ctx.prDiff[p.key];
  // the place of a width redraw is for this draw only: a draw that stops early must not give it to a later file
  const hold = vw.files.widthHold;
  vw.files.widthHold = null;
  if (!v || !df) return;
  v.className = 'pvfiles';
  v.style.padding = '';
  if (df.error) {
    v.innerHTML = '<div class="metabox">' + icon('warn') + ctx.esc(df.error) + '</div>';
    return;
  }
  vw.files.filesP = p;
  if (vw.files.narrowCtx !== ctx) {
    // the fallback of a missing feature returns '', so only a function is called
    if (typeof vw.files.narrowOff === 'function') vw.files.narrowOff();
    vw.files.narrowOff = ctx.watchNarrow(() => widthRedraw(vw));
    vw.files.narrowCtx = ctx;
  }
  const L = ctx.prLocal[p.key], files = ctx.viewFiles(p, df), strip = ctx.localStrip(p);
  const cur = files.find((f) => f.path === ctx.prFile[p.key]) || files[0];
  if (!cur) {
    v.innerHTML = strip + '<div class="dim" style="padding:14px">No changed files' + (ctx.localShow !== 'all' ? ' in this filter' : '') + '.</div>';
    ctx.bindStrip(p, v, vw);
    return;
  }
  ctx.prFile[p.key] = cur.path;
  ctx.syncUrl();
  const treeTop = vw.$('ptree') ? vw.$('ptree').scrollTop : 0;
  const treeW = vw.$('ptree') ? vw.$('ptree').style.width : '';   // a width dragged by hand
  // folder tree like VS Code's: folders first, a folder with one subfolder and no files
  // shares its row ("domains/ai"), and a folder's box ticks every file under it
  const closed = ctx.prClosedDirs[p.key] = ctx.prClosedDirs[p.key] || new Set();
  // the search box: every word typed must be somewhere in the file's path
  const fileQ = () => (ctx.prFileQ[p.key] || '').trim().toLowerCase();
  const fileShown = (f) => fileQ().split(' ').filter(Boolean).every((w) => f.path.toLowerCase().includes(w));
  const rootOf = (list) => {
    const root = { dirs: {}, files: [] };
    for (const f of list) {
      const parts = f.path.split('/');
      let node = root;
      for (const d of parts.slice(0, -1)) node = node.dirs[d] = node.dirs[d] || { dirs: {}, files: [] };
      node.files.push(f);
    }
    return root;
  };
  // with local changes the list has two parts: the files the PR does not have yet, then the PR's files.
  // A PR file changed again here stays in its place in the PR part, with its PR+local tag.
  const groups = ctx.localShow === 'all' && files.some((f) => f.where) ? [
    ['Not in the PR yet', files.filter((f) => f.where === 'local'), 'local'], ['In PR #' + (p.pr && p.pr.number), files.filter((f) => f.where !== 'local'), 'pr'],
  ].filter((g) => g[1].length) : [[null, files]];
  const fresh = (f) => f.where && f.where !== 'pr' && Date.now() - (L.fresh[f.path] || 0) < ctx.FRESH_MS;
  const LTAG = { local: '<span class="ltag local" title="Changed only in the worktree, not pushed">local</span>',
    both: '<span class="ltag both" title="In the PR, then changed again in the worktree">PR+local</span>' };
  const under = (node) => [...node.files, ...Object.values(node.dirs).flatMap(under)];
  // the same folder can be in both groups: its fold and its viewed box belong to one group only
  const inGroup = (f, grp) => !grp || (grp === 'local') === (f.where === 'local');
  const inDir = (f, dir, grp) => f.path.startsWith(dir + '/') && inGroup(f, grp) && fileShown(f);
  let tree;
  const walk = (node, prefix, depth, grp) => {
    for (let name of Object.keys(node.dirs).sort()) {
      let d = node.dirs[name];
      while (!d.files.length && Object.keys(d.dirs).length === 1) {
        const only = Object.keys(d.dirs)[0];
        name += '/' + only; d = d.dirs[only];
      }
      const full = prefix + name, key = grp ? grp + ':' + full : full, all = under(d), nSeen = all.filter((f) => ctx.isViewed(p, f)).length;
      tree += '<div class="pf" tabindex="0" style="--d:' + depth + '" data-dir="' + ctx.escA(key) + '">' +
        '<span class="chev">' + icon(!fileQ() && closed.has(key) ? 'chevRight' : 'chevDown', 'solo') + '</span>' +
        '<input type="checkbox" tabindex="-1" aria-label="mark the folder as viewed" data-seendir="' + ctx.escA(full) + '"' +
        (grp ? ' data-seengrp="' + grp + '"' : '') + (nSeen === all.length ? ' checked' : '') +
        (nSeen && nSeen < all.length ? ' data-some="1"' : '') + ' title="mark everything in this folder as viewed">' +
        '<span class="nm">' + ctx.esc(name) + '</span></div>';
      if (fileQ() || !closed.has(key)) walk(d, full + '/', depth + 1, grp);
    }
    for (const f of node.files.slice().sort((a, b) => a.path.localeCompare(b.path))) {
      const seen = ctx.isViewed(p, f);
      tree += '<div class="pf ' + f.st + (f === cur ? ' on' : '') + (ctx.isRecheck(p, f) ? ' rk' : '') + (fresh(f) ? ' fresh' : '') + '" tabindex="0" style="--d:' + depth + '" data-file="' +
        ctx.escA(f.path) + '" title="' + ctx.escA(f.path) + '"><span class="chev"></span>' +
        '<input type="checkbox" tabindex="-1" aria-label="viewed" data-seen="' + ctx.escA(f.path) + '"' + (seen ? ' checked' : '') + ' title="viewed">' +
        '<span class="nm">' + ctx.esc(f.path.slice(f.path.lastIndexOf('/') + 1)) + '</span>' +
        '<button class="flag" tabindex="-1" data-flag="' + ctx.escA(f.path) + '" aria-pressed="' + ctx.isRecheck(p, f) + '" ' +
          'title="Recheck this file later (F)" aria-label="recheck later">' + icon('flag', 'solo') + '</button>' + (LTAG[f.where] || '') +
        '<span class="fst ' + f.st + '">' + f.st + '</span></div>';
    }
  };
  const treeHtml = () => {
    tree = '';
    for (const [label, list, grp] of groups) {
      const hits = list.filter(fileShown), shut = !fileQ() && ctx.closedGroups.has(grp);
      if (!hits.length) continue;
      if (label) tree += '<div class="pf pgrp" tabindex="0" role="button" aria-expanded="' + !shut + '" data-grp="' + grp + '" title="' + (shut ? 'Show' : 'Hide') + ' these files">' +
        '<span class="chev">' + icon(shut ? 'chevRight' : 'chevDown', 'solo') + '</span><span class="nm">' + ctx.esc(label) + ' · ' + hits.length + '</span></div>';
      if (!label || !shut) walk(rootOf(hits), '', 0, grp);
    }
    return tree || '<div class="dim" style="padding:8px 12px">No file matches this search.</div>';
  };
  treeHtml();
  const countText = () => fileQ() ? files.filter(fileShown).length + ' of ' + files.length : '';
  const nSeen = files.filter((f) => ctx.isViewed(p, f)).length;
  // VS Code's diff view (Monaco) when it loads; our own table is the fallback (offline, binary)
  // a rename with no edits has no diff lines: show its body, read from the head version
  const pureRename = cur.st === 'R' && !cur.hunks.length && !cur.binary && !cur.noPatch;
  const mono = !monacoFailed && !cur.binary && (cur.hunks.length > 0 || pureRename) && !(cur.full === null && cur.fullErr);
  if (mono && !monaco) loadMonaco().then(() => {}, () => {}).then(() => { if (ctx.prFile[p.key] === cur.path && vw.$('ptree')) drawFilesView(p, vw); });
  const big = !mono && cur.n > 3000 && !cur.show;
  // whole file: added and deleted files are whole in the diff already; others need the head version
  const wantFull = pureRename || ((mono || ctx.diffFull) && cur.hunks.length && !big && (cur.st === 'M' || cur.st === 'R'));
  if (wantFull && cur.full === undefined && !cur.loading) {
    cur.loading = true;
    fetch(cur.src === 'local'
      ? '/api/local-file?project=' + encodeURIComponent(p.project) + '&slug=' + encodeURIComponent(p.slug) + '&path=' + encodeURIComponent(cur.path)
      : '/api/pr-file?project=' + encodeURIComponent(p.project) + '&sha=' + encodeURIComponent(p.pr.head) + '&path=' + encodeURIComponent(cur.path))
      .then((r) => r.json()).catch((e) => ({ output: String(e) })).then((r) => {
        cur.loading = false;
        cur.full = r.ok ? ctx.fullHunks(cur, r.text) : null;
        cur.fullErr = r.ok ? '' : r.output || r.error;
        if (ctx.prFile[p.key] === cur.path && vw.$('ptree')) drawFilesView(p, vw);
      });
  }
  if (vw.$('rseen')) vw.$('rseen').innerHTML = ctx.marksText(p, files);
  // a repaint of the same view keeps the diff where it was; a new file opens at its first change
  const view = cur.path + '|' + ctx.diffSplit + '|' + (wantFull && !!cur.full) + '|' + ctx.diffFull;
  const oldBody = v.querySelector('.pdbody');
  const topNow = vw.mono.ed ? vw.mono.ed.getModifiedEditor().getScrollTop() : oldBody ? oldBody.scrollTop : null;
  // the PR moved, so the whole file is read again: the Loading paint must not lose the place
  const loadingFull = wantFull && cur.full === undefined, fullView = cur.path + '|' + ctx.diffSplit + '|true|' + ctx.diffFull;
  const held = diffHeld[p.key];
  if (!loadingFull) delete diffHeld[p.key];
  else if (diffShown[p.key] === fullView && !(held && held.view === fullView)) {
    const now = readPlace(vw);
    diffHeld[p.key] = { view: fullView, top: topNow, line: now.line, row: now.row };
  }
  const heldNow = held && held.view === view ? held : null;
  const keepTop = heldNow ? heldNow.top : diffShown[p.key] !== view ? null : topNow;
  // a width redraw reads its own place; else the place kept over the Loading paint, as a line or a row
  const keepLine = hold && typeof hold.line === 'number' ? hold.line : heldNow && typeof heldNow.line === 'number' ? heldNow.line : null;
  const keepRow = (hold && hold.row) || (heldNow && heldNow.row) || null;
  const showMono = mono && monaco && !(wantFull && cur.full === undefined);
  const rowKey = (r) => r.dataset.file || r.dataset.dir || r.dataset.grp;
  const focusKey = document.activeElement && document.activeElement.closest && document.activeElement.closest('.pf')
    ? rowKey(document.activeElement.closest('.pf')) : null;
  const caret = document.activeElement && document.activeElement === vw.$('pfq') ? document.activeElement.selectionStart : null;
  v.innerHTML = strip + '<div class="prfiles"><div class="ptree" data-v="ptree">' +
    '<div class="pfsearch"><input data-v="pfq" type="search" autocomplete="off" spellcheck="false" placeholder="search files…" aria-label="Search the changed files" ' +
      'title="Type parts of a file name or folder. Esc clears." value="' + ctx.escA(ctx.prFileQ[p.key] || '') + '">' +
      '<span data-v="pfcount" role="status">' + countText() + '</span></div>' +
    '<div data-v="ptrows">' + tree + '</div></div>' +
    '<div class="tsplit" role="separator" aria-orientation="vertical" tabindex="0"' + dividerAttrs(widthShare(ctx.treeWidth)) + ' aria-label="Divider between the file list and the diff" ' +
    'title="Drag to resize the file list. Double-click: default width."></div>' +
    '<div class="pdiff"><div class="pdhead"><span class="pdpath" title="' + ctx.escA(cur.path) + '">' + ctx.esc(cur.path) + '</span>' +
      '<span class="add">+' + cur.add + '</span><span class="del">−' + cur.del + '</span>' +
      '<button data-full title="Click to show ' + (ctx.diffFull ? 'only the changes' : 'the whole file') + '">' +
        (ctx.diffFull ? 'Whole file' : 'Changes only') + '</button>' +
      '<button data-split title="Click to show ' + (ctx.diffSplit ? 'one column' : 'side by side') + '">' +
        (ctx.diffSplit ? 'Side by side' : 'One column') + '</button>' +
      '<button class="flagbtn" data-flag="' + ctx.escA(cur.path) + '" aria-pressed="' + ctx.isRecheck(p, cur) + '" title="Come back to this file later (F)">' + icon('flag') + 'Recheck</button>' +
      '<label><input type="checkbox" data-seen="' + ctx.escA(cur.path) + '"' + (ctx.isViewed(p, cur) ? ' checked' : '') + '> Viewed</label></div>' +
    '<div class="pdmain"><div class="pdbody' + (showMono ? ' monoon' : '') + '" tabindex="0" aria-label="diff">' +
      (showMono ? '<div class="mono" data-v="mono"></div>'
      : cur.binary ? '<div class="dim">Binary file — no diff to show.</div>'
      : cur.noPatch ? '<div class="dim">GitHub sends no diff for this file (binary or too large).</div>'
      : !cur.hunks.length && !pureRename ? '<div class="dim">' + (cur.st === 'R' ? 'Renamed, no content changes.' : 'No content changes.') + '</div>'
      : mono && !monaco ? '<div class="dim">Loading VS Code’s diff view…</div>'
      : big ? '<div class="dim">Large diff (' + cur.n + ' lines). <button data-v="showbig">Show it</button></div>'
      : wantFull && cur.full === undefined ? '<div class="dim">Loading the whole file…</div>'
      : (wantFull && cur.fullErr ? '<div class="dim">' + icon('warn') + 'Could not load the whole file (' + ctx.esc(cur.fullErr) +
          '). Showing the changes only.</div>' : '') +
        ctx.diffHtml(wantFull && cur.full ? { hunks: cur.full } : cur)) + '</div>' +
      (showMono ? '' : '<div class="druler" aria-hidden="true" title="Where the changes are. Click or drag to move there."></div>') + '</div></div></div>';
  if (vw.mono.ed) { vw.mono.ed.dispose(); vw.mono.ed.models.forEach((m) => m.dispose()); vw.mono.ed = null; }
  if (showMono) {
    const openFile = (path) => { ctx.prFile[p.key] = path; drawFilesView(p, vw); };
    openFile.paths = files.map((f) => f.path);
    mountMonaco(cur, keepTop, keepLine, vw, openFile); diffShown[p.key] = view;
  }
  vw.$('ptree').style.width = treeW || (ctx.treeWidth ? ctx.treeWidth + 'px' : '');
  const body = v.querySelector('.pdbody'), tab = body.querySelector('.dtab');
  // size the two sides now: done later by the observer, the rewrap moves the lines after the jump
  body.querySelectorAll('.dwrap').forEach((w) => { w.dataset.obs = '1'; ctx.splitObs.observe(w); ctx.layoutSplit(w); });
  if (tab) {
    const rowBack = keepRow;   // a width redraw, or the place kept over the Loading paint: the same top row
    if (rowBack && toTableRow(body, rowBack)) {
      // the observer sizes the two sides after this frame and the rows wrap again: put the row back at the top once more
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => { if (body.isConnected) toTableRow(body, rowBack); });
    }
    else if (keepTop != null) body.scrollTop = keepTop;
    else {
      diffShown[p.key] = view;
      const first = tab.querySelector('td.a, td.d');
      if (first) body.scrollTop += first.getBoundingClientRect().top - body.getBoundingClientRect().top - body.clientHeight / 4;
    }
    bindRuler(body, v.querySelector('.druler'));
    // keep the top row on each scroll (once a frame), so a width change finds the place from before the change
    let placeAsked = false;
    body.addEventListener('scroll', () => {
      if (placeAsked || typeof requestAnimationFrame !== 'function') return;
      placeAsked = true;
      requestAnimationFrame(() => { placeAsked = false; const nums = tableTop(body); if (nums) vw.files.tablePlace = { body, ...nums }; });
    });
  }
  vw.$('ptree').scrollTop = treeTop;
  // keyboard: ↑/↓ move, Enter opens a file or folds a folder, Space marks it viewed
  const back = focusKey && [...v.querySelectorAll('.pf')].find((r) => rowKey(r) === focusKey);
  if (back) back.focus({ preventScroll: true });
  const search = vw.$('pfq');
  // a repaint (a new local change, a file opened) must not take the box away from the typing
  if (caret != null) { search.focus({ preventScroll: true }); search.setSelectionRange(caret, caret); }
  // searching repaints only the tree: the open diff stays as it is
  const searchFiles = (text) => {
    ctx.prFileQ[p.key] = text;
    const rowsBox = vw.$('ptrows');
    rowsBox.innerHTML = treeHtml();
    bindRows(rowsBox);
    vw.$('pfcount').textContent = countText();
    vw.$('ptree').scrollTop = 0;
  };
  search.addEventListener('input', () => searchFiles(search.value));
  // a new box has no word in progress: a draw while a word was built must not hold the width redraw for ever
  // (this draw already reads the current width, so a waiting width redraw is done too)
  vw.files.composingQ = false; vw.files.widthPending = false; vw.files.heldPlace = null;
  search.addEventListener('compositionstart', () => { vw.files.composingQ = true; });
  search.addEventListener('compositionend', () => {
    vw.files.composingQ = false;
    // the box already holds the finished word, but its input event can come after compositionend (Safari):
    // keep the word first, so the redraw does not put the old text back in the new box
    if (vw.files.widthPending) { vw.files.widthPending = false; ctx.prFileQ[p.key] = search.value; widthRedraw(vw); }
  });
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && search.value) {   // only a second Esc leaves Files changed
      e.stopPropagation();
      search.value = '';
      searchFiles('');
    } else if (e.key === 'Enter') {
      const first = vw.$('ptrows').querySelector('[data-file]');
      if (first) first.click();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();   // the tree's own handler would move one row further
      const first = vw.$('ptrows').querySelector('.pf');
      if (first) first.focus();
    }
  });
  vw.$('ptree').addEventListener('keydown', (e) => {
    const rows = [...vw.$('ptree').querySelectorAll('.pf')];
    const i = rows.indexOf(document.activeElement);
    if (i < 0) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const r = rows[i + (e.key === 'ArrowDown' ? 1 : -1)];
      if (r) r.focus();
      else if (e.key === 'ArrowUp') vw.$('pfq').focus();
    } else if (e.key === 'Enter') { e.preventDefault(); rows[i].click(); }
    else if (e.key === ' ') {
      e.preventDefault();
      const cb = rows[i].querySelector('input');
      if (!cb) { rows[i].click(); return; }
      cb.checked = !cb.checked; cb.dispatchEvent(new Event('change'));
    } else if ((e.key === 'f' || e.key === 'F') && rows[i].dataset.file) {
      e.preventDefault(); rows[i].querySelector('.flag').click();
    }
  });
  const markSeen = (list, on) => {
    const k = ctx.marksKey(p), m = ctx.prViewed[k] = ctx.prViewed[k] || {}, r = ctx.prRecheck[k] = ctx.prRecheck[k] || {};
    for (const f of list) { if (on) { m[f.path] = f.hash; delete r[f.path]; } else delete m[f.path]; }
    ctx.saveViewed(); ctx.saveRecheck(); paintMarks();
  };
  const markRecheck = (f, on) => {
    const k = ctx.marksKey(p), m = ctx.prViewed[k] = ctx.prViewed[k] || {}, r = ctx.prRecheck[k] = ctx.prRecheck[k] || {};
    if (on) { r[f.path] = true; delete m[f.path]; } else delete r[f.path];
    ctx.saveViewed(); ctx.saveRecheck(); paintMarks();
  };
  // only the marks and the count change: rebuilding the tree and the diff made the screen flicker
  const paintMarks = () => {
    v.querySelectorAll('[data-flag]').forEach((b) => {
      const f = files.find((x) => x.path === b.dataset.flag), on = !!f && ctx.isRecheck(p, f);
      b.setAttribute('aria-pressed', String(on));
      if (b.classList.contains('flag')) b.closest('.pf').classList.toggle('rk', on);
    });
    v.querySelectorAll('[data-seen]').forEach((cb) => {
      const f = files.find((x) => x.path === cb.dataset.seen);
      if (f) cb.checked = ctx.isViewed(p, f);
    });
    v.querySelectorAll('[data-seendir]').forEach((cb) => {
      const all = files.filter((x) => inDir(x, cb.dataset.seendir, cb.dataset.seengrp)), n = all.filter((x) => ctx.isViewed(p, x)).length;
      cb.checked = n === all.length; cb.indeterminate = n > 0 && n < all.length;
    });
    if (vw.$('rseen')) vw.$('rseen').innerHTML = ctx.marksText(p, files);
  };
  // scope is the whole view on a full paint, only the tree when a folder folds
  const bindRows = (scope) => {
    scope.querySelectorAll('[data-file]').forEach((el) => el.addEventListener('click', (e) => {
      if (e.target.matches('input')) return;
      ctx.prFile[p.key] = el.dataset.file; drawFilesView(p, vw);
    }));
    scope.querySelectorAll('[data-flag]').forEach((el) => el.addEventListener('click', (e) => {
      e.stopPropagation();
      const f = files.find((x) => x.path === el.dataset.flag);
      if (f) markRecheck(f, !ctx.isRecheck(p, f));
    }));
    scope.querySelectorAll('[data-seen]').forEach((el) => el.addEventListener('change', () =>
      markSeen(files.filter((x) => x.path === el.dataset.seen), el.checked)));
    scope.querySelectorAll('[data-seendir]').forEach((el) => {
      el.indeterminate = !!el.dataset.some;
      el.addEventListener('change', () =>
        markSeen(files.filter((x) => inDir(x, el.dataset.seendir, el.dataset.seengrp)), el.checked));
    });
    // folding a folder or a group repaints only the tree: the open diff stays as it is
    const repaintTree = (attr, key) => {
      const pt = vw.$('ptree'), top = pt.scrollTop;
      const rowsBox = vw.$('ptrows');
      rowsBox.innerHTML = treeHtml();
      bindRows(rowsBox);
      pt.scrollTop = top;
      const row = [...pt.querySelectorAll('[data-' + attr + ']')].find((r) => r.dataset[attr] === key);
      if (row) row.focus({ preventScroll: true });
    };
    scope.querySelectorAll('[data-dir]').forEach((el) => el.addEventListener('click', (e) => {
      if (e.target.matches('input') || fileQ()) return;   // a search keeps every folder open
      const d = el.dataset.dir;
      closed.has(d) ? closed.delete(d) : closed.add(d);
      repaintTree('dir', d);
    }));
    scope.querySelectorAll('[data-grp]').forEach((el) => el.addEventListener('click', () => {
      if (fileQ()) return;
      const g = el.dataset.grp;
      ctx.closedGroups.has(g) ? ctx.closedGroups.delete(g) : ctx.closedGroups.add(g);
      saveClosedGroups(ctx.closedGroups, () => localStorage);
      repaintTree('grp', g);
    }));
  };
  bindRows(v);
  ctx.bindStrip(p, v, vw);
  if (v.querySelector('.pf.fresh')) setTimeout(() => v.querySelectorAll('.pf.fresh').forEach((r) => r.classList.remove('fresh')), ctx.FRESH_MS);
  v.querySelectorAll('[data-split]').forEach((el) => el.addEventListener('click', () => {
    ctx.diffSplit = !ctx.diffSplit;
    try { localStorage.setItem('dash-diff-split', ctx.diffSplit ? '1' : '0'); } catch {}
    drawFilesView(p, vw);
  }));
  v.querySelectorAll('[data-full]').forEach((el) => el.addEventListener('click', () => {
    ctx.diffFull = !ctx.diffFull;
    try { localStorage.setItem('dash-diff-full', ctx.diffFull ? '1' : '0'); } catch {}
    drawFilesView(p, vw);
  }));
  if (vw.$('showbig')) vw.$('showbig').addEventListener('click', () => { cur.show = true; drawFilesView(p, vw); });
}

