import { scopeHas } from '../shell/scope.js';
import { esc } from '../text.js';
import { mdState, inline } from '../markdown.js';
import { starting, inLine, notStarted, dotClass, autoChips, matchesQ, markHits } from './plan-rows.js';
import { planIssues } from '../../../features/chat/stream.js';
import { setPage } from '../shell/router.js';
import { icon } from '../icons.js';
import { chatMid } from '../pr/tabs.js';

let ctx, byId, closeLog, renderList, renderEmptyDetail, renderDetail, outOf, STATUSES, escA, projPill, picked, queuedLabel, find, scoutAct, renderBar;
export function initBoard(value) {
  ctx = value;
  ({ byId, closeLog, renderList, renderEmptyDetail, renderDetail, outOf, STATUSES, escA, projPill, picked, queuedLabel, find, scoutAct, renderBar } = ctx);
}

// --- Board: every plan of the header pick (all projects, one project or one group) in one column, by where it stands. Every column fills in by itself:
// from the run, the PR, archiving and the validation rounds. The sidebar is hidden (the board is the list), and
// a card opens its plan in a panel beside the board (#detail), so the board stays in view. The filters, the
// search box and the launch queue sit in the board's own toolbar.
/** Gives the Board filters { tag, archived } from the saved JSON text: a string and a boolean only. Bad text gives the defaults. */
function boardFLoad(text) {
  const f = { tag: '', archived: false };
  let v;
  try { v = JSON.parse(text); } catch { return f; }
  if (!v || typeof v !== 'object') return f;
  if (typeof v.tag === 'string') f.tag = v.tag;
  if (typeof v.archived === 'boolean') f.archived = v.archived;
  return f;
}
export let boardF = { tag: '', archived: false };
try { boardF = boardFLoad(localStorage.getItem('dash-board-f') || '{}'); } catch {}
const saveBoardF = () => { try { localStorage.setItem('dash-board-f', JSON.stringify(boardF)); } catch {} };
const BOARD_COLS = [
  ['proposed', 'Proposed', 'Found by the scout (apps/scout/scout.mjs). Confirm starts /skill-1-plan in a new chat; Dismiss archives it.'],
  ['backlog', 'Backlog', 'Not ready yet: no validation round, or its status says in refinement, waiting or parked.'],
  ['ready', 'Ready', 'Validated and not started. Tick queue, then ▶ Launch queued.'],
  ['running', 'Running', 'Starting, running now, or launched and still in progress.'],
  ['needs', 'Needs you', 'The run stopped and waits for your review, or the chat asks for a permission.'],
  ['failed', 'Failed', 'Did not start, or stopped blocked or failed.'],
  ['done', 'Done', 'PR merged or plan archived in the last 14 days. Tick archived for older ones.'],
];
const DONE_MAX = 40, DAY = 864e5, RECENT = 14 * DAY;
const NOT_READY = new Set(['proposed', 'in-refinement', 'waiting-on-external', 'parked']);
// the date a plan file name starts with (20261116-150648-…), or null
const slugDate = (slug) => { const m = /^(\d{4})(\d{2})(\d{2})-/.exec(slug); return m ? new Date(+m[1], m[2] - 1, +m[3]) : null; };
const doneAt = (p) => (p.pr && p.pr.mergedAt && Date.parse(p.pr.mergedAt)) || (slugDate(p.slug) || 0).valueOf();
// first match wins: a merged plan is done even if its old run report still says "waiting on you"
export const boardCol = (p) => p.archived || (p.pr && p.pr.state === 'MERGED') ? 'done'
  : p.status === 'proposed' && !p.live && !starting(p) && !inLine(p) && !p.run ? 'proposed'
  : p.live || starting(p) || inLine(p) || outOf(p) === 'running' ? 'running'
  : notStarted(p) || outOf(p) === 'failed' ? 'failed'
  : outOf(p) === 'needs-you' || p.chatWaits ? 'needs'
  : !NOT_READY.has(p.status) && (p.status === 'ready' || p.validations) ? 'ready' : 'backlog';
