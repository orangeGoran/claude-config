import { icon } from '../../page/js/icons.js';
import { setReview } from '../../page/js/shell/view.js';
import { stacked, stackShare, setStackTop, loadStackTop } from '../../page/js/shell/stack-split.js';
let ctx;
let prTabs, byId, escA, esc, chatNoPlan, prFile, setChatWidth, answer, prData, drawHdTabs, paintSync, projPill, inline, VSCODE_SVG, post, prTab, renderDetail, loadLocal, drawFilesView, prDiff, prLocal, bindPrTabs, drawPr, drawFiles, prStateWord, PR_CHIP, prChip, GITHUB_SVG, refresh, prNotes, alertUser, alertBody, prErr;

export function initSelectedLines(operations) {
  ctx = operations;
  ({ prTabs, byId, escA, esc, chatNoPlan, prFile, setChatWidth, answer, prData, drawHdTabs, paintSync, projPill, inline, VSCODE_SVG, post, prTab, renderDetail, loadLocal, drawFilesView, prDiff, prLocal, bindPrTabs, drawPr, drawFiles, prStateWord, PR_CHIP, prChip, GITHUB_SVG, refresh, prNotes, alertUser, alertBody, prErr } = operations);
  document.addEventListener('mouseup', (e) => {
    // the selection goes to the chat that is on screen at the mouse up; a chat that left the page meanwhile gets nothing
    const c = ctx.ch;
    // a conductor chat takes no selected lines (D10): no chip that the send then drops
    if (!c || chatNoPlan(c.p) || !e.target.closest || !e.target.closest('#detail') || e.target.closest('.monaco-editor')) return;
    setTimeout(() => {
      if (!c.live) return;
      const s = window.getSelection(), t = s ? String(s) : '';
      if (!t.trim()) { if (c.sel && c.sel.from === 'dom') setChatSel(null, c); return; }
      const n = s.anchorNode && (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement);
      const inPlan = n && n.closest('[data-v="planmd"]'), inDiff = n && n.closest('.pdbody');
      setChatSel({ from: 'dom', side: inPlan ? 'plan' : inDiff ? 'new' : 'text',
        file: inPlan ? c.p.file : inDiff ? prFile[c.key] || '' : '', text: t.slice(0, 20000) }, c);
    });
  });
  bindChatDivider(byId('csplit'));
  loadStackTop();
  try { setLogWidth(+localStorage.getItem('dash-log-w') || 0); } catch {}
  byId('lsplit').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const bar = e.currentTarget;
    // a click with no move saves nothing: the max-width of #logpane can show the pane narrower than its saved width
    let moved = false;
    const move = (ev) => { moved = true; setLogWidth(byId('logpane').getBoundingClientRect().right - ev.clientX); };
    document.body.classList.add('dragging'); bar.classList.add('on');
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', () => {
      document.removeEventListener('pointermove', move);
      document.body.classList.remove('dragging'); bar.classList.remove('on');
      if (moved) setLogWidth(byId('logpane').offsetWidth, true);
    }, { once: true });
  });
  byId('lsplit').addEventListener('dblclick', () => setLogWidth(0, true));
  byId('lsplit').addEventListener('keydown', (e) => {
    if (!/^Arrow(Left|Right)$/.test(e.key)) return;
    e.preventDefault();
    setLogWidth(byId('logpane').offsetWidth + (e.key === 'ArrowLeft' ? 40 : -40), true);
  });
  try { setSideWidth(+localStorage.getItem('dash-side-w') || 0); } catch {}
  byId('asplit').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const bar = e.currentTarget;
    // from the list's left edge: the icon bar sits left of it
    const move = (ev) => setSideWidth(ev.clientX - document.querySelector('aside').getBoundingClientRect().left);
    document.body.classList.add('dragging'); bar.classList.add('on');
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', () => {
      document.removeEventListener('pointermove', move);
      document.body.classList.remove('dragging'); bar.classList.remove('on');
      setSideWidth(document.querySelector('aside').offsetWidth, true);
    }, { once: true });
  });
  byId('asplit').addEventListener('dblclick', () => setSideWidth(0, true));
  byId('asplit').addEventListener('keydown', (e) => {
    if (!/^Arrow(Left|Right)$/.test(e.key)) return;
    e.preventDefault();
    setSideWidth(document.querySelector('aside').offsetWidth + (e.key === 'ArrowLeft' ? -40 : 40), true);
  });
}

