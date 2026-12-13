import { scopeHas } from '../../page/js/shell/scope.js';
import { esc } from '../../page/js/text.js';
import { sideState } from '../../page/js/shell/activity-bar.js';
import { setChatArchived } from '../../page/js/chat-archive.js';

// --- 💬 Chats side view: the second view of the side bar, in the place of the plan list. It lists the conductors,
// the project chats and the lead chats, and a folded Archived.
// Data: chatsInfo on each project of a group in /api/state, and the project chats (pcs). Guide: docs/plans-dashboard.md, "Chats side view".

/** The words of a row state. */
const STATE_WORD = { asks: 'asks you', working: 'working…', answered: 'answered', idle: 'idle', off: 'off' };

/**
 * Gives one chatsInfo per group, in the order of the projects: the chatsInfo of the first project of each group.
 * A project with no chatsInfo (no group) gives none. projects: the /api/state list.
 */
export function chatGroups(projects) {
  const out = [], seen = new Set();
  for (const p of projects || []) {
    const ci = p && p.chatsInfo;
    if (!ci || !ci.group || seen.has(ci.group)) continue;
    seen.add(ci.group);
    out.push(ci);
  }
  return out;
}

/** Gives the state of a lead chat or conductor from its live, busy and asks fields. */
const chatStateOf = (c) => (c.asks ? 'asks' : c.busy ? 'working' : 'idle');
/** Gives the first line of a text, with no space at the ends. */
const firstLine = (t) => String(t || '').split('\n').map((l) => l.trim()).find(Boolean) || '';
/** Gives true when the search text q (lower case) is in one of the texts. An empty q matches all. */
const hit = (q, ...texts) => !q || texts.some((t) => String(t || '').toLowerCase().includes(q));
/** Gives the ms time of the last activity of a project chat (0 when not known). */
const lastMs = (c) => Date.parse(c.lastActive || c.createdAt || '') || 0;
/** Gives the ms time when a project chat was created (0 when not known). */
const createdMs = (c) => Date.parse(c.createdAt || '') || 0;

/**
 * Gives the short age of the ms time at, for the right edge of a row: "now", "5m", "3h", "2d", "4w".
 * Gives '' when at is 0 (not known). now: the ms time to count from (default Date.now()).
 */
export function shortAge(at, now = Date.now()) {
  if (!at) return '';
  const m = Math.max(0, Math.floor((now - at) / 60000));
  return m < 1 ? 'now' : m < 60 ? m + 'm' : m < 1440 ? Math.floor(m / 60) + 'h' : m < 10080 ? Math.floor(m / 1440) + 'd' : Math.floor(m / 10080) + 'w';
}

/**
 * Gives the rows of the Chats side view: { conductors, chats, archived }.
 * groups: chatGroups(state); pcs: the project chats of the page; scope: the project pick; projects: the /api/state list;
 * q: the search text; answered: the Set of the chat keys that the agent answered; unread: the Map of those keys to the
 * number of answers not read yet (a project chat row gets unread: that number, else 0).
 * A row is { key, kind: 'conductor' | 'lead' | 'chat', name, project, group, state, sub }. A project chat or lead row
 * shows when its project is in the pick; a conductor row shows when one project of its group is in the pick. 💬 Chats
 * lists the project chats newest created first, then the lead chats by project and slot; a state change never moves a row (an idle
 * project chat shows only its project on the small line). Archived is newest created first too. A search matches the title, the
 * project and the group.
 */
