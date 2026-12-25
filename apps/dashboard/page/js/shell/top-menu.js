import { icon } from '../icons.js';
let ctx;

/** Shows the date and time in the header, for example "Wed 9 Dec · 14:32". */
function paintHdClock() {
  const d = new Date();
  ctx.byId('hdclock').textContent = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) +
    ' · ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

/** Makes the header's left group reach the plan list's right edge, so the open-plan tabs start in line with it.
 *  It measures the boxes, so any header padding works (the Mac app adds room for the window buttons). With no room,
 *  or with the plan list hidden, the group fits its content. Files changed hides the plan list too, but keeps its last
 *  right edge (alignHeaderSwitch.edge), so the tabs stay at the same x when you switch between Plan and Files, also
 *  when the header padding changes there (full screen, zoom). */
export function alignHeaderSwitch() {
  const hdl = document.querySelector('.mainhd .hdl'), side = document.querySelector('aside');
  if (!hdl || !side) return;
  if (!(document.body && document.body.classList.contains('review'))) alignHeaderSwitch.edge = side.offsetWidth ? side.getBoundingClientRect().right : 0;
  else if (alignHeaderSwitch.edge === undefined) return;
  const gap = parseFloat(getComputedStyle(hdl.parentElement).columnGap) || 0;
  const edge = alignHeaderSwitch.edge || 0;
  const room = edge && window.innerWidth > 600 ? edge - hdl.getBoundingClientRect().left - gap : 0;
  const min = room > 0 ? Math.round(room) + 'px' : '';
  if (hdl.style.minWidth !== min) hdl.style.minWidth = min;
}

// the views that hide the side panel: the header row comes back for the menu, the picker and the status
const HD_ROW = ['sidehide', 'boardview', 'insightsview', 'groupsview', 'review'];
/** One top line: while the side panel shows, the header's left group (⋯, Code, the picker) sits at the top of the side
 *  panel (#sidehd) and its right group (status, clock, usage, test line) in the side panel's footer (#sidefoot), so the
 *  tab rows of the panes are the top line of the page. The groups move with their ids and listeners. The header row
 *  comes back while the side panel is hidden (HD_ROW), on a phone (600 px or less), and in Shipyard, whose title bar is
 *  the header row (apps/plans-mac/src/main.swift headerScript). */
export function placeHeader() {
  const hd = document.querySelector('header.mainhd'), hdl = document.querySelector('.hdl'), hr = document.querySelector('.hright');
  const top = document.getElementById('sidehd'), foot = document.getElementById('sidefoot'), b = document.body;
  if (!hd || !hdl || !hr || !top || !foot || !b) return;
  const inside = !document.documentElement.classList.contains('shipyard') && !HD_ROW.some((c) => b.classList.contains(c))
    && !(window.matchMedia && window.matchMedia('(max-width:600px)').matches);
  if (inside !== (hdl.parentElement === top)) {
    if (inside) { hdl.style.minWidth = ''; top.append(hdl); foot.append(hr); } else hd.append(hdl, hr);
  }
  if (b.classList.contains('hdside') !== inside) b.classList.toggle('hdside', inside);
}

