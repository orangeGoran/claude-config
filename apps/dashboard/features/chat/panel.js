import { icon, setIconText } from '../../page/js/icons.js';
import { chatItemHtml } from './stream.js';
let ctx;
let EVENTS_HEAD, find, byId, chatAnswered, markAnswered, renderList, escA, esc, projPill, CHAT_MODES, chatDraft, chatMenu, chatKey, chatAddImgs, paintImgs, post, chatSendMsg, prData, chatJump, keyOfPrLink, keepTab, openSession, copyText, chatLoad, jumpToBottom, pinLastAsk, keepReadingPlace, paintSel, chatState, localSoon, paintLive, chatMetas, loadPr, chatImgs;
export function initChatPanel(operations) {
  ctx = operations;
  ({ EVENTS_HEAD, find, byId, chatAnswered, markAnswered, renderList, escA, esc, projPill, CHAT_MODES, chatDraft, chatMenu, chatKey, chatAddImgs, paintImgs, post, chatSendMsg, prData, chatJump, keyOfPrLink, keepTab, openSession, copyText, chatLoad, jumpToBottom, pinLastAsk, keepReadingPlace, paintSel, chatState, localSoon, paintLive, chatMetas, loadPr, chatImgs } = operations);
  const hdObs = new ResizeObserver(() => {
    document.body.style.setProperty('--chatw', (byId('chat').offsetWidth + byId('csplit').offsetWidth) + 'px');
    document.body.style.setProperty('--paner', paneRight(byId('csplit'), document.documentElement.clientWidth) + 'px');
  });
  hdObs.observe(byId('chat'));
  // the divider can move while the chat keeps its width (a window resize, the plan list shown or hidden), so --paner follows the middle column too
  const mainCol = document.querySelector('.maincol');
  if (mainCol) hdObs.observe(mainCol);
  setInterval(paintIdle, 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && ctx.ch) chatLoad('new'); });
}
/** Gives the distance in px from the right edge of the window (viewW wide) to the left edge of the chat divider csplit, or 0 when the chat is hidden. The side pane ends there. */
const paneRight = (csplit, viewW) => (csplit.hidden || !csplit.offsetWidth ? 0 : Math.max(0, Math.round(viewW - csplit.getBoundingClientRect().left)));
const hasChat = (p) => !!(p && (p.group || p.lead || (p.kind !== 'wt' && (p.kind === 'upgrade' || p.kind === 'chat' || (p.sessions && p.sessions.length) || p.asked))));
/** Tells if the chat `p` has no plan: a conductor (`p.group`) or a lead chat (`p.lead`). It has no plan file and no worktree. */
// the placeholder of the message box while the agent is idle; paintSend() shows a queue hint while it works
const CHAT_HINT = 'Ask or tell the agent what to do. / for skills and commands, @ for a file. Enter sends, Shift+Enter starts a new line.';
const chatNoPlan = (p) => !!(p && (p.group || p.lead));
const isEventMsg = (p, text) => !!(p && p.group && typeof text === 'string' && (text.startsWith(EVENTS_HEAD) || text.includes('\n\n' + EVENTS_HEAD)));
/** Gives the fields that name a chat in a request body: `{ lead, slug }` for a lead chat, `{ group, slug }` for a conductor, else `{ project, slug }`. */
const chatWho = (p) => (p.lead ? { lead: p.lead, slug: p.slug } : p.group ? { group: p.group, slug: p.slug } : { project: p.project, slug: p.slug });
/** Gives the same fields as a query string of the /api/chat* URLs. */
const chatQs = (p) => Object.entries(chatWho(p)).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
/** Gives the key of a chat's commands and models in chatMetas: `lead:<project>`, `group:<group>` for a conductor, else the project. */
const chatMetaKey = (p) => (p.lead ? 'lead:' + p.lead : p.group ? 'group:' + p.group : p.project);
function chatHistPush(key, text) {
  ctx.chatHistAt = -1;
  const list = ctx.chatHist[key] || [];
  if (list[list.length - 1] === text) return;
  delete ctx.chatHist[key]; ctx.chatHist[key] = [...list, text].slice(-100);   // newest chat last, so the cap drops the oldest chats
  const keys = Object.keys(ctx.chatHist);
  for (const k of keys.slice(0, Math.max(0, keys.length - 50))) delete ctx.chatHist[k];
  try { localStorage.setItem('dash-chat-hist', JSON.stringify(ctx.chatHist)); } catch {}
}
// the chat panel's width (and its divider): the toasts stay left of it
/** Shows the open plan's chat (it is always open when the plan has a session) and puts the cursor in its box. */
function focusChat() {
  syncChat(find(ctx.selected));
  if (byId('cin')) byId('cin').focus();
}
function setChatWidth(px, save) {
  const C = byId('chat');
  C.style.width = px ? Math.round(Math.max(320, Math.min(px, window.innerWidth * 0.7))) + 'px' : '';
  ctx.chatW = px ? C.offsetWidth : 0;
  if (save) try { ctx.chatW ? localStorage.setItem('dash-chat-w', ctx.chatW) : localStorage.removeItem('dash-chat-w'); } catch {}
}
// always shown for the open plan when it has a session to talk to; there is no button to close it
function syncChat(p) {
  const show = hasChat(p);
  byId('chat').hidden = byId('csplit').hidden = !show;
  if (!show) { if (ctx.ch) { ctx.ch.es.close(); ctx.ch = null; } holdChatLock(); return; }
  if (ctx.ch && ctx.ch.key === p.key) { ctx.ch.p = p; return; }
  chatBind(p);
  holdChatLock();
}
// a lock tells the other tabs that this tab has the chat open, so they leave its alerts to this tab.
// The browser drops the lock when the tab closes.
function holdChatLock() {
  const key = ctx.ch ? ctx.ch.key : null;
  if ((ctx.chatLock ? ctx.chatLock.key : null) === key) return;
  if (ctx.chatLock) ctx.chatLock.release();
  ctx.chatLock = null;
  if (!key || !navigator.locks) return;
  let release;
  const held = new Promise((r) => { release = r; });
  ctx.chatLock = { key, release };
  navigator.locks.request('dash-chat:' + key, { mode: 'shared' }, () => held).catch(() => {});
}
function chatBind(p) {
  if (ctx.ch) ctx.ch.es.close();
  const c = ctx.ch = { p, key: p.key, items: {}, first: 0, total: 0, session: null, st: {}, open: new Set(), shut: new Set(), sent: [] };
  // the chat is read now: the plan list and the 💬 Chats rows drop its "answered" mark at once, not at the next state tick
  if (chatAnswered.has(p.key)) { markAnswered(p.key, false); renderList(); ctx.renderChatSide(); }
  const C = byId('chat');
  if (ctx.chatW) C.style.width = ctx.chatW + 'px';
  C.innerHTML =
    // a conductor or lead chat gets the chat tabs of its group above its head (paintCkChats() fills them)
    (p.group || p.lead ? '<div class="ckchats" id="ckchats" role="group" aria-label="Chats of this group" hidden></div>' : '') +
    // the conductor chat gets the conductor bar under the tabs: state, switch, started plans and settings (paintCkChats() fills it)
    (p.group ? '<div class="ckcond" id="ckcond" hidden></div>' : '') +
    '<div class="chead"><b>Chat</b>' + (p.lead ? '<span class="ppill ppgroup" title="' + escA('The lead chat ' + p.slug + ' of ' + p.lead) + '">' + esc(p.lead + ' ' + p.slug) + '</span>'
      : p.group ? '<span class="ppill ppgroup" title="' + escA('The conductor of the group ' + p.group) + '">' + icon('checklist') + esc(p.group) + ' conductor</span>' : projPill(p.project)) +
      '<span class="dim cwho" id="cwho"></span><span class="cbase" id="cbase" hidden></span><span style="flex:1"></span>' +
      '<button id="crefresh" class="cicon" aria-label="Refresh chat" title="Refresh: connect to the chat again and load its messages again. The rest of the page stays.">' +
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg></button>' +
      '<button id="cfork" class="cicon" aria-label="Fork" title="Fork: the next message goes on in a copy of this session. The session so far stays as it is.">' +
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<circle cx="6" cy="5" r="2.2"/><circle cx="18" cy="5" r="2.2"/><circle cx="12" cy="19" r="2.2"/><path d="M6 7.2v1.8a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3V7.2M12 12v4.8"/></svg></button></div>' +
    '<div class="ctabs" id="ctabs" role="group" aria-label="Sessions of this chat" hidden></div>' +
    '<div class="clog" id="clog" aria-live="polite"><div class="dim cmore" id="cmore"></div><div id="citems"></div>' +
      '<div id="clive"></div></div>' +
    '<div id="cwaits"></div>' +
    // the branch status sits right above the box, so its /merge-parent button is next to where you type
    '<div class="csyncl" id="csyncl" role="status" hidden><span class="ic" id="csyncic" aria-hidden="true"></span><span class="tx" id="csynctx"></span>' +
      '<button id="csync" hidden>/merge-parent</button></div>' +
    '<div class="cbox"><div id="cmenu" class="cmenu" role="listbox" hidden></div><div id="csel"></div><div id="cimgs" class="cimgs"></div>' +
      // one rounded box: the text, then the menus, the context and the send button inside it, as in the VS Code extension
      '<div class="cinw"><textarea id="cin" rows="2" aria-label="Message for the agent" placeholder="' + CHAT_HINT + '"></textarea>' +
      '<div class="crow"><select id="cmode" aria-label="Permission mode" title="What the agent may do without asking (Shift+Tab switches)">' +
        CHAT_MODES.map(([v, l]) => '<option value="' + v + '"' + (v === ctx.chatMode ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>' +
        '<select id="cmodel" aria-label="Model"><option value="">Model: default</option></select>' +
        '<span class="cctx" id="cctx" hidden></span><span class="cidle" id="cidle" hidden></span><span class="crowgap"></span>' +
        '<button id="cgo" class="csend" aria-label="Send" title="Send (Enter)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg></button></div></div></div>';
  const inp = byId('cin');
  inp.value = chatDraft[p.key] || '';
  ctx.chatHistAt = -1;
  inp.addEventListener('input', () => { chatDraft[c.key] = inp.value; ctx.chatHistAt = -1; chatMenu(); });
  inp.addEventListener('click', chatMenu);
  inp.addEventListener('keydown', chatKey);
  // a pasted or dropped picture goes with the next message, as in the VS Code extension
  inp.addEventListener('paste', (e) => {
    const d = e.clipboardData, fs = [...(d ? d.files : [])].filter((f) => f.type.startsWith('image/'));
    if (!fs.length) return;
    if (!d.types.includes('text/plain')) e.preventDefault();
    chatAddImgs(fs);
  });
  const box = inp.closest('.cbox');
  box.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
  box.addEventListener('drop', (e) => {
    const fs = [...e.dataTransfer.files].filter((f) => f.type.startsWith('image/'));
    if (!fs.length) return;
    e.preventDefault();
    chatAddImgs(fs);
  });
  paintImgs();
  inp.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== inp) byId('cmenu').hidden = true; }, 150));
  // one button: Send, Queue while the agent works, and Stop while it works and the box is empty
  byId('cgo').addEventListener('click', () => {
    if (sendIsStop()) post('/api/chat/stop', { ...chatWho(c.p) });
    else chatSendMsg();
  });
  inp.addEventListener('input', paintSend);
  byId('csync').addEventListener('click', (e) => {
    const d = prData[c.key];
    if (!d || !d.baseRefName) return;
    e.target.disabled = true;
    chatSendMsg('/merge-parent ' + d.baseRefName);
  });
  paintSync();
  paintSend();
  byId('cfork').addEventListener('click', () => post('/api/chat/fork', { ...chatWho(c.p) }));
  // a new event stream and a fresh history load, for when the view stops updating; the draft and pictures stay
  byId('crefresh').addEventListener('click', () => { if (ctx.ch === c) chatBind(find(c.key) || c.p); });
  byId('ctabs').addEventListener('click', (e) => {
    // × on a copy tab closes it; its claude stops, so a working copy asks first
    const x = e.target.closest('.ctabx');
    if (x) {
      const working = x.closest('.ctab')?.querySelector('.ctabdot, .ctabask');
      if (!working || confirm('This copy is still working. Close it and stop its agent?')) post('/api/chat/close-tab', { ...chatWho(c.p), id: x.dataset.close });
      return;
    }
    const b = e.target.closest('.ctab');
    if (b && !b.disabled) post('/api/chat/switch', { ...chatWho(c.p), id: b.dataset.id });
  });
  byId('cmode').addEventListener('change', (e) => chatSetMode(e.target.value, ctx.chatModel));
  byId('cmodel').addEventListener('change', (e) => chatSetMode(ctx.chatMode, e.target.value));
  const L = byId('clog');
  L.addEventListener('click', async (e) => {
    const j = e.target.closest && e.target.closest('.cjump');
    if (j && j.dataset.bg) {
      e.preventDefault();
      j.disabled = true;
      j.textContent = 'Moving…';
      const r = await post('/api/chat/background', { ...chatWho(c.p), id: j.dataset.bg });
      if (r.ok) j.remove();
      else { j.disabled = false; j.textContent = 'Run in background'; }
      return;
    }
    if (j) { e.preventDefault(); return chatJump(find(c.key) || c.p, j.dataset.jump); }
    // Show more under a long message of the owner, and "N more lines" in a tool output; a repaint keeps both open
    const f = e.target.closest && e.target.closest('.cfoldbtn');
    if (f) {
      const on = f.closest('.amsg.cfold').classList.toggle('open');
      on ? c.open.add('y' + f.dataset.fold) : c.open.delete('y' + f.dataset.fold);
      f.title = on ? 'Show less' : 'Show more';
      f.setAttribute('aria-label', f.title);
      return;
    }
    // "N more lines": the step draws again with its whole box
    const t = e.target.closest && e.target.closest('.tmore');
    if (t) {
      const it = c.items[+t.dataset.tmore], step = t.closest('details.ctool');
      c.open.add('m' + t.dataset.tmore);
      if (it && step) { step.insertAdjacentHTML('afterend', chatItemHtml(it, c).replace(/<div class="cimgs ctimgs">[\s\S]*$/, '')); step.remove(); }
      return;
    }
    // a link to the PR of a local plan opens that plan; Cmd or Ctrl-click still opens GitHub
    const a = e.target.closest && e.target.closest('a[href]');
    const go = a && !e.metaKey && !e.ctrlKey && !e.shiftKey && keyOfPrLink(a.getAttribute('href'));
    if (go) { e.preventDefault(); keepTab(go); return openSession(go); }
    const b = e.target.closest && e.target.closest('.ccopy');
    if (!b) return;
    const it = b.dataset.copymsg != null ? c.items[+b.dataset.copymsg] : null;
    const ok = await copyText(it ? it.text : b.parentElement.querySelector('pre').textContent);
    // a code block's button is an icon: it shows a check (or an x) for a moment
    if (b.dataset.copycode) {
      b.innerHTML = icon(ok ? 'check' : 'x', 'solo');
      b.title = ok ? 'Copied' : 'Copy failed';
      setTimeout(() => { b.innerHTML = icon('copy', 'solo'); b.title = 'Copy this block'; }, 1400);
      return;
    }
    b.textContent = ok ? 'Copied' : 'Copy failed';
    setTimeout(() => { b.textContent = 'Copy'; }, 1400);
  });
  L.addEventListener('scroll', () => { if (L.scrollTop < 150) chatLoad('old'); }, { passive: true });
  jumpToBottom(L);
  pinLastAsk(L);
  keepReadingPlace(L);
  // a step keeps the open state the owner gave it when the list repaints. Only a click of the owner counts (a key on the
  // summary clicks too): the page opens the newest preview step and closes it when the next step comes (closeOldSteps)
  L.addEventListener('click', (e) => {
    const sm = e.target.closest && e.target.closest('summary'), d = sm && sm.parentElement;
    if (!d || d.tagName !== 'DETAILS' || d.dataset.i == null || d.dataset.i === '' || e.target.closest('button') || e.defaultPrevented) return;
    const i = +d.dataset.i;
    // the click opens or closes the step after this listener: the new state is the other one
    if (!d.open) { c.open.add(i); c.shut.delete(i); } else { c.open.delete(i); c.shut.add(i); }
  });
  paintSel();
  chatLoad('init');
  chatMetaLoad(p);
  c.es = new EventSource('/api/chat/events?' + chatQs(p));
  // after a reconnect (sleep, dashboard restart) the events of the gap are lost: load the end of the log again
  c.es.addEventListener('open', () => { if (c.opened && ctx.ch === c) chatLoad('new'); c.opened = true; });
  c.es.addEventListener('state', (e) => { if (ctx.ch === c) { chatState(JSON.parse(e.data)); localSoon(); } });
  c.es.addEventListener('history', () => { if (ctx.ch === c) { chatLoad('new'); localSoon(); } });
  c.es.addEventListener('delta', (e) => {
    if (ctx.ch !== c) return;
    const d = JSON.parse(e.data);
    c.st.partial = d.reset ? '' : (c.st.partial || '') + d.text;
    if (d.landing) c.st.landing = d.landing;
    paintLive();
  });
}
async function chatMetaLoad(p) {
  let m = chatMetas[chatMetaKey(p)];
  if (!m) {
    m = await fetch('/api/chat/meta?' + chatQs(p))
      .then((r) => r.json()).catch(() => null);
    if (m && m.ok) chatMetas[chatMetaKey(p)] = m;
  }
  const S = byId('cmodel');
  if (!m || !S || !ctx.ch || chatMetaKey(ctx.ch.p) !== chatMetaKey(p)) return;
  S.innerHTML = (m.models.length ? m.models : [{ value: '', name: 'Model: default' }]).map((x) =>
    '<option value="' + escA(x.value === 'default' ? '' : x.value) + '" title="' + escA(x.description || '') + '">' + esc(x.name) + '</option>').join('');
  S.value = ctx.chatModel;
  if (S.value !== ctx.chatModel) S.value = '';
  paintContext();
}
// the context meter beside the pickers. The window size comes from the session, or before its
// first answer from the probe of that folder; without either it shows only the count.
function paintContext() {
  const c = ctx.ch, E = byId('cctx');
  if (!c || !E) return;
  const x = c.st.context, max = (x && x.max) || (chatMetas[chatMetaKey(c.p)] || {}).contextMax || 0;
  E.hidden = !x;
  if (!x) return;
  const tok = (n) => n >= 1e6 ? +(n / 1e6).toFixed(1) + 'M' : n >= 1000 ? Math.round(n / 1000) + 'k' : String(n);
  const pct = max ? Math.round(x.used / max * 100) : null;
  E.className = 'cctx' + (pct >= 90 ? ' bad' : pct >= 70 ? ' warn' : '');
  E.title = 'Context used: ' + x.used.toLocaleString() + (max ? ' of ' + max.toLocaleString() : '') + ' tokens. Type /compact to replace the earlier conversation with a summary.';
  E.setAttribute('aria-label', E.title);
  E.innerHTML = pct == null ? esc(tok(x.used)) + ' used'
    : pct + '% of ' + esc(tok(max));
}
// the time since the session's last activity; past an hour the prompt cache has likely expired,
// so the next message reads the whole context again at full price
const CACHE_TTL_MS = 60 * 60 * 1000;
function paintIdle() {
  const c = ctx.ch, E = byId('cidle');
  if (!c || !E) return;
  const from = c.st.idleFrom;
  E.hidden = !from || !!c.st.busy;
  if (E.hidden) return;
  const ms = Math.max(0, Date.now() - from), m = Math.floor(ms / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24);
  const ago = d ? d + 'd ' + (h % 24) + 'h' : h ? h + 'h ' + (m % 60) + 'm' : m + 'm';
  const cold = ms >= CACHE_TTL_MS;
  E.className = 'cidle' + (cold ? ' warn' : '');
  E.textContent = 'idle ' + ago;
  E.title = cold ? 'Prompt cache likely expired (idle ' + ago + '). The next message reads the whole context again.'
    : 'Last activity ' + ago + ' ago. The prompt cache usually lasts 1 hour.';
  E.setAttribute('aria-label', E.title);
}

