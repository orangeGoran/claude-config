import { setIconText } from '../../page/js/icons.js';
let ctx;
let byId, closeLog, setBack, esc, escA, scopeHas, post;
/** Sets the page operations and binds the Fleet drawer button. */
export function initFleet(operations) {
  ctx = operations;
  ({ byId, closeLog, setBack, esc, escA, scopeHas, post } = ctx);
  byId('fleetBtn').addEventListener('click', () => (fleetShowing() ? closeLog() : openFleet()));
}
// --- 🚢 Fleet drawer: the bootstrap upgrade wave of the current templates — the canary, each project's run and PR,
// and Start wave, Pause/Resume, Retry canary, Next canary, and Exclude/Include per project. Data: GET /api/fleet. Guide: docs/plans-dashboard.md, "Fleet waves".
const FLEET_TITLE = 'fleet';
let fleetTimer = null;   // the one reload timer of the drawer
const fleetShowing = () => byId('logpane').classList.contains('open') && byId('logtitle').textContent === FLEET_TITLE;
/** Opens the 🚢 Fleet drawer in the side pane and draws it. */
export function openFleet() {
  closeLog(); setBack(null);
  setIconText(byId('logtitle'), 'fleet', FLEET_TITLE);
  byId('logpane').classList.add('open');
  byId('logbody').innerHTML = '<div class="setup">loading…</div>';
  renderFleet();
}
const FLEET_TONE = { merged: 'ok', pr: 'ok', same: 'ok', 'up-to-date': 'ok', running: 'warn', starting: 'warn', waiting: 'warn',
  failed: 'bad', closed: 'bad', 'status-error': 'bad' };
/**
 * Draws the Fleet drawer from GET /api/fleet: the templates and wave head, the buttons, and one row per project that
 * the project picker holds. While the drawer is open, it draws again every 5 s with one timer (fleetTimer).
 */
async function renderFleet() {
  clearTimeout(fleetTimer); fleetTimer = null;
  if (!fleetShowing()) return;
  let f;
  try { f = await (await fetch('/api/fleet')).json(); } catch { f = null; }
  if (!fleetShowing()) return;
  clearTimeout(fleetTimer);
  fleetTimer = setTimeout(renderFleet, 5000);
  const body = byId('logbody');
  // an error answer (for example HTTP 500 with { error }) has no project list: the same message as no answer
  if (!f || !Array.isArray(f.projects)) { body.innerHTML = '<div class="setup">The dashboard did not answer. It tries again in 5 s.</div>'; return; }
  const w = f.wave;
  const btn = (action, label) => '<button class="hdbtn" data-fleet="' + escA(action) + '">' + esc(label) + '</button>';
  let h = '<div class="fl-head"><div>Templates <code>' + esc(f.templatesHash || '?') + '</code>' +
    (f.ready ? '' : ' · <span class="fl-bad">Templates: ' + esc(f.why) + '</span>') + '</div>';
  if (w) {
    h += '<div>Wave <code>' + esc(w.hash) + '</code> · ' + esc(w.stage) + (w.canary ? ' · canary <b>' + esc(w.canary) + '</b>' : '') + '</div>';
    if (w.why) h += '<div class="fl-bad">' + esc(w.why) + '</div>';
    if (w.collect && w.collect.output) h += '<div class="dim">Collector: ' + esc(w.collect.output) + '</div>';
  } else h += '<div class="dim">No wave yet. Baseline <code>' + esc(f.baseline || '?') + '</code>: a later template change starts one.</div>';
  if (f.paused) h += '<div class="fl-warn">Paused: no new start. Live runs go on.</div>';
  if (f.quota) h += '<div class="fl-warn">No new upgrade runs: ' + esc(f.quota) + '</div>';
  h += '<div class="fl-btns">' + btn(f.paused ? 'resume' : 'pause', f.paused ? 'Resume' : 'Pause');
  if (f.ready && (!w || w.hash !== f.templatesHash || w.stage === 'superseded')) h += btn('start', 'Start wave');
  const canary = w && w.canary ? w.members[w.canary] : null;
  if (w && w.stage === 'blocked' && canary && canary.state === 'failed') h += btn('retry', 'Retry canary');
  if (w && w.stage === 'blocked') h += btn('next', 'Next canary');
  h += '</div></div>';
  const rows = f.projects.filter((r) => scopeHas(ctx.projScope, r.name, ctx.state));
  h += '<table class="fl-table"><thead><tr><th>Project</th><th>Role</th><th>State</th><th>PR</th><th>Files</th><th>Fleet</th></tr></thead><tbody>';
  for (const r of rows) {
    const pr = r.pr && r.pr.url ? '<a href="' + escA(r.pr.url) + '" target="_blank" rel="noopener">#' + esc(String(r.pr.number)) + '</a>'
      : r.pr ? '#' + esc(String(r.pr.number)) : '';
    h += '<tr><td>' + esc(r.name) + '</td><td>' + esc(r.role || '') + '</td><td><span class="fl-state ' + (FLEET_TONE[r.state] || '') + '"' +
      (r.error ? ' title="' + escA(r.error) + '"' : '') + '>' + esc(r.state) + '</span>' +
      (r.excluded && r.state !== 'excluded' ? ' <span class="dim">excluded</span>' : '') +
      (r.error ? '<div class="dim fl-err">' + esc(r.error) + '</div>' : '') + '</td><td>' + pr + '</td><td>' +
      (r.differ != null ? esc(String(r.differ)) : '') + '</td><td>' +
      '<button class="hdbtn" data-fleet="' + (r.excluded ? 'include' : 'exclude') + '" data-project="' + escA(r.name) + '"' +
      ' title="' + (r.excluded ? 'Put this project back in the fleet waves' : 'No fleet upgrade runs for this project until you include it again') + '">' +
      (r.excluded ? 'Include' : 'Exclude') + '</button></td></tr>';
  }
  h += '</tbody></table>';
  const hidden = f.projects.length - rows.length;
  if (hidden) h += '<div class="dim">' + hidden + ' project' + (hidden === 1 ? '' : 's') + ' hidden by the picker</div>';
  body.innerHTML = h;
  body.querySelectorAll('[data-fleet]').forEach((el) => el.addEventListener('click', async () => {
    el.disabled = true;
    // a request that fails (the server restarts) still reloads the drawer, so the button does not stay off
    try { await post('/api/fleet', el.dataset.project ? { action: el.dataset.fleet, project: el.dataset.project } : { action: el.dataset.fleet }); }
    catch { alert('⚠️ The dashboard did not answer. Try again in a few seconds.'); }
    renderFleet();
  }));
}
