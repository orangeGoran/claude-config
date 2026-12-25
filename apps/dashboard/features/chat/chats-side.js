import { scopeHas } from '../../page/js/shell/scope.js';
import { esc } from '../../page/js/text.js';
import { sideState, viewKey, revealKey } from '../../page/js/shell/activity-bar.js';
import { setChatArchived, setChatPinned } from '../../page/js/chat-archive.js';
import { icon } from '../../page/js/icons.js';
import { markChatSnippet } from './chat-words.js';

// --- 💬 Chats side view: the second view of the side bar, in the place of the plan list. It lists the conductors,
// the project chats, the lead chats that ask you, and a folded Archived.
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
/** Tells if the screen is 600 px wide or less (false with no matchMedia, as in Node). */
const narrowScreen = () => typeof matchMedia === 'function' && matchMedia('(max-width: 600px)').matches;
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
 * A row is { key, kind: 'all' | 'conductor' | 'lead' | 'chat', name, project, group, state, sub }. A project chat or lead row
 * shows when its project is in the pick (a lead only while it asks you: the conductor drives the others); a conductor row
 * shows when one project of its group is in the pick. 💬 Chats lists the pinned project chats first (a chat row has
 * pinned: true), then the other project chats, each part newest created first, then the
 * asking lead chats by project and slot; a state change never moves a row (an idle
 * project chat shows only its project on the small line). Archived is newest created first too. A search matches the title, the
 * first line of the first message (asked), the project and the group; for a project chat also its slug and its session ids (ids).
 * textHits: the Map of the project chat keys that the text search found to their snippet; a project chat that fails the
 * title search but has a text hit is a row with textHit: true and snippet (the line of the message with the hit).
 * all: true puts the chat for all groups (kind 'all') first in conductors when a chatsInfo has `all`; the project pick does
 * not hide it. Its default is false on a screen of 600 px or less, where the conductor dock that shows this chat is hidden.
 */
