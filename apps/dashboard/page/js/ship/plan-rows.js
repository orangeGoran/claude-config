import { esc } from '../text.js';
import { slotReason } from '../slot-wait.js';
import { scopeHas } from '../shell/scope.js';
import { ARCHIVE_ICON } from '../chat-archive.js';
import { icon } from '../icons.js';

let ctx;
/** Sets the page operations and state used by the plan rows. */
export function initPlanRows(operations) { ctx = operations; }

export const starting = (p) => !p.live && p.launch && p.launch.state === 'starting';
export const notStarted = (p) => !p.live && p.launch && p.launch.state === 'failed';
// in the launch line: it starts when the launch gate is open (docs/plans-dashboard.md, "Launch queue")
/** Gives true when the PR of the plan is merged: the plan is done and waits on nobody, whatever its old run report says. */
export const prMerged = (p) => !!(p.pr && p.pr.state === 'MERGED');
export const inLine = (p) =>!p.live && p.launch && p.launch.state === 'queued';
// the reason a plan in line waits: held, start order, its chat, the last gate check (page/js/slot-wait.js)
export const lineWhy = (p) => slotReason(p);
// a dash launch of the conductor (a go record) that the watcher has not started yet
export const goWaits = (p) => !p.live && !p.launch && !p.run && !!p.go;
export const goWhy = (p) => slotReason(p);
// a plan that waits to start (in the launch line, or a go of the conductor): the rows that ↑ ↓ can move
export const waitsStart = (p) => inLine(p) || goWaits(p);
export const startRank = (p) => (p.startRank == null ? Infinity : p.startRank);
// the keys of the waiting rows on the screen (🚦 Ready, waiting for a run slot): a move under a project pick or a search changes only their places
export const shownStartKeys = () => [...ctx.byId('runstrip').querySelectorAll('[data-drag-start]')].map((el) => el.dataset.dragStart);
// the waiting plans of all projects in start order: the owner's order, then the place in the line
export const startKeys = () => ctx.plans.filter(waitsStart)
  .sort((a, b) => startRank(a) - startRank(b) || (a.launch?.position || 0) - (b.launch?.position || 0)).map((p) => p.key);
export const dotClass = (p) => p.live ? 'live'
  : starting(p) || inLine(p) || goWaits(p) ? 'warn' : notStarted(p) ? 'bad'
  : !p.run ? '' : ctx.OUT_CLASS[ctx.outOf(p)];

// chats whose agent answered while you looked elsewhere; the mark stays until you open that chat
export const chatAnswered = new Set();
// the number of answers of each chat in chatAnswered that you did not read yet (a chat marked unread by hand counts 1)
export const chatUnread = new Map();
try { for (const k of JSON.parse(localStorage.getItem('dash-chat-answered') || '[]')) chatAnswered.add(k); } catch {}
try { for (const [k, n] of Object.entries(JSON.parse(localStorage.getItem('dash-chat-unread') || '{}'))) if (chatAnswered.has(k)) chatUnread.set(k, Math.max(1, +n || 1)); } catch {}
for (const k of chatAnswered) if (!chatUnread.has(k)) chatUnread.set(k, 1);
/** Saves chatAnswered and chatUnread in the browser. */
function saveUnread() {
  try {
    localStorage.setItem('dash-chat-answered', JSON.stringify([...chatAnswered]));
    localStorage.setItem('dash-chat-unread', JSON.stringify(Object.fromEntries(chatUnread)));
  } catch {}
}
/** Marks one new answer of chat key (on true: the unread count goes up by 1), or marks the chat read (on false). */
export function markAnswered(key, on) {
  if (!on && !chatAnswered.has(key)) return;
  if (on) { chatAnswered.add(key); chatUnread.set(key, (chatUnread.get(key) || 0) + 1); }
  else { chatAnswered.delete(key); chatUnread.delete(key); }
  saveUnread();
}
/** Marks chat key unread by hand (on true: count 1 when it has none) or read (on false). Gives nothing. */
export function markUnread(key, on) {
  if (on && chatAnswered.has(key)) return;
  if (on) { chatAnswered.add(key); chatUnread.set(key, 1); saveUnread(); }
  else markAnswered(key, false);
}
// what the plan's chat is doing, for the sidebar rows: asking beats working beats answered
export const chatChip = (p) => p.chatWaits ? '<span class="chip bad" title="The agent waits for your permission">' + icon('lock') + 'asks you</span>'
  : p.chatting ? '<span class="chip live cwk" title="The agent is working on your message">' + icon('chat') + 'working…</span>'
  : chatAnswered.has(p.key) ? '<span class="chip ok" title="The agent answered. Open the chat to read it.">' + icon('chat') + 'answered</span>' : '';

