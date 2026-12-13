import { scopeHas } from '../../page/js/shell/scope.js';
import { esc } from '../../page/js/text.js';
import { sideState } from '../../page/js/shell/activity-bar.js';

// --- 💬 Chats side view: the second view of the side bar, in the place of the plan list. It lists the conductors,
// the live sprints with their lead chats, the project chats and the other lead chats, and a folded 📦 Archived.
// Data: chatsInfo on each project of a group in /api/state, and the project chats (pcs). Guide: docs/plans-dashboard.md, "Chats side view".

/** The order of the row states in 💬 Chats: asks first, then working, answered, idle, off. */
const STATE_RANK = { asks: 0, working: 1, answered: 2, idle: 3, off: 4 };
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

/**
 * Gives the rows of the Chats side view: { conductors, sprints, chats, archived }.
 * groups: chatGroups(state); pcs: the project chats of the page; scope: the project pick; projects: the /api/state list;
 * q: the search text; answered: the Set of the chat keys that the agent answered.
 * A row is { key, kind: 'conductor' | 'lead' | 'sprint' | 'chat', name, project, group, state, sub } (a sprint row also has
 * leads, status, done and total). A project chat or lead row shows when its project is in the pick; a conductor or sprint
 * row shows when one project of its group is in the pick. 💬 Chats sorts by state, then project chats newest first, then
 * lead chats by project and slot. A search matches the title, the project, the group and the sprint name.
 */
export function chatsModel(groups, pcs, { scope = '', projects = [], q = '', answered = new Set() } = {}) {
  const needle = String(q || '').trim().toLowerCase();
  const inPick = (project) => scopeHas(scope, project, projects);
  const groupIn = (g) => projects.some((p) => p.group === g && inPick(p.name));
  const conductors = [], sprints = [], leadsOut = [], chats = [], archived = [];
  for (const gi of groups || []) {
    const g = gi.group;
    if (!groupIn(g)) continue;
    const c = gi.conductor;
    if (c) {
      const state = c.asks || c.ask ? 'asks' : c.busy ? 'working' : c.on || c.live ? 'idle' : 'off';
      const sub = state === 'asks' ? 'asks you: ' + (c.ask ? firstLine(c.ask.text) : 'a permission') : STATE_WORD[state];
      const row = { key: 'group:' + g + '/conductor', kind: 'conductor', name: g + ' conductor', project: '', group: g, state, sub };
      if (hit(needle, row.name, g, c.ask && c.ask.text)) conductors.push(row);
    }
    const leads = (gi.leads || []).filter((l) => inPick(l.project)).map((l) => {
      const state = chatStateOf(l);
      return { key: 'lead:' + l.project + '/' + l.lead, kind: 'lead', name: l.project + ' ' + l.lead, project: l.project, lead: l.lead, group: g, state, sub: STATE_WORD[state] };
    });
    const taken = new Set();
    for (const s of gi.sprints || []) {
      const mine = leads.filter((l) => !taken.has(l.key) && (s.projects || []).includes(l.project));
      for (const l of mine) taken.add(l.key);
      const done = s.ticketsDone || 0, total = s.ticketsTotal || 0;
      const sub = done + '/' + total + ' tickets' + (s.deadlineText ? ' · due ' + s.deadlineText : '') + ' · ' + s.status;
      const state = mine.some((l) => l.state === 'asks') ? 'asks' : mine.some((l) => l.state === 'working') ? 'working' : 'idle';
      const own = hit(needle, s.name, g, ...(s.projects || []));
      const shown = own ? mine : mine.filter((l) => hit(needle, l.name, l.project, g, s.name));
      if (!own && !shown.length) continue;
      sprints.push({ key: 'sprint:' + g + '/' + s.name, kind: 'sprint', name: s.name, project: '', group: g, state, sub, status: s.status, done, total, leads: shown });
    }
    for (const l of leads) if (!taken.has(l.key) && hit(needle, l.name, l.project, g)) leadsOut.push(l);
  }
  const groupOf = (project) => (projects.find((p) => p.name === project) || {}).group || '';
  for (const c of pcs || []) {
    if (!inPick(c.project)) continue;
    const state = c.chatWaits > 0 ? 'asks' : c.chatting ? 'working' : answered.has(c.key) ? 'answered' : 'idle';
    const row = { key: c.key, kind: 'chat', name: c.title || c.slug || c.key, project: c.project, group: groupOf(c.project), state, sub: c.project + ' · ' + STATE_WORD[state], at: lastMs(c) };
    if (!hit(needle, row.name, row.project, row.group)) continue;
    (c.archived ? archived : chats).push(row);
  }
  const byState = (a, b) => STATE_RANK[a.state] - STATE_RANK[b.state];
  const pcOrder = (a, b) => byState(a, b) || b.at - a.at;
  chats.sort(pcOrder);
  archived.sort((a, b) => b.at - a.at);
  // project chats first inside a state, then lead chats by project and slot (the leads keep their slot order)
  const all = [...chats, ...leadsOut].sort((a, b) => byState(a, b)
    || (a.kind === 'chat' ? 0 : 1) - (b.kind === 'chat' ? 0 : 1)
    || (a.kind === 'chat' ? b.at - a.at : 0)
    || (a.kind === 'lead' ? a.project.localeCompare(b.project) : 0));
  return { conductors, sprints, chats: all, archived };
}

/**
 * Gives the counts of the 💬 icon: { asks, working }. asks: the conductors that ask (once each), the leads under the
 * sprints that ask and the rows of 💬 Chats that ask; working: the same rows that work. 📦 Archived never counts.
 */