/**
 * Gives the counts of the Plans icon for the plans of the project pick (scopeHas): { needs, asks, running }. needs: the plans
 * in the Board column Needs you (a run that waits for your review, or a chat that asks for a permission); asks: those whose
 * chat asks; running: the plans in the Board column Running (live, starting, in the launch line or between sessions).
 */
export function plansWaiting(plans, projScope, state) {
  const mine = (plans || []).filter((p) => scopeHas(projScope, p.project, state));
  const needs = mine.filter((p) => boardCol(p) === 'needs');
  return { needs: needs.length, asks: needs.filter((p) => p.chatWaits > 0).length, running: mine.filter((p) => boardCol(p) === 'running').length };
}
/**
 * Draws the count of plans that wait for you on the Plans icon (#plansN): red when a chat asks, else the accent color.
 * While a plan of the pick runs, the three working dots under the icon (#plansBusy) show it, as on the 💬 icon.
 */
export function drawPlansBtn() {
  if (!ctx) return;
  const n = plansWaiting(ctx.plans, ctx.projScope, ctx.state);
  const el = byId('plansN'), btn = byId('actPlans');
  if (el) { el.textContent = n.needs ? String(n.needs) : ''; el.className = 'chip ' + (n.asks ? 'bad' : 'unread'); el.hidden = !n.needs; }
  const busy = byId('plansBusy');
  if (busy) busy.hidden = !n.running;
  if (btn) btn.title = 'Plans' + (n.needs ? ': ' + n.needs + ' wait for you' + (n.asks ? ' (' + n.asks + ' ask for a permission)' : '') : '') +
    (n.running ? ' · ' + n.running + ' running' : '') + ' · show or hide the plan list (⌘B; Ctrl+B on Windows and Linux)';
}
// the board hides the sidebar; #detail shows only while a card's plan is open beside it
export function applyView() {
  const { boardOn, selected } = ctx;
  document.body.classList.toggle('boardview', boardOn);
  document.body.classList.toggle('bpanel', boardOn && !!selected);
  byId('board').hidden = !boardOn;
  byId('detail').hidden = boardOn && !selected;
  const b = byId('boardBtn');
  b.classList.toggle('on', boardOn); b.setAttribute('aria-pressed', String(boardOn));
  byId('bpClose').hidden = !(boardOn && selected);
  byId('boardExit').hidden = !boardOn;   // the Board button is in the ⋯ menu: the way out stays in the header row
  // an open project chat takes the middle: its transcript fills the main area, under its title strip (not in its Files view)
  document.body.classList.toggle('chatmid', !boardOn && chatMid(find(selected)));
  ctx.renderChatSide?.();   // the Chats side view marks the open row
}
export function showBoard(on) { ctx.boardOn = on; applyView(); renderBoard(); }
export function openBoard() {
  setPage('dashboard');   // the Board is a view of the Dashboard: from Insights it switches back
  closeLog(); ctx.selected = null; ctx.boardOn = true;
  renderList(); renderEmptyDetail(); showBoard(true);
}
export function leaveBoard() { ctx.boardOn = false; ctx.selected = null; applyView(); renderList(); renderEmptyDetail(); }
export function openFromBoard(key) {
  if (ctx.selected === key) return;
  ctx.selected = key; ctx.tabPreviewNext = true; applyView(); renderDetail(true); renderBoard();
}
const boardCard = (p, col) => {
  const { selected } = ctx;
  // a held plan cannot launch (POST /api/launch answers 409 for the whole batch): no queue box for it
  const noQueue = p.live || starting(p) || inLine(p) || p.worktree || p.hold;
  const own = STATUSES.includes(p.status) && p.status !== 'ready' ? '<span class="chip st">' + esc(p.status) + '</span>' : '';
  const unval = (col === 'backlog' || col === 'ready') && !p.validations ? '<span class="chip" title="No validation round in .validations yet">not validated</span>' : '';
  const d = slugDate(p.slug);
  const when = d ? d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '';
  // #123 in a title links to the card's own repo, not to the repo of the plan open in the panel
  const keep = mdState.issues; mdState.issues = planIssues(p.project, p.issuesUrl);
  const title = inline(p.title);
  mdState.issues = keep;
  // an article, not a button: it holds links and the queue box (a button may not hold controls)
  return '<article class="bcard ' + dotClass(p) + (p.key === selected ? ' sel' : '') + '" data-go="' + escA(p.key) + '" tabindex="0"' +
    ' aria-label="' + escA(p.title + ', ' + p.project) + '"' + (p.key === selected ? ' aria-current="true"' : '') + '>' +
    '<div class="bctop">' + projPill(p.project) + '<span class="bcfile" title="' + escA(p.file) + '">' + esc(when) + '</span></div>' +
    '<div class="bctitle">' + title + '</div>' +
    '<div class="chiprow">' + own + unval + p.tags.map((t) => '<span class="chip">' + esc(t) + '</span>').join('') + autoChips(p) + '</div>' +
    (col === 'ready' ? '<div class="bcacts"><label title="' + (p.hold ? 'Held: click ▶ Release first' : noQueue ? 'It has a worktree or runs already' : 'Queue it for ▶ Launch queued') +
      '"><input type="checkbox" data-bq="' + escA(p.key) + '"' + (picked.has(p.key) ? ' checked' : '') + (noQueue ? ' disabled' : '') + '> queue</label></div>' : '') +
    (col === 'proposed' ? '<div class="bcacts"><button class="mini primary" data-sc="confirm" data-k="' + escA(p.key) +
      '" title="Start /skill-1-plan in a new chat that turns this proposal into a plan">' + icon('check') + 'Confirm</button>' +
      '<button class="mini" data-sc="dismiss" data-k="' + escA(p.key) + '" title="Archive it. The scout proposes it again only if it gets 2× worse.">' + icon('x') + 'Dismiss</button></div>' : '') +
    '</article>';
};
export function renderBoard() {
  const { boardOn, plans, projScope, state } = ctx;
  const b = byId('board');
  if (!boardOn || !b) return;
  const q = byId('q').value.toLowerCase();
  // archived plans: the last 14 days always, older ones when asked for or found by the search (as in the sidebar)
  const now = Date.now();
  const shownArch = (p) => !p.archived || boardF.archived || q || now - doneAt(p) < RECENT;
  // the Board follows the header picker
  const base = plans.filter((p) => scopeHas(projScope, p.project, state) && shownArch(p) && (!q || matchesQ(p, q)));
  const tags = [...new Set([...base.flatMap((p) => p.tags), boardF.tag].filter(Boolean))].sort();
  const list = base.filter((p) => !boardF.tag || p.tags.includes(boardF.tag));
  const cols = Object.fromEntries(BOARD_COLS.map(([id]) => [id, []]));
  for (const p of list) cols[boardCol(p)].push(p);
  // newest first; a live run before one that only waits; Done by when it was merged
  for (const id in cols) cols[id].sort((x, y) => (y.live - x.live) || y.slug.localeCompare(x.slug));
  cols.done.sort((x, y) => doneAt(y) - doneAt(x));
  const tagOpts = '<option value="">All tags</option>' + tags.map((t) => '<option' + (boardF.tag === t ? ' selected' : '') + '>' + esc(t) + '</option>').join('');
  const filtered = boardF.tag || q;
  const pickName = projScope.startsWith('group:') ? projScope.slice(6) : projScope;
  const bar = '<div class="bbar">' +
    '<input id="bq" type="search" autocomplete="off" spellcheck="false" placeholder="' +
      escA(pickName ? 'search in ' + pickName + '…' : 'search plans, archived too…') + '" aria-label="Search plans" value="' + escA(byId('q').value) + '">' +
    '<select id="bfTag" aria-label="Tag">' + tagOpts + '</select>' +
    '<label title="Archived plans older than 14 days"><input type="checkbox" id="bfArch"' + (boardF.archived ? ' checked' : '') + '> older archived</label>' +
    (filtered ? '<button class="mini" id="bfClear">' + icon('x') + 'clear filters</button>' : '') +
    '<span class="dim">' + list.length + ' plan' + (list.length === 1 ? '' : 's') + '</span>' +
    '<span style="flex:1"></span><span class="dim" id="bqcount">' + esc(queuedLabel()) + '</span>' +
    '<button class="primary" id="bLaunch"' + (picked.size ? '' : ' disabled') + '>' + icon('play') + 'Launch queued</button></div>';
  const colHtml = BOARD_COLS.map(([id, name, why]) => {
    const all = cols[id], shown = id === 'done' ? all.slice(0, DONE_MAX) : all;
    return '<div class="bcol ' + id + '" data-col="' + id + '"><div class="bchead" title="' + escA(why) + '">' + name +
      ' <span class="n">' + all.length + '</span></div><div class="bclist">' +
      (shown.length ? shown.map((p) => boardCard(p, id)).join('') : '<div class="bcempty">' + (id === 'needs' ? 'Nothing waits for you.' : id === 'proposed' ? 'No proposals.' : 'None') + '</div>') +
      (all.length > shown.length ? '<div class="bcempty">+ ' + (all.length - shown.length) + ' older. Search to find them.</div>' : '') +
      '</div></div>';
  }).join('');
  // keep the scroll places and the search box's focus through a repaint (it runs every few seconds)
  const old = b.querySelector('.bcols');
  const sx = old ? old.scrollLeft : 0;
  const sy = old ? [...old.querySelectorAll('.bclist')].map((l) => l.scrollTop) : [];
  const typing = document.activeElement && document.activeElement.id === 'bq' ? document.activeElement.selectionStart : null;
  b.innerHTML = bar + '<div class="bcols">' + colHtml + '</div>';
  const cw = b.querySelector('.bcols');
  markHits(cw, q);   // the searched text is marked on the cards
  cw.scrollLeft = sx;
  cw.querySelectorAll('.bclist').forEach((l, i) => { l.scrollTop = sy[i] || 0; });
  if (typing != null) { const i = byId('bq'); i.focus(); i.setSelectionRange(typing, typing); }

  byId('bq').addEventListener('input', (e) => { byId('q').value = e.target.value; renderList(); renderBoard(); });
  byId('bfTag').addEventListener('change', (e) => { boardF.tag = e.target.value; saveBoardF(); renderBoard(); });
  byId('bfArch').addEventListener('change', (e) => { boardF.archived = e.target.checked; saveBoardF(); renderBoard(); });
  byId('bfClear')?.addEventListener('click', () => {
    boardF.tag = ''; saveBoardF();
    if (q) { byId('q').value = ''; renderList(); }
    renderBoard();
  });
  byId('bLaunch').addEventListener('click', () => byId('launchbtn').click());
  b.querySelectorAll('.bcard').forEach((el) => {
    // a link in the title (an issue) and the queue box do their own thing, not open the plan
    el.addEventListener('click', (e) => { if (!e.target.closest('a, label, button, input')) openFromBoard(el.dataset.go); });
    el.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target === el) { e.preventDefault(); openFromBoard(el.dataset.go); }
    });
  });
  b.querySelectorAll('[data-sc]').forEach((el) => el.addEventListener('click', () => {
    const p = find(el.dataset.k);
    if (p) scoutAct(p, el.dataset.sc);
  }));
  b.querySelectorAll('[data-bq]').forEach((el) => el.addEventListener('change', () => {
    el.checked ? picked.add(el.dataset.bq) : picked.delete(el.dataset.bq);
    renderBar(); renderList(); renderBoard();
  }));
}
