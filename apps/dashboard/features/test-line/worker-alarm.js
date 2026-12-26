// The alarms of the test workers on the page: a red card per worker that needs the owner, and its line in the Test line
// drawer. Data: `problems` of GET /api/workers (features/test-workers/health.mjs). Guide: docs/plans-dashboard.md, "Worker alarms".
// No top-level name here is also a top-level name of drawer.js or workers-view.js: the drawer test puts the texts into one function body.

/** Gives the problem list of the GET /api/workers answer `w`: [] with no answer or an older dashboard. */
export function workerProblems(w) {
  return Array.isArray(w?.problems) ? w.problems : [];
}

/** Gives the key of a problem: a worker that is lost again later gets a new key, so a hidden card comes back. */
const alarmKey = (p) => [p.name, p.kind, p.since].join('|');

const alarmClock = (ms) => new Date(ms).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Gives the times of a refusal: `Last failed Sat 26 Dec, 01:15 · first Fri 25 Dec, 23:05`, or '' for another problem (its text has the time). */
export function alarmTimes(p) {
  if (p.kind !== 'refused' || !p.at) return '';
  return 'Last failed ' + alarmClock(p.at) + (p.since && alarmClock(p.since) !== alarmClock(p.at) ? ' · first ' + alarmClock(p.since) : '');
}
const timesHtml = (p, esc) => { const t = alarmTimes(p); return t ? '<br><span class="dim">' + esc(t) + '</span>' : ''; };

/** Gives the cards of the problems whose key is not in `hidden`: they stay until the problem is over or the owner hides them. */
export function alarmHtml(problems, hidden, esc) {
  const at = (s) => esc(String(s)).replaceAll('"', '&quot;');
  return problems.filter((p) => !hidden.includes(alarmKey(p))).map((p) => '<div class="toast bad" data-walarm="' + at(alarmKey(p)) + '"><div class="tt"><b>' + esc(p.title) +
    '</b><div class="tb">' + esc(p.text) + timesHtml(p, esc) + '</div><button type="button" class="mini ta">Open test line</button></div>' +
    '<button type="button" class="th" title="Hide. The test line pill in the header stays red." aria-label="Hide">–</button></div>').join('');
}

/** Gives the lines of the problems for the top of the drawer; a refusal has a Clear button, and a lost or switched off worker that is not in use any more a Remove button. */
export function problemLines(problems, esc) {
  const at = (s) => esc(String(s)).replaceAll('"', '&quot;');
  return problems.map((p) => '<div class="tl-update"><span class="tl-bad"><b>' + esc(p.title) + '</b><br>' + esc(p.text) + timesHtml(p, esc) + '</span>' + (p.kind === 'refused'
    ? '<button type="button" class="tl-doupdate" data-tldismiss="' + at(p.name) + '" title="You fixed it: the alarm goes. It comes back when the worker fails again.">Clear</button>'
    : '<button type="button" class="tl-doupdate" data-tlforget="' + at(p.name) + '" title="This computer is no test worker any more: no alarm, and no place in the list">Remove</button>') + '</div>').join('');
}

const ALARM_HIDDEN = 'dash-worker-alarm-hidden';
function hiddenAlarms() {
  try { const l = JSON.parse(localStorage.getItem(ALARM_HIDDEN) || '[]'); return Array.isArray(l) ? l : []; } catch { return []; }
}
let alarmSig = '';
/**
 * Paints the alarm cards of the GET /api/workers answer `w` above the alert cards (#toasts). `open()` opens the Test line
 * drawer. A failed read (`w` null) keeps the cards, and the same cards are not painted again.
 */
export function paintWorkerAlarms(w, { byId, esc, open }) {
  const box = byId('toasts');
  if (!box || !w || !Array.isArray(w.workers)) return;
  let list = byId('workerAlarms');
  if (!list) {
    list = document.createElement('div');
    list.id = 'workerAlarms';
    box.insertBefore(list, box.firstChild);
    list.addEventListener('click', (e) => {
      const card = e.target.closest('[data-walarm]');
      if (!card) return;
      if (!e.target.closest('.th')) return open();
      try { localStorage.setItem(ALARM_HIDDEN, JSON.stringify([...hiddenAlarms(), card.dataset.walarm].slice(-30))); } catch { /* the card goes until the next paint */ }
      card.remove();
      alarmSig = '';
    });
  }
  const html = alarmHtml(workerProblems(w), hiddenAlarms(), esc);
  if (html === alarmSig) return;
  alarmSig = html;
  list.innerHTML = html;
}
