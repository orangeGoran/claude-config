import { setIconText } from '../../page/js/icons.js';
import { setReview } from '../../page/js/shell/view.js';
let ctx;
/** Sets the operations used by the worktree view. */
export function initWorktreeView(operations) { ctx = operations; }

// A worktree from the worktrees section: where it is, the agent that worked in it, and its PR
// (the same PR view and Files changed as a plan's). No plan text, status, tags or launch.
/** Draws a worktree and its PR view. */
/** Draws the worktree p (its chips, actions and PR) into the view `v`. */
export function renderWtDetail(p, loadPr0, v = ctx.view) {
  const { byId, esc, projPill, inline, wtChips, ago, mergedLine, bindPrTabs, filesBtn, VSC_OPEN, post, addCopyRow, prTab, prData, drawBarAction, drawPr, busy, loadPr } = ctx;
  const withPr = !!p.pr;
  v.root.innerHTML = `
    <div class="dhead"><div class="dtitle">
      <div class="crumb">${esc(p.client)} / ${projPill(p.project)}${esc(p.project)} / worktree</div>
      <h2 class="fname">${esc(p.name)}</h2>
      <div class="subtitle">${inline(p.title)}</div></div>
      <div class="btns" data-v="actions"></div></div>
    ${withPr ? '<div class="prtabsrow"><div class="prtabs">' + filesBtn(p) + '</div><span class="btns" data-v="ract"></span></div>' : ''}
    <div class="badges">${wtChips(p)}</div>
    <div class="metabox" style="flex-direction:column;align-items:stretch;gap:4px">
      <div><b>Branch:</b> <code>${esc(p.branch || '(detached)')}</code></div>
      <div><b>Folder:</b> <code>${esc(p.path)}</code></div>
      ${p.subject ? '<div><b>Last commit:</b> ' + esc(p.subject) + (p.committedAt ? ' <span class="dim">· ' + ago(p.committedAt) + '</span>' : '') + '</div>' : ''}
      ${p.dirty ? '<div><b>Not committed:</b> ' + p.dirty + ' file' + (p.dirty === 1 ? '' : 's') + '</div>' : ''}
    </div>
    <div data-v="sessbox"></div>
    ${!withPr && p.prError ? '<div class="ghhint">PRs are not shown: ' + esc(p.prError) + '.</div>' : ''}
    ${mergedLine(p)}
    ${withPr ? '<div data-v="prview" class="pvpr"></div>'
      : '<div class="summary dim">No PR for <code>' + esc(p.branch || p.name) + '</code> yet.</div>'}`;
  setReview(v, false);
  bindPrTabs(p, v);
  const A = v.$('actions');
  const vs = document.createElement('button');
  vs.innerHTML = VSC_OPEN.html;
  vs.addEventListener('click', () => post('/api/vscode', { project: p.project, slug: p.slug }));
  A.appendChild(vs);
  if (p.sessions && p.sessions.length) {
    const box = document.createElement('div');
    box.className = 'metabox';
    box.style.flexDirection = 'column';
    box.style.alignItems = 'stretch';
    const last = p.sessions[p.sessions.length - 1];
    addCopyRow(box, 'Reopen the latest session with its full history:', 'cd ' + last.dir + ' && claude --resume ' + last.id);
    for (const s of p.sessions.slice(0, -1).reverse())
      addCopyRow(box, 'Older session, last written ' + new Date(s.mtime).toLocaleString() + ':',
        'cd ' + s.dir + ' && claude --resume ' + s.id);
    const det = document.createElement('details');
    const sum = document.createElement('summary');
    setIconText(sum, 'history', 'Agent sessions — ' + p.sessions.length + ', latest ' + new Date(last.mtime).toLocaleString());
    det.appendChild(sum); det.appendChild(box);
    v.$('sessbox').appendChild(det);
  }
  if (!withPr) return;
  const prNow = () => v.key === p.key && v.$('prview') && (prTab[p.key] || 'plan') === 'plan';
  const prOld = loadPr0 || !prData[p.key] || prData[p.key].from !== JSON.stringify(p.pr);
  if (prData[p.key]) { drawBarAction(p, 'plan', v); drawPr(p, v); }
  else v.$('prview').innerHTML = '<div class="dim">loading PR #' + p.pr.number + '…</div>';
  if (prOld) {
    busy(true);
    loadPr(p).then(() => { if (prNow()) { drawBarAction(p, 'plan', v); drawPr(p, v); } }).finally(() => busy(false));
  }
}