export function chatsModel(groups, pcs, { scope = '', projects = [], q = '', answered = new Set(), unread = new Map() } = {}) {
  const needle = String(q || '').trim().toLowerCase();
  const inPick = (project) => scopeHas(scope, project, projects);
  const groupIn = (g) => projects.some((p) => p.group === g && inPick(p.name));
  const conductors = [], leadsOut = [], chats = [], archived = [];
  for (const gi of groups || []) {
    const g = gi.group;
    if (!groupIn(g)) continue;
    const c = gi.conductor;
    if (c) {
      // only a permission ask asks you; the conductor's message to you (ask) is like a chat answer: unread until you open it
      const state = c.asks ? 'asks' : c.busy ? 'working' : c.on || c.live ? 'idle' : 'off';
      const key = 'group:' + g + '/conductor';
      const sub = state === 'asks' ? 'asks you: a permission' : c.ask ? firstLine(c.ask.text) : STATE_WORD[state];
      const row = { key, kind: 'conductor', name: g + ' conductor', project: '', group: g, state, sub,
        unread: answered.has(key) ? Math.max(1, unread.get(key) || 1) : 0 };
      if (hit(needle, row.name, g, c.ask && c.ask.text)) conductors.push(row);
    }
    for (const l of gi.leads || []) {
      if (!inPick(l.project)) continue;
      const state = chatStateOf(l);
      const row = { key: 'lead:' + l.project + '/' + l.lead, kind: 'lead', name: l.project + ' ' + l.lead, project: l.project, lead: l.lead, group: g, state, sub: STATE_WORD[state] };
      if (hit(needle, row.name, row.project, g)) leadsOut.push(row);
    }
  }
  const groupOf = (project) => (projects.find((p) => p.name === project) || {}).group || '';
  for (const c of pcs || []) {
    if (!inPick(c.project)) continue;
    const state = c.chatWaits > 0 ? 'asks' : c.chatting ? 'working' : answered.has(c.key) ? 'answered' : 'idle';
    const row = { key: c.key, kind: 'chat', archived: !!c.archived, name: c.title || c.slug || c.key, project: c.project, group: groupOf(c.project), state, sub: c.project + (state === 'idle' || state === 'answered' ? '' : ' · ' + STATE_WORD[state]), at: lastMs(c), created: createdMs(c),
      unread: answered.has(c.key) ? Math.max(1, unread.get(c.key) || 1) : 0 };
    if (!hit(needle, row.name, row.project, row.group)) continue;
    (c.archived ? archived : chats).push(row);
  }
  // a fixed order: a chat keeps its place when it works, answers or asks (the tint, the dot and the 💬 count show the state)
  const byCreated = (a, b) => b.created - a.created || a.key.localeCompare(b.key);
  chats.sort(byCreated);
  archived.sort(byCreated);
  // the leads keep their slot order inside a project (a stable sort)
  leadsOut.sort((a, b) => a.project.localeCompare(b.project));
  return { conductors, chats: [...chats, ...leadsOut], archived };
}

/**
 * Gives the counts of the 💬 icon: { asks, unread, working }. asks: the conductors that ask for a permission (once each) and
 * the rows of 💬 Chats that ask; unread: the conductors and rows with unread answers that do not ask; working: the project
 * chats that work (a conductor or a lead chat works in the background: it does not count).
 * Archived never counts.
 */
export function chatsCount(model) {
  const rows = [...model.conductors, ...model.chats];
  return {
    asks: rows.filter((r) => r.state === 'asks').length,
    unread: rows.filter((r) => r.state !== 'asks' && r.unread > 0).length,
    working: rows.filter((r) => r.kind === 'chat' && r.state === 'working').length,
  };
}

let ctx = null;

/** The browser key of the last conductor message that each conductor row has seen ({ <row key>: <message at or text> }). */
const SEEN_KEY = 'dash-conductor-seen';
/**
 * Marks a new message of a conductor to you as one unread answer, as a chat answer: once per message (its at time, else its
 * text), and not while that conductor chat is on screen. Opening the conductor chat reads it (chatBind() in panel.js).
 */