// --- selected lines: from VS Code's diff view, the table diff or the plan text ---
/** Sets the selected lines `s` (null: none) of the chat `c` (default: the focused chat) and paints its chip. */
function setChatSel(s, c = ctx.ch) {
  if (!c) return;
  c.sel = s;
  paintSel(c);
}
/** Paints the chip of the selected lines of the chat `c` above its box; its × clears the lines of `c` only. */
function paintSel(c) {
  const S = c && c.$('csel');
  if (!S) return;
  const s = c.sel;
  if (!s) { S.innerHTML = ''; return; }
  const name = s.file ? s.file.slice(s.file.lastIndexOf('/') + 1) : 'selected text';
  const n = s.start ? s.end - s.start + 1 : s.text.split('\n').length;
  S.innerHTML = '<span class="cchip csel cview" data-seltext="' + escA(s.text) + '" title="Goes with the next message. Click to see all of it.">' + icon('copy') + '<b>' + esc(name) +
    (s.start ? ':' + s.start + (s.end > s.start ? '-' + s.end : '') : '') + '</b>' + (s.side === 'old' ? ' (before)' : '') +
    '<span class="dim">' + n + ' line' + (n === 1 ? '' : 's') + ' selected</span>' +
    '<button data-c="cselx" aria-label="Do not send the selected lines" title="Do not send the selected lines">' + icon('x', 'solo') + '</button></span>';
  c.$('cselx').addEventListener('click', (e) => { e.stopPropagation(); setChatSel(null, c); });
}
function chatPickFromEditor(e, side, file, s) {
  const c = ctx.ch;
  if (!c) return;
  if (s.isEmpty()) { if (c.sel && c.sel.from === 'mono') setChatSel(null, c); return; }
  let end = s.endLineNumber;
  if (s.endColumn === 1 && end > s.startLineNumber) end--;
  setChatSel({ from: 'mono', file, side, start: s.startLineNumber, end, text: e.getModel().getValueInRange(s) }, c);
}
// the side pane's width (logs, reports): the pane opens left of the chat, is dragged at its left edge and remembered
/** Sets the width of the side pane to px (320 px to 90% of the window); 0 gives the default width. save: true remembers it in this browser.
 * The max-width of #logpane in lanes.css still keeps the pane inside the room left of the chat. */
