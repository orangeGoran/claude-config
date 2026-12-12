import { setDividerValue, widthShare } from '../../page/js/shell/divider-value.js';

/** Sets up the Files changed dividers and sprint table observers. */
export function initDividers(byId) {
// Two dividers in Files changed, both dragged, both remembered in this browser: the file
// list's right edge (its width in px) and the line between the two sides of a diff (the
// share of the width the old side gets, in Monaco and in the table). A fixed-layout table ignores a calc() column
// width, so the diff's columns are sized in px here and again whenever its box resizes.
let diffRatio = 0.5, treeWidth = 0;
const clampRatio = (r) => Math.min(0.9, Math.max(0.1, r));   // the range Monaco accepts
try { diffRatio = clampRatio(+localStorage.getItem('dash-diff-ratio') || 0.5); } catch {}
try { treeWidth = +localStorage.getItem('dash-tree-w') || 0; } catch {}
const layoutSplit = (w) => {
  const ln = w.querySelector('td.ln'), col = w.querySelector('col.dlc'), bar = w.querySelector('.dsplit');
  if (!col || !bar) return;
  const g = ln ? ln.offsetWidth : 46, room = w.clientWidth - 2 * g;
  col.style.width = Math.round(room * diffRatio) + 'px';
  bar.style.left = Math.round(g + room * diffRatio) + 'px';
  setDividerValue(bar, diffRatio);
};
const splitObs = new ResizeObserver((es) => es.forEach((e) => layoutSplit(e.target)));
new MutationObserver(() => document.querySelectorAll('.dwrap:not([data-obs])').forEach((w) => {
  w.dataset.obs = '1'; splitObs.observe(w);
})).observe(document.body, { childList: true, subtree: true });
// The file list divider tells its position (the file list's share of the window width) to screen
// readers. Only the file list on screen is observed: a redraw of Files changed drops the old one.
const treeObs = new ResizeObserver((es) => es.forEach((e) => setDividerValue(
  e.target.parentElement && e.target.parentElement.querySelector('.tsplit'), widthShare(e.target.offsetWidth))));
let shownTree = null;
new MutationObserver(() => {
  if (shownTree && !shownTree.isConnected) { treeObs.unobserve(shownTree); shownTree = null; }
  document.querySelectorAll('#ptree:not([data-obs])').forEach((t) => {
    t.dataset.obs = '1';
    if (shownTree) treeObs.unobserve(shownTree);
    shownTree = t; treeObs.observe(t);
  });
}).observe(document.body, { childList: true, subtree: true });
/** Shows the sprint table in the wrap `w` as a full table when all its columns fit the room, else as stacked cards (.stack). */
const fitSprintTable = (w) => {
  const t = w.querySelector('.ck-tt');
  if (!t) return;
  w.classList.remove('stack');
  w.classList.toggle('stack', t.offsetWidth > w.clientWidth + 1);
};
const sprintObs = new ResizeObserver((es) => es.forEach((e) => fitSprintTable(e.target)));
new MutationObserver(() => document.querySelectorAll('.ck-tt-wrap:not([data-obs])').forEach((w) => {
  w.dataset.obs = '1'; sprintObs.observe(w);
})).observe(document.body, { childList: true, subtree: true });
const setDiffRatio = (r, save) => {
  diffRatio = Math.round(clampRatio(r) * 1000) / 1000;
  document.querySelectorAll('.dwrap').forEach(layoutSplit);
  if (save) try { localStorage.setItem('dash-diff-ratio', diffRatio); } catch {}
};
const setTreeWidth = (px, save) => {
  const t = byId('ptree');
  if (!t) return;
  t.style.width = px ? Math.round(Math.max(200, Math.min(px, window.innerWidth * 0.6))) + 'px' : '';
  treeWidth = px ? t.offsetWidth : 0;
  if (save) try { treeWidth ? localStorage.setItem('dash-tree-w', treeWidth) : localStorage.removeItem('dash-tree-w'); } catch {}
};
const dividerOf = (el) => el && el.closest && el.closest('.dsplit, .tsplit');
document.addEventListener('pointerdown', (e) => {
  const bar = dividerOf(e.target);
  if (!bar) return;
  e.preventDefault();
  const diff = bar.classList.contains('dsplit');
  const move = diff ? (ev) => {
    const w = bar.parentElement, r = w.getBoundingClientRect(), ln = w.querySelector('td.ln');
    const g = ln ? ln.offsetWidth : 46;
    setDiffRatio((ev.clientX - r.left - g) / (r.width - 2 * g));
  } : (ev) => setTreeWidth(ev.clientX - byId('ptree').getBoundingClientRect().left);
  const up = () => {
    document.removeEventListener('pointermove', move);
    document.body.classList.remove('dragging'); bar.classList.remove('on');
    diff ? setDiffRatio(diffRatio, true) : setTreeWidth(treeWidth, true);
  };
  document.body.classList.add('dragging'); bar.classList.add('on');
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', up, { once: true });
});
document.addEventListener('dblclick', (e) => {
  const bar = dividerOf(e.target);
  if (bar) bar.classList.contains('dsplit') ? setDiffRatio(0.5, true) : setTreeWidth(0, true);
});
document.addEventListener('keydown', (e) => {
  const bar = dividerOf(e.target);
  if (!bar || !/^Arrow(Left|Right)$/.test(e.key)) return;
  e.preventDefault();
  const d = e.key === 'ArrowLeft' ? -1 : 1;
  bar.classList.contains('dsplit') ? setDiffRatio(diffRatio + d * 0.05, true)
    : setTreeWidth(byId('ptree').offsetWidth + d * 40, true);
});
return { get diffRatio() { return diffRatio; }, get treeWidth() { return treeWidth; }, setDiffRatio, splitObs, layoutSplit };
}