export function chatsModel(groups, pcs, { scope = '', projects = [], q = '', answered = new Set(), unread = new Map(), textHits = new Map(), all = !narrowScreen() } = {}) {
  const needle = String(q || '').trim().toLowerCase();
  const inPick = (project) => scopeHas(scope, project, projects);
  const groupIn = (g) => projects.some((p) => p.group === g && inPick(p.name));
  const conductors = [], leadsOut = [], chats = [], archived = [];
  const allInfo = all ? ((groups || []).find((gi) => gi.all) || {}).all : null;
  if (allInfo) {
    const state = chatStateOf(allInfo);
    const row = { key: 'all:groups/global', kind: 'all', name: 'All groups', project: '', group: '', state, sub: STATE_WORD[state], unread: 0 };
    if (hit(needle, row.name)) conductors.push(row);
  }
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
      // the conductor drives its leads: a lead gets a row only while it asks you for a permission
      if (state !== 'asks') continue;
      const row = { key: 'lead:' + l.project + '/' + l.lead, kind: 'lead', name: l.project + ' ' + l.lead, project: l.project, lead: l.lead, group: g, state, sub: STATE_WORD[state] };
      if (hit(needle, row.name, row.project, g)) leadsOut.push(row);
    }
  }
  const groupOf = (project) => (projects.find((p) => p.name === project) || {}).group || '';
  for (const c of pcs || []) {
    // a past lead session that was only opened to read (Lead history, no message sent) has no row: its tab shows it
    if (!inPick(c.project) || c.leadRead) continue;
    const state = c.chatWaits > 0 ? 'asks' : c.chatting ? 'working' : answered.has(c.key) ? 'answered' : 'idle';
    // the name is the short title of the summary model when the chat has one; asked is the first line of the first message
    const asked = c.asked && c.asked !== c.title ? c.asked : '';
    const row = { key: c.key, kind: 'chat', archived: !!c.archived, pinned: !!c.pinned && !c.archived, fromLead: !!c.fromLead, name: c.title || c.slug || c.key, asked, project: c.project, group: groupOf(c.project), state, sub: c.project + (state === 'idle' || state === 'answered' ? '' : ' · ' + STATE_WORD[state]), at: lastMs(c), created: createdMs(c),
      unread: answered.has(c.key) ? Math.max(1, unread.get(c.key) || 1) : 0 };
    if (!hit(needle, row.name, row.asked, row.project, row.group, c.slug, ...(c.ids || []))) {
      // the text search: the words of one question or answer (a title hit keeps its normal row)
      if (!needle || !textHits.has(c.key)) continue;
      row.textHit = true;
      row.snippet = String(textHits.get(c.key) || '');
    }
    (c.archived ? archived : chats).push(row);
  }
  // a fixed order: a chat keeps its place when it works, answers or asks (the tint, the dot and the 💬 count show the state)
  const byCreated = (a, b) => b.created - a.created || a.key.localeCompare(b.key);
  const byPin = (a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || byCreated(a, b);
  chats.sort(byPin);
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

/** The shortest trimmed search text that asks the server for a text search. */
const TEXT_MIN = 3;
/** How long the text search waits after the last key (ms). */
const TEXT_WAIT_MS = 250;
/**
 * The text search of the Chats view (shared page state; a test resets its fields first). id: the identity (the trimmed
 * search text and the picked project names) of the waiting timer or the running request, '' when none; seq: the number of
 * the newest request (an answer with another number is dropped); timer: the waiting timer; hits: the Map of chat key to
 * snippet; shown: the identity of hits; composing: true while an input method builds a word.
 */
export const textSearch = { id: '', seq: 0, timer: null, hits: new Map(), shown: '', composing: false };
/** The functions the text search uses: the page's own by default; tests replace them. */
export const searchDeps = {
  fetch: (...a) => fetch(...a),
  setTimeout: (...a) => setTimeout(...a),
  clearTimeout: (...a) => clearTimeout(...a),
};

/** Gives the names of the projects in the pick, in the order of the state. */
const pickNames = () => (ctx.state || []).filter((p) => p && p.name && scopeHas(ctx.projScope, p.name, ctx.state)).map((p) => p.name);
/** Gives the identity of a text search for the search text q, or '' when q is too short or the pick is empty. */
const identityOf = (q) => {
  const t = String(q || '').trim(), names = pickNames();
  return t.length < TEXT_MIN || !names.length ? '' : t + '\n' + names.join(',');
};
/** Stops the waiting timer, and drops the answer of a running request. */
const stopTextSearch = () => {
  if (textSearch.timer !== null) searchDeps.clearTimeout(textSearch.timer);
  textSearch.timer = null;
  if (textSearch.id) textSearch.seq++;
  textSearch.id = '';
};
/** Gives the text hits of the search text q: only the hits of its own identity, else an empty Map. */
const textHitsOf = (q) => {
  const id = identityOf(q);
  return id && id === textSearch.shown ? textSearch.hits : new Map();
};

/** Asks the server for the text hits of the identity id (the trimmed text t, the project names), then paints. */
function runTextSearch(id, t, names) {
  textSearch.timer = null;
  const n = ++textSearch.seq;
  const done = (hits) => {
    if (n !== textSearch.seq) return;
    textSearch.id = '';
    textSearch.shown = id;
    textSearch.hits = new Map(hits.map((h) => [h.project + '/' + h.slug, String(h.snippet || '')]));
    renderChatSide();
  };
  Promise.resolve()
    .then(() => searchDeps.fetch('/api/chat-search?q=' + encodeURIComponent(t) + '&projects=' + encodeURIComponent(names.join(','))))
    .then((r) => (r && r.ok ? r.json() : Promise.reject(new Error('chat search ' + (r && r.status)))))
    .then((b) => done(Array.isArray(b && b.hits) ? b.hits.filter((h) => h && typeof h.project === 'string' && typeof h.slug === 'string') : []),
      // an error shows the title hits only, and does not ask again until the search or the pick changes
      () => done([]));
}

/**
 * Starts, keeps or stops the text search for the search text q (from renderChatSide()). A text under 3 characters or an
 * empty pick stops the timer and clears the hits at once; an identity that the shown hits or the waiting timer or request
 * already have changes nothing; else the timer starts again (250 ms after the last key). No timer while an input method
 * builds a word.
 */
function syncTextSearch(q) {
  const id = identityOf(q);
  if (!id) { stopTextSearch(); textSearch.shown = ''; textSearch.hits = new Map(); return; }
  if (id === textSearch.shown) { stopTextSearch(); return; }
  if (id === textSearch.id) return;
  stopTextSearch();
  if (textSearch.composing) return;
  const t = String(q).trim(), names = pickNames();
  textSearch.id = id;
  textSearch.timer = searchDeps.setTimeout(() => runTextSearch(id, t, names), TEXT_WAIT_MS);
}

/** Gives the model of the page now: the pick, the state and the project chats; q is the search text. */
const modelNow = (q) => chatsModel(chatGroups(ctx.state), ctx.pcs, { scope: ctx.projScope, projects: ctx.state, q, answered: ctx.chatAnswered, unread: ctx.chatUnread || new Map(), textHits: textHitsOf(q) });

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
  if (btn) btn.title = 'Chats (' + viewKey(2) + ')' + (v ? ': ' + [n.asks ? n.asks + ' ask you' : '', n.unread ? n.unread + ' unread' : ''].filter(Boolean).join(', ') : '') +
    (n.working ? ' · ' + n.working + ' working' : '') + ' · Control+Shift+A: the next one that asks · ' + revealKey() + ': show the open chat';
  const all = ctx.byId('chatRead');
  if (all) all.hidden = !n.unread;
}

