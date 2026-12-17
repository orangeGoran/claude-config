import { icon } from '../icons.js';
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
  return '<span class="chip ' + (draft ? '' : PR_CHIP[pr.state] || '') + '">' + (pr.state === 'MERGED' ? icon('check') : '') + 'PR #' + pr.number + ' · ' +
    (draft ? 'draft' : String(pr.state).toLowerCase()) + '</span>';
};

export const saveViewed = () => { try { localStorage.setItem('dash-pr-viewed', JSON.stringify(ctx.prViewed)); } catch {} };

// a run with a worktree and no PR yet: Files shows the worktree's changes against the base, read only.
// A project chat (kind 'chat') works in the repo root: Files shows the files that the chat changed, read only
export const localOnly = (p) => !!(p && !p.pr && (p.worktree || p.kind === 'chat') && p.kind !== 'wt');
/** Gives true when the project chat p fills the middle of its pane (the chat under its title strip). Its Files view keeps
 *  the chat at the right, with the divider, as the plan view does. */
export const chatMid = (p) => !!p && p.kind === 'chat' && ctx?.prTab?.[p.key] !== 'files';
// the key of a plan's viewed and recheck marks: its PR, or its worktree before the PR exists
export const marksKey = (p) => p.pr ? p.pr.url : 'local:' + p.key;
export const isViewed = (p, f) => (ctx.prViewed[marksKey(p)] || {})[f.path] === f.hash;
// a third mark next to viewed: "recheck" (⚑), a file to come back to. One file is unmarked,
// viewed or to recheck: flagging takes the viewed tick off, ticking viewed takes the flag off.

export const saveRecheck = () => { try { localStorage.setItem('dash-pr-recheck', JSON.stringify(ctx.prRecheck)); } catch {} };
export const isRecheck = (p, f) => !!(ctx.prRecheck[marksKey(p)] || {})[f.path];
export const marksText = (p, files) => {
  const k = files.filter((x) => isRecheck(p, x)).length;
  return files.filter((x) => isViewed(p, x)).length + ' of ' + files.length + ' viewed' + (k ? ' · ' + icon('flag') + k + ' to recheck' : '');
};

// the switch row of a plan with no PR (a Plan tab, and Files for a run with a worktree)
export const prTabs = (p, tab) => !p.pr && !ctx.hasChat(p) && !localOnly(p) ? '' : '<div class="prtabs">' + [
  // the plan and its PR are one tab; short labels ("Plan #292", "Files 50"); the hover title keeps the full meaning
  ['plan', ctx.kindName(p) + (p.pr ? ' <span class="n">#' + p.pr.number + '</span>' : ''), ctx.kindName(p) + (p.pr ? ' and PR #' + p.pr.number : '')],
  (p.pr || localOnly(p)) && ['files', filesLabel(p), filesTitle(p)],
].filter(Boolean).map(([id, label, title]) => '<button class="' + (id === tab ? 'on' : '') + '" data-tab="' + id + '" title="' + title + '">' + label + '</button>').join('') + '</div>';
/** Gives the count of changed files of plan p ("9"), or null while it is not known. */
const filesCount = (p) => p.pr
  ? (ctx.prData[p.key] && ctx.prData[p.key].changedFiles != null ? ctx.prData[p.key].changedFiles
    : ctx.prDiff[p.key] && ctx.prDiff[p.key].files ? ctx.prDiff[p.key].files.length : null)
  : p.kind === 'chat' ? ((L) => L && L.d.ok && !L.d.none ? L.base.length : null)(ctx.prLocal[p.key])
  : ctx.localOn(ctx.prLocal[p.key]) ? ctx.prLocal[p.key].base.length : null;
/** Gives the label of the Files button of plan p: "Files" and the count when it is known. */
const filesLabel = (p) => 'Files' + ((n) => n != null ? ' <span class="n">' + n + '</span>' : '')(filesCount(p));
/** Gives the hover title of the Files button of plan p. */
const filesTitle = (p) => p.pr ? 'Files changed in PR #' + p.pr.number : p.kind === 'chat'
  ? 'Files this chat changed in the repo root, compared with the last commit before the chat started' : 'Files the run changed in its worktree (no PR yet)';
/**
 * Gives the HTML of the Files button of the plan view: it opens Files changed of plan p (its PR, or its worktree before
 * the PR exists). Gives '' when plan p has no files to show. bindPrTabs() binds its click (data-tab="files").
 */
export const filesBtn = (p) => p && (p.pr || localOnly(p)) ? '<button type="button" data-v="filesBtn" class="filesbtn" data-tab="files" title="' + filesTitle(p) + '">' + filesLabel(p) + '</button>' : '';
/**
 * Shows the open plan p in the window title and puts the file count on the Files button of the plan view, when the
 * count arrives after the view `v` was drawn. p is null when no plan is open.
 */
export function drawHdTabs(p, v = ctx.view) {
  ctx.setSelTitle(p);
  const b = p && v.$('filesBtn');
  if (b && (p.pr || localOnly(p))) {
    const label = filesLabel(p);
    if (b.innerHTML !== label) b.innerHTML = label;
  }
}
/** Binds the tab buttons (data-tab) of plan p in the view `v`: a click opens that tab of p in the same view. */
export function bindPrTabs(p, v = ctx.view) {
  v.root.querySelectorAll('[data-tab]').forEach((el) => el.addEventListener('click', () => {
    ctx.prTab[p.key] = el.dataset.tab; v.prDraw = null; ctx.renderDetail(false, v);
  }));
}
