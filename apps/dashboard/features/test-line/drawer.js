import { setIconText } from '../../page/js/icons.js';
let ctx;
let byId, closeLog, setBack, esc, scopeHas;
/** Sets the page operations and binds the Test line drawer button. */
export function initTestLine(operations) {
  ctx = operations;
  ({ byId, closeLog, setBack, esc, scopeHas } = ctx);
  byId('testLineBtn').addEventListener('click', () => (lineShowing() ? closeLog() : openTestLine()));
}
// --- 🧪 Test line drawer: the machine-wide line of test runs — the cores in use, the budget, and one row per run in
// line order. Data: GET /api/test-line (the server groups the tickets into runs). Guide: docs/plans-dashboard.md, "Test line".
const LINE_TITLE = 'test line';
let lineTimer = null;   // the one reload timer of the drawer
const lineShowing = () => byId('logpane').classList.contains('open') && byId('logtitle').textContent === LINE_TITLE;
/** Opens the 🧪 Test line drawer in the side pane and draws it. */
export function openTestLine() {
  closeLog(); setBack(null);
  setIconText(byId('logtitle'), 'test', LINE_TITLE);
  byId('logpane').classList.add('open');
  byId('logbody').innerHTML = '<div class="setup">loading…</div>';
  renderTestLine();
}
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
/** Gives a wait time in words. Example: 72000 → "1 min 12 s". */
function waitText(ms) {
  const s = Math.round(ms / 1000);
  if (s < 60) return s + ' s';
  const m = Math.floor(s / 60);
  if (m < 60) return m + ' min ' + (s % 60) + ' s';
  return Math.floor(m / 60) + ' h ' + (m % 60) + ' min';
}
/** Gives the cell text of who runs: the project and its worktree, else the folder, else the PID. */
function whoText(r) {
  if (r.project) return esc(r.project) + (r.slug ? ' <span class="dim">' + esc(r.slug) + '</span>' : '');
  return r.folder ? '<code>' + esc(r.folder) + '</code>' : 'pid ' + esc(String(r.pid));
}
/** Gives the state text of a run: the running parts and their cores, or what a waiting run needs. */
function stateText(r) {
  if (r.running) return 'runs ' + r.running + ' of ' + plural(r.parts, 'part', 'parts') + ' (' + plural(r.cores, 'core', 'cores') + ')' +
    (r.waiting ? ', ' + r.waiting + ' wait' : '');
  return 'waits, needs ' + plural(r.need ?? 1, 'core', 'cores');
}
/**
 * Draws the Test line drawer from GET /api/test-line: the head line (cores in use, budget, old slot files), one row per
 * run of the projects that the picker holds (a run with no project always shows), and one line for the hidden runs.
 * While the drawer is open, it draws again every 5 s with one timer (lineTimer).
 */
async function renderTestLine() {
  clearTimeout(lineTimer); lineTimer = null;
  if (!lineShowing()) return;
  let l;
  try { l = await (await fetch('/api/test-line')).json(); } catch { l = null; }
  if (!lineShowing()) return;
  clearTimeout(lineTimer);
  lineTimer = setTimeout(renderTestLine, 5000);
  const body = byId('logbody');
  // an error answer (for example HTTP 500 with { error }) has no run list: the same message as no answer
  if (!l || !Array.isArray(l.runs)) { body.innerHTML = '<div class="setup">The dashboard did not answer. It tries again in 5 s.</div>'; return; }
  let h = '<div class="tl-head"><div><b>' + esc(String(l.used)) + '/' + esc(String(l.budget)) + '</b> cores in use · budget ' +
    esc(String(l.budget)) + ' of ' + esc(String(l.cores)) + ' cores' +
    (l.oldSlots ? ' · ' + plural(l.oldSlots, 'old slot file', 'old slot files') + ' (projects not upgraded)' : '') + '</div></div>';
  if (!l.tickets?.length && !l.runs.length) {
    // old slot files hold cores with no ticket: the head line counts them, so do not call the line empty
    body.innerHTML = h + '<div class="setup">' + (l.oldSlots ? 'No ticket in the line: only old slot files hold cores.' : 'The line is empty.') + '</div>';
    return;
  }
  const shown = l.runs.filter((r) => !r.project || scopeHas(ctx.projScope, r.project, ctx.state));
  h += '<table class="tl-table"><thead><tr><th>#</th><th>Who</th><th>Suite</th><th>State</th><th>In line</th></tr></thead><tbody>';
  for (const r of shown) {
    h += '<tr' + (r.running ? ' class="tl-run"' : '') + '><td>' + esc(String(r.place)) + '</td><td>' + whoText(r) + '</td><td>' +
      esc(r.suite || '') + '</td><td>' + esc(stateText(r)) + '</td><td>' +
      (r.inLineMs != null ? 'in line ' + esc(waitText(r.inLineMs)) : '') +
      '</td></tr>';
  }
  h += '</tbody></table>';
  const hidden = l.runs.filter((r) => !shown.includes(r));
  if (hidden.length) {
    const cores = hidden.reduce((n, r) => n + (r.cores || 0), 0);
    h += '<div class="dim tl-hidden">' + plural(hidden.length, 'run', 'runs') + ' of projects the picker hides: ' + plural(cores, 'core', 'cores') + '</div>';
  }
  body.innerHTML = h;
}