/** The row icons of icons.js: a checklist (a conductor opens the checklist), a compass (a lead, and a project chat opened from Lead history), the chat bubble of the icon bar. */
const svg = (name) => icon(name, 'csico');
const ICON = { all: svg('checklist'), conductor: svg('checklist'), lead: svg('lead'), chat: svg('chat') };
/** The icons of the hover button of a row: an envelope with a dot (mark unread), a check (mark read). */
const MARK_UNREAD = svg('markUnread');
const MARK_READ = svg('check');
/** The archive icon (the Archived fold, the archive button of a row) and the unarchive icon (an arrow out of the box). */
const ARCH_ICON = svg('archive');
const UNARCH_ICON = svg('unarchive');
/** The pin icon (pin a chat to the top of Chats) and the unpin icon (a pin with a slash). */
const PIN_ICON = svg('pin');
const UNPIN_ICON = svg('unpin');
/** The words of the unread pill of a row. */
const unreadWord = (n) => n + (n === 1 ? ' unread answer' : ' unread answers');
/**
 * Gives the HTML of one row: icon, name and small line, then the age (project chats) above the unread count or the state
 * dot. A project chat row also gets a hover button that marks it unread or read (beside the row button, not inside it).
 * A row found by the chat text gets a third line: its snippet, with the hits of the search text q marked.
 */
function rowHtml(r, q) {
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
  // a project chat row that is not archived also gets a pin button (a pinned row: unpin)
  const pin = r.kind === 'chat' && !r.archived ? '<button type="button" class="cstog cspin" data-chat-pin="' + (r.pinned ? '0' : '1') + '" data-key="' + escA(r.key) +
    '" title="' + (r.pinned ? 'Unpin this chat' : 'Pin this chat to the top') + '" aria-label="' + (r.pinned ? 'Unpin: ' : 'Pin: ') + escA(r.name) + '">' +
    (r.pinned ? UNPIN_ICON : PIN_ICON) + '</button>' : '';
  return '<div role="listitem" class="csli"><button type="button" class="csrow' + (un ? ' isunread' : '') + '" data-chat-row data-kind="' + r.kind + '" data-key="' + escA(r.key) +
    '" data-group="' + escA(r.group || '') + '" data-project="' + escA(r.project || '') + '" data-lead="' + escA(r.lead || '') + '"' + cur +
    ' data-state="' + r.state + '"><span class="csic" aria-hidden="true">' + (r.fromLead ? ICON.lead : ICON[r.kind]) +
    '</span><span class="csmain"><span class="csname"' + (r.asked ? ' title="' + escA(r.asked) + '"' : '') + '>' + esc(r.name) + '</span><span class="sub">' + esc(r.sub) + '</span>' +
    (r.snippet ? '<span class="cssnip">' + markChatSnippet(r.snippet, q || '') + '</span>' : '') +
    '</span><span class="csmeta">' + (age ? '<span class="csage">' + age + '</span>' : '') + mark + '</span></button>' + pin + toggle + arch + '</div>';
}
/** Gives the HTML of a section head with its row count. */
const headHtml = (title, n) => '<div role="listitem" class="csgrp">' + title + ' <span class="cscnt">' + n + '</span></div>';

