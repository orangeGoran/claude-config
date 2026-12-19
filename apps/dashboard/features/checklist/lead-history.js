// lead-history.js — the Lead history fold of the conductor dock (docs/plans-dashboard.md, "The conductor dock"): every past
// lead chat session of the picked group, newest first. A click on a row opens the session as a project chat; the first
// message there continues a copy of the session, so the lead slot and the conductor never meet it.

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
/** The fold: the element, the group it shows, its rows and if a load runs. */
const lh = { el: null, group: null, rows: null, busy: false };

/** Gives the number in the fold title: the row count once the rows are loaded, else ''. */
const countText = () => (lh.rows ? ' (' + lh.rows.length + ')' : '');

/** Paints the title count and the rows of the fold with the search text of its box. */
function paintRows() {
  if (!lh.el) return;
  lh.el.querySelector('.lhn').textContent = countText();
  lh.el.querySelector('.lhl').innerHTML = lh.rows ? lhRowsHtml(lh.rows, lh.el.querySelector('.lhq').value, ctx)
    : '<li class="dim lhnone">' + (lh.busy ? 'Loading…' : '') + '</li>';
}

/** Loads the rows of the group of the fold from GET /api/lead-history and paints them. */
async function load() {
  const g = lh.group;
  if (!g || lh.busy) return;
  lh.busy = true; paintRows();
  try {
    const r = await fetch('/api/lead-history?group=' + encodeURIComponent(g)).then((x) => x.json());
    if (g === lh.group) lh.rows = Array.isArray(r.sessions) ? r.sessions : [];
  } catch { if (g === lh.group) lh.rows = []; }
  lh.busy = false;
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
  const key = project + '/' + r.slug;
  // one refresh is not enough while another one runs: refresh until the state has the chat
  await ctx.refresh();
  for (let n = 0; n < 20 && !ctx.find(key); n++) { await new Promise((res) => setTimeout(res, 250)); await ctx.refresh(); }
  if (!ctx.find(key)) return alert('The chat is ready. Open it from the Chats side view when it shows.');
  ctx.openSession(key);
}

/**
 * Makes the Lead history fold at the end of the dock card `host` (the .dck section of dock.js) and binds it.
 * operations: esc, escA, projPill, post, refresh, find, openSession. The rows load when the fold opens.
 */
export function initLeadHistory(host, operations) {
  ctx = operations;
  if (!host || lh.el) return;
  const el = document.createElement('details');
  el.className = 'ck-box ck-fold lhist';
  el.innerHTML = '<summary><h3>Lead history<span class="lhn dim"></span></h3></summary>' +
    '<input class="lhq" type="search" placeholder="Search requests and replies" aria-label="Search the lead history">' +
    '<ul class="lhl" aria-label="Past lead sessions"></ul>';
  host.append(el);
  lh.el = el;
  el.addEventListener('toggle', () => { if (el.open) load(); });
  el.querySelector('.lhq').addEventListener('input', paintRows);
  el.querySelector('.lhl').addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('.lhrow');
    if (b && !b.disabled) openRow(b);
  });
}

/** Sets the group of the fold to `group`; a new group drops the old rows and loads again when the fold is open. */
export function setLeadHistoryGroup(group) {
  if (!lh.el || group === lh.group) return;
  lh.group = group;
  lh.rows = null;
  if (lh.el.open) load(); else paintRows();
}