// plan usage in the header: one pill per tool, its logo and the used percent, e.g. "✳ 88%".
// With two windows: the 5-hour one first, then the weekly one, "✳ 12% · 88%"; the tooltip names them. The logos are the ones the
// Claude Code and Codex VS Code extensions ship.
const USAGE_LONG = { five_hour: '5-hour', seven_day: 'Weekly' };
const USAGE_ICON = {
  Claude: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#D97757" d="M4.709 15.955l4.72-2.647.08-.23-.08-.128H9.2l-.79-.048-2.698-.073-2.339-.097-2.266-.122-.571-.121L0 11.784l.055-.352.48-.321.686.06 1.52.103 2.278.158 1.652.097 2.449.255h.389l.055-.157-.134-.098-.103-.097-2.358-1.596-2.552-1.688-1.336-.972-.724-.491-.364-.462-.158-1.008.656-.722.881.06.225.061.893.686 1.908 1.476 2.491 1.833.365.304.145-.103.019-.073-.164-.274-1.355-2.446-1.446-2.49-.644-1.032-.17-.619a2.97 2.97 0 01-.104-.729L6.283.134 6.696 0l.996.134.42.364.62 1.414 1.002 2.229 1.555 3.03.456.898.243.832.091.255h.158V9.01l.128-1.706.237-2.095.23-2.695.08-.76.376-.91.747-.492.584.28.48.685-.067.444-.286 1.851-.559 2.903-.364 1.942h.212l.243-.242.985-1.306 1.652-2.064.73-.82.85-.904.547-.431h1.033l.76 1.129-.34 1.166-1.064 1.347-.881 1.142-1.264 1.7-.79 1.36.073.11.188-.02 2.856-.606 1.543-.28 1.841-.315.833.388.091.395-.328.807-1.969.486-2.309.462-3.439.813-.042.03.049.061 1.549.146.662.036h1.622l3.02.225.79.522.474.638-.079.485-1.215.62-1.64-.389-3.829-.91-1.312-.329h-.182v.11l1.093 1.068 2.006 1.81 2.509 2.33.127.578-.322.455-.34-.049-2.205-1.657-.851-.747-1.926-1.62h-.128v.17l.444.649 2.345 3.521.122 1.08-.17.353-.608.213-.668-.122-1.374-1.925-1.415-2.167-1.143-1.943-.14.08-.674 7.254-.316.37-.729.28-.607-.461-.322-.747.322-1.476.389-1.924.315-1.53.286-1.9.17-.632-.012-.042-.14.018-1.434 1.967-2.18 2.945-1.726 1.845-.414.164-.717-.37.067-.662.401-.589 2.388-3.036 1.44-1.882.93-1.086-.006-.158h-.055L4.132 18.56l-1.13.146-.487-.456.061-.746.231-.243 1.908-1.312-.006.006z"/></svg>',
  Codex: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M13.795 23.856q-1.188 0-2.256-.448a6.1 6.1 0 0 1-1.9-1.247 5.8 5.8 0 0 1-1.875.306 5.8 5.8 0 0 1-2.944-.777 6.1 6.1 0 0 1-2.184-2.12q-.807-1.34-.808-2.99 0-.682.19-1.482a6.3 6.3 0 0 1-1.472-2.002 5.76 5.76 0 0 1 .024-4.85q.546-1.177 1.52-2.024a5.5 5.5 0 0 1 2.303-1.2A5.55 5.55 0 0 1 5.485 2.62 6.06 6.06 0 0 1 7.575.925 5.85 5.85 0 0 1 10.21.313q1.187 0 2.255.447a6.1 6.1 0 0 1 1.9 1.248 5.8 5.8 0 0 1 1.875-.306q1.59 0 2.944.776a5.9 5.9 0 0 1 2.16 2.12q.832 1.34.832 2.99 0 .682-.19 1.483a6.2 6.2 0 0 1 1.472 2.024q.522 1.13.522 2.378 0 1.272-.546 2.449a6.1 6.1 0 0 1-1.543 2.048 5.45 5.45 0 0 1-2.28 1.177 5.4 5.4 0 0 1-1.115 2.402 5.8 5.8 0 0 1-2.066 1.695 5.85 5.85 0 0 1-2.635.612M7.93 20.913q1.188 0 2.066-.495l4.463-2.542a.52.52 0 0 0 .238-.448v-2.024L8.95 18.676a.97.97 0 0 1-1.044 0L3.419 16.11a.7.7 0 0 1-.024.165v.282q0 1.201.57 2.213.594.99 1.639 1.554 1.044.59 2.326.589m.238-3.838q.143.07.26.07a.46.46 0 0 0 .238-.07l1.781-1.012-5.722-3.296q-.522-.306-.522-.918v-5.11a4.27 4.27 0 0 0-1.9 1.602 4.13 4.13 0 0 0-.712 2.354q0 1.155.594 2.213.593 1.06 1.543 1.601zm5.627 5.227q1.258 0 2.279-.565a4.25 4.25 0 0 0 1.614-1.554q.594-.99.594-2.213v-5.085q0-.283-.237-.424l-1.805-1.036v6.568q0 .613-.522.919l-4.487 2.566q1.163.825 2.564.824m.902-8.617v-3.202l-2.683-1.507-2.707 1.507v3.202l2.707 1.507zm-6.933-7.51q0-.612.522-.918l4.488-2.567a4.34 4.34 0 0 0-2.564-.824q-1.26 0-2.28.565a4.25 4.25 0 0 0-1.614 1.554q-.57.99-.57 2.213v5.062q0 .283.237.447l1.781 1.036zm12.061 11.253a4.13 4.13 0 0 0 1.876-1.6 4.2 4.2 0 0 0 .712-2.355q0-1.154-.593-2.213-.594-1.06-1.544-1.6l-4.44-2.543q-.142-.095-.26-.071a.46.46 0 0 0-.238.07l-1.78.99 5.745 3.319q.26.141.38.377a.9.9 0 0 1 .142.518zm-4.772-11.96q.522-.33 1.045 0l4.51 2.614v-.424q0-1.13-.57-2.142a4.1 4.1 0 0 0-1.59-1.648q-1.02-.613-2.374-.613-1.187 0-2.066.495L9.545 6.292a.52.52 0 0 0-.238.448v2.025z"/></svg>',
};
const usageWhen = (ms) => new Date(ms).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' });
// a click on a pill opens its account menu (#acctmenu): who is signed in, the usage with the time until each reset, and a button that signs in to another account
const ACCT_ATTRS = (label) => ' data-acct="' + label + '" role="button" tabindex="0" aria-haspopup="true"';
const acctTip = (u) => u && u.account ? '\nSigned in as ' + (u.account.email || 'an API key') + '\nClick: account and sign-in' : '\nClick: sign in';
let lastUsage = null;
// the 5-hour window first, then the others in their order
const usageSorted = (u) => (u && u.windows || []).slice().sort((a, b) => (a.name === 'five_hour' ? -1 : 0) - (b.name === 'five_hour' ? -1 : 0));
// the time until a reset, e.g. "3d 4h", "2h 10m", "5m"; less than a minute gives "1m"
const usageLeft = (ms) => {
  const m = Math.max(1, Math.ceil(ms / 60000)), d = Math.floor(m / 1440), h = Math.floor(m / 60) % 24;
  return d ? d + 'd ' + h + 'h' : h ? h + 'h ' + (m % 60) + 'm' : m + 'm';
};
// the usage lines of the account menu, one per window: "5-hour: 26% used", then "resets in 2h 10m (Wed 14:30)"
const acctUsage = (u) => {
  const ws = usageSorted(u);
  if (!ws.length) return '<div class="acctuse dim">No usage reading yet</div>';
  return '<div class="acctuse">' + ws.map((w) => '<div><b>' + ctx.escA(USAGE_LONG[w.name] || w.name) + '</b>: ' + w.pct + '% used'
    + (w.reset ? '<br><span class="dim">reset since the last reading</span>'
      : w.resetsAt ? '<br><span class="dim">resets in ' + usageLeft(w.resetsAt - Date.now()) + ' (' + ctx.escA(usageWhen(w.resetsAt)) + ')</span>' : '')
    + '</div>').join('') + '</div>';
};
// the other signed-in Claude accounts, one button each: "Use ana@example.test", the organization, then one line per window:
// "Weekly: 40% used, resets in 2d 7h"
const acctOthers = (u) => (u && u.accounts || []).filter((o) => !o.active).map((o) => {
  const use = usageSorted(o).map((w) => (USAGE_LONG[w.name] || w.name) + ': ' + w.pct + '% used'
    + (!w.reset && w.resetsAt ? ', resets in ' + usageLeft(w.resetsAt - Date.now()) : ''));
  const more = [o.org, ...(use.length ? use : ['No usage reading yet'])].filter(Boolean).map(ctx.escA).join('<br>');
  return '<button data-use="' + ctx.escA(o.key) + '" title="New runs and chats use this account. A run that works now keeps its account.">' + icon('swap') + 'Use ' + ctx.escA(o.email)
    + '<br><span class="dim">' + more + '</span></button>';
}).join('');
// the account menu of one tool; the account is `account` of /api/usage (null: not signed in)
const acctHtml = (label) => {
  const u = lastUsage && lastUsage[label.toLowerCase()], a = u && u.account;
  const who = a ? (a.email || 'an API key') : 'nobody';
  const more = a ? [a.org, a.plan].filter(Boolean).join(' · ') : '';
  return '<div class="acctwho">' + USAGE_ICON[label] + '<span><b>' + ctx.escA(label) + '</b><br>Signed in as ' + ctx.escA(who)
    + (more ? '<br><span class="dim">' + ctx.escA(more) + '</span>' : '') + '</span></div>'
    + acctUsage(u)
    + acctOthers(u)
    + (label === 'Claude' && a ? '<button data-login="claude" data-add="1" title="Opens a Terminal window that signs in; the accounts that are signed in stay signed in">' + icon('external') + 'Add an account</button>' : '')
    + '<button data-login="' + label.toLowerCase() + '" title="Opens a Terminal window that signs in; the browser asks for the account">'
    + icon('external') + (!a ? 'Sign in' : label === 'Claude' ? 'Sign in again' : 'Sign in with another account') + '</button>'
    + '<div class="hmfoot dim acctnote" aria-live="polite"></div>';
};
const openAcct = (pill) => {
  const M = ctx.byId('acctmenu');
  M.innerHTML = acctHtml(pill.dataset.acct);
  M.showPopover();
  const r = pill.getBoundingClientRect();
  M.style.top = Math.round(Math.max(8, Math.min(r.bottom + 4, innerHeight - M.offsetHeight - 8))) + 'px';
  M.style.left = Math.round(Math.max(8, Math.min(r.left, innerWidth - M.offsetWidth - 8))) + 'px';
};
const acctLogin = async (btn) => {
  const note = ctx.byId('acctmenu').querySelector('.acctnote');
  btn.disabled = true;
  let r = {};
  try { r = await ctx.post('/api/usage/login', { tool: btn.dataset.login, add: btn.dataset.add === '1' }); } catch {}
  btn.disabled = false;
  note.textContent = r.ok ? btn.dataset.add ? 'A Terminal window opened. Finish the sign-in in the browser. In about a minute this menu shows a Use button for the new account.'
    : 'A Terminal window opened. Finish the sign-in in the browser; the header shows the new account in about a minute.'
    : 'Run this in a terminal: ' + (r.command || (btn.dataset.login === 'codex' ? 'codex login' : 'claude auth login'));
};
const acctUse = async (btn) => {
  btn.disabled = true;
  let r = {};
  try { r = await ctx.post('/api/usage/account', { key: btn.dataset.use }); } catch {}
  if (r.ok) { await usagePeek(); ctx.byId('acctmenu').innerHTML = acctHtml('Claude'); }
  btn.disabled = false;
  ctx.byId('acctmenu').querySelector('.acctnote').textContent = r.ok ? 'New runs and chats use this account. Work that runs now ends on its old account.'
    : r.error || 'The switch did not work. Try again.';
};
// a pill turns red at the saved limit (`quotaPct` of /api/usage, the launch gate's limit); with no launch feature, at 90 %
const usagePill = (label, u, none, limit) => {
  const bad = Number.isInteger(limit) ? limit : 90;
  const ws = usageSorted(u);
  if (!ws.length) return '<span title="' + ctx.escA(label + ': ' + none + acctTip(u)) + '"' + ACCT_ATTRS(label) + '>' + USAGE_ICON[label] + '–</span>';
  const top = Math.max(...ws.map((w) => w.pct));
  const tip = label + '\n' + ws.map((w) => (USAGE_LONG[w.name] || w.name) + ' limit: ' + w.pct + '% used'
    + (w.reset ? ' (reset since the last reading)' : w.resetsAt ? ', resets ' + usageWhen(w.resetsAt) : '')
    + (w.at ? ' · read ' + ctx.ago(w.at) : '')).join('\n') + (u.plan ? '\nPlan: ' + u.plan : '');
  return '<span class="' + (top >= bad ? 'bad' : top >= 75 ? 'warn' : '') + '" title="' + ctx.escA(tip + acctTip(u)) + '" aria-label="' + ctx.escA(tip + acctTip(u)) + '"' + ACCT_ATTRS(label) + '>'
    + USAGE_ICON[label] + ws.map((w) => w.pct + '%').join(' · ') + '</span>';
};
// a failed request keeps the last reading in the header
const usagePeek = async () => {
  let u;
  try {
    const res = await fetch('/api/usage');
    if (!res.ok) return;
    u = await res.json();
  } catch { return; }
  if (!u || typeof u !== 'object') return;
  lastUsage = u;
  ctx.byId('hdusage').innerHTML = holdChip(u.hold, 'bad', icon('pause') + 'no new runs')
    + usagePill('Claude', u.claude, 'No reading yet: sign in to Claude Code, or send a chat turn on this dashboard', u.quotaPct)
    + usagePill('Codex', u.codex, 'No Codex session found in ~/.codex/sessions', u.quotaPct)
    + holdChip(u.codexHold, 'warn', icon('pause') + 'Codex steps on Claude');
};
// a quota hold of /api/usage (`hold`, `codexHold`) as a chip; its reason is the title; no hold gives ''
const holdChip = (hold, cls, text) => hold && hold.reason
  ? '<span class="' + cls + '" title="' + ctx.escA(hold.reason) + '" aria-label="' + ctx.escA(hold.reason) + '">' + text + '</span>'
  : '';