function noteConductorMessages() {
  let seen = {};
  try { seen = JSON.parse(localStorage.getItem(SEEN_KEY) || '{}') || {}; } catch {}
  let changed = false;
  for (const gi of chatGroups(ctx.state)) {
    const ask = gi.conductor && gi.conductor.ask;
    if (!ask) continue;
    const key = 'group:' + gi.group + '/conductor', sig = ask.at || ask.text;
    if (seen[key] === sig) continue;
    seen[key] = sig; changed = true;
    const onScreen = ctx.openChatKey === key && !(typeof document !== 'undefined' && document.hidden);
    if (!onScreen) ctx.markAnswered && ctx.markAnswered(key, true);
  }
  if (changed) try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch {}
}
let archOpen = false;
let lastHtml = '';

/** Gives the model of the page now: the pick, the state and the project chats; q is the search text. */
const modelNow = (q) => chatsModel(chatGroups(ctx.state), ctx.pcs, { scope: ctx.projScope, projects: ctx.state, q, answered: ctx.chatAnswered, unread: ctx.chatUnread || new Map() });

/**
 * Draws the count on the 💬 icon from the pick: the rows that need you, that is the rows that ask you and the chats with
 * unread answers. Red when one asks you, else the accent color. A working row does not count: work is no notification.
 * While at least one row works, three small dots under the icon (#chatsBusy) show it, beside any count.
 * Shows ✓ Mark all read in the head while a chat of the pick is unread.
 */
export function drawChatsBtn() {
  if (!ctx) return;
  noteConductorMessages();
  const n = chatsCount(modelNow(''));
  const el = ctx.byId('chatsN'), v = n.asks + n.unread;
  if (el) {
    el.textContent = v ? String(v) : '';
    el.className = 'chip ' + (n.asks ? 'bad' : 'unread');
    el.hidden = !v;
  }
  const busy = ctx.byId('chatsBusy');
  if (busy) busy.hidden = !n.working;
  const btn = ctx.byId('chatsBtn');
  if (btn) btn.title = 'Chats' + (v ? ': ' + [n.asks ? n.asks + ' ask you' : '', n.unread ? n.unread + ' unread' : ''].filter(Boolean).join(', ') : '') +
    (n.working ? ' · ' + n.working + ' working' : '') + ' · Control+Shift+A: the next one that asks';
  const all = ctx.byId('chatRead');
  if (all) all.hidden = !n.unread;
}

/** Gives an inline line icon (24 grid, the stroke style of the icon bar) from its SVG shapes. */
const svg = (shapes) => '<svg class="csico" viewBox="0 0 24 24" aria-hidden="true">' + shapes + '</svg>';
/** The row icons: a checklist (a conductor opens the checklist), a compass (a lead), the 💬 bubble of the icon bar (a chat). */
const ICON = {
  conductor: svg('<path d="M4.5 7l1.5 1.5L9 5.5M4.5 13.5l1.5 1.5L9 12M12 7h7.5M12 13.5h7.5M4.5 19h15"/>'),
  lead: svg('<circle cx="12" cy="12" r="8"/><path d="M15.2 8.8l-1.9 4.5-4.5 1.9 1.9-4.5z"/>'),
  chat: svg('<path d="M4.5 5.5h15v10h-9l-4.5 3.5v-3.5h-1.5z"/>'),
};
/** The icons of the hover button of a row: an envelope with a dot (mark unread), a check (mark read). */
const MARK_UNREAD = svg('<path d="M4.5 7.5h10M4.5 7.5v10h15v-5"/><path d="M4.5 8l7.5 5 3-2"/><circle cx="18.5" cy="6.5" r="2.2"/>');
const MARK_READ = svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>');
/** The archive icon (the Archived fold, the archive button of a row) and the unarchive icon (an arrow out of the box). */
const ARCH_ICON = svg('<rect x="3.5" y="5" width="17" height="4" rx="1"/><path d="M5 9v10h14V9M10 12.5h4"/>');
const UNARCH_ICON = svg('<rect x="3.5" y="5" width="17" height="4" rx="1"/><path d="M5 9v10h14V9M12 17.5v-5.5M9.5 14.5 12 12l2.5 2.5"/>');
/** The words of the unread pill of a row. */
const unreadWord = (n) => n + (n === 1 ? ' unread answer' : ' unread answers');
/**
 * Gives the HTML of one row: icon, name and small line, then the age (project chats) above the unread count or the state
 * dot. A project chat row also gets a hover button that marks it unread or read (beside the row button, not inside it).
 */