/** Gives the run status chip of plan p: the first part of the status, at most 42 characters with an ellipsis when cut, and the full status as its tooltip. */
export const runChip = (p) => {
  const full = String(p.run.status || ctx.outOf(p) || 'run');
  const head = full.split(/[.—]/)[0].trim();
  const text = head.length > 42 ? head.slice(0, 41).trimEnd() + '…' : head;
  return '<span class="chip rst ' + ctx.OUT_CLASS[ctx.outOf(p)] + '" title="' + ctx.escA(full) + '">' + esc(text) + '</span>';
};

/** Gives the chips of a plan row of a pipeline project: chat state, run state (live, starting, in line, run status), hold, waits, validations, worktree, archive and PR. */
export const autoChips = (p) => {
  let c = chatChip(p);
  if (p.live) c += '<span class="chip live">' + icon('dot') + 'running</span>';
  else if (starting(p)) c += '<span class="chip warn">' + icon('wait') + 'starting…</span>';
  else if (inLine(p)) c += '<span class="chip warn" title="' + ctx.escA(lineWhy(p)) + '">' + icon('queue') + 'in line #' + esc(String(p.launch.position || '?')) + '</span>';
  else if (goWaits(p)) c += '<span class="chip warn" title="' + ctx.escA('Launched by the conductor: ' + goWhy(p)) + '">' + icon('queue') + 'queued</span>';
  else if (notStarted(p)) c += '<span class="chip bad">' + icon('warn') + 'didn’t start</span>';
  else if (p.run) c += runChip(p);
  if (p.hold) c += '<span class="chip warn" title="Held: nothing starts it until you click ▶ Release">' + icon('pause') + 'held</span>';
  c += (ctx.fastLaneChip || (() => ''))(p);
  // a `Waits for:` plan the watcher has not started yet; a started plan never waits again
  if (p.waits && !p.waits.every((w) => w.met) && !p.run && !p.live && !p.launch)
    c += '<span class="chip warn" title="' + ctx.escA('Starts by itself when: ' + p.waits.map((w) =>
      w.text + ' ' + (w.met ? '✓' : '✗') + (w.error ? ' (' + w.error + ')' : '') + (w.stack ? ' (' + w.stack + ')' : '')).join('; ')) + '">' + icon('wait') + 'waits</span>';
  if (p.validations) c += '<span class="chip ok">validated ×' + p.validations + '</span>';
  if (p.worktree) c += '<span class="chip">worktree</span>';
  if (p.archived) c += '<span class="chip">' + ARCHIVE_ICON + 'archived</span>';
  if (p.pr) c += ctx.prChip(p.pr);
  return c;
};

// Search: every typed word must be in one of the fields. Dashes, dots, underscores and spaces
// don't count, so "casenotfound" finds "20261111-195633-security-case-not-found.md".
export const squash = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
export const matchesFields = (fields, q) => {
  const hay = fields.map(squash);
  return q.split(/\s+/).map(squash).filter(Boolean).every((w) => hay.some((h) => h.includes(w)));
};
/** Gives { repo, number } of a GitHub PR link in q ("github.com/<owner>/<repo>/pull/<n>", with or without /files), or null. */
export const prLinkOf = (q) => { const m = /github\.com\/([^/\s]+\/[^/\s]+)\/pull\/(\d+)/i.exec(String(q || '')); return m ? { repo: m[1].toLowerCase(), number: +m[2] } : null; };
/** Gives the key of the plan (else the worktree item) whose PR the GitHub link href names
 *  (".../<owner>/<repo>/pull/<n>" or ".../issues/<n>", which GitHub sends on to the PR), or null. */
