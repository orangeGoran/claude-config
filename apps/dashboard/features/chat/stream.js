import { icon } from '../../page/js/icons.js';
import { paintEarlier } from './earlier.js';
import { ownerStepsHtml, ownerStepsKey, loadOwnerSteps } from './owner-steps.js';
import { commitOfferHtml, commitOfferKey, commitOfferSent } from './commit-offer.js';
import { spinnerVerb, VERB_MS } from './spinner-verbs.js';
import { toEnd, stayPut } from './follow.js';
import { liveBlocks } from './landing.js';
let ctx;
let chatQs, byId, escA, esc, projLook, Boolean, mdState, isEventMsg, md, localOnly, chatNoPlan, paintSend, paintContext, paintIdle, find, mdLive, stopIfNotReady, post, chatWho, chatDraft, setReady, clearHint, chatImgs, keepTab, chatHistPush, paintImgs, paintSel, linkCardsHtml;
export function initChatStream(operations) {
  ctx = operations;
  ({ chatQs, byId, escA, esc, projLook, Boolean, mdState, isEventMsg, md, localOnly, chatNoPlan, paintSend, paintContext, paintIdle, find, mdLive, stopIfNotReady, post, chatWho, chatDraft, setReady, clearHint, chatImgs, keepTab, chatHistPush, paintImgs, paintSel, linkCardsHtml } = operations);
  setInterval(() => document.querySelectorAll('#runstrip .rtime[data-since]').forEach((el) => {
    const txt = runningFor(el.dataset.since);
    if (txt && el.textContent !== txt) el.textContent = txt;
  }), 20000);
  // the verb of the working line changes by itself, also while no new event paints the chat
  setInterval(() => document.querySelectorAll('.cwork .cverb').forEach((el) => { el.textContent = spinnerVerb() + '…'; }), VERB_MS);
}
/** Loads messages of the chat `c`: 'init' the last page, 'old' the page before the first one shown, 'new' what changed at the end. */
async function chatLoad(c, how) {
  if (!c || !c.live || (how === 'old' && (c.loadingOld || c.first <= 0))) return;
  // one reload of the end at a time: an older answer landing last would undo a newer one
  if (how !== 'old') {
    if (c.loading) { c.again = c.again === 'init' || how === 'init' ? 'init' : 'new'; return; }
    c.loading = true;
    try { await chatLoadEnd(c, how); } finally { c.loading = false; }
    if (c.live && c.again) { const next = c.again; c.again = null; chatLoad(c, next); }
    return;
  }
  return chatLoadEnd(c, how);
}
async function chatLoadEnd(c, how) {
  // an earlier session (c.view) does not change: only the live session loads its new end
  if (how === 'new' && c.view) return;
  let q = c.view ? '&view=' + encodeURIComponent(c.view) : '';
  const was = { first: c.first, session: c.session };
  if (how === 'old') { c.loadingOld = true; q += '&before=' + c.first; }
  if (how === 'new' && c.session) {
    // from the first tool call still waiting for its result, else from the end
    let from = c.total;
    for (let i = Math.max(c.first, c.total - 300); i < c.total; i++)
      if (c.items[i] && c.items[i].k === 'tool' && !c.items[i].done) { from = i; break; }
    // a slash command's selection is written after the command, and the server puts it on the command's bubble
    let y = c.total - 1;
    while (y >= c.first && c.items[y] && c.items[y].k === 'note') y--;
    if (y >= c.first && c.items[y] && c.items[y].k === 'you' && !(c.items[y].sel || []).length
      && c.items[y].text.startsWith('/')) from = Math.min(from, y);
    q = '&from=' + from;
  }
  const r = await fetch('/api/chat/history?' + chatQs(c.p) + q)
    .then((x) => x.json()).catch(() => null);
  if (how === 'old') c.loadingOld = false;
  if (!c.live || !r) return;
  // the owner stepped to another session while this page loaded: its own load paints
  if (!!r.view !== !!c.view || (r.view && r.session !== c.view)) return;
  if (how !== 'init' && r.session !== c.session) { if (how === 'old') chatLoad(c, 'init'); else c.again = 'init'; return; }
  if (how === 'old' && (c.first !== was.first || c.session !== was.session)) return;   // the list was redrawn meanwhile
  c.landed = Math.max(c.landed || 0, r.landed || 0);
  const L = c.$('clog'), box = c.$('citems');
  const atEnd = c.follow !== false;
  const html = (list) => list.map((it) => { c.items[it.i] = it; return chatItemHtml(it, c); }).join('');
  if (how !== 'old') c.tail = r.total - 1;   // the newest item: only it shows its preview open
  if (how === 'init') {
    c.session = r.session; c.items = {}; c.first = r.first; c.total = r.total; c.land = [];
    box.innerHTML = html(r.items);
    toEnd(c, L);
  } else if (how === 'old') {
    const h = L.scrollHeight;
    c.first = r.first;
    box.insertAdjacentHTML('afterbegin', html(r.items));
    L.scrollTop += L.scrollHeight - h;
  } else {
    box.querySelector('.askempty')?.remove();
    [...box.children].forEach((el) => { if (+el.dataset.i >= r.first) el.remove(); });
    for (let i = r.first; i < c.total; i++) delete c.items[i];
    box.insertAdjacentHTML('beforeend', html(r.items));
    c.total = r.total;
    closeOldSteps(box, c);
    if (atEnd) L.scrollTop = L.scrollHeight;
  }
  box.querySelectorAll('.amsg.agent pre:not([data-cp])').forEach((pre) => {
    pre.dataset.cp = '1';
    const w = document.createElement('div');
    w.className = 'cpre';
    pre.replaceWith(w);
    w.append(pre);
    w.insertAdjacentHTML('beforeend', '<button class="ccopy ccode" data-copycode="1" title="Copy this block" aria-label="Copy this block">' + icon('copy', 'solo') + '</button>');
  });
  c.$('cmore').textContent = c.first > 0 ? 'Scroll up for earlier messages' : '';
  if (!c.total) box.innerHTML = '<div class="dim askempty">No messages in this session yet.</div>';
  // a sent message leaves the live area once the session log has it; when the agent is idle, it has read them all
  const said = Object.values(c.items).filter((it) => it.k === 'you');
  c.sent = c.sent.filter((s) => !(s.ok && !c.st.busy) && !said.some((it) => sentLanded(s, it)));
  paintLive(c);
}
// True when the log message `it` is the sent message `s`. The spaces are compared loosely: the log
// writes "/cmd\n\nargs" as "/cmd args", so an exact compare kept the bubble at the bottom for good.
function sentLanded(s, it) {
  const flat = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  return it.i >= s.from && flat(it.text) === flat(s.text);
}
// Give the HTML of the chat's session tabs: one button per tab, the open one (`on`) pressed.
// Gives '' when there is one tab and it is open, so the row stays hidden. `busy` disables every tab.
// A tab whose claude works (`t.working`) gets a dot, one that asks for a permission (`t.asks`) a "?",
// and with two or more working tabs the row ends with their count. A copy tab gets a × that closes it.
function chatTabsHtml(tabs, on, busy, runWord = 'run') {
  if (tabs.length < 2 && tabs.some((t) => t.id === on)) return '';
  const working = tabs.filter((t) => t.working).length;
  return tabs.map((t) => {
    const id = String(t.id), open = id === on;
    const state = t.asks ? '\nAsks for a permission: open this tab to answer.' : t.working ? '\nThe agent works in this tab.' : '';
    const title = 'Session ' + id + (t.last ? '\nLast message: ' + String(t.last) : '') + (t.at ? '\nLast change: ' + new Date(t.at).toLocaleString() : '') + state;
    const mark = t.asks ? '<span class="ctabask" aria-label="asks">?</span> ' : t.working ? '<span class="ctabdot" aria-label="working">' + icon('dot', 'solo') + '</span> ' : '';
    return '<button class="ctab' + (open ? ' on' : '') + '" data-id="' + escA(id) + '" aria-pressed="' + open + '"' + (busy ? ' disabled' : '') +
      ' title="' + escA(title) + '">' + mark + esc((t.kind === 'run' ? runWord + ' ' : 'copy ') + id.slice(0, 8)) +
      (t.kind === 'copy' && !busy ? ' <span class="ctabx" data-close="' + escA(id) + '" role="button" aria-label="Close this copy" title="Close this copy">×</span>' : '') + '</button>';
  }).join('') + (working > 1 ? '<span class="ctabsn">' + working + ' working</span>' : '');
}
// Tell if two paints of the tab row differ only in their tooltips (title), so the buttons can stay.
function tabsTitlesOnly(was, now) {
  const noTitles = (h) => String(h || '').replace(/ title="[^"]*"/g, '');
  return !!was && was !== now && noTitles(was) === noTitles(now);
}
const chatTime = (at) => at ? new Date(at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
// the hover time of an answer, a tool or a note: seconds, and the day only when it is not today
const clock = (at) => {
  const d = new Date(at), today = d.toDateString() === new Date().toDateString();
  return d.toLocaleString([], { ...(today ? {} : { month: 'short', day: 'numeric' }), hour: '2-digit', minute: '2-digit', second: '2-digit' });
};
const took = (ms) => ms < 60000 ? Math.floor(ms / 1000) + 's' : ms < 3600000 ? Math.floor(ms / 60000) + 'm ' + Math.floor(ms % 60000 / 1000) + 's'
  : Math.floor(ms / 3600000) + 'h ' + Math.floor(ms % 3600000 / 60000) + 'm';
/** Gives the running time since `since` (an ISO time) as "2h 05m" or "46m", or '' when the start is not known. */
function runningFor(since) {
  const t = Date.parse(since);
  if (!t) return '';
  return minutesText((Date.now() - t) / 60000);
}
/** Gives `m` minutes as "2h 05m" or "46m" (whole minutes, rounded down). */
function minutesText(m) {
  m = Math.max(0, Math.floor(m));
  return m < 60 ? m + 'm' : Math.floor(m / 60) + 'h ' + String(m % 60).padStart(2, '0') + 'm';
}
/** Gives the GitHub address of the ticket `t` ({ repo, number }) of a plan of the project with the issues address
 *  `issuesUrl` (".../issues/"), or '' when it is not known. */
function ticketUrl(t, issuesUrl) {
  if (t.repo) return 'https://github.com/' + t.repo + '/issues/' + t.number;
  return issuesUrl ? issuesUrl + t.number : '';
}
// the strip draws again only when the state changes, so the running times of its live rows count on here
// the start and end time of a chat item, shown on hover over its line and its open box
const atTitle = (it) => !it.at ? '' : ' title="' + escA(it.end && it.end !== it.at
  ? 'Started ' + clock(it.at) + ', finished ' + clock(it.end) + ' (' + took(new Date(it.end) - new Date(it.at)) + ')'
  : it.k === 'tool' && !it.done ? 'Started ' + clock(it.at) + ', still running' : clock(it.at)) + '"';
// a click on the chip opens the text that went with the message
const selChip = (label, text) => text
  ? '<button type="button" class="cchip cview" data-seltext="' + escA(text) + '" title="Show the text that went with this message">' + icon('copy') + esc(label) + '</button>'
  : '<span class="cchip">' + icon('copy') + esc(label) + '</span>';
/**
 * Gives the mdState.issues value of the chat `p`: its own issues address, the issues address of a lead chat's project,
 * or for a conductor chat (`p.group`) a function that finds the repo of a bare #123. The conductor writes about several
 * repos ("Web #1035 and #1027. Api #336"): the number goes to the repo whose project name or short tag comes last before
 * it in the same text; with no name, to the one repo of the group, or to the one local PR with that number; else no link.
 */
/**
 * Gives one `{ sp, re }` per name of each repo of `repos`: its project name, its short tag and the last part of its name
 * ("web" of acme-solver-web; only when no other repo of `group` ends the same way). `re` finds the name as a whole word,
 * followed by `after` (a regex source). Example: `repoNames([web], group, '')` finds "Web" in "Web #1035".
 */
function repoNames(repos, group, after) {
  const tail = (nm) => nm.split('-').pop().toLowerCase();
  return repos.flatMap((x) => [...new Set([x.name, projLook(x.name).short,
    group.filter((o) => tail(o.name) === tail(x.name)).length === 1 ? tail(x.name) : ''].filter(Boolean).map((nm) => nm.toLowerCase()))]
    .map((nm) => ({ sp: x, re: new RegExp('(^|[^\\w-])' + nm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\w-])' + after, after ? '' : 'g') })));
}
/**
 * Gives the mdState.issues value of a plan of the project `project` with the issues address `own`. A plan can name a
 * ticket of a sibling repo of its group ("web #516" in a plan of the api repo): a bare #123 goes to the sibling repo whose
 * project name, short tag or last name part stands directly before it (only spaces or a colon between), else to `own`. A project with
 * no sibling repo gives `own` as it is.
 */
function planIssues(project, own) {
  const sp = ctx.state.find((x) => x.name === project);
  const sibs = sp && sp.group ? ctx.state.filter((x) => x.group === sp.group && x.name !== project && x.issuesUrl) : [];
  if (!sibs.length) return own || '';
  const names = repoNames(sibs, ctx.state.filter((x) => x.group === sp.group), '[\\s:]*$');
  return (n, before) => {
    const text = before.replace(/<[^>]*>/g, ' ').toLowerCase();
    const hit = names.find(({ re }) => re.test(text));
    return hit ? hit.sp.issuesUrl + n : own ? own + n : '';
  };
}
function chatIssues(p) {
  if (!p) return '';
  if (p.issuesUrl) return p.project ? planIssues(p.project, p.issuesUrl) : p.issuesUrl;
  if (p.lead) return planIssues(p.lead, (ctx.state.find((sp) => sp.name === p.lead) || {}).issuesUrl || '');
  if (!p.group) return '';
  const repos = ctx.state.filter((sp) => sp.group === p.group && sp.issuesUrl);
  if (!repos.length) return '';
  const names = repoNames(repos, repos, '');
  return (n, before) => {
    const text = before.replace(/<[^>]*>/g, ' ').toLowerCase();
    let best = null, at = -1;
    for (const { sp, re } of names) for (const m of text.matchAll(re)) if (m.index > at) { at = m.index; best = sp; }
    if (best) return best.issuesUrl + n;
    if (repos.length === 1) return repos[0].issuesUrl + n;
    const prs = new Set([...ctx.plans, ...ctx.wts].filter((x) => x.pr && +x.pr.number === n && repos.some((sp) => sp.name === x.project))
      .map((x) => x.pr.url));
    return prs.size === 1 ? [...prs][0] : '';
  };
}
// the timeline dot of a step: gray for text, green for a finished tool, red for a failed one, pulsing for a running one
const tdot = (cls = '') => '<span class="tdot' + (cls ? ' ' + cls : '') + '" aria-hidden="true"></span>';
// a long message of the owner shows whole, with a close chevron at its right end; a click folds it to two lines (c.shut has 'y' + i)
const YOU_FOLD = (t) => String(t || '').length > 160 || String(t || '').split('\n').length > 2;
// the tools whose step shows a preview at once (the command and its output, the new file, the change); the others are one closed line
const PREVIEW_TOOLS = /^(Bash|Write|Edit)$/;
// the "N more lines" button of a preview box; a click shows the whole box (c.open has 'm' + i)
const moreBtn = (n, i) => '<div class="tfold"><button class="tmore" data-tmore="' + i + '">' + n + ' more line' + (n === 1 ? '' : 's') + '</button></div>';
/**
 * Gives the HTML of a new file's text with line numbers: the first 6 lines and an "N more lines" button, or all lines
 * when `open`. `total` is the full line count (the text can be cut). Example: a 212-line file gives lines 1-6 and "206 more lines".
 */
function numberedHtml(text, total, i, open) {
  const lines = String(text).split('\n'), shown = open ? lines : lines.slice(0, 6);
  const rows = shown.map((l, n) => '<span class="tl1"><span class="tln">' + (n + 1) + '</span>' + esc(l) + '</span>').join('');
  const rest = Math.max(total || lines.length, lines.length) - shown.length;
  // a cut preview keeps each line on one row (… at its end); the whole text wraps its long lines
  return '<pre class="tin tnum' + (!open && rest > 0 ? ' tcut' : '') + '">' + rows + '</pre>' + (!open && rest > 0 ? moreBtn(rest, i) : '');
}
/**
 * Gives the HTML of an Edit change: the old lines (red) beside the new lines (green), one column each in a wide chat,
 * one under the other in a narrow one. `input` holds "- old" and "+ new" lines; each side shows 8 lines unless `open`.
 */
function diffHtml(input, i, open) {
  const old = [], neu = [];
  for (const l of String(input).split('\n')) (l.startsWith('- ') || l === '-' ? old : l.startsWith('+ ') || l === '+' ? neu : neu.length ? neu : old).push(l.slice(2));
  const rest = Math.max(old.length, neu.length) - 8, cut = !open && rest > 0 ? ' tcut' : '';
  const side = (list, cls, sign) => '<pre class="tside ' + cls + cut + '">' + (open ? list : list.slice(0, 8)).map((l) => '<span class="tl1"><span class="tsg">' + sign + '</span>' + esc(l) + '</span>').join('') + '</pre>';
  return '<div class="tdiff">' + side(old, 'del', '−') + side(neu, 'add', '+') + '</div>' + (cut ? moreBtn(rest, i) : '');
}
// a file path as the VS Code panel shows it: the file name in the link colour, its folder after it, dimmed
const fileLabel = (f) => {
  const s = String(f || ''), at = s.lastIndexOf('/');
  return at < 0 ? '<span class="tfile">' + esc(s) + '</span>' : '<span class="tfile">' + esc(s.slice(at + 1)) + '</span> <span class="tdir">' + esc(s.slice(0, at)) + '</span>';
};
/**
 * Gives the HTML of a tool output: a long output shows its first and last lines, with an "N more lines" button
 * between them that shows the rest (`open`: shown in full). Example: 40 lines give lines 1-3, "33 more lines", lines 37-40.
 */
function toolOutHtml(out, i, open) {
  const lines = String(out).split('\n');
  if (open || lines.length <= 10) return '<pre class="out">' + esc(out) + '</pre>';
  return '<pre class="out">' + esc(lines.slice(0, 3).join('\n')) + '</pre>' + moreBtn(lines.length - 7, i) +
    '<pre class="out">' + esc(lines.slice(-4).join('\n')) + '</pre>';
}
/** Closes each step that opened as the newest step (data-auto) once a newer item came, unless the owner opened it. */
// While the owner reads higher up (no follow), the old previews stay open: a close in or above the view moves the text
// the owner reads. They close at the first new item after the owner scrolls back to the end.
function closeOldSteps(box, c) {
  if (c.follow === false) return;
  box.querySelectorAll('details.ctool[data-auto][open]').forEach((d) => {
    const i = +d.dataset.i;
    if (i !== c.tail && !c.open.has(i)) { d.open = false; d.removeAttribute('data-auto'); }
  });
}
function chatItemHtml(it, c) {
  const keep = mdState.issues; mdState.issues = chatIssues(c && c.p);
  try { return chatItemBody(it, c); } finally { mdState.issues = keep; }
}
function chatItemBody(it, c) {
  const open = c.open.has(it.i) ? ' open' : '';
  // an event message from the dashboard never folds: the owner reads it whole
  const fold = it.k === 'you' && YOU_FOLD(it.text) && !isEventMsg(c.p, it.text) ? (c.shut && c.shut.has('y' + it.i) ? ' cfold' : ' cfold open') : '';
  const foldBtn = fold ? '<button class="cfoldbtn" data-fold="' + it.i + '" aria-label="' + (fold.includes('open') ? 'Show less' : 'Show more') + '" title="' + (fold.includes('open') ? 'Show less' : 'Show more') + '"></button>' : '';
  if (it.k === 'you') return '<div class="cyou" data-i="' + it.i + '">' + (it.at ? '<div class="ctime">' + esc(chatTime(it.at)) + '</div>' : '') +
    (isEventMsg(c.p, it.text) ? '<div class="amsg you event' + fold + '" title="Sent by the dashboard, not by you"><span class="evtag">event</span>' : '<div class="amsg you' + fold + '">') + (it.sel || []).map((s, n) => selChip(s, (it.selText || [])[n])).join('') +
    (it.urls && it.urls.length ? '<div class="cimgs">' + it.urls.map((u) => '<span class="cimg"><img src="' + escA(u) + '" alt="Pasted image"></span>').join('') + '</div>'
      : it.img ? '<div class="cimgs">' + Array.from({ length: it.imgs }, (_, n) => '<span class="cimg"><img loading="lazy" src="/api/chat/image?' +
        chatQs(c.p) + '&uuid=' + it.img + '&n=' + n + '" alt="Pasted image ' + (n + 1) + '"></span>').join('') + '</div>'
      : it.imgs ? '<span class="cchip">' + icon('image') + (it.imgs === 1 ? 'image' : it.imgs + ' images') + '</span>' : '') +
    // the text has its own box: a fold clamps only the text, so a pasted image above it never hides it
    (it.text ? '<div class="cytext">' + (/^\/[\w:-]+/.test(it.text) ? '<code>' + esc(it.text.split(' ')[0]) + '</code> ' + esc(it.text.split(' ').slice(1).join(' ')) : esc(it.text)) + '</div>' : '') + foldBtn + '</div></div>';
  // the [you] steps get checkboxes; a tick sends "N done" (panel.js). An earlier session is read-only, so its boxes are off
  if (it.k === 'agent') return '<div class="amsg agent mdc tl" data-i="' + it.i + '">' + tdot() +
    // only the chat for all groups proposes links (features/global-chat/link-card.js)
    ownerStepsHtml(c.p && c.p.all ? linkCardsHtml(it.text, md, !!c.view) : md(it.text), it.text, loadOwnerSteps(ownerStepsKey(c.key, c.view || c.session, it.i)), !!c.view) +
    // an answer that ends with a git add block and a commit message block gets "Do it" (commit-offer.js)
    commitOfferHtml(it.text, it.i, commitOfferSent(commitOfferKey(c.key, c.view || c.session, it.i)), !!c.view) +
    (it.at ? '<span class="cat">' + esc(clock(it.at)) + '</span>' : '') + '<button class="ccopy cmsg" data-copymsg="' + it.i + '" title="Copy the whole answer as Markdown">Copy</button></div>';
  if (it.k === 'think') return '<details class="cnote tl" data-i="' + it.i + '"' + open + '><summary' + atTitle(it) + '>' + tdot() + 'Thinking</summary><div class="mdc">' + md(it.text) + '</div></details>';
  // a tool step: its name and plain description on one line; open, the command and its output in one box
  const state = it.k === 'tool' ? (!it.done ? 'run' : it.err ? 'err' : 'ok') : '';
  const preview = it.k === 'tool' && PREVIEW_TOOLS.test(it.name) && !it.sub;
  // the newest step (c.tail) shows its preview; the next step closes it again (closeOldSteps). A step the owner opened
  // stays open (c.open), and one the owner closed stays closed (c.shut)
  const auto = preview && it.i === c.tail && !(c.shut && c.shut.has(it.i));
  const shown = it.k === 'tool' && (c.open.has(it.i) || auto) ? ' open' : '';
  const file = it.k === 'tool' && /^(Read|Write|Edit|MultiEdit|NotebookEdit)$/.test(it.name) && !it.desc;
  const size = it.k === 'tool' && it.add != null ? '<span class="tsize"><span class="tplus">+' + it.add + '</span>' + (it.del ? ' <span class="tminus">−' + it.del + '</span>' : '') + '</span>' : '';
  const more = it.k === 'tool' && c.open.has('m' + it.i);
  const body = it.k !== 'tool' ? '' : it.name === 'Write' && it.input ? numberedHtml(it.input, it.add, it.i, more)
    : it.name === 'Edit' && it.input ? diffHtml(it.input, it.i, more)
    : (it.input ? '<pre class="tin' + (it.name === 'Bash' ? ' tcmd' : '') + '">' + esc(it.input) + '</pre>' : '') + (it.out ? toolOutHtml(it.out, it.i, more) : '');
  if (it.k === 'tool') return '<details class="ctool tl' + (it.err ? ' err' : '') + '" data-i="' + it.i + '"' + (auto ? ' data-auto="1"' : '') + shown + '><summary' + atTitle(it) + '>' + tdot(state) +
    (it.sub ? '<i class="dim">subagent</i> ' : '') + '<b>' + esc(it.name) + '</b>' +
    '<span class="tdesc">' + (file ? fileLabel(it.sum) : esc(it.desc || it.sum)) + '</span>' +
    // a failed command names its exit code in red, as the VS Code panel does ("Exit code 2"); a step under 1 s shows no time
    (!it.done ? '<i class="dim">running…</i>' : it.err ? '<span class="texit">' + esc((/^Exit code \d+/.exec(it.out || '') || ['Failed'])[0]) + '</span>' : size || (it.end && it.at && new Date(it.end) - new Date(it.at) >= 1000 ? '<span class="ttook">' + esc(took(new Date(it.end) - new Date(it.at))) + '</span>' : '')) +
    // a running shell or agent of the main agent can go on in the background, as Ctrl+B does in the terminal
    (!it.done && !it.sub && it.id && /^(Bash|Agent|Task)$/.test(it.name) && c.st && c.st.busy
      ? '<button class="cjump cbg" data-bg="' + escA(it.id) + '" title="Let this go on in the background, so the agent can continue">Run in background</button>' : '') +
    (/^(Edit|MultiEdit|Write|NotebookEdit)$/.test(it.name) && it.sum && !/^[/~]/.test(it.sum) && (c.p.pr || localOnly(c.p))
      ? '<button class="cjump" data-jump="' + escA(it.sum) + '" title="Open this file in Files changed">view in diff</button>' : '') + '</summary>' +
    (body ? '<div class="tbox"' + atTitle(it) + '>' + body + '</div>' : '') + '</details>' +
    // a picture the tool gave back shows under its row, also when the row is closed
    (it.img && it.imgTool ? '<div class="cimgs ctimgs">' + Array.from({ length: it.imgs }, (_, n) => '<span class="cimg"><img loading="lazy" src="/api/chat/image?' +
      chatQs(c.p) + '&uuid=' + it.img + '&tool=' + encodeURIComponent(it.imgTool) + '&n=' + n +
      '" alt="' + escA(it.sum || 'Tool image') + '"></span>').join('') + '</div>' : '');
  if (it.report) return '<details class="cnote report tl" data-i="' + it.i + '"' + open + '><summary' + atTitle(it) + '>' + tdot() + esc(it.text) + '</summary><div class="mdc">' + md(it.body) + '</div></details>';
  const err = it.err ? ' err' : '';
  return it.body ? '<details class="cnote tl' + err + '" data-i="' + it.i + '"' + open + '><summary' + atTitle(it) + '>' + tdot(err.trim()) + esc(it.text) + '</summary><pre>' + esc(it.body) + '</pre></details>'
    : '<div class="cnote tl' + err + '" data-i="' + it.i + '"' + atTitle(it) + '>' + tdot(err.trim()) + esc(it.text) + '</div>';
}
/** Takes a state event of the chat `c` (session, tabs, waits, busy) and paints the parts it changes. */
function chatState(c, st) {
  const was = c.st;
  c.st = st;
  const short = (id) => String(id || '').slice(0, 8);
  // the first 8 characters of the session id tell the chats apart; the full id is in the tooltip
  // a click on the short id copies the full id (copy.js, data-copy-tip). The row is painted only when it changes,
  // so a state event does not drop the "Copied!" tooltip.
  const whoHtml = (st.live ? icon('dot') : '') +
    (st.session ? '<span class="copytip" role="button" tabindex="0" data-copy-tip="' + escA(st.session) + '" title="Click to copy the session id ' + escA(st.session) + '">' + esc(short(st.session)) + '</span>' : '') +
    esc((st.startedAt ? ' · started ' + chatTime(st.startedAt) : '') +
    (st.fork ? ' · next message: a copy' : st.current && st.current.copy ? ' · copy of ' + short(st.current.base) : ''));
  const W = c.$('cwho');
  if (W.dataset.html !== whoHtml) { W.innerHTML = whoHtml; W.dataset.html = whoHtml; }
  c.$('cwho').title = 'Session ' + (st.session || 'not started yet') + '. ' +
    (st.startedAt ? 'Started ' + new Date(st.startedAt).toLocaleString() + '. ' : '') +
    (st.live ? 'The session is open. It closes after 15 minutes without a message.' : 'The next message opens the session.');
  // a plan chat's tabs stay open while its agent works: the working claude goes on in its own tab.
  // A conductor or a lead chat has one claude, so its tabs wait for the turn.
  const tabs = st.tabs || [], tabsHtml = chatTabsHtml(tabs, st.current ? st.current.id : st.latest, !!st.busy && chatNoPlan(c.p),
    // a conductor or a lead chat has no runs: its newest own session is its main tab
    chatNoPlan(c.p) ? 'session' : 'run');
  // paint the tabs only when they change: a new row on each state event drops the focus and the open tooltip.
  // During a turn only the open tab's tooltip changes (its last change time): then only the titles change.
  const T = c.$('ctabs');
  if (T.dataset.html !== tabsHtml) {
    if (tabsTitlesOnly(T.dataset.html, tabsHtml)) {
      const fresh = document.createElement('div');
      fresh.innerHTML = tabsHtml;
      fresh.querySelectorAll('.ctab').forEach((b, i) => { const old = T.children[i]; if (old && old.title !== b.title) old.title = b.title; });
    } else T.innerHTML = tabsHtml;
    T.dataset.html = tabsHtml;
  }
  T.hidden = !tabsHtml;
  c.$('cfork').disabled = !!st.fork;
  paintSend(c);
  // each chat shows its own mode and model: the page-wide pick is only the start value of a new chat,
  // so a mode that another chat reports (Plan mode ends, a resume) never changes this chat
  if (st.mode && c.$('cmode').value !== st.mode) c.$('cmode').value = st.mode;
  const stModel = st.model === 'default' ? '' : st.model, MS = c.$('cmodel');
  if (st.model && MS.value !== stModel && [...(MS.options || [])].some((o) => o.value === stModel)) MS.value = stModel;
  paintEarlier(c, chatTime, esc);
  if (st.session !== c.session && c.session != null && !c.view) chatLoad(c, 'init');
  else if (was.busy && !st.busy) chatLoad(c, 'new');
  paintLive(c);
  paintContext(c);
  paintIdle(c);
  paintWaits(c, st.waits || []);
  if (c.p) { const p = find(c.key); if (p) p.chatWaits = (st.waits || []).length; }
}
/** Paints the live end of the chat `c`: the sent messages, the answer being written and the working or error line. */
function paintLive(c) {
  const st = c.st, V = c.$('clive');
  if (!V) return;
  const L = c.$('clog'), atEnd = c.follow !== false;
  // the first message waits here until the log has it, so the chat is not empty any more
  const none = c.$('citems').querySelector('.askempty');
  if (none) none.hidden = c.sent.length > 0;
  const sentHtml = (list) => list.map((s) => chatItemHtml({ k: 'you', i: '', text: s.text, sel: s.sel, selText: s.selText, urls: s.urls }, c)
    .replace('>', '><div class="ctime">' + (!s.ok ? 'sending…' : s.queued ? 'queued: the agent reads it after this step' : 'sent') + '</div>')).join('');
  // the answer being written comes after a message sent to an idle agent, and before one that waits in the queue
  const cut = c.sent.findLastIndex((s) => !s.queued) + 1;
  // a finished block stays until the list holds it (landing.js): an event can drop it before the history loads
  c.land = liveBlocks(c.land, st.landing, c.landed);
  const keep = mdState.issues; mdState.issues = chatIssues(c.p);
  try {
  V.innerHTML = sentHtml(c.sent.slice(0, cut)) +
    c.land.map((l) => '<div class="amsg agent mdc live tl">' + tdot() + md(l.text) + '</div>').join('') +
    (st.partial ? '<div class="amsg agent mdc live tl">' + tdot() + mdLive(st.partial) + '</div>' : '') +
    sentHtml(c.sent.slice(cut)) +
    (st.busy && !(st.waits || []).length ? '<div class="aend cwork tl">' + tdot('run') + '<span class="cverb">' + spinnerVerb() + '…</span></div>'
      // the turn ended, but a background agent or shell still runs: its end starts the next turn by itself
      : !st.busy && st.bg ? '<div class="aend cwork tl">' + tdot('run') + 'waiting for ' + (st.bg === 1 ? 'a background task' : st.bg + ' background tasks') + '…</div>' : '') +
    (st.error ? '<div class="aend bad tl">' + tdot('err') + esc(st.error) + '</div>' : '') +
    (!st.busy && st.last && !st.last.ok ? '<div class="aend bad tl">' + tdot('err') + (st.last.subtype === 'error_during_execution' ? 'Stopped'
      : esc(st.last.subtype || 'Stopped')) + '</div>' : '');
  } finally { mdState.issues = keep; }
  if (atEnd) L.scrollTop = L.scrollHeight;
}
/** Paints the permission cards and the questions of the agent of the chat `c`. */
function paintWaits(c, waits) {
  const W = c.$('cwaits');
  const sig = waits.map((w) => w.id).join();
  if (W.dataset.sig === sig) return;
  W.dataset.sig = sig;
  const keep = mdState.issues; mdState.issues = chatIssues(c && c.p);
  try {
  W.innerHTML = waits.map((w) => w.ask ? askHtml(w) : '<div class="cwait" data-w="' + escA(w.id) + '">' +
    (w.plan ? '<b>The agent has a plan and asks to start:</b><div class="mdc cplan">' + md(w.detail) + '</div>'
      : '<b>Allow ' + esc(w.tool) + '?</b>' + (w.description ? '<div class="dim">' + esc(w.description) + '</div>' : '') +
        (w.what && !(w.description && w.what.endsWith(w.description)) ? '<code>' + esc(w.what) + '</code>' : '') + (w.detail ? '<pre>' + esc(w.detail) + '</pre>' : '')) +
    '<div class="crow"><button class="primary" data-a="1">' + (w.plan ? 'Approve the plan' : 'Allow') + '</button>' +
      (w.always && !w.plan ? '<button data-a="2" title="Allow this command for the rest of this chat">Allow for this chat</button>' : '') +
      (w.edits && !w.plan ? '<button data-a="3" title="The agent edits files in this folder without asking until the chat closes. The mode picker shows Edit automatically.">Allow all edits in this chat</button>' : '') +
      '<button data-a="0">' + (w.plan ? 'Keep planning' : 'Deny') + '</button>' +
      '<span class="dim">' + (w.plan ? '' : 'To say what to do instead, type it below and click Deny.') + '</span></div></div>').join('');
  } finally { mdState.issues = keep; }
  W.querySelectorAll('.cask').forEach((Q) => {
    const multi = Q.dataset.multi === '1', other = Q.querySelector('.cother');
    Q.querySelectorAll('.copt').forEach((o) => o.addEventListener('click', () => {
      if (!multi) { Q.querySelectorAll('.copt').forEach((x) => x !== o && x.classList.remove('on')); other.value = ''; }
      o.classList.toggle('on');
      askReady(Q.closest('[data-w]'));
    }));
    other.addEventListener('input', () => {
      if (!multi && other.value.trim()) Q.querySelectorAll('.copt').forEach((x) => x.classList.remove('on'));
      askReady(Q.closest('[data-w]'));
    });
  });
  W.querySelectorAll('[data-w]').forEach((card) => { if (card.querySelector('.cask')) askReady(card); });
  W.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => {
    const id = b.closest('[data-w]').dataset.w, a = +b.dataset.a, inp = c.$('cin');
    if (a === 4) {
      const card = b.closest('[data-w]');
      if (stopIfNotReady(b, card.querySelector('.whyoff'), askOpen(card))) return;
      W.querySelectorAll('button').forEach((x) => (x.disabled = true));
      post('/api/chat/answer', { ...chatWho(c.p), id, allow: true, answers: askAnswers(b.closest('[data-w]')) })
        .then((r) => { if (!r.ok && c.live) { W.dataset.sig = ''; paintWaits(c, waits); } });
      return;
    }
    const message = a === 0 && inp.value.trim() ? inp.value.trim() : undefined;
    if (message) { inp.value = ''; delete chatDraft[c.key]; }
    W.querySelectorAll('button').forEach((x) => (x.disabled = true));
    post('/api/chat/answer', { ...chatWho(c.p), id, allow: a > 0, always: a === 2, edits: a === 3, message });
  }));
  if (waits.length) toEnd(c, c.$('clog'));
}
// AskUserQuestion: each question with its options as buttons (one or several, as the agent
// allows) and a box for an answer of your own. Send answers is ready when every question has one.
function askHtml(w) {
  return '<div class="cwait" data-w="' + escA(w.id) + '"><b>The agent asks you' + (w.ask.length > 1 ? ' ' + w.ask.length + ' questions' : '') + ':</b>' +
    w.ask.map((q) => '<div class="cask" data-q="' + escA(q.question) + '" data-multi="' + (q.multi ? 1 : 0) + '">' +
      '<div>' + (q.header ? '<span class="chip">' + esc(q.header) + '</span> ' : '') + esc(q.question) +
        (q.multi ? ' <span class="dim">(pick one or more)</span>' : '') + '</div>' +
      q.options.map((o) => '<button class="copt" data-o="' + escA(o.label) + '"><b>' + esc(o.label) + '</b>' +
        (o.description ? '<span class="dim">' + esc(o.description) + '</span>' : '') + '</button>').join('') +
      '<input class="cother" placeholder="Other: type your own answer">' +
    '</div>').join('') +
    '<div class="crow"><button class="primary" data-a="4">Send answers</button><button data-a="0">Deny</button>' +
      '<span class="dim">To stop and say something else, type it below and click Deny.</span>' +
      '<div class="whyoff" role="status" hidden></div></div></div>';
}
function askAnswers(card) {
  const out = {};
  card.querySelectorAll('.cask').forEach((Q) => {
    const picked = [...Q.querySelectorAll('.copt.on')].map((o) => o.dataset.o), own = Q.querySelector('.cother').value.trim();
    if (own) picked.push(own);
    if (picked.length) out[Q.dataset.q] = picked.join(', ');
  });
  return out;
}
/** Gives the first question of the card that has no answer yet, or null. */
function askOpen(card) {
  const got = askAnswers(card);
  return [...card.querySelectorAll('.cask')].find((Q) => !Object.hasOwn(got, Q.dataset.q)) || null;
}
function askReady(card) {
  const b = card.querySelector('[data-a="4"]'), n = card.querySelectorAll('.cask').length;
  setReady(b, askOpen(card) ? (n > 1 ? 'Answer every question first: pick an option or type your own answer.' : 'Pick an option or type your own answer first.') : '');
  clearHint(b, card.querySelector('.whyoff'));
}
// a command from a button goes as it is: the draft and the selected lines stay for the next message
/**
 * Sends the box text of the chat `c` (or `command`, as a button sends it) with its pictures and selected lines.
 * `commitAdd`: the `git add` line of a "Do it: commit" click; the server then writes the owner grant of that commit.
 * `stay`: keep the place of the log (a step box tick); else the log goes to the end and follows the answer.
 */
async function chatSendMsg(c, command, commitAdd, commitMsg, { stay } = {}) {
  if (!c || !c.live) return;
  const inp = c.$('cin'), text = command || inp.value.trim();
  const imgs = command ? [] : chatImgs[c.key] || [];
  if (!text && !imgs.length) return;
  c.$('cmenu').hidden = true;
  // a conductor chat takes no selected lines: it has no plan file and no worktree (D10)
  const s = command || chatNoPlan(c.p) ? null : c.sel;
  // shown at once; the session log has it only when the agent reads it
  const mine = { text, from: c.total, queued: !!c.st.busy,
    sel: s ? [(s.file ? s.file.slice(s.file.lastIndexOf('/') + 1) : 'selected text') +
      (s.start ? ':' + s.start + (s.end > s.start ? '-' + s.end : '') : '') + (s.side === 'old' ? ' (before)' : '')] : [],
    selText: s ? [s.text] : [], urls: imgs.map((x) => x.url) };
  // a tick of a step box higher up keeps the owner's place (stay); a typed message goes to the end
  if (stay) stayPut(c, c.$('clog'));
  c.sent.push(mine);
  paintLive(c);
  if (!stay) toEnd(c, c.$('clog'));
  const r = await post('/api/chat/send', { ...chatWho(c.p), text, mode: c.$('cmode').value || ctx.chatMode, model: c.$('cmodel').value || 'default',
    selection: s ? { file: s.file, side: s.side, start: s.start, end: s.end, text: s.text } : null,
    images: imgs.map((x) => ({ media_type: x.media_type, data: x.data })), ...(commitAdd ? { commitAdd, commitMsg } : {}) });
  if (!r.ok) c.sent = c.sent.filter((x) => x !== mine);
  else { mine.ok = true; if (typeof r.text === 'string') mine.text = r.text; keepTab(c.key); }   // a preview tab keeps it; the server may send another text (Do it: commit)
  if (c.live) paintLive(c);
  if (!r.ok || !c.live) return;
  if (!command) {
    if (text) chatHistPush(c, text);
    inp.value = ''; delete chatDraft[c.key];
    delete chatImgs[c.key];
    paintImgs(c);
    c.sel = null;
    paintSel(c);
  }
  c.st.partial = ''; c.st.busy = true; c.st.error = '';
  paintLive(c);
  paintIdle(c);
  paintSend(c);
}

export { chatLoad, chatTime, runningFor, minutesText, ticketUrl, planIssues, chatItemHtml, chatState, paintLive, chatSendMsg };