function rowHtml(r) {
  const { escA } = ctx;
  const cur = r.key === ctx.selected ? ' aria-current="true"' : '';
  const age = r.kind === 'chat' ? shortAge(r.at) : '';
  const un = r.unread > 0;
  const mark = un ? '<span class="csunread" title="' + unreadWord(r.unread) + '">' + (r.unread > 99 ? '99+' : r.unread) + '</span>'
    : '<i class="csdot ' + r.state + '" title="' + STATE_WORD[r.state] + '"></i>';
  const toggle = r.kind === 'chat' || r.kind === 'conductor' ? '<button type="button" class="cstog" data-unread-toggle data-key="' + escA(r.key) + '" data-on="' + (un ? '0' : '1') +
    '" title="' + (un ? 'Mark as read' : 'Mark as unread') + '" aria-label="' + (un ? 'Mark as read: ' : 'Mark as unread: ') + escA(r.name) + '">' +
    (un ? MARK_READ : MARK_UNREAD) + '</button>' : '';
  // a project chat row also gets an archive button (an archived row: unarchive); it closes the chat's tab
  const arch = r.kind === 'chat' ? '<button type="button" class="cstog csarc" data-chat-arch="' + (r.archived ? '0' : '1') + '" data-key="' + escA(r.key) +
    '" title="' + (r.archived ? 'Unarchive: show this chat in Chats again' : 'Archive this chat (the transcript stays)') + '" aria-label="' +
    (r.archived ? 'Unarchive: ' : 'Archive: ') + escA(r.name) + '">' + (r.archived ? UNARCH_ICON : ARCH_ICON) + '</button>' : '';
  return '<div role="listitem" class="csli"><button type="button" class="csrow' + (un ? ' isunread' : '') + '" data-chat-row data-kind="' + r.kind + '" data-key="' + escA(r.key) +
    '" data-group="' + escA(r.group || '') + '" data-project="' + escA(r.project || '') + '" data-lead="' + escA(r.lead || '') + '"' + cur +
    ' data-state="' + r.state + '"><span class="csic" aria-hidden="true">' + ICON[r.kind] +
    '</span><span class="csmain"><span class="csname">' + esc(r.name) + '</span><span class="sub">' + esc(r.sub) + '</span>' +
    '</span><span class="csmeta">' + (age ? '<span class="csage">' + age + '</span>' : '') + mark + '</span></button>' + toggle + arch + '</div>';
}
/** Gives the HTML of a section head with its row count. */
const headHtml = (title, n) => '<div role="listitem" class="csgrp">' + title + ' <span class="cscnt">' + n + '</span></div>';

/** Gives the HTML of the three groups of the side view for the model m and the search text q. */
function listHtml(m, q) {
  let h = '';
  if (m.conductors.length) h += headHtml('Conductors', m.conductors.length) + m.conductors.map((r) => rowHtml(r)).join('');
  if (m.chats.length) h += headHtml('Chats', m.chats.length) + m.chats.map((r) => rowHtml(r)).join('');
  if (m.archived.length) {
    const open = archOpen || !!q;
    h += '<div role="listitem"><button type="button" class="csgrp csfold" data-arch-fold aria-expanded="' + open + '"><span class="cschev" aria-hidden="true">' + (open ? '▾' : '▸') +
      '</span>' + ARCH_ICON + 'Archived <span class="cscnt">' + m.archived.length + '</span></button></div>' + (open ? m.archived.map((r) => rowHtml(r)).join('') : '');
  }
  if (!h) h = '<div role="listitem" class="dim csnone">' + (q ? 'No chat matches.' : 'No chats yet.') + '</div>';
  return h;
}