export function chatsCount(model) {
  const rows = [...model.conductors, ...model.sprints.flatMap((s) => s.leads), ...model.chats];
  return { asks: rows.filter((r) => r.state === 'asks').length, working: rows.filter((r) => r.state === 'working').length };
}

let ctx = null;
let archOpen = false;
let lastHtml = '';

/** Gives the model of the page now: the pick, the state and the project chats; q is the search text. */
const modelNow = (q) => chatsModel(chatGroups(ctx.state), ctx.pcs, { scope: ctx.projScope, projects: ctx.state, q, answered: ctx.chatAnswered });

/** Draws the count on the 💬 icon from the pick (D7): the rows that ask you (red), else the rows that work (blue). */
export function drawChatsBtn() {
  if (!ctx) return;
  const n = chatsCount(modelNow(''));
  const el = ctx.byId('chatsN'), v = n.asks || n.working;
  if (el) {
    el.textContent = v ? String(v) : '';
    el.className = 'chip ' + (n.asks ? 'bad' : 'live');
    el.hidden = !v;
  }
  const btn = ctx.byId('chatsBtn');
  if (btn) btn.title = 'Chats (' + v + ')' + (n.asks ? ', ' + n.asks + ' ask you' : '') + (n.working ? ', ' + n.working + ' working' : '') + ' · Control+Shift+A: the next one that asks';
}

const ICON = { conductor: '☑', lead: '🧭', sprint: '🏁', chat: '💬' };
/** Gives the HTML of one row. */
function rowHtml(r, extra = '') {
  const { escA } = ctx;
  const cur = r.key === ctx.selected ? ' aria-current="true"' : '';
  const bar = r.kind === 'sprint' ? '<span class="csbar"><i style="width:' + (r.total ? Math.round(100 * r.done / r.total) : 0) + '%"></i></span>' : '';
  return '<div role="listitem"><button type="button" class="csrow' + extra + '" data-chat-row data-kind="' + r.kind + '" data-key="' + escA(r.key) +
    '" data-group="' + escA(r.group || '') + '" data-project="' + escA(r.project || '') + '" data-lead="' + escA(r.lead || '') +
    '" data-sprint="' + escA(r.kind === 'sprint' ? r.name : '') + '"' + cur + '><span class="csic" aria-hidden="true">' + ICON[r.kind] +
    '</span><span class="csmain"><span class="csname">' + esc(r.name) + '</span><span class="sub">' + esc(r.sub) + '</span>' + bar +
    '</span><i class="csdot ' + r.state + '" title="' + STATE_WORD[r.state] + '"></i></button></div>';
}
/** Gives the HTML of a section head with its row count. */
const headHtml = (title, n) => '<div role="listitem" class="csgrp">' + title + ' <span class="dim">' + n + '</span></div>';

/** Gives the HTML of the four groups of the side view for the model m and the search text q. */
function listHtml(m, q) {
  let h = '';
  if (m.conductors.length) h += headHtml('☑ Conductors', m.conductors.length) + m.conductors.map((r) => rowHtml(r)).join('');
  if (m.sprints.length) h += headHtml('🏁 Sprints', m.sprints.length) + m.sprints.map((s) => rowHtml(s) + s.leads.map((l) => rowHtml(l, ' cslead')).join('')).join('');
  if (m.chats.length) h += headHtml('💬 Chats', m.chats.length) + m.chats.map((r) => rowHtml(r)).join('');
  if (m.archived.length) {
    const open = archOpen || !!q;
    h += '<div role="listitem"><button type="button" class="csgrp csfold" data-arch-fold aria-expanded="' + open + '">' + (open ? '▾' : '▸') +
      ' 📦 Archived <span class="dim">' + m.archived.length + '</span></button></div>' + (open ? m.archived.map((r) => rowHtml(r)).join('') : '');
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
  // a paint replaces the row buttons: put the keyboard focus back on the row with the same key (or the 📦 fold)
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
 * Opens what a row names (D2, D10): a project chat as a kept tab; a conductor, lead or sprint in the checklist of its group.
 * item: { kind: 'conductor' | 'lead' | 'sprint' | 'chat', key, group, project, lead, sprint }. A row click and the next-ask
 * key (Control+Shift+A) both call it. It does nothing before initChatsSide().
 */
export function openChatRow(item) {
  if (!ctx || !item) return;
  const { kind, key, group, project, lead, sprint } = item;
  if (kind === 'chat') return ctx.openSession(key);
  if (kind === 'conductor') { ctx.ckChat = null; return ctx.showChecklist(group); }
  if (kind === 'lead') { ctx.ckChat = { project, slug: lead }; ctx.ckChatGroup = group; return ctx.showChecklist(group); }
  // the group first: ckShowSprint() paints the checklist of the group picked now, so a pick of the old group would load its ledger
  if (kind === 'sprint') { ctx.showChecklist(group); return ctx.ckShowSprint(ctx.byId('detail'), sprint); }
}

/**
 * Wires the Chats side view. operations: byId, escA, selectionIn, openSession, openNewSession, showChecklist, ckShowSprint,
 * chatAnswered, the getters state, pcs, projScope and selected, and the setters ckChat and ckChatGroup.
 */
export function initChatsSide(operations) {
  ctx = operations;
  const { byId } = ctx;
  byId('chatNew').addEventListener('click', () => ctx.openNewSession());
  byId('chatq').addEventListener('input', () => renderChatSide());
  byId('chatlist').addEventListener('click', (e) => {
    // a search keeps 📦 Archived open: the fold changes only with an empty search box, so it does not flip out of sight
    if (e.target.closest('[data-arch-fold]')) { if (!(byId('chatq').value || '').trim()) archOpen = !archOpen; return renderChatSide(); }
    const b = e.target.closest('[data-chat-row]');
    if (b) openChatRow({ ...b.dataset });
  });
}