export const keyOfPrLink = (href) => {
  const m = /github\.com\/([^/\s]+\/[^/\s]+)\/(?:pull|issues)\/(\d+)/i.exec(String(href || ''));
  if (!m) return null;
  const repo = m[1].toLowerCase(), n = +m[2];
  const hit = (p) => !!p.pr && +p.pr.number === n && String(p.pr.url || '').toLowerCase().includes('/' + repo + '/pull/');
  return (ctx.plans.find(hit) || ctx.wts.find(hit) || {}).key || null;
};
// the short project tag ("acme-api"), the PR ("#213", its title), the tickets ("claude-config#273") and the sprint
// count too: they are what the row shows. A pasted PR link finds the plan or worktree of exactly that PR.
export const matchesQ = (p, q) => {
  const link = prLinkOf(q);
  if (link) return !!p.pr && +p.pr.number === link.number && String(p.pr.url || '').toLowerCase().includes('/' + link.repo + '/pull/');
  return matchesFields([p.file, p.title, p.project, ctx.projLook(p.project).short, p.client, ...(p.tags || []),
    ...(p.pr ? ['#' + p.pr.number, 'pr' + p.pr.number, p.pr.title] : []),
    ...(p.tickets || []).map((t) => (t.repo || '') + '#' + t.number), p.sprint], q);
};
/** Gives a regular expression that finds each word of the search text q in a shown text, as matchesFields does:
 *  dashes, dots, underscores and spaces between the letters do not count. Gives null for an empty q or a PR link.
 *  Example: q "case notfound" finds "case" and "not-found" in "20261111-195633-security-case-not-found.md". */
export const hitRegex = (q) => {
  if (prLinkOf(q)) return null;
  const words = String(q || '').split(/\s+/).map(squash).filter(Boolean).sort((a, b) => b.length - a.length);
  return words.length ? new RegExp(words.map((w) => [...w].join('[^\\p{L}\\p{N}]*')).join('|'), 'giu') : null;
};
/** Puts each hit of the search text q in the texts of root into a <mark class="qhit">. */
export function markHits(root, q) {
  const re = hitRegex(q);
  if (!root || !re) return;
  const skip = (n) => n.parentElement && n.parentElement.closest('script,style,textarea,mark') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: skip });
  const nodes = [];
  while (walk.nextNode()) nodes.push(walk.currentNode);
  for (const n of nodes) {
    const t = n.nodeValue;
    const hits = [...t.matchAll(re)];
    if (!hits.length) continue;
    const f = document.createDocumentFragment();
    let at = 0;
    for (const m of hits) {
      const k = document.createElement('mark');
      k.className = 'qhit';
      k.textContent = m[0];
      f.append(t.slice(at, m.index), k);
      at = m.index + m[0].length;
    }
    f.append(t.slice(at));
    n.replaceWith(f);
  }
}
// "Done only" (the Done button next to the search): the list shows only the archived plans, remembered per browser
export const doneOnly = { on: false };
try { doneOnly.on = localStorage.getItem('dash-done-only') === '1'; } catch {}
/** Turns "Done only" on or off (`on`) and remembers it in this browser. */
export function setDoneOnly(on) {
  doneOnly.on = !!on;
  try { localStorage.setItem('dash-done-only', doneOnly.on ? '1' : '0'); } catch {}
}
export function visiblePlans() {
  const q = ctx.byId('q').value.toLowerCase();
  return ctx.plans.filter((p) => !p.archived && !doneOnly.on && (!q || matchesQ(p, q)) && scopeHas(ctx.projScope, p.project, ctx.state));
}
// Archived plans stay out of the list until a search or "Done only" asks for them. An open one stays listed.
export function archivedMatches() {
  const q = ctx.byId('q').value.toLowerCase();
  // an upgrade chat whose PR is merged or closed is archived too
  // archived project chats are only in the 💬 list: the sidebar holds plans and worktrees
  return [...ctx.plans, ...ctx.ups].filter((p) => p.archived && (q ? matchesQ(p, q) : doneOnly.on || ctx.selected === p.key) && scopeHas(ctx.projScope, p.project, ctx.state))
    .sort((a, b) => b.slug.localeCompare(a.slug));   // slugs start with their date: newest first
}
