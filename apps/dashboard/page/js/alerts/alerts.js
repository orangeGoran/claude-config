import { icon, setIconText } from '../icons.js';
let ctx;
// --- alerts: a sound, and a desktop notification when this tab is not in front, when a run
// stops (needs you, failed, finished), or the chat agent answers or asks for permission. Off until 🔔 is clicked,
// which is also the click the browser wants before it allows sound and notifications.
let alertsOn = false, audio = null;
try { alertsOn = localStorage.getItem('dash-alerts') === '1'; } catch {}
const wasBusy = {};   // plan key -> run / chat / waiting flags at the last state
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
// A card in the page for each alert, so you see it while you read another plan, without the 🔔
// and without leaving what you do. A card stays open until you hide it with the – button; it never
// hides by itself. Hidden cards wait behind the 🔔 pill at the bottom right; a click on the pill
// shows them again. Only a click on the card (it opens the plan) or × removes it. The list is kept
// in the browser, so a reload or a dashboard restart keeps it. A newer card for the same plan and
// event replaces the older one.
let alertCards = [], trayOpen = false;
try { alertCards = JSON.parse(localStorage.getItem('dash-alert-cards') || '[]'); } catch {}
function saveCards() {
  alertCards = alertCards.slice(-30);
  try { localStorage.setItem('dash-alert-cards', JSON.stringify(alertCards)); } catch {}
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
  if (!hidden.length) trayOpen = false;
  const shown = alertCards.filter((c) => c.open || trayOpen);
  list.innerHTML = shown.map((c) => {
    const at = new Date(c.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return '<div class="toast ' + ctx.escA(c.kind) + '" data-id="' + ctx.escA(c.id) + '"><div class="tt"><b>' + ctx.esc(c.title) +
      '<span class="tm">' + at + '</span></b><div class="tb">' + ctx.esc(c.body) + '</div></div>' +
      (c.open ? '<button class="th" title="Hide. It waits behind the 🔔 pill." aria-label="Hide">–</button>' : '') +
      '<button class="tx" title="Close" aria-label="Close">×</button></div>';
  }).join('');
  // the pill shows when cards are hidden, or when two or more cards are on screen, so "Clear all" is always in reach
  pill.hidden = !hidden.length && alertCards.length < 2;
  const clear = '<span class="clr" data-clear title="Close every alert">Clear all</span>';
  pill.innerHTML = !hidden.length ? clear.replace('class="clr"', 'class="clr solo"')
    : (trayOpen ? 'Hide ' + hidden.length : icon('bell') + hidden.length + ' hidden alert' + (hidden.length > 1 ? 's' : '')) + ' ' + clear;
  pill.title = !hidden.length ? 'Close every alert'
    : trayOpen ? 'Hide these alerts again' : 'Show the alerts you hid or did not get to';
}
function toast(title, body, key, tab, kind) {
  const id = key + '|' + title;
  alertCards = alertCards.filter((c) => c.id !== id);
  alertCards.push({ id, title, body, key, tab, kind, at: Date.now(), open: true });
  saveCards(); paintCards();
}
/** Gives the body of an alert about plan p, read like its tab: "acme-web · PR #903 / Claim type: empty and clear fields". */
export function alertBody(p) { return ctx.projLook(p.project).short + (p.pr ? ' · PR #' + p.pr.number : '') + ' / ' + ctx.tabTitle(p); }
/**
 * True when the server rings this alert on the Mac itself, so the page shows no system notification of it (the card
 * and the chime stay): a permission ask when the server rings asks, and a failed run or a run that needs you of a
 * pipeline project when the server's watcher rings run outcomes (it rings them only for pipeline projects).
 */
const serverRings = (title, p) => (title === 'The agent asks for permission' && !!ctx.SERVER_RINGS.asks)
  || ((title === 'Run failed' || title === 'Run needs you') && !!ctx.SERVER_RINGS.runs && !!(p && p.hasPipeline));
export async function alertUser(title, body, key, tab, kind = 'ok', p = null) {
  if (!await ringsHere(key)) return;
  // a muted project (registry `mute`) gets no card, no sound and no notification; checkAlerts() still updates
  // wasBusy, so an unmute does not ring for old changes. After the await, so a mute that lands while it waits counts.
  if (ctx.alertMuted(ctx.find(key), key, ctx.state)) return;
  if (!document.hasFocus()) { ctx.unseen.push(title + ' · ' + body.split(' / ')[0]); ctx.paintTitle(); }
  // no card for an answer you are looking at: the plan's chat is open on screen
  if (!(tab === 'chat' && onScreen(key) && !document.hidden)) toast(title, body, key, tab, kind);
  if (!alertsOn) return;
  chime();
  if (serverRings(title, p)) return;
  if (document.hasFocus() || !('Notification' in window) || Notification.permission !== 'granted') return;
  const n = new Notification(title, { body, tag: key + title });
  n.onclick = () => { window.focus(); n.close(); openFromAlert(key, tab); };
}
export function checkAlerts() {
  // a project chat rings "answered" and "asks for permission" as a plan chat; it has no run, so the run alert never fires
  for (const p of [...ctx.plans, ...ctx.pcs]) {
    const run = !!(p.live || ctx.starting(p)), ask = !!p.chatting, waits = p.chatWaits || 0, was = wasBusy[p.key];
    if (was && was.run && !run) {
      const o = ctx.outOf(p);
      alertUser(o === 'failed' ? 'Run failed' : o === 'needs-you' ? 'Run needs you' : 'Run finished',
        alertBody(p), p.key, null, o === 'failed' ? 'bad' : o === 'needs-you' ? 'warn' : 'ok', p);
    }
    if (was && was.ask && !ask) {
      alertUser('The agent answered', alertBody(p), p.key, 'chat');
      if (!onScreen(p.key)) ctx.markAnswered(p.key, true);   // not marked when its chat is on screen
    }
    if (ask) ctx.markAnswered(p.key, false);
    if (was && waits > was.waits) alertUser('The agent asks for permission', alertBody(p), p.key, 'chat', 'warn', p);
    wasBusy[p.key] = { run, ask, waits };
  }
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
  if (!e.target.closest('.tx')) openFromAlert(c.key, c.tab);
});
ctx.byId('toastPill').addEventListener('click', (e) => {
  if (e.target.closest('[data-clear]') || !alertCards.some((c) => !c.open)) { alertCards = []; saveCards(); }
  else trayOpen = !trayOpen;
  paintCards();
});
// the list is one list across tabs
window.addEventListener('storage', (e) => {
  if (e.key !== 'dash-alert-cards') return;
  try { alertCards = JSON.parse(e.newValue || '[]'); } catch { alertCards = []; }
  paintCards();
});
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
