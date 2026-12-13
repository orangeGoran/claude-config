import { icon } from '../../page/js/icons.js';
let ctx;
export function initMergedCard(operations) {
  ctx = operations;
document.addEventListener('click', (e) => {
  const b = e.target.closest && e.target.closest('[data-mcopen]');
  if (!b) return;
  mergedSmall.delete(b.dataset.mcopen);
  mergedOpened.add(b.dataset.mcopen);
  const p = ctx.find(b.dataset.mcopen);
  if (p) paintMergedCard(p);
});
ctx.byId('mergedcard')?.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('.mchead') || e.target.closest('button')) return;
  e.preventDefault();
  const M = ctx.byId('mergedcard'), r = M.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
  const move = (ev) => { mergedPos = { x: ev.clientX - dx, y: ev.clientY - dy }; placeMergedCard(); };
  document.body.classList.add('notedrag');
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', () => {
    document.removeEventListener('pointermove', move);
    document.body.classList.remove('notedrag');
    try { localStorage.setItem('dash-merged-pos', JSON.stringify(mergedPos)); } catch {}
  }, { once: true });
});
window.addEventListener('resize', placeMergedCard);
// the card follows a window resize across 600 px with no reload (no listener in Safari before 14: the next paint follows)
const narrowList = globalThis.matchMedia ? globalThis.matchMedia(MERGED_NARROW) : null;
if (narrowList && typeof narrowList.addEventListener === 'function') narrowList.addEventListener('change', () => {
  const p = ctx.selected && ctx.find(ctx.selected);
  paintMergedCard(p || null);
});
}

// --- merged card ---
// When the open plan's PR is merged, a card on the right says so and offers the git step that is
// left (remove the worktree and the auto/ branch) and "Okay, close", which closes the tab. A plan
// whose card you closed keeps it closed (kept in this browser). On a window of 600 px or less the card
// starts hidden, and the Merged card button in the merged line shows it.
const MERGED_CARD_DAYS = 7;
/** True when the merged card shows for p: its PR is merged, you did not close the card, and the
 *  worktree is still on disk or the merge is at most MERGED_CARD_DAYS old (old plans stay quiet). */
export function mergedCardShows(p, closed, now) {
  if (!p || !p.pr || p.pr.state !== 'MERGED' || closed.has(p.key)) return false;
  const at = Date.parse(p.pr.mergedAt || '');
  return !!p.worktree || (!isNaN(at) && now - at < MERGED_CARD_DAYS * 86400000);
}
const mergedClosed = new Set();
try { for (const k of JSON.parse(localStorage.getItem('dash-merged-ok') || '[]')) mergedClosed.add(k); } catch {}
const mergedOut = {};   // the cleanup output per plan key, shown in the card
let mergedBusy = null;  // the key whose cleanup runs now
const mergedSmall = new Set();   // plans whose card you hid with –, until the page reloads
const mergedOpened = new Set();   // plans whose card you showed with Merged card (on any width), so it stays open on a narrow window, until the page reloads
/** The media query of a narrow window (the same as narrow() in activity-bar.js): there the card starts hidden. */
export const MERGED_NARROW = '(max-width:600px)';
/** True when the merged card of key stays hidden: you hid it with –, or the window is narrow and you
 *  did not show it with Merged card. small and opened are sets of plan keys; narrow is a boolean. */
export function mergedCardHidden(key, small, opened, narrow) { return small.has(key) || (!!narrow && !opened.has(key)); }
/** True when the window is narrow (MERGED_NARROW). False where matchMedia does not exist. */
const mergedNarrow = () => !!(globalThis.matchMedia && globalThis.matchMedia(MERGED_NARROW).matches);
/** Gives the merged line of a plan, worktree or upgrade run whose PR is merged (empty otherwise):
 *  the base and time of the merge, the "Merged card" button and the GitHub link. All detail views use it. */
export const mergedLine = (p) => p && p.pr && p.pr.state === 'MERGED' ? '<div class="mergedline"><span>' + icon('check') + 'PR #' + p.pr.number +
  ' was merged into <code>' + ctx.esc(p.pr.base || '?') + '</code>' + (p.pr.mergedAt ? ' on ' + ctx.esc(new Date(p.pr.mergedAt).toLocaleString()) : '') +
  '</span>' + mergedCardButton(p) + '<a href="' + ctx.escA(p.pr.url) + '" target="_blank" rel="noopener" title="Open the PR on GitHub">' + ctx.GITHUB_SVG + ' GitHub</a></div>' : '';
/** Gives the "Merged card" button for the plan's merged line: it shows the card again after – hid it. */
const mergedCardButton = (p) => mergedCardShows(p, mergedClosed, Date.now())
  ? '<button class="mini" data-mcopen="' + ctx.escA(p.key) + '" title="Show the merged card: clean up, or close the plan">Merged card</button>' : '';
