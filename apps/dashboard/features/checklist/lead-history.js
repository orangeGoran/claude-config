// lead-history.js — the Lead history dialog of the conductor bar (docs/plans-dashboard.md, "The conductor dock"): every past
// lead chat session of the picked group, newest first. A click on a row opens the session as a project chat; the first
// message there continues a copy of the session, so the lead slot and the conductor never meet it.
import { icon } from '../../page/js/icons.js';

/** Gives the time `iso` as `HH:MM` when it is today (by `now`), else `D Mon HH:MM`; '' for no time. */
export function lhWhen(iso, now = new Date()) {
  const d = new Date(iso || '');
  if (isNaN(d)) return '';
  const two = (n) => String(n).padStart(2, '0'), hm = two(d.getHours()) + ':' + two(d.getMinutes());
  return d.toDateString() === now.toDateString() ? hm : d.getDate() + ' ' + d.toLocaleString('en', { month: 'short' }) + ' ' + hm;
}

/** Tells if the row `r` (GET /api/lead-history `sessions`) matches the search `q`: each word in its project, slot, request or reply. */
export function lhMatch(r, q) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  const hay = [r.project, r.lead, r.request, r.reply].join(' ').toLowerCase();
  return words.every((w) => hay.includes(w));
}

/**
 * Gives the HTML of the rows `rows` (GET /api/lead-history `sessions`) that match the search `q`: one button per session
 * with its time, project, slot, request and the first line of its last reply. A session whose transcript is gone is a
 * disabled row. `t` gives `esc`, `escA` and `projPill`. All text is escaped.
 * Example: a row of acme-web lead-2 at 13:57 today gives a button with `13:57`, the acme-web pill, `lead-2` and its request.
 */
export function lhRowsHtml(rows, q, t, now = new Date()) {
  const hits = (rows || []).filter((r) => lhMatch(r, q));
  if (!hits.length) return '<li class="dim lhnone">' + (rows && rows.length ? 'No lead session matches.' : 'No lead sessions yet.') + '</li>';
  return hits.map((r) => '<li><button type="button" class="lhrow" data-lh-project="' + t.escA(r.project) + '" data-lh-session="' + t.escA(r.session) + '"' +
    (r.missing ? ' disabled title="The transcript of this session is gone."' : ' title="' + t.escA('Open this ' + r.lead + ' session as a chat. A message continues a copy of it.') + '"') + '>' +
    '<span class="lhhead"><span class="lhwhen">' + t.esc(lhWhen(r.endedAt || r.startedAt, now)) + '</span>' + t.projPill(r.project) +
    '<span class="lhslot">' + t.esc(r.lead) + '</span></span>' +
    '<span class="lhreq">' + t.esc(r.request || (r.missing ? 'transcript gone' : '(no request)')) + '</span>' +
    (r.reply ? '<span class="lhrep dim">' + t.esc(r.reply) + '</span>' : '') + '</button></li>').join('');
}

let ctx;
/** The dialog: the element, the group it shows, its rows and if a load runs. */
const lh = { el: null, group: null, rows: null, busy: false };

/** Paints the title and the rows of the dialog with the search text of its box. */
function paintRows() {
  if (!lh.el) return;
  lh.el.querySelector('.lhn').textContent = (lh.group || '') + (lh.rows ? ' · ' + lh.rows.length + ' sessions' : '');
  lh.el.querySelector('.lhl').innerHTML = lh.rows ? lhRowsHtml(lh.rows, lh.el.querySelector('.lhq').value, ctx)
    : '<li class="dim lhnone">' + (lh.busy ? 'Loading…' : '') + '</li>';
}

/** Loads the rows of the group of the dialog from GET /api/lead-history and paints them. */
async function load() {
  const g = lh.group;
  if (!g) return;
  lh.busy = true; paintRows();
  let rows = [];
  try {
    const r = await fetch('/api/lead-history?group=' + encodeURIComponent(g)).then((x) => x.json());
    rows = Array.isArray(r.sessions) ? r.sessions : [];
  } catch {}
  if (g !== lh.group) return;
  lh.rows = rows; lh.busy = false;
  paintRows();
}

/** Opens the session of the row button `b` as a project chat: POST /api/lead-history/open, then the chat tab. */
async function openRow(b) {
  const project = b.dataset.lhProject, session = b.dataset.lhSession;
  b.disabled = true;
  let r;
  try { r = await ctx.post('/api/lead-history/open', { project, session }); } catch (e) { r = { error: String((e && e.message) || e) }; }
  b.disabled = false;
  if (!r || !r.ok) { if (r && r.error && !r.output) alert('⚠️ ' + r.error); return; }
  lh.el.close();
  const key = project + '/' + r.slug;
  // one refresh is not enough while another one runs: refresh until the state has the chat
  await ctx.refresh();
  for (let n = 0; n < 20 && !ctx.find(key); n++) { await new Promise((res) => setTimeout(res, 250)); await ctx.refresh(); }
  if (!ctx.find(key)) return alert('The chat is ready. Open it from the Chats side view when it shows.');
  ctx.openSession(key);
}

/**
 * Makes the Lead history dialog (#lhdlg) at the end of the page body and binds it: the search box filters, a row opens
 * its session, the ✕ and Esc close it. operations: esc, escA, projPill, post, refresh, find, openSession.
 */
export function initLeadHistory(operations) {
  ctx = operations;
  if (lh.el || typeof document === 'undefined' || !document.body) return;
  const el = document.createElement('dialog');
  el.id = 'lhdlg'; el.className = 'keysdlg lhdlg'; el.setAttribute('aria-labelledby', 'lhdlgt');
  el.innerHTML = '<div class="keyshead"><h2 id="lhdlgt">' + icon('history') + 'Lead history <span class="lhn dim"></span></h2>' +
    '<button type="button" class="mini" data-lh-close aria-label="Close">' + icon('x', 'solo') + '</button></div>' +
    '<p class="dim lhhint">Every past lead chat of the group, newest first. A click opens it as a chat; a message there continues a copy, so the lead and the conductor never see it.</p>' +
    '<input class="lhq" type="search" placeholder="Search requests and replies" aria-label="Search the lead history">' +
    '<ul class="lhl" aria-label="Past lead sessions"></ul>';
  document.body.append(el);
  lh.el = el;
  el.querySelector('.lhq').addEventListener('input', paintRows);
  el.addEventListener('click', (e) => {
    const t = e.target.closest ? e.target : null;
    // a click on the backdrop (the dialog itself, outside its box) closes it, as #newdlg does
    if (t === el || (t && t.closest('[data-lh-close]'))) return el.close();
    const b = t && t.closest('.lhrow');
    if (b && !b.disabled) openRow(b);
  });
}

/** Opens the Lead history dialog for `group`: the rows load again each time, so a new session shows. */
export function openLeadHistory(group) {
  if (!lh.el || !group) return;
  if (group !== lh.group) { lh.group = group; lh.rows = null; lh.el.querySelector('.lhq').value = ''; }
  paintRows();
  lh.el.showModal();
  lh.el.querySelector('.lhq').focus();
  load();
}