/** Gives the HTML of the three groups of the side view for the model m and the search text q. */
function listHtml(m, q) {
  let h = '';
  if (m.conductors.length) h += headHtml('Conductors', m.conductors.length) + m.conductors.map((r) => rowHtml(r, q)).join('');
  const pinned = m.chats.filter((r) => r.pinned), rest = m.chats.filter((r) => !r.pinned);
  if (pinned.length) h += headHtml(PIN_ICON + 'Pinned', pinned.length) + pinned.map((r) => rowHtml(r, q)).join('');
  if (rest.length) h += headHtml('Chats', rest.length) + rest.map((r) => rowHtml(r, q)).join('');
  if (m.archived.length) {
    const open = archOpen || !!q;
    h += '<div role="listitem"><button type="button" class="csgrp csfold" data-arch-fold aria-expanded="' + open + '"><span class="cschev" aria-hidden="true">' + icon(open ? 'chevDown' : 'chevRight', 'solo') +
      '</span>' + ARCH_ICON + 'Archived <span class="cscnt">' + m.archived.length + '</span></button></div>' + (open ? m.archived.map((r) => rowHtml(r, q)).join('') : '');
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
  // before the "HTML did not change" return: typing that keeps the title rows the same still starts the text search
  syncTextSearch(q);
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
 * Shows the row of the chat `key` in the Chats side view (⇧⌘E): it opens the Archived fold for an archived chat, clears a
 * search that hides the row, draws the list and scrolls the row into view. Call it after the Chats view shows.
 */
export function revealChatRow(key) {
  if (!ctx || !key) return;
  const has = (rows) => rows.some((r) => r.key === key);
  if (has(modelNow('').archived || [])) archOpen = true;
  const box = ctx.byId('chatq');
  const q = box ? (box.value || '').trim() : '';
  if (q) {
    const m = modelNow(q);
    if (!has([...m.conductors, ...m.chats, ...(m.archived || [])])) box.value = '';
  }
  renderChatSide();
  const list = ctx.byId('chatlist');
  const row = list && [...list.querySelectorAll('[data-chat-row]')].find((b) => b.dataset.key === key);
  if (row) row.scrollIntoView({ block: 'nearest' });
}

/**
 * Opens what a row names (D2, D10): a project chat as a kept tab; a conductor or lead in the checklist of its group; the
 * chat for all groups in the conductor dock. item: { kind: 'all' | 'conductor' | 'lead' | 'chat', key, group, project, lead }. A row click and the next-ask
 * key (Control+Shift+A) both call it. It does nothing before initChatsSide().
 */
export function openChatRow(item) {
  if (!ctx || !item) return;
  const { kind, key, group, project, lead } = item;
  if (kind === 'chat') return ctx.openSession(key);
  if (kind === 'all') return ctx.showAllChat();
  if (kind === 'conductor') { ctx.ckChat = null; return ctx.showChecklist(group, false); }
  if (kind === 'lead') { ctx.ckChat = { project, slug: lead }; ctx.ckChatGroup = group; return ctx.showChecklist(group, false); }
}

/** How long the fold of an archived row takes (ms). */
const FOLD_MS = 160;
/**
 * Folds the list row `li` to zero height and then calls `done`. With no row, no Web Animations, or the reduced-motion
 * setting, it calls `done` at once. The row stays folded until the next paint replaces it.
 */
function foldRow(li, done) {
  const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!li || typeof li.animate !== 'function' || calm) return done();
  li.style.overflow = 'clip'; // clip, not hidden: hidden keeps the row margins from collapsing, so the rows below would move down 2 px first
  const h = li.getBoundingClientRect().height;
  li.animate([{ height: h + 'px', opacity: 1 }, { height: '0px', opacity: 0 }], { duration: FOLD_MS, easing: 'ease-in', fill: 'forwards' }).finished.then(done, done);
}

/**
 * Wires the Chats side view. operations: byId, escA, selectionIn, openSession, openNewSession, showChecklist, showAllChat, find, post,
 * closeSession, refresh (the archive and pin buttons of a row),
 * chatAnswered, chatUnread, markUnread, markAnswered, unreadChanged (draws the other views that show the marks), openChatKey (the key of the chat on screen), the getters state, pcs, projScope and selected, and the setters ckChat and ckChatGroup.
 */
export function initChatsSide(operations) {
  ctx = operations;
  const { byId } = ctx;
  byId('chatNew').addEventListener('click', () => ctx.openNewSession());
  byId('chatq').addEventListener('input', () => renderChatSide());
  // an input method builds a word: no text search timer until compositionend, which paints (and starts it)
  byId('chatq').addEventListener('compositionstart', () => {
    textSearch.composing = true;
    if (textSearch.timer !== null) stopTextSearch();
  });
  byId('chatq').addEventListener('compositionend', () => { textSearch.composing = false; renderChatSide(); });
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
      // the row folds away first, so the rows below slide up instead of jumping a row height in one frame
      foldRow(a.closest && a.closest('.csli'), () =>
        setChatArchived(ctx.find(a.dataset.key), a.dataset.chatArch === '1', { ...ctx, paint: renderChatSide }).then(() => renderChatSide(), () => renderChatSide()));
      return;
    }
    const pn = e.target.closest('[data-chat-pin]');
    if (pn) {
      pn.disabled = true;
      setChatPinned(ctx.find(pn.dataset.key), pn.dataset.chatPin === '1', { ...ctx, paint: renderChatSide }).then(() => renderChatSide(), () => renderChatSide());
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