function setLogWidth(px, save) {
  const L = byId('logpane');
  const w = px ? Math.round(Math.max(320, Math.min(px, window.innerWidth * 0.9))) : 0;
  L.style.width = w ? w + 'px' : ''; L.style.minWidth = w ? '0' : '';
  if (save) try { w ? localStorage.setItem('dash-log-w', w) : localStorage.removeItem('dash-log-w'); } catch {}
}
// the plan list's width: --asw on the root, so the header's open-plan tabs follow it. Dragged and remembered.
function setSideWidth(px, save) {
  const R = document.documentElement.style;
  const w = px ? Math.round(Math.max(280, Math.min(px, window.innerWidth * 0.5))) : 0;
  if (w) R.setProperty('--asw', w + 'px'); else R.removeProperty('--asw');
  if (save) try { w ? localStorage.setItem('dash-side-w', w) : localStorage.removeItem('dash-side-w'); } catch {}
}
async function loadPr(p) {
  const r = await answer(await fetch('/api/pr?project=' + encodeURIComponent(p.project) + '&number=' + encodeURIComponent(p.pr.number)));
  prData[p.key] = r.ok ? { ...r.pr, from: JSON.stringify(p.pr) } : { error: r.output || r.error, from: JSON.stringify(p.pr) };
  if (ctx.selected === p.key) drawHdTabs(p);   // the Files button of the plan view shows the file count
  paintSync();
}
// Files of a run with no PR yet: the review layout of Files changed, filled only from the worktree
// (its commits and edits against the base). Read only: Push and Discard need a PR.
async function renderLocalTab(p, v = ctx.view) {
  const sig = p.key + 'files#local';
  setReview(v, true);
  if (v.prDraw === sig && v.$('prview')) return;   // a state refresh: the 3-second tick redraws the files
  v.prDraw = sig;
  prDiff[p.key] = { files: [], from: 'local' };
  const chat = p.kind === 'chat';   // a project chat: the files it changed in the repo root
  v.root.innerHTML = `
    <div class="rbar">
      <div class="rleft"><button data-v="rback" title="Back to the ${chat ? 'chat' : 'plan'} (Esc)">‹ ${chat ? 'Chat' : 'Plan'}</button>${projPill(p.project)}</div>
      <span class="rname" title="${escA((p.title || p.slug) + '\n' + p.client + ' / ' + p.project + ' / ' + p.file)}">${inline(p.title || p.slug)}</span>
      <div class="rright"><span class="seen" data-v="rseen"></span><span class="btns" data-v="ract"></span></div></div>
    <div data-v="prview" class="dim" style="padding:16px 24px" data-of="${escA(sig)}">reading the ${chat ? 'repo root' : 'worktree'}…</div>`;
  v.$('rback').addEventListener('click', () => { prTab[p.key] = 'plan'; renderDetail(false, v); });
  const vs = document.createElement('button');
  const vsTitle = chat ? 'Open the repo root in VS Code' : 'Open the plan’s worktree in VS Code';
  vs.innerHTML = VSCODE_SVG; vs.className = 'rfbtn vsbtn'; vs.title = vsTitle;
  vs.setAttribute('aria-label', vsTitle);
  vs.addEventListener('click', () => post('/api/vscode', { project: p.project, slug: p.slug }));
  v.$('ract').appendChild(vs);
  delete prLocal[p.key];   // read it again: the run changes it all the time
  busy(true);
  try {
    await loadLocal(p);
    if (v.prDraw === sig) { drawHdTabs(p, v); drawFilesView(p, v); }
  } finally { busy(false); }
}
async function renderPrTab(p, tab, force, v = ctx.view) {
  // a new PR or a new commit redraws the tab; a state change (draft, ready, merged) only the bar
  // and the PR text, so Ready for review does not reload the diff
  const sig = p.key + tab + p.pr.number + p.pr.head;
  if (!force && v.prDraw === sig && v.$('prview')) {
    if (prData[p.key] && prData[p.key].from !== JSON.stringify(p.pr)) {
      // after an action here the tab already shows the new state: draw only what GitHub changed since
      const was = JSON.stringify({ ...prData[p.key], from: 0 });
      await loadPr(p);
      if (v.prDraw !== sig || JSON.stringify({ ...prData[p.key], from: 0 }) === was) return;
      drawBarAction(p, tab, v);
      if (tab === 'pr' && v.$('prbody')) drawPr(p, v);
    }
    return;
  }
  v.prDraw = sig;
  // the same tab of the same PR already open (⟳, or a new commit after a push or a pull): keep it
  // on screen while GitHub answers and redraw it in place, instead of a blank "loading" that flickers
  const pv = v.$('prview'), again = pv && pv.dataset.of === p.key + tab + '#' + p.pr.number;
  // only Files changed needs the whole window; the Pull request tab keeps the normal layout
  const review = tab === 'files';
  setReview(v, review);
  if (!again) v.root.innerHTML = (review ? `
    <div class="rbar">
      <div class="rleft"><button data-v="rback" title="Back to the plan (Esc)">‹ Plan</button>${projPill(p.project)}</div>
      <span class="rname" title="${escA((p.title || p.slug) + '\n' + p.client + ' / ' + p.project + ' / ' + p.file)}">${inline(p.title || p.slug)}</span>
      <div class="rright"><span class="seen" data-v="rseen"></span><span class="btns" data-v="ract"></span></div></div>` : `
    <div class="crumb">${esc(p.client)} / ${projPill(p.project)}${esc(p.project)}</div>
    <h2 class="fname">${p.file}</h2>
    <div class="subtitle">${inline(p.title)}</div>
    <div class="prtabsrow">${prTabs(p, tab)}<span class="btns" data-v="ract"></span></div>
    ${p.summary ? '<div class="summary prsum">' + icon('idea') + esc(p.summary) + '</div>' : ''}`) + `
    <div data-v="prview" class="dim" style="padding:16px 24px" data-of="${escA(p.key + tab + '#' + p.pr.number)}">loading PR #${p.pr.number}…</div>`;
  if (!again) {
    if (review) v.$('rback').addEventListener('click', () => { prTab[p.key] = 'plan'; renderDetail(false, v); });
    bindPrTabs(p, v);
  }
  const d = prData[p.key];
  busy(true);
  try {
    if (force || !d || d.from !== JSON.stringify(p.pr)) await loadPr(p);
    if (v.prDraw !== sig) return;   // another plan or tab was opened meanwhile
    drawBarAction(p, tab, v);
    if (tab === 'pr') drawPr(p, v);
    else await drawFiles(p, force, v);
  } finally { busy(false); }
}
// the one next step, always on the right of the bar: Ready for review, then Merge
function drawBarAction(p, tab, v = ctx.view) {
  const d = prData[p.key], R = v.$('ract');
  if (!R || !d || d.error) return;
  // the PR's state when it is not simply open, then GitHub with the PR number, then the one next step. In the Files
  // changed bar the state is one word, so the bar fits
  const inBar = tab === 'files';
  R.innerHTML = (d.state === 'OPEN' && !d.isDraft ? '' : inBar ? '<span class="chip ' + (prStateWord(d) === 'draft' ? '' : PR_CHIP[d.state] || '') + '">' + prStateWord(d) + '</span>' : prChip(d)) +
    '<a class="ghbtn" href="' + escA(d.url) + '" target="_blank" rel="noopener" ' +
    'title="Open PR #' + d.number + ' on GitHub" aria-label="Open PR #' + d.number + ' on GitHub">' + GITHUB_SVG + '&nbsp;#' + d.number + '</a>';
  // Files changed has no header with the plan's actions: the worktree in VS Code is here
  if (tab === 'files') {
    const vs = document.createElement('button');
    vs.innerHTML = VSCODE_SVG; vs.className = 'rfbtn vsbtn'; vs.title = 'Open the plan’s worktree in VS Code';
    vs.setAttribute('aria-label', 'Open the plan’s worktree in VS Code');
    vs.addEventListener('click', () => post('/api/vscode', { project: p.project, slug: p.slug }));
    R.insertBefore(vs, R.querySelector('.ghbtn'));
  }
  // the PR list is read once a minute; after a push this reads it, the PR and the diff now
  const rf = document.createElement('button');
  rf.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" ' +
    'stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>';
  rf.className = 'rfbtn'; rf.title = 'Reload the PR from GitHub, for example after a push';
  rf.setAttribute('aria-label', 'Reload the PR from GitHub');
  rf.addEventListener('click', async () => {
    rf.disabled = true; busy(true);
    await fetch('/api/pr-refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project: p.project, slug: p.slug }) }).catch(() => {});
    while (ctx.ticking) await new Promise((r) => setTimeout(r, 100));
    const before = v.prDraw;
    await refresh();   // a new head commit redraws the tab from here already
    if (v.prDraw === before) { v.prDraw = null; await renderDetail(true, v); }
    busy(false);
  });
  R.appendChild(rf);
  if (d.state !== 'OPEN') return;
  const b = document.createElement('button');
  if (d.isDraft) {
    b.textContent = 'Ready for review'; b.className = 'primary';
    b.addEventListener('click', async () => {
      b.disabled = true;
      const ok = await prAct(p, { action: 'ready' }, v);
      // in Files changed a PR marked ready sends you back to the plan, like ‹ Plan (only when you still look at this PR's files)
      if (ok && tab === 'files' && v.$('prview')?.dataset.of === p.key + 'files#' + p.pr.number) v.$('rback')?.click();
    });
  } else {
    b.textContent = 'Merge…'; b.className = 'merge';
    b.addEventListener('click', () => {
      const go = () => { const m = v.$('mbox'); if (m) { if (!v.$('mgo')) v.$('mstat').open = true; m.scrollIntoView({ block: 'center' }); m.classList.add('flash'); v.$('mmethod')?.focus(); } };
      if (tab === 'plan') return go();
      prTab[p.key] = 'plan'; v.prDraw = null;
      renderDetail(false, v).then(go);
    });
  }
  R.appendChild(b);
}
// what GitHub said when it refused, shown in the PR tab until the next action

// a PR never goes away (closed ones stay listed), so a poll without it is a gap in the list,
// not news: the plan keeps the last PR it had instead of falling back to the plan tab

// a thin bar under the header while the page waits for GitHub or the server
let busyN = 0;
const busy = (on) => { busyN = Math.max(0, busyN + (on ? 1 : -1)); document.body.classList.toggle('busy', busyN > 0); };
const LABEL_BUSY = { ready: 'Marking ready…', draft: 'Back to draft…', close: 'Closing…', merge: 'Merging…', task: 'Saving…' };
/** Runs one PR action (ready, draft, close, merge, task) through the server and redraws the PR. Returns true when GitHub did it. */
async function prAct(p, data, v = ctx.view) {
  busy(true);
  const label = LABEL_BUSY[data.action];
  v.root.querySelectorAll('[data-v="ract"] button:not(.rfbtn)').forEach((b) => { b.disabled = true; if (label) b.textContent = label; });
  let r;
  try {
    r = await answer(await fetch('/api/pr-action', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project: p.project, slug: p.slug, number: p.pr.number, ...data }) }));
  } catch (e) { r = { output: String((e && e.message) || e) }; }
  prErr[p.key] = r.ok ? null : { action: data.action, text: r.output || r.error || 'no message from gh' };
  // the owner can open another plan while GitHub answers: the view then shows that plan, and this answer must not paint it
  if (!r.ok && !(v.key === p.key && v.$('prbody'))) alert('⚠️ GitHub refused (PR #' + p.pr.number + '): ' + prErr[p.key].text);
  if (r.notes) prNotes[p.key] = r.notes;
  await loadPr(p);
  if (v.key === p.key) {
    drawBarAction(p, prTab[p.key] || 'plan', v);
    if (v.$('prbody')) drawPr(p, v);
  }
  busy(false);
  refresh();
  // the merge worked but the main checkout did not move: say so wherever you are now
  const notPulled = (r.notes || []).find((n) => n.startsWith('Not pulled'));
  if (notPulled) {
    await alertUser('Merged, but not pulled', alertBody(p), p.key, 'pr');
    setTimeout(() => alert('⚠️ PR #' + p.pr.number + ' is merged. ' + notPulled), 100);   // after the merged page has painted
  }
  return !!r.ok;
}
async function closePr(p, v = ctx.view) {
  const d = prData[p.key];
  if (!confirm('Close PR #' + d.number + ' without merging?\n\n' + d.title)) return;
  const deleteBranch = p.worktree
    ? (alert('The branch ' + d.headRefName + ' stays: ' + (p.kind === 'wt' ? 'the worktree ' + p.name + ' still uses it.'
      : 'the run\u2019s worktree still uses it. Clean up run removes both.')), false)
    : confirm('Also delete the branch ' + d.headRefName + ' on GitHub and on this Mac?\n\nOK = delete · Cancel = keep the branch');
  await prAct(p, { action: 'close', deleteBranch }, v);
}
// the PR description in three parts, by the decision sheet's markers (the sheet's contract, not
// its headings): the first ## section of the sheet (your decisions), and what came before and after
// it. No sheet: all of it is "rest", and the fold opens by itself.
function splitPrBody(body) {
  const s = body.indexOf('<!-' + '- decision-sheet:start');
  if (s < 0) return { pre: body, dec: '', post: '' };
  const e = body.indexOf('<!-' + '- decision-sheet:end', s);
  const sheet = e < 0 ? body.slice(s) : body.slice(s, e), after = e < 0 ? '' : body.slice(e);
  const h = sheet.search(/^## /m);
  if (h < 0) return { pre: body, dec: '', post: '' };
  const next = sheet.slice(h + 3).search(/^## /m);
  const cut = next < 0 ? sheet.length : h + 3 + next;
  return { pre: body.slice(0, s), dec: sheet.slice(0, cut), post: sheet.slice(cut) + after };
}

/** Gives the share in percent of the plan view above the stacked chat divider `bar`, `dy` px lower. */
function stackNow(bar, dy = 0) {
  const row = bar.parentElement.getBoundingClientRect(), top = bar.previousElementSibling?.getBoundingClientRect();
  return stackShare((top ? top.bottom : row.top) + dy, row.top, row.height);
}
/** Binds the drag, the double-click and the arrow keys of a chat divider `el` (one per pane, shell/panes.js). A press or
 *  a keyboard focus gives its pane the focus first, so setChatWidth() sizes the chat of that pane. With the plan view
 *  above the chat (shell/stack-split.js), the divider sets the plan view's share of the height instead. */
function bindChatDivider(el) {
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const bar = e.currentTarget;
    if (stacked(bar)) {
      const row = bar.parentElement.getBoundingClientRect();
      let pct = stackNow(bar);
      const moveY = (ev) => { pct = stackShare(ev.clientY, row.top, row.height); setStackTop(pct); };
      document.body.classList.add('dragging', 'dragrow'); bar.classList.add('on');
      document.addEventListener('pointermove', moveY);
      document.addEventListener('pointerup', () => {
        document.removeEventListener('pointermove', moveY);
        document.body.classList.remove('dragging', 'dragrow'); bar.classList.remove('on');
        setStackTop(pct, true);
      }, { once: true });
      return;
    }
    // the chat of the pane is right of its divider: its new width runs from the pointer to the chat's right edge
    const C = byId('chat'), right0 = C.getBoundingClientRect().right;
    // in the left pane of two, a chat at its smallest width pushes the line between the panes to the right, so one
    // drag widens the plan view past that width; a drag back puts the line back first
    const push = ctx.panes?.chatPush?.(bar);
    const min = parseFloat(getComputedStyle(C).minWidth) || 320;
    let right = right0;
    const move = (ev) => {
      if (push) { push(ev.clientX + min - right0); right = byId('chat').getBoundingClientRect().right; }
      setChatWidth(right - ev.clientX);
    };
    document.body.classList.add('dragging'); bar.classList.add('on');
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', () => {
      document.removeEventListener('pointermove', move);
      document.body.classList.remove('dragging'); bar.classList.remove('on');
      setChatWidth(ctx.chatW, true);
      if (push) ctx.panes.save?.();
    }, { once: true });
  });
  el.addEventListener('dblclick', (e) => (stacked(e.currentTarget) ? setStackTop(0, true) : setChatWidth(0, true)));
  el.addEventListener('keydown', (e) => {
    if (stacked(e.currentTarget)) {
      if (!/^Arrow(Up|Down)$/.test(e.key)) return;
      e.preventDefault();
      setStackTop(stackNow(e.currentTarget, e.key === 'ArrowUp' ? -40 : 40), true);
      return;
    }
    if (!/^Arrow(Left|Right)$/.test(e.key)) return;
    e.preventDefault();
    setChatWidth(byId('chat').offsetWidth + (e.key === 'ArrowLeft' ? 40 : -40), true);
  });
}
export { bindChatDivider, setChatSel, paintSel, chatPickFromEditor, loadPr, renderLocalTab, renderPrTab, drawBarAction, busy, prAct, closePr, splitPrBody };