/** Wires the shared header to the page operations. */
export function initTopMenu(operations) {
  ctx = operations;
  const { byId, post } = ctx;
  paintHdClock();
  setInterval(paintHdClock, 10000);
  // the plan list's width, the window, the zoom and the Mac app's header room (a root style or class) move the edge
  new ResizeObserver(alignHeaderSwitch).observe(document.querySelector('aside'));
  new MutationObserver(alignHeaderSwitch).observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class'] });
  window.addEventListener('resize', alignHeaderSwitch);
  // one top line: the header groups follow the side panel (the views set body classes; Shipyard sets a root class)
  new MutationObserver(placeHeader).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  new MutationObserver(placeHeader).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  window.matchMedia?.('(max-width:600px)').addEventListener?.('change', placeHeader);
  placeHeader();
  alignHeaderSwitch();
  byId('dashCodeBtn').addEventListener('click', () => post('/api/vscode-dash', {}));
  usagePeek();
  setInterval(usagePeek, 60000);
  // the pills are drawn again each minute, so their clicks go through the parent
  const pillOpen = (e) => { const pill = e.target.closest('[data-acct]'); if (pill) { e.preventDefault(); openAcct(pill); } };
  byId('hdusage').addEventListener('click', pillOpen);
  byId('hdusage').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') pillOpen(e); });
  byId('acctmenu').addEventListener('click', (e) => { const b = e.target.closest('[data-login]'), use = e.target.closest('[data-use]'); if (b) acctLogin(b); if (use) acctUse(use); });
  // the ⋯ menu opens under its button, and a pick in it closes it
  byId('hdmenu').addEventListener('toggle', (e) => {
    if (e.newState !== 'open') return;
    const r = byId('hdmenuBtn').getBoundingClientRect(), M = byId('hdmenu');
    M.style.top = Math.round(r.bottom + 4) + 'px';
    M.style.left = Math.round(Math.min(r.left, innerWidth - M.offsetWidth - 8)) + 'px';
  });
  byId('hdmenu').addEventListener('click', (e) => { if (e.target.closest('button, a')) byId('hdmenu').hidePopover(); });
}
