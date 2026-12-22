import { icon, setIconText } from '../icons.js';
let ctx;
// --- alerts: a sound, and a desktop notification when this tab is not in front, when a run
// stops (needs you, failed, finished), or the chat agent answers or asks for permission. Off until 🔔 is clicked,
// which is also the click the browser wants before it allows sound and notifications.
let alertsOn = false, audio = null;
try { alertsOn = localStorage.getItem('dash-alerts') === '1'; } catch {}
const wasBusy = {};   // plan key -> run / chat / waiting flags at the last state
const wasBlocked = {};   // plan key -> the block of the plan's run at the last state: false, true, or 'lost:<pid>' for a lost run
const stopWait = new Set();   // plan keys of pipeline runs that stopped while their report still said running
function paintAlertBtn() {
  const b = ctx.byId('alertBtn');
  setIconText(b, alertsOn ? 'bell' : 'bellOff', alertsOn ? 'Alerts on' : 'Alerts off');
  b.setAttribute('aria-pressed', String(alertsOn));
  b.title = alertsOn ? 'Alerts on: sound and notification when a run stops or the agent answers. Click to turn off.'
    : 'Alerts off. Click for a sound and a notification when a run stops or the agent answers.';
}
function chime() {
  try {
    audio = audio || new AudioContext();
    if (audio.state === 'suspended') audio.resume();
    const t = audio.currentTime;
    [[660, 0], [880, 0.16]].forEach(([f, at]) => {
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = f; o.type = 'sine';
      g.gain.setValueAtTime(0.0001, t + at);
      g.gain.exponentialRampToValueAtTime(0.25, t + at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.35);
      o.connect(g).connect(audio.destination);
      o.start(t + at); o.stop(t + at + 0.4);
    });
  } catch {}
}
// With several tabs open, one tab rings: the tab with the plan's chat open, else the tab used last.
// The last used tab holds this lock; the other tabs wait in line, so closing it passes the lock on.
// Only a steal by another tab (AbortError) puts this tab back in line. Any other error means the locks do not work here
// (WebKit can reject every request after a reload): this tab then rings itself, as in a browser without locks,
// and it never asks again in a loop (a loop of rejected requests froze the Mac app's page).
let alertLead = false, alertLeadWait = null;
function claimAlertLead(steal) {
  if (!navigator.locks || alertLead) return;
  if (steal && alertLeadWait) alertLeadWait.abort();
  const wait = alertLeadWait = steal ? null : new AbortController();
  navigator.locks.request('dash-alert-lead', steal ? { steal: true } : { signal: wait.signal },
    () => { alertLead = true; return new Promise(() => {}); })
    .catch((e) => {
      if (wait && wait.signal.aborted) return;
      if (!e || e.name !== 'AbortError') { alertLead = true; return; }
      alertLead = false;   // another tab took it: wait in line again, not in the same microtask
      setTimeout(() => claimAlertLead(false), 0);
    });
}
// a chat is on screen when any pane shows it (shell/panes.js); with no panes, the chat of the page
const onScreen = (key) => (ctx.panes ? ctx.panes.chatShown(key) : !!(ctx.ch && ctx.ch.key === key));
async function ringsHere(key) {
  if (!navigator.locks || onScreen(key)) return true;
  try {
    const { held } = await navigator.locks.query();
    if (held.some((l) => l.name === 'dash-chat:' + key)) return false;
  } catch { return true; }
  return alertLead;
}
function openFromAlert(key, tab) {
  ctx.selected = key;
  if (tab === 'chat') ctx.focusChat(); else if (tab) ctx.prTab[key] = tab;
  ctx.revealInSide(key);
  ctx.lastPrDraw = null; ctx.renderList(); ctx.renderDetail(true);
  ctx.scrollToSelected();
}
// A card in the page for each alert. Only a card that asks you to act (opensOpen) opens on the page; it stays
// open until you hide it with the – button (or Hide all), or until MAX_OPEN newer cards are open. Each other card starts hidden.
// The after-merge cards (features/after-merge) are to-dos, not alerts: they never open by themselves, only with the tray.
// Hidden cards wait behind the 🔔 pill in the header (before the clock); a click on the pill shows them again. Only a click on the card (it opens the plan) or × removes it. The list is kept
// in the browser, so a reload or a dashboard restart keeps it. A newer card for the same plan and
// event replaces the older one.
const MAX_OPEN = 3;   // more open cards than this cover the page
let alertCards = [], trayOpen = false, todos = 0;
try { alertCards = JSON.parse(localStorage.getItem('dash-alert-cards') || '[]'); } catch {}
function saveCards() {
  alertCards = capOpen(alertCards.slice(-30));
  try { localStorage.setItem('dash-alert-cards', JSON.stringify(alertCards)); } catch {}
}
/** Gives the alert cards `cards` (oldest first) with only the newest `max` open cards open; the older ones go behind the 🔔 pill. */
export function capOpen(cards, max = MAX_OPEN) {
  const keep = new Set(cards.filter((c) => c.open).slice(-max));
  return cards.map((c) => (c.open && !keep.has(c) ? { ...c, open: false } : c));
}
/** Sets the number of after-merge cards that wait behind the 🔔 pill, and paints the pill. */
export function setTodoCards(n) {
  if (n === todos) return;
  todos = n;
  paintCards();
}
/** Hides every card: the open alerts and the tray. They wait behind the 🔔 pill. */
function hideAllCards() {
  alertCards = alertCards.map((c) => ({ ...c, open: false }));
  trayOpen = false;
  saveCards(); paintCards();
}
function setCard(id, change) {
  const c = alertCards.find((x) => x.id === id);
  if (!c) return;
  if (change === 'remove') alertCards = alertCards.filter((x) => x !== c); else Object.assign(c, change);
  saveCards(); paintCards();
}
function paintCards() {
  const list = ctx.byId('toastList'), pill = ctx.byId('toastPill');
  const hidden = alertCards.filter((c) => !c.open);
  if (!hidden.length && !todos) trayOpen = false;
  const shown = alertCards.filter((c) => c.open || trayOpen);
  list.innerHTML = shown.map((c) => {
    const at = new Date(c.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return '<div class="toast ' + ctx.escA(c.kind) + '" data-id="' + ctx.escA(c.id) + '"><div class="tt"><b>' + ctx.esc(c.title) +
      '<span class="tm">' + at + '</span></b><div class="tb">' + ctx.esc(c.body) + '</div>' +
      (c.act ? '<button class="mini ta" title="' + ctx.escA(c.act.title || '') + '">' + ctx.esc(c.act.label) + '</button>' : '') + '</div>' +
      (c.open ? '<button class="th" title="Hide. It waits behind the 🔔 pill." aria-label="Hide">–</button>' : '') +
      '<button class="tx" title="Close" aria-label="Close">×</button></div>';
  }).join('');
  ctx.byId('toasts').classList.toggle('tray', trayOpen);   // the after-merge cards show only in the open tray
  ctx.byId('toastHide').hidden = !shown.length && !trayOpen;
  const pp = pillParts(alertCards, trayOpen, todos);
  pill.hidden = pp.hidden; pill.innerHTML = pp.html; pill.title = pp.title;
  pill.setAttribute('aria-expanded', String(trayOpen));
}
/**
 * Gives the 🔔 pill of the alert cards `cards` as { hidden, html, title }. The pill shows when cards are hidden, or when
 * two or more cards are on screen, so "Clear all" is always in reach; "Hide all" shows when one or more cards are open.
 * `tray` is true while the hidden cards show. `todo` is the number of after-merge cards: they count as hidden cards, and
 * "Clear all" does not touch them.
 */
export function pillParts(cards, tray, todo = 0) {
  const hidden = cards.filter((c) => !c.open).length, open = cards.length - hidden, waits = hidden + todo;
  const hideAll = open ? '<span class="clr" data-hide title="Hide every open alert. They wait behind this pill.">Hide all</span>' : '';
  const clear = cards.length ? '<span class="clr" data-clear title="Close every alert' + (todo ? '. The after-merge steps stay.' : '') + '">Clear all</span>' : '';
  const links = [hideAll, clear].filter(Boolean).join(' ');
  const html = !waits ? links.replace('class="clr"', 'class="clr solo"')
    : (tray ? 'Hide ' + waits : icon('bell') + waits) + (links ? ' ' + links : '');
  const n = [hidden ? hidden + ' hidden alert' + (hidden > 1 ? 's' : '') : '',
    todo ? todo + ' merged PR' + (todo > 1 ? 's' : '') + ' with steps left' : ''].filter(Boolean).join(', ');
  const title = !waits ? 'Hide or close every alert' : tray ? 'Hide these cards again' : n + '. Click to show them';
  return { hidden: !waits && cards.length < 2, html, title };
}
/**
 * True when a new alert card of kind `kind` opens on the page: a card that asks the owner to act ('warn': needs you,
 * a permission ask, a stale upgrade; 'bad': a failed or blocked run). An 'ok' card (a finished run, an answer)
 * starts hidden behind the 🔔 pill.
 */
export function opensOpen(kind) { return kind === 'warn' || kind === 'bad'; }
// `act`: an optional button on the card, { label, title, url, data, chat } (a POST of `data` to `url`; `chat` is the
// session key that a click on the card opens instead of a plan)
function toast(title, body, key, tab, kind, act) {
  const id = key + '|' + title;
  alertCards = alertCards.filter((c) => c.id !== id);
  alertCards.push({ id, title, body, key, tab, kind, act, at: Date.now(), open: opensOpen(kind) });
  saveCards(); paintCards();
}
/** Gives the body of an alert about plan p, read like its tab: "acme-web · PR #903 / Claim type: empty and clear fields". */
export function alertBody(p) { return ctx.projLook(p.project).short + (p.pr ? ' · PR #' + p.pr.number : '') + ' / ' + ctx.tabTitle(p); }
/**
 * True when the server rings this alert on the Mac itself, so the page shows no system notification of it (the card
 * and the chime stay): a permission ask when the server rings asks, and a failed run, a blocked run or a run that needs
 * you of a pipeline project when the server's watcher rings run outcomes (it rings them only for pipeline projects), and a stale
 * upgrade PR when the watcher rings (it rings them for every project).
 */
const serverRings = (title, p) => (title === 'The agent asks for permission' && !!ctx.SERVER_RINGS.asks)
  || ((title === 'Run failed' || title === 'Run blocked' || title === 'Run needs you') && !!ctx.SERVER_RINGS.runs && !!(p && p.hasPipeline))
  || (title === 'Upgrade PR stale' && !!ctx.SERVER_RINGS.runs);
/** Rings one alert in this tab when this tab is the one that rings it. Returns false when another tab rings it. */
export async function alertUser(title, body, key, tab, kind = 'ok', p = null, act = null) {
  if (!await ringsHere(key)) return false;
  // a muted project (registry `mute`) gets no card, no sound and no notification; checkAlerts() still updates
  // wasBusy, so an unmute does not ring for old changes. After the await, so a mute that lands while it waits counts.
  if (ctx.alertMuted(ctx.find(key), key, ctx.state)) return true;
  if (!document.hasFocus()) { ctx.unseen.push(title + ' · ' + body.split(' / ')[0]); ctx.paintTitle(); }
  // no card for an answer you are looking at: the plan's chat is open on screen
  if (!(tab === 'chat' && onScreen(key) && !document.hidden)) toast(title, body, key, tab, kind, act);
  if (!alertsOn) return true;
  chime();
  if (serverRings(title, p)) return true;
  if (document.hasFocus() || !('Notification' in window) || Notification.permission !== 'granted') return true;
  const n = new Notification(title, { body, tag: key + title });
  n.onclick = () => { window.focus(); n.close(); if (act && act.chat) openChat(act.chat); else if (!act) openFromAlert(key, tab); };
  return true;
}
function openChat(key) { ctx.keepTab(key); ctx.openSession(key); }
/**
 * Gives the stale bootstrap upgrade PRs of the project list `projects` that got no alert yet: one
 * `{ name, number, seen, chat }` for each project whose run strip row (`stripOf`, upgradeStripOf of the settings
 * feature) is STALE and whose `seen` key (`<name>|<templates hash>`) is not in `seen`. A new templates or answers
 * change gives a new key, so the same PR rings again. `chat` is the key of the run's chat, or ''.
 */
export function newStaleUpgrades(projects, seen, stripOf) {
  const out = [];
  for (const s of Array.isArray(projects) ? projects : []) {
    const u = s && stripOf(s);
    if (!u || !u.stale) continue;
    const key = s.name + '|' + s.bootstrapHash;
    if (seen.includes(key)) continue;
    const up = s.upgradeChat && !s.upgradeChat.archived && s.upgradeChat.hash === s.bootstrapRun.hash ? s.upgradeChat : null;
    out.push({ name: s.name, number: s.bootstrapRun.pr.number, seen: key, chat: up ? s.name + '/' + up.slug : '' });
  }
  return out;
}
// the stale upgrade keys that rang already, kept in the browser so a reload does not ring them again
const STALE_SEEN = 'dash-upgrade-stale-seen';
function staleSeen() { try { return JSON.parse(localStorage.getItem(STALE_SEEN) || '[]'); } catch { return []; } }
// the lost runs that rang already (plan key -> PID of the lost session), kept in the browser so a reload does not ring
// the same lost session again; the last 50 keys
const LOST_SEEN = 'dash-lost-alerted';
function lostSeen() {
  try { const o = JSON.parse(localStorage.getItem(LOST_SEEN) || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch { return {}; }
}
function markLost(key, pid) {
  const o = lostSeen();
  delete o[key]; o[key] = pid;
  const keys = Object.keys(o).slice(-50);
  try { localStorage.setItem(LOST_SEEN, JSON.stringify(Object.fromEntries(keys.map((k) => [k, o[k]])))); } catch {}
}
/** Gives the mark of a run's block for wasBlocked: false (not blocked), 'lost:<pid>' (a lost session) or true. */
function blockMark(b) { return !b ? false : b.kind === 'lost' ? 'lost:' + b.pid : true; }
/** True when the blocked run of plan p gets a page alert: it is blocked, not old, and not a lost session that rang already. */
function blockedAlert(p) {
  const b = p.run && p.run.blocked;
  if (!b || b.old) return false;
  return !(b.kind === 'lost' && lostSeen()[p.key] === b.pid);
}
// an upgrade PR is stale when the templates or the answers changed after it opened. The server does not start the
// upgrade again: the card's Start upgrade button does, when the owner says the templates are done.
async function checkStaleUpgrades() {
  if (typeof ctx.upgradeStripOf !== 'function') return;
  for (const s of newStaleUpgrades(ctx.state, staleSeen(), ctx.upgradeStripOf)) {
    const act = { label: 'Start upgrade', title: 'Start the upgrade run again with the templates and answers of now; it opens a new PR and closes PR #' + s.number,
      url: '/api/bootstrap-upgrade', data: { project: s.name }, chat: s.chat };
    const rang = await alertUser('Upgrade PR stale', ctx.projLook(s.name).short + ' · PR #' + s.number + ' / the templates or the answers changed. Start it again when they are done.',
      s.name + '/bootstrap-upgrade', null, 'warn', null, act);
    // only the tab that rings marks it, so a tab that does not ring cannot hide it from the tab that does
    if (rang) { try { localStorage.setItem(STALE_SEEN, JSON.stringify([...staleSeen(), s.seen].slice(-50))); } catch {} }
  }
}
// rings "Run blocked" for plan p; the tab that rings a lost run keeps its PID, so a reload does not ring it again
function alertBlocked(p) {
  const b = p.run.blocked;
  Promise.resolve(alertUser('Run blocked', alertBody(p), p.key, null, 'bad', p))
    .then((rang) => { if (rang && b.kind === 'lost') markLost(p.key, b.pid); });
}
// rings the outcome of the stopped run of plan p: Run failed, Run needs you or Run finished
function alertOutcome(p) {
  const o = ctx.outOf(p);
  alertUser(o === 'failed' ? 'Run failed' : o === 'needs-you' ? 'Run needs you' : 'Run finished',
    alertBody(p), p.key, null, o === 'failed' ? 'bad' : o === 'needs-you' ? 'warn' : 'ok', p);
}
export function checkAlerts() {
  // a project chat rings "answered" and "asks for permission" as a plan chat; it has no run, so the run alert never fires
  for (const p of [...ctx.plans, ...ctx.pcs]) {
    const run = !!(p.live || ctx.starting(p)), ask = !!p.chatting, waits = p.chatWaits || 0, was = wasBusy[p.key];
    const blocked = p.run && p.run.blocked;
    if (was && was.run && !run) {
      const o = ctx.outOf(p);
      // a pipeline run that stopped while its report still says running: its outcome rings when the report gives one,
      // or the lost rule of the server decides 60 s later
      if (p.hasPipeline && o === 'running') stopWait.add(p.key);
      else if (blocked) { if (blockedAlert(p)) alertBlocked(p); }
      else alertOutcome(p);
    } else if (!run && blocked && p.key in wasBlocked && wasBlocked[p.key] !== blockMark(blocked)
      && (!wasBlocked[p.key] || blocked.kind === 'lost') && blockedAlert(p)) alertBlocked(p);
    else if (!run && stopWait.has(p.key) && !blocked && p.run && ctx.outOf(p) !== 'running') alertOutcome(p);
    // a plan that is already lost at the first pass (a page load) rang before, or rang in the server: no alert later
    else if (!(p.key in wasBlocked) && blocked && blocked.kind === 'lost') markLost(p.key, blocked.pid);
    if (run || blocked || !p.run || ctx.outOf(p) !== 'running') stopWait.delete(p.key);
    wasBlocked[p.key] = blockMark(blocked);
    if (was && was.ask && !ask) {
      alertUser('The agent answered', alertBody(p), p.key, 'chat');
      if (!onScreen(p.key)) ctx.markAnswered(p.key, true);   // not marked when its chat is on screen
    }
    if (ask) ctx.markAnswered(p.key, false);
    if (was && waits > was.waits) alertUser('The agent asks for permission', alertBody(p), p.key, 'chat', 'warn', p);
    wasBusy[p.key] = { run, ask, waits };
  }
  checkStaleUpgrades();
  // the after-merge cards (features/after-merge): painted from each state answer, they ring nothing
  if (typeof ctx.paintAfterMerge === 'function') ctx.paintAfterMerge();
}

/** Connects alerts to the page and starts its listeners. */
export function initAlerts(operations) {
  ctx = operations;
claimAlertLead(document.hasFocus());
window.addEventListener('focus', () => claimAlertLead(true));
ctx.byId('toastList').addEventListener('click', (e) => {
  const el = e.target.closest('.toast');
  if (!el) return;
  const c = alertCards.find((x) => x.id === el.dataset.id);
  if (!c) return;
  if (e.target.closest('.th')) return setCard(c.id, { open: false });
  setCard(c.id, 'remove');
  if (e.target.closest('.ta')) { ctx.post(c.act.url, c.act.data, true); return; }
  if (e.target.closest('.tx')) return;
  // a card with a button belongs to no plan: a click opens its chat, when it has one
  if (c.act) { if (c.act.chat) openChat(c.act.chat); return; }
  openFromAlert(c.key, c.tab);
});
ctx.byId('toastPill').addEventListener('click', (e) => {
  if (e.target.closest('[data-hide]')) return hideAllCards();
  if (e.target.closest('[data-clear]')) { alertCards = []; saveCards(); }
  else if (!todos && !alertCards.some((c) => !c.open)) return;
  else trayOpen = !trayOpen;
  paintCards();
});
ctx.byId('toastHide').addEventListener('click', hideAllCards);
// the list is one list across tabs
window.addEventListener('storage', (e) => {
  if (e.key !== 'dash-alert-cards') return;
  try { alertCards = JSON.parse(e.newValue || '[]'); } catch { alertCards = []; }
  paintCards();
});
alertCards = capOpen(alertCards);
paintCards();
ctx.byId('alertBtn').addEventListener('click', async () => {
  alertsOn = !alertsOn;
  try { localStorage.setItem('dash-alerts', alertsOn ? '1' : '0'); } catch {}
  paintAlertBtn();
  if (alertsOn) {
    chime();   // a sample, and it unlocks sound for this tab
    if ('Notification' in window && Notification.permission === 'default') await Notification.requestPermission();
    if ('Notification' in window && Notification.permission === 'denied')
      alert('Notifications are blocked for this site, so you will only hear the sound. Allow them in the browser’s site settings.');
  }
});
// the 🔔 is one setting across tabs, so the tab that rings never has an old value
window.addEventListener('storage', (e) => { if (e.key === 'dash-alerts') { alertsOn = e.newValue === '1'; paintAlertBtn(); } });
// a browser keeps sound locked until the page gets a click; the first click anywhere unlocks it
document.addEventListener('pointerdown', () => { if (alertsOn && !audio) { try { audio = new AudioContext(); } catch {} } }, { once: true });
paintAlertBtn();
}