/**
 * Draws the 💬 count and, while the Chats view shows, the rows into #chatlist. It returns at once before initChatsSide()
 * (D12), and draws the list only when its HTML changed and no text is selected in it.
 */
export function renderChatSide() {
  if (!ctx) return;
  drawChatsBtn();
  if (sideState.view !== 'chats') return;
  const list = ctx.byId('chatlist');
  if (!list) return;
  const q = (ctx.byId('chatq') || {}).value || '';
  const html = listHtml(modelNow(q), q.trim());
  if (html === lastHtml || ctx.selectionIn(list)) return;
  lastHtml = html;
  // a paint replaces the row buttons: put the keyboard focus back on the row with the same key (or the Archived fold)
  const act = typeof document === 'undefined' ? null : document.activeElement;
  const had = act && list.contains && list.contains(act) ? act : null;
  const key = had && had.dataset ? had.dataset.key : undefined;
  const fold = !!(had && had.matches && had.matches('[data-arch-fold]'));
  list.innerHTML = html;
  if (!had) return;
  const back = fold ? list.querySelector('[data-arch-fold]') : [...list.querySelectorAll('[data-chat-row]')].find((b) => b.dataset.key === key);
  if (back) back.focus({ preventScroll: true });
}

/**
 * Opens what a row names (D2, D10): a project chat as a kept tab; a conductor or lead in the checklist of its group.
 * item: { kind: 'conductor' | 'lead' | 'chat', key, group, project, lead }. A row click and the next-ask
 * key (Control+Shift+A) both call it. It does nothing before initChatsSide().
 */
export function openChatRow(item) {
  if (!ctx || !item) return;
  const { kind, key, group, project, lead } = item;
  if (kind === 'chat') return ctx.openSession(key);
  if (kind === 'conductor') { ctx.ckChat = null; return ctx.showChecklist(group); }
  if (kind === 'lead') { ctx.ckChat = { project, slug: lead }; ctx.ckChatGroup = group; return ctx.showChecklist(group); }
}

/**
 * Wires the Chats side view. operations: byId, escA, selectionIn, openSession, openNewSession, showChecklist, find, post,
 * closeSession, refresh (the archive button of a row),
 * chatAnswered, chatUnread, markUnread, markAnswered, unreadChanged (draws the other views that show the marks), openChatKey (the key of the chat on screen), the getters state, pcs, projScope and selected, and the setters ckChat and ckChatGroup.
 */
export function initChatsSide(operations) {
  ctx = operations;
  const { byId } = ctx;
  byId('chatNew').addEventListener('click', () => ctx.openNewSession());
  byId('chatq').addEventListener('input', () => renderChatSide());
  byId('chatRead')?.addEventListener('click', () => {
    const m = modelNow('');
    for (const r of [...m.conductors, ...m.chats]) if (r.unread > 0) ctx.markUnread(r.key, false);
    ctx.unreadChanged?.();
    renderChatSide();
  });
  byId('chatlist').addEventListener('click', (e) => {
    const a = e.target.closest('[data-chat-arch]');
    if (a) {
      a.disabled = true;
      setChatArchived(ctx.find(a.dataset.key), a.dataset.chatArch === '1', ctx).then(() => renderChatSide(), () => renderChatSide());
      return;
    }
    const t = e.target.closest('[data-unread-toggle]');
    if (t) { ctx.markUnread(t.dataset.key, t.dataset.on === '1'); ctx.unreadChanged?.(); return renderChatSide(); }
    // a search keeps Archived open: the fold changes only with an empty search box, so it does not flip out of sight
    if (e.target.closest('[data-arch-fold]')) { if (!(byId('chatq').value || '').trim()) archOpen = !archOpen; return renderChatSide(); }
    const b = e.target.closest('[data-chat-row]');
    if (b) openChatRow({ ...b.dataset });
  });
}
