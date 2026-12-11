let ctx;
export function initPrTabs(operations) { ctx = operations; }

// a run report's link to its own PR opens the PR tab here; any other link opens on the web
export function openRunLink(p, url) {
  const same = (a, b) => String(a).replace(/\/+$/, '') === String(b).replace(/\/+$/, '');
  if (p && p.pr && same(p.pr.url, url)) {
    ctx.selected = p.key; ctx.prTab[p.key] = 'pr'; ctx.lastPrDraw = null;
    ctx.renderList(); ctx.renderDetail(true);
  } else window.open(url, '_blank', 'noopener');
}

export const PR_CHIP = { OPEN: 'ok', MERGED: 'merged', CLOSED: 'bad' };
/** Gives the state word of PR pr: open, draft, merged or closed. */
export const prStateWord = (pr) => pr.state === 'MERGED' ? 'merged' : pr.state === 'CLOSED' ? 'closed' : pr.isDraft ? 'draft' : 'open';
/** Gives the big PR number chip ("#900 draft") that starts a row: people find a PR by its number.
 *  The palette rows, the sidebar rows and the run strip use it. */
export const prNumChip = (pr) => {
  const w = prStateWord(pr);
  return '<span class="chip palpr' + (w === 'merged' ? ' merged' : w === 'open' ? ' ok' : '') + '">#' + ctx.esc(String(pr.number)) +
    ' <small>' + w + '</small></span>';
};
export const prChip = (pr) => {
  const draft = pr.isDraft && pr.state === 'OPEN';
  return '<span class="chip ' + (draft ? '' : PR_CHIP[pr.state] || '') + '">' + (pr.state === 'MERGED' ? '✓ ' : '') + 'PR #' + pr.number + ' · ' +
    (draft ? 'draft' : String(pr.state).toLowerCase()) + '</span>';
};

export const saveViewed = () => { try { localStorage.setItem('dash-pr-viewed', JSON.stringify(ctx.prViewed)); } catch {} };

// a run with a worktree and no PR yet: Files shows the worktree's changes against the base, read only
export const localOnly = (p) => !!(p && !p.pr && p.worktree && p.kind !== 'wt');
// the key of a plan's viewed and recheck marks: its PR, or its worktree before the PR exists
export const marksKey = (p) => p.pr ? p.pr.url : 'local:' + p.key;
export const isViewed = (p, f) => (ctx.prViewed[marksKey(p)] || {})[f.path] === f.hash;
// a third mark next to viewed: "recheck" (⚑), a file to come back to. One file is unmarked,
// viewed or to recheck: flagging takes the viewed tick off, ticking viewed takes the flag off.

export const saveRecheck = () => { try { localStorage.setItem('dash-pr-recheck', JSON.stringify(ctx.prRecheck)); } catch {} };
export const isRecheck = (p, f) => !!(ctx.prRecheck[marksKey(p)] || {})[f.path];
export const marksText = (p, files) => {
  const k = files.filter((x) => isRecheck(p, x)).length;
  return files.filter((x) => isViewed(p, x)).length + ' of ' + files.length + ' viewed' + (k ? ' · ⚑ ' + k + ' to recheck' : '');
};

// inBar ('hd'): the switch of the main header and of the Files changed bar, the same in both, at the same place.
// Without inBar: the switch row of a plan with no PR
export const prTabs = (p, tab, inBar) => !p.pr && !ctx.hasChat(p) && !localOnly(p) ? '' : '<div class="prtabs">' + [
  // the plan and its PR are one tab; in the review bar it is the way back, beside ‹ Plan
  // short labels ("Plan #292", "Files 50"); the hover title keeps the full meaning
  (!inBar || p.pr || localOnly(p)) && ['plan', ctx.kindName(p) + (p.pr ? ' <span class="n">#' + p.pr.number + '</span>' : ''),
    ctx.kindName(p) + (p.pr ? ' and PR #' + p.pr.number : '')],
  p.pr && ['files', 'Files' + ((n) => n != null ? ' <span class="n">' + n + '</span>' : '')(
    ctx.prData[p.key] && ctx.prData[p.key].changedFiles != null ? ctx.prData[p.key].changedFiles
      : ctx.prDiff[p.key] && ctx.prDiff[p.key].files ? ctx.prDiff[p.key].files.length : null), 'Files changed in the PR'],
  localOnly(p) && ['files', 'Files' + (ctx.localOn(ctx.prLocal[p.key]) ? ' <span class="n">' + ctx.prLocal[p.key].base.length + '</span>' : ''),
    'Files the run changed in its worktree (no PR yet)'],
].filter(Boolean).map(([id, label, title]) => '<button class="' + (id === tab ? 'on' : '') + '" data-tab="' + id + '" title="' + title + '">' + label + '</button>').join('') + '</div>';
// the Plan / Files switch: it is only in the main header, which stays in Files changed too, so the switch never moves.
// `tab` is the open tab ('plan' or 'files').
export function drawHdTabs(p, tab) {
  ctx.setSelTitle(p);
  const h = ctx.byId('hdtabs');
  if (!h) return;
  // an open plan with no PR gets the switch greyed out: its place in the row stays filled, and the tabs do not move
  h.innerHTML = p && (p.pr || localOnly(p)) ? prTabs(p, tab === 'files' ? 'files' : 'plan', 'hd') : p ? '<div class="prtabs off" title="No PR yet: Files changed opens when the plan has a PR">' +
    '<button class="on" disabled>' + ctx.kindName(p) + '</button><button disabled>Files</button></div>'
    // no plan open: the switch shows greyed, so the open-plan tabs keep their place
    : '<div class="prtabs off" title="No plan open"><button disabled>Plan</button><button disabled>Files</button></div>';
  h.querySelectorAll('[data-tab]').forEach((el) => el.addEventListener('click', () => {
    ctx.prTab[p.key] = el.dataset.tab; ctx.lastPrDraw = null; ctx.renderDetail(false);
  }));
}
export function bindPrTabs(p) {
  ctx.byId('detail').querySelectorAll('[data-tab]').forEach((el) => el.addEventListener('click', () => {
    ctx.prTab[p.key] = el.dataset.tab; ctx.lastPrDraw = null; ctx.renderDetail(false);
  }));
}