export function paintMergedCard(p) {
  const M = ctx.byId('mergedcard');
  if (!M) return;
  if (!mergedCardShows(p, mergedClosed, Date.now())) { M.hidden = true; M.dataset.sig = ''; return; }
  const canClean = p.kind !== 'wt' && p.hasPipeline && p.worktree;
  const out = mergedOut[p.key], small = mergedCardHidden(p.key, mergedSmall, mergedOpened, mergedNarrow());
  const sig = [p.key, p.pr.number, canClean, mergedBusy === p.key, out ? out.text : '', small].join('|');
  if (M.dataset.sig === sig && !M.hidden) return;
  M.dataset.sig = sig;
  // made small: the card goes away, and the "Merged card" button in the plan's merged line brings it back
  if (small) { M.hidden = true; return; }
  M.innerHTML = '<div class="mchead"><h3>' + icon('check') + 'PR #' + ctx.esc(String(p.pr.number)) + ' is merged</h3>' +
      '<button class="mcmin" id="mcMin" title="Hide the card to read the plan under it. The Merged card button in the merged line shows it again." aria-label="Hide the card">–</button></div>' +
    '<div class="mcname">' + ctx.esc(ctx.projLook(p.project).short) + ' · ' + ctx.esc(ctx.tabTitle(p)) + '</div>' +
    '<div class="dim">Into <code>' + ctx.esc(p.pr.base || '?') + '</code>' +
      (p.pr.mergedAt ? ' · ' + ctx.esc(new Date(p.pr.mergedAt).toLocaleString()) : '') + '</div>' +
    (canClean ? '<div class="dim" title="' + ctx.escA('Removes the worktree and the branch auto/' + p.slug + '. The run report stays. It refuses when the worktree has changes that are not committed.') +
        '">The worktree and its branch are still on this Mac.</div>'
      : p.kind === 'wt' ? '<div class="dim">Remove this worktree by hand when you no longer need it.</div>'
      : p.kind === 'upgrade' ? '<div class="dim">The chat of this upgrade run moves to the archived list.</div>'
      : '<div class="dim">Nothing left to clean up on this Mac.</div>') +
    (out ? '<pre class="' + (out.ok ? '' : 'bad') + '">' + ctx.esc(out.text) + '</pre>' : '') +
    '<div class="crow">' +
      (canClean ? '<button id="mcClean" title="Removes the worktree and its auto/ branch; the run report stays"' +
        (mergedBusy === p.key ? ' disabled>' + icon('wait') + 'Cleaning up…' : '>' + icon('clean') + 'Clean up') + '</button>' : '') +
      '<button class="primary" id="mcOk" title="' + (p.kind === 'upgrade' ? 'Closes this card and the tab of the upgrade run.' : 'Closes this card and the plan\u2019s tab. The plan stays in done/.') + '">Okay, close</button></div>';
  M.hidden = false;
  placeMergedCard();
  ctx.byId('mcMin')?.addEventListener('click', () => { mergedSmall.add(p.key); mergedOpened.delete(p.key); paintMergedCard(p); });
  ctx.byId('mcOk')?.addEventListener('click', () => mergedOkay(p.key));
  ctx.byId('mcClean')?.addEventListener('click', () => mergedCleanup(p));
}
// Drag the card by its title row. The place is kept in this browser (localStorage dash-merged-pos);
// until you move it, the card stays at its CSS place (top right, left of the chat).
let mergedPos = null;
try { mergedPos = JSON.parse(localStorage.getItem('dash-merged-pos') || 'null'); } catch {}
/** Puts the merged card at the place you dragged it to, kept inside the window (noteClamp). */
export function placeMergedCard() {
  const M = ctx.byId('mergedcard');
  if (!M || M.hidden || !mergedPos) return;
  const at = ctx.noteClamp(mergedPos.x, mergedPos.y, M.offsetWidth, M.offsetHeight, window.innerWidth, window.innerHeight);
  M.style.left = at.x + 'px'; M.style.top = at.y + 'px'; M.style.right = 'auto';
}
/** Closes the merged card of key for good, and closes its tab (or the plan when it has no tab). */
function mergedOkay(key) {
  mergedClosed.add(key);
  try { localStorage.setItem('dash-merged-ok', JSON.stringify([...mergedClosed].slice(-300))); } catch {}
  ctx.byId('mergedcard').hidden = true;
  if (ctx.shownTabs().includes(key)) ctx.closeSession(key);
  else if (ctx.selected === key) ctx.goHome();
}
/** Runs the project's --cleanup for p (worktree + auto/ branch; the run report stays) and shows its output in the card. */
async function mergedCleanup(p) {
  if (mergedBusy) return;
  mergedBusy = p.key; paintMergedCard(p);
  let r;
  try {
    r = await ctx.answer(await fetch('/api/cleanup', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project: p.project, slug: p.slug, artifacts: false }) }));
  } catch (e) { r = { ok: false, output: 'The dashboard server did not answer: ' + e.message }; }
  mergedOut[p.key] = { ok: !!r.ok, text: r.output || (r.ok ? 'Cleaned up.' : r.error || 'The cleanup failed.') };
  mergedBusy = null;
  const now = ctx.find(p.key);
  if (ctx.selected === p.key && now) paintMergedCard(now);
  ctx.refresh();
}
// --- end merged card ---