// a stream can die without an error while the Mac sleeps: a tab that comes back loads the end of the log again
// The status line above the chat box: is the PR's branch up to date with its base? It reads the plan row's
// prUpdate (the watcher's PR update: running, queued or stopped) and the PR's behindBy and mergeable. The
// /merge-parent button sends /merge-parent <base>: the agent merges the base in, fixes the conflicts, checks and pushes.
const syncLoading = new Set();
/**
 * Gives what the status line shows, or null when it is hidden. `u` is the plan row's prUpdate, `d` the loaded PR
 * (prData), `base` the PR's base branch. Returns { cls, ic, text, title, button }; ic is an icon name of icons.js; cls 'live', 'warn' or 'bad'.
 */
function syncView(u, d, base) {
  const commits = (n) => n + ' commit' + (n > 1 ? 's' : '');
  if (u && u.state === 'running') return { cls: 'live', ic: 'refresh', text: 'Updating from ' + base + '…',
    title: 'The dashboard merges ' + base + ' into this branch and pushes. No agent and no tokens.', button: false };
  if (u && u.state === 'queued') return { cls: 'live', ic: 'refresh', text: 'Update from ' + base + ' queued' +
    (u.reason === 'busy' ? ' · waits until the run, the chat or a Push ends' : u.reason === 'held' ? ' · waits for another update' : ''),
    title: 'The dashboard merges ' + base + ' into this branch at its next check' + (u.at ? ' (queued ' + new Date(u.at).toLocaleString() + ')' : '') + '.',
    button: false };
  if (u && u.state === 'stopped') return { cls: 'bad', ic: 'x', text: 'The auto-update stopped: ' + (u.reason || 'it could not merge ' + base),
    title: (u.at ? 'Stopped ' + new Date(u.at).toLocaleString() + '. ' : '') + 'Click /merge-parent: the agent merges ' + base + ' in, fixes the conflicts, runs the checks and pushes.',
    button: true };
  if (!d || d.error || d.state !== 'OPEN') return null;
  const conflicts = d.mergeable === 'CONFLICTING', behind = d.behindBy > 0;
  if (!conflicts && !behind) return null;
  return { cls: conflicts ? 'bad' : 'warn', ic: conflicts ? 'x' : 'warn',
    text: 'Not up to date with ' + base + (behind ? ' · ' + commits(d.behindBy) + ' behind' : '') + (conflicts ? ' · conflicts' : ''),
    title: (behind ? base + ' has ' + commits(d.behindBy) + ' this branch does not have. ' : '') + (conflicts ? 'GitHub reports conflicts with ' + base + '. ' : '') +
      'Click /merge-parent: the agent merges ' + base + ' in, fixes the conflicts, runs the checks and pushes.',
    button: true };
}
function paintSync() {
  const L = byId('csyncl'), B = byId('csync'), K = byId('cbase');
  if (!L || !B || !ctx.ch) return;
  const p = find(ctx.ch.key), pr = p && p.pr, d = prData[ctx.ch.key];
  // the PR of the chat changed (a push, an update) or was never loaded: load it once, loadPr paints again
  if (pr && pr.number && pr.state === 'OPEN' && (!d || d.from !== JSON.stringify(pr)) && !syncLoading.has(ctx.ch.key)) {
    const key = ctx.ch.key;
    syncLoading.add(key);
    loadPr(p).catch(() => {}).finally(() => syncLoading.delete(key));
  }
  const base = (d && d.baseRefName) || (pr && pr.base) || '';
  const v = pr && pr.state === 'OPEN' && base ? syncView(p.prUpdate, d, base) : null;
  L.hidden = !v;
  // up to date: no line, only a small check in the header
  K.hidden = !(pr && pr.state === 'OPEN' && base && !v && d && !d.error && d.state === 'OPEN');
  setIconText(K, 'check', base);
  K.title = 'Up to date with ' + base + ': no commits behind and no conflicts.';
  if (!v) return;
  L.className = 'csyncl ' + v.cls;
  byId('csyncic').innerHTML = icon(v.ic, 'solo');
  byId('csynctx').textContent = v.text;
  L.title = v.title;
  B.hidden = !v.button;
  B.disabled = false;
  B.title = 'Sends /merge-parent ' + base + ' to this chat: the agent merges it in, fixes the conflicts, runs the checks and pushes.';
}
/** True when the one button of the box stops the agent: it works and the box has no text and no image. */
function sendIsStop() {
  const inp = byId('cin');
  return !!(ctx.ch && ctx.ch.st.busy && inp && !inp.value.trim() && !(chatImgs[ctx.ch.key] || []).length);
}
// the button inside the box: ↑ Send, ↑ Queue while the agent works, ■ Stop while it works and the box is empty
function paintSend() {
  const B = byId('cgo');
  if (!B || !ctx.ch) return;
  const stop = sendIsStop(), inp = byId('cin');
  const empty = !inp.value.trim() && !(chatImgs[ctx.ch.key] || []).length;
  const label = stop ? 'Stop' : ctx.ch.st.busy ? 'Queue' : 'Send';
  if (B.dataset.mode !== label) {
    B.dataset.mode = label;
    B.innerHTML = stop ? '<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor"/></svg>'
      : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
  }
  B.className = 'csend' + (stop ? ' stop' : '');
  B.setAttribute('aria-label', label);
  B.title = stop ? 'Stop the agent' : ctx.ch.st.busy ? 'Queue: the agent reads it when it finishes this step (Enter)' : 'Send (Enter)';
  B.disabled = !stop && empty;
  const hint = ctx.ch.st.busy ? 'Queue another message. The agent reads it after this step.' : CHAT_HINT;
  if (inp.placeholder !== hint) inp.placeholder = hint;
}
function chatSetMode(mode, model) {
  ctx.chatMode = mode; ctx.chatModel = model;
  try { localStorage.setItem('dash-chat-mode', mode); localStorage.setItem('dash-chat-model', model); } catch {}
  byId('cmode').value = mode;
  if (ctx.ch) post('/api/chat/mode', { ...chatWho(ctx.ch.p), mode, model: model || 'default' });
}
// 'init': the last page; 'old': the page before the first item shown; 'new': what changed at the end

export { paneRight, hasChat, chatNoPlan, isEventMsg, chatWho, chatQs, chatMetaKey, chatHistPush, focusChat, setChatWidth, syncChat, paintContext, paintIdle, paintSync, paintSend, chatSetMode };
