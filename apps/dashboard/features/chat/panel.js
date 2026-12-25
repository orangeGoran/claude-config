import { icon, setIconText } from '../../page/js/icons.js';
import { chatItemHtml, chatTime } from './stream.js';
import { ownerStepsKey, saveOwnerStep } from './owner-steps.js';
import { commitOffer, commitRequest, commitOfferKey, markCommitOfferSent } from './commit-offer.js';
import { bindEarlier, paintEarlier } from './earlier.js';
import { bindFollow } from './follow.js';
let ctx;
let EVENTS_HEAD, find, byId, chatAnswered, markAnswered, renderList, escA, esc, projPill, CHAT_MODES, chatDraft, chatMenu, chatKey, chatAddImgs, paintImgs, post, chatSendMsg, prData, chatJump, keyOfPrLink, keepTab, openSession, copyText, chatLoad, jumpToBottom, pinLastAsk, keepReadingPlace, paintSel, chatState, localSoon, paintLive, chatMetas, loadPr, chatImgs;
export function initChatPanel(operations) {
  ctx = operations;
  ({ EVENTS_HEAD, find, byId, chatAnswered, markAnswered, renderList, escA, esc, projPill, CHAT_MODES, chatDraft, chatMenu, chatKey, chatAddImgs, paintImgs, post, chatSendMsg, prData, chatJump, keyOfPrLink, keepTab, openSession, copyText, chatLoad, jumpToBottom, pinLastAsk, keepReadingPlace, paintSel, chatState, localSoon, paintLive, chatMetas, loadPr, chatImgs } = operations);
  // the toasts stay left of the chat at the right edge: the chat of the last pane (shell/panes.js), and
  // the conductor dock (#dsplit, features/checklist/dock.js) right of the panes
  hdObs = new ResizeObserver(() => {
    const C = (document.querySelectorAll ? [...document.querySelectorAll('.pchat')].pop() : null) || byId('chat'), S = C.previousElementSibling || byId('csplit');
    const viewW = document.documentElement.clientWidth, D = document.getElementById ? document.getElementById('dsplit') : null, dockW = D ? paneRight(D, viewW) : 0;
    document.body.style.setProperty('--chatw', (C.offsetWidth + S.offsetWidth + dockW) + 'px');
  });
  hdObs.observe(byId('chat'));
  // the dock can change its width while the chat keeps its own, so --chatw follows the middle column too
  const mainCol = document.querySelector('.maincol');
  if (mainCol) hdObs.observe(mainCol);
  setInterval(() => boundChats().forEach(paintIdle), 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') boundChats().forEach((c) => chatLoad(c, 'new')); });
}
let hdObs = null;
/** Follows the width of the chat element `el` of a new pane for the toasts (shell/panes.js). */
const watchChat = (el) => { if (hdObs && el) hdObs.observe(el); };
// the chats that are on the page now: chatBind() adds a chat, chatUnbind() removes it
const bound = new Set();
/** Gives the bound chats (the chats on the page now), oldest first. */
const boundChats = () => [...bound];
/** Gives the distance in px from the right edge of the window (viewW wide) to the left edge of the divider csplit, or 0 when the divider is hidden. The toasts use it for the conductor dock. */
const paneRight = (csplit, viewW) => (csplit.hidden || !csplit.offsetWidth ? 0 : Math.max(0, Math.round(viewW - csplit.getBoundingClientRect().left)));
const hasChat = (p) => !!(p && (p.group || p.lead || p.all || (p.kind !== 'wt' && (p.kind === 'upgrade' || p.kind === 'chat' || (p.sessions && p.sessions.length) || p.asked))));
/** Tells if the chat `p` has no plan: a conductor (`p.group`), a lead chat (`p.lead`) or the chat for all groups (`p.all`). It has no plan file and no worktree. */
// the placeholder of the message box while the agent is idle; paintSend() shows a queue hint while it works
const CHAT_HINT = 'Ask or tell the agent what to do. / for skills and commands, @ for a file. Enter sends, Shift+Enter starts a new line.';
const chatNoPlan = (p) => !!(p && (p.group || p.lead || p.all));
const isEventMsg = (p, text) => !!(p && p.group && typeof text === 'string' && (text.startsWith(EVENTS_HEAD) || text.includes('\n\n' + EVENTS_HEAD)));
/** Gives the fields that name a chat in a request body: `{ lead, slug }` for a lead chat, `{ group, slug }` for a conductor, `{ all: 1, slug }` for the chat for all groups, else `{ project, slug }`. */
const chatWho = (p) => (p.lead ? { lead: p.lead, slug: p.slug } : p.group ? { group: p.group, slug: p.slug } : p.all ? { all: 1, slug: p.slug } : { project: p.project, slug: p.slug });
/** Gives the same fields as a query string of the /api/chat* URLs. */
const chatQs = (p) => Object.entries(chatWho(p)).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
/** Gives the key of a chat's commands and models in chatMetas: `lead:<project>`, `group:<group>` for a conductor, `all:groups` for the chat for all groups, else the project. */
const chatMetaKey = (p) => (p.lead ? 'lead:' + p.lead : p.group ? 'group:' + p.group : p.all ? 'all:groups' : p.project);
/** Saves `text` as the newest sent message of the chat `c` (ArrowUp steps back to it) and ends the history step of `c`. */
function chatHistPush(c, text) {
  c.hist.at = -1;
  const key = c.key, list = ctx.chatHist[key] || [];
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
  ctx.ch?.$('cin')?.focus();
}
function setChatWidth(px, save) {
  const C = byId('chat');
  C.style.width = px ? Math.round(Math.max(320, Math.min(px, window.innerWidth * 0.7))) + 'px' : '';
  ctx.chatW = px ? C.offsetWidth : 0;
  if (save) try { ctx.chatW ? localStorage.setItem('dash-chat-w', ctx.chatW) : localStorage.removeItem('dash-chat-w'); } catch {}
}
// always shown for the open plan when it has a session to talk to; there is no button to close it.
// `pn` is a pane without the focus (shell/panes.js: its `chat`, `csplit` and `ch`); with no `pn`, the focused pane.
function syncChat(p, pn = null) {
  const C = pn ? pn.chat : byId('chat'), S = pn ? pn.csplit : byId('csplit');
  const cur = pn ? pn.ch : ctx.ch, put = (c) => { if (pn) pn.ch = c; else ctx.ch = c; };
  const show = hasChat(p);
  C.hidden = S.hidden = !show;
  if (!show) { if (cur) chatUnbind(cur); put(null); return; }
  if (cur && cur.key === p.key) { cur.p = p; return; }
  if (cur) chatUnbind(cur);
  put(chatBind(p, C));
}
// a lock tells the other tabs that this tab has the chat open, so they leave its alerts to this tab.
// The browser drops the lock when the tab closes; chatUnbind() drops it when the chat leaves the page.
function holdChatLock(c) {
  if (!navigator.locks) return;
  let release;
  const held = new Promise((r) => { release = r; });
  c.lock = { key: c.key, release };
  navigator.locks.request('dash-chat:' + c.key, { mode: 'shared' }, () => held).catch(() => {});
}
/** Takes the chat `c` off the page: its answers are dropped from now on (`c.live` is false), its event stream closes and its lock goes. */
function chatUnbind(c) {
  if (!c || !c.live) return;
  c.live = false;
  bound.delete(c);
  if (c.es) c.es.close();
  if (c.lock) { c.lock.release(); c.lock = null; }
}
/** Connects the chat `c` again in the same place: a new chat object, event stream and history load. The draft, the pictures
 *  and the selected lines stay. The focused chat (`ctx.ch`) follows the new object. */
function chatRebind(c) {
  if (!c.live) return;
  const focused = ctx.ch === c, sel = c.sel;
  chatUnbind(c);
  const n = chatBind(find(c.key) || c.p, c.root);
  n.sel = sel;
  paintSel(n);
  if (focused) ctx.ch = n;
  return n;
}
/**
 * Draws the chat `p` into `root` (default: the page's #chat) and gives its chat object. Each part of the chat is found inside
 * `root` with `c.$('<name>')` (a `data-c` attribute), never by an id, so two chats can be on the page. The object holds what
 * belongs to this chat only: its history step, its / and @ menu, its selected lines and its lock.
 */
function chatBind(p, root = byId('chat')) {
  const c = { p, key: p.key, root, $: (n) => root.querySelector('[data-c="' + n + '"]'), live: true,
    items: {}, first: 0, total: 0, session: null, st: {}, open: new Set(), shut: new Set(), sent: [],
    hist: { at: -1, list: [], draft: '' }, menu: { items: [], at: 0, pick: 0 }, sel: null, lock: null };
  bound.add(c);
  holdChatLock(c);
  // the chat is read now: the plan list and the 💬 Chats rows drop its "answered" mark at once, not at the next state tick
  if (chatAnswered.has(p.key)) { markAnswered(p.key, false); renderList(); ctx.renderChatSide(); }
  const C = root;
  if (ctx.chatW) C.style.width = ctx.chatW + 'px';
  C.innerHTML =
    // a conductor or lead chat gets a row above its head; paintCkChats() moves the conductor bar into it (the chats of the
    // group are tabs of the dock row, dock.js)
    (p.group || p.lead ? '<div class="ckchats" data-c="ckchats" role="group" aria-label="Conductor" hidden></div>' : '') +
    // the conductor chat gets the conductor bar: state, switch, started plans and settings (paintCkChats() fills it)
    (p.group ? '<div class="ckcond" data-c="ckcond" hidden></div>' : '') +
    '<div class="chead"><b>Chat</b>' + (p.lead ? '<span class="ppill ppgroup" title="' + escA('The lead chat ' + p.slug + ' of ' + p.lead) + '">' + esc(p.lead + ' ' + p.slug) + '</span>'
      : p.group ? '<span class="ppill ppgroup" title="' + escA('The conductor of the group ' + p.group) + '">' + icon('checklist') + esc(p.group) + ' conductor</span>'
      : p.all ? '<span class="ppill ppgroup" title="The chat for all project groups. It reads, and passes your messages to the conductors.">' + icon('checklist') + 'All groups</span>' : projPill(p.project)) +
      '<span class="dim cwho" data-c="cwho"></span><span class="cbase" data-c="cbase" hidden></span><span style="flex:1"></span>' +
      // a conductor renews its session at its context limit: this button shows its earlier sessions, read-only (earlier.js)
      (p.group ? '<button data-c="cearlier" class="cicon" aria-label="Previous session" title="Previous session: show the messages of the conductor\'s earlier sessions, read-only." hidden>' +
        icon('history', 'solo') + '</button>' : '') +
      '<button data-c="crefresh" class="cicon" aria-label="Refresh chat" title="Refresh: connect to the chat again and load its messages again. The rest of the page stays.">' +
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg></button>' +
      '<button data-c="cfork" class="cicon" aria-label="Fork" title="Fork: the next message goes on in a copy of this session. The session so far stays as it is.">' +
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<circle cx="6" cy="5" r="2.2"/><circle cx="18" cy="5" r="2.2"/><circle cx="12" cy="19" r="2.2"/><path d="M6 7.2v1.8a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3V7.2M12 12v4.8"/></svg></button></div>' +
    '<div class="ctabs" data-c="ctabs" role="group" aria-label="Sessions of this chat" hidden></div>' +
    (p.group ? '<div class="cview" data-c="cview" role="status" hidden></div>' : '') +
    '<div class="clog" data-c="clog" aria-live="polite"><div class="dim cmore" data-c="cmore"></div><div data-c="citems"></div>' +
      '<div data-c="clive"></div></div>' +
    '<div data-c="cwaits"></div>' +
    // the branch status sits right above the box, so its /merge-parent button is next to where you type
    '<div class="csyncl" data-c="csyncl" role="status" hidden><span class="ic" data-c="csyncic" aria-hidden="true"></span><span class="tx" data-c="csynctx"></span>' +
      '<button data-c="csync" hidden>/merge-parent</button></div>' +
    '<div class="cbox"><div data-c="cmenu" class="cmenu" role="listbox" hidden></div><div data-c="csel"></div><div data-c="cimgs" class="cimgs"></div>' +
      // one rounded box: the text, then the menus, the context and the send button inside it, as in the VS Code extension
      '<div class="cinw"><textarea data-c="cin" rows="2" aria-label="Message for the agent" placeholder="' + CHAT_HINT + '"></textarea>' +
      '<div class="crow"><select data-c="cmode" aria-label="Permission mode" title="What the agent may do without asking (Shift+Tab switches)">' +
        CHAT_MODES.map(([v, l]) => '<option value="' + v + '"' + (v === ctx.chatMode ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>' +
        '<select data-c="cmodel" aria-label="Model"><option value="">Model: default</option></select>' +
        '<span class="cctx" data-c="cctx" hidden></span><span class="cidle" data-c="cidle" hidden></span><span class="crowgap"></span>' +
        '<button data-c="cgo" class="csend" aria-label="Send" title="Send (Enter)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg></button></div></div></div>';
  const inp = c.$('cin');
  inp.value = chatDraft[p.key] || '';
  inp.addEventListener('input', () => { chatDraft[c.key] = inp.value; c.hist.at = -1; chatMenu(c); });
  inp.addEventListener('click', () => chatMenu(c));
  inp.addEventListener('keydown', (e) => chatKey(c, e));
  // a pasted or dropped picture goes with the next message, as in the VS Code extension
  inp.addEventListener('paste', (e) => {
    const d = e.clipboardData, fs = [...(d ? d.files : [])].filter((f) => f.type.startsWith('image/'));
    if (!fs.length) return;
    if (!d.types.includes('text/plain')) e.preventDefault();
    chatAddImgs(c, fs);
  });
  const box = inp.closest('.cbox');
  box.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
  box.addEventListener('drop', (e) => {
    const fs = [...e.dataTransfer.files].filter((f) => f.type.startsWith('image/'));
    if (!fs.length) return;
    e.preventDefault();
    chatAddImgs(c, fs);
  });
  paintImgs(c);
  inp.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== inp) c.$('cmenu').hidden = true; }, 150));
  // one button: Send, Queue while the agent works, and Stop while it works and the box is empty
  c.$('cgo').addEventListener('click', () => {
    if (sendIsStop(c)) post('/api/chat/stop', { ...chatWho(c.p) });
    else chatSendMsg(c);
  });
  inp.addEventListener('input', () => paintSend(c));
  c.$('csync').addEventListener('click', (e) => {
    const d = prData[c.key];
    if (!d || !d.baseRefName) return;
    e.target.disabled = true;
    chatSendMsg(c, '/merge-parent ' + d.baseRefName);
  });
  paintSync(c);
  paintSend(c);
  c.$('cfork').addEventListener('click', () => post('/api/chat/fork', { ...chatWho(c.p) }));
  // a new event stream and a fresh history load, for when the view stops updating; the draft and pictures stay
  c.$('crefresh').addEventListener('click', () => chatRebind(c));
  bindEarlier(c, () => { paintEarlier(c, chatTime, esc); chatLoad(c, 'init'); paintLive(c); });
  c.$('ctabs').addEventListener('click', (e) => {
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
  c.$('cmode').addEventListener('change', (e) => chatSetMode(c, e.target.value, c.$('cmodel').value));
  c.$('cmodel').addEventListener('change', (e) => chatSetMode(c, c.$('cmode').value, e.target.value));
  const L = c.$('clog');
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
    // a [you] step box: the tick is saved, and the agent gets "N done" (or "N not done" when the owner takes the tick back);
    // the log keeps its place, so the owner sees the other steps
    const box = e.target.closest && e.target.closest('input.ostepbox');
    if (box) {
      const row = box.closest('.amsg.agent[data-i]');
      if (!row || c.view) return;
      box.closest('li').classList.toggle('done', box.checked);
      return chatSendMsg(c, saveOwnerStep(ownerStepsKey(c.key, c.session, row.dataset.i), +box.dataset.ostep, box.checked), undefined, undefined, { stay: true });
    }
    // "Do it" under an answer with a git add block and a commit message: the agent gets the request to run both
    const doit = e.target.closest && e.target.closest('button.cdoit');
    if (doit) {
      const it = c.items[+doit.dataset.doit], offer = it && commitOffer(it.text);
      if (!offer || c.view || doit.disabled) return;
      markCommitOfferSent(commitOfferKey(c.key, c.session, doit.dataset.doit));
      doit.disabled = true;
      doit.textContent = 'Commit asked';
      // the add line and the message go into the owner grant; the server sends the request to run commit-push.mjs
      return chatSendMsg(c, commitRequest('commit-push.mjs'), offer.add, offer.msg);
    }
    // Show more under a long message of the owner, and "N more lines" in a tool output; a repaint keeps both open
    const f = e.target.closest && e.target.closest('.cfoldbtn');
    if (f) {
      const on = f.closest('.amsg.cfold').classList.toggle('open');
      on ? c.shut.delete('y' + f.dataset.fold) : c.shut.add('y' + f.dataset.fold);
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
  L.addEventListener('scroll', () => { if (L.scrollTop < 150) chatLoad(c, 'old'); }, { passive: true });
  bindFollow(c, L);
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
  paintSel(c);
  chatLoad(c, 'init');
  chatMetaLoad(c);
  c.es = new EventSource('/api/chat/events?' + chatQs(p));
  // after a reconnect (sleep, dashboard restart) the events of the gap are lost: load the end of the log again
  c.es.addEventListener('open', () => { if (c.opened && c.live) chatLoad(c, 'new'); c.opened = true; });
  c.es.addEventListener('state', (e) => { if (c.live) { chatState(c, JSON.parse(e.data)); localSoon(); } });
  c.es.addEventListener('history', () => { if (c.live) { chatLoad(c, 'new'); localSoon(); } });
  c.es.addEventListener('delta', (e) => {
    if (!c.live) return;
    const d = JSON.parse(e.data);
    c.st.partial = d.reset ? '' : (c.st.partial || '') + d.text;
    if (d.landing) c.st.landing = d.landing;
    paintLive(c);
  });
  return c;
}
/** Loads the commands and models of the chat `c` once per project, then fills its model picker while `c` is on the page. */
async function chatMetaLoad(c) {
  const p = c.p;
  let m = chatMetas[chatMetaKey(p)];
  if (!m) {
    m = await fetch('/api/chat/meta?' + chatQs(p))
      .then((r) => r.json()).catch(() => null);
    if (m && m.ok) chatMetas[chatMetaKey(p)] = m;
  }
  const S = c.$('cmodel');
  if (!m || !S || !c.live) return;
  S.innerHTML = (m.models.length ? m.models : [{ value: '', name: 'Model: default' }]).map((x) =>
    '<option value="' + escA(x.value === 'default' ? '' : x.value) + '" title="' + escA(x.description || '') + '">' + esc(x.name) + '</option>').join('');
  // each chat keeps its own model: a chat with no model of its own shows the default, never another chat's pick
  const want = c.st && c.st.model && c.st.model !== 'default' ? c.st.model : '';
  S.value = want;
  if (S.value !== want) S.value = '';
  paintContext(c);
}
// the context meter beside the pickers. The window size comes from the session, or before its
// first answer from the probe of that folder; without either it shows only the count.
function paintContext(c) {
  const E = c && c.$('cctx');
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
function paintIdle(c) {
  const E = c && c.$('cidle');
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
/** Paints the branch status line of the chat `c`; with no `c`, of every bound chat (the callers outside the chat do not know which chats are on the page). */
function paintSync(c) {
  if (!c) return boundChats().forEach(paintSync);
  const L = c.$('csyncl'), B = c.$('csync'), K = c.$('cbase');
  if (!L || !B || !c.live) return;
  const p = find(c.key), pr = p && p.pr, d = prData[c.key];
  // the PR of the chat changed (a push, an update) or was never loaded: load it once, loadPr paints again
  if (pr && pr.number && pr.state === 'OPEN' && (!d || d.from !== JSON.stringify(pr)) && !syncLoading.has(c.key)) {
    const key = c.key;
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
  c.$('csyncic').innerHTML = icon(v.ic, 'solo');
  c.$('csynctx').textContent = v.text;
  L.title = v.title;
  B.hidden = !v.button;
  B.disabled = false;
  B.title = 'Sends /merge-parent ' + base + ' to this chat: the agent merges it in, fixes the conflicts, runs the checks and pushes.';
}
/** True when the one button of the box stops the agent: it works and the box has no text and no image. */
function sendIsStop(c) {
  const inp = c && c.$('cin');
  return !!(c && c.st.busy && inp && !inp.value.trim() && !(chatImgs[c.key] || []).length);
}
// the button inside the box: ↑ Send, ↑ Queue while the agent works, ■ Stop while it works and the box is empty
function paintSend(c) {
  const B = c && c.$('cgo');
  if (!B) return;
  const stop = sendIsStop(c), inp = c.$('cin');
  const empty = !inp.value.trim() && !(chatImgs[c.key] || []).length;
  const label = stop ? 'Stop' : c.st.busy ? 'Queue' : 'Send';
  if (B.dataset.mode !== label) {
    B.dataset.mode = label;
    B.innerHTML = stop ? '<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor"/></svg>'
      : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
  }
  B.className = 'csend' + (stop ? ' stop' : '');
  B.setAttribute('aria-label', label);
  B.title = stop ? 'Stop the agent' : c.st.busy ? 'Queue: the agent reads it when it finishes this step (Enter)' : 'Send (Enter)';
  B.disabled = !stop && empty;
  const hint = c.st.busy ? 'Queue another message. The agent reads it after this step.' : CHAT_HINT;
  if (inp.placeholder !== hint) inp.placeholder = hint;
}
/** Sets the permission mode and the model for the chat `c`. The mode is also the start mode of the next chat; the model is only this chat's. */
function chatSetMode(c, mode, model) {
  ctx.chatMode = mode;
  try { localStorage.setItem('dash-chat-mode', mode); localStorage.removeItem('dash-chat-model'); } catch {}
  if (!c) return;
  c.$('cmode').value = mode;
  post('/api/chat/mode', { ...chatWho(c.p), mode, model: model || 'default' });
}
// 'init': the last page; 'old': the page before the first item shown; 'new': what changed at the end

export { watchChat, paneRight, hasChat, chatNoPlan, isEventMsg, chatWho, chatQs, chatMetaKey, chatHistPush, focusChat, setChatWidth, syncChat, chatBind, chatUnbind, chatRebind, boundChats, paintContext, paintIdle, paintSync, paintSend, sendIsStop, chatSetMode };
