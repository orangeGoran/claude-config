import { moveNext } from './start-order.js';
import { scopeHas } from '../../page/js/shell/scope.js';
import { setIconText } from '../../page/js/icons.js';

let ctx, post, renderList, renderDetail, picked, find, byId, modeLabel, modeOf, refresh, setBack;
/** Connects the launch bar to the page state and binds its button. */
export function initLaunchBar(context) {
  ctx = context;
  ({ post, renderList, renderDetail, picked, find, byId, modeLabel, modeOf, refresh, setBack } = ctx);
  laneSaves = ctx.fastLaneSaves((u, b) => post(u, b, true));
  bindLaunch();
  bindStartDrag();
  return laneSaves;
}

export async function saveMetaFor(p, status, tags) {
  p.status = status; p.tags = [...new Set(tags)];
  await post('/api/meta', { project: p.project, slug: p.slug, status: p.status, tags: p.tags });
  renderList(); renderDetail(false);
}
/** Gives the queue count text: "3 queued", with "(2 in other projects)" for queued plans that the project picker hides (they still launch). */
export function queuedLabel() {
  const { projScope, state } = ctx;
  const hidden = [...picked].filter((k) => { const p = find(k); return p && !scopeHas(projScope, p.project, state); }).length;
  return picked.size + ' queued' + (hidden ? ' (' + hidden + ' in other projects)' : '');
}
export function renderBar() {
  const label = queuedLabel();
  byId('selcount').textContent = label;
  if (byId('bqcount')) { byId('bqcount').textContent = label; byId('bLaunch').disabled = !picked.size; }
  byId('selmodes').textContent = [...picked].map((k) => {
    const p = find(k);
    return (p ? p.slug.slice(0, 18) : k.slice(0, 18)) + '…(' + (p ? modeLabel(p) : '?') + ')';
  }).join('  ');
}
// the saves of the Lane switch: a launch waits until the plan's last pick is saved
export let laneSaves;
export const laneSaved = async (p) => (await laneSaves.ready(p.key)) || (alert('The lane pick of ' + p.slug + ' did not save. Check the Lane switch, then launch again.'), false);
function bindLaunch() {
byId('launchbtn').addEventListener('click', async () => {
  if (!picked.size) return alert('Tick at least one plan in the left list.');
  const byProj = {};
  for (const k of picked) { const p = find(k); if (p) (byProj[p.project] = byProj[p.project] || []).push(p); }
  const unsaved = new Set(); // plans whose lane pick did not save: not launched, they stay ticked
  for (const [proj, all] of Object.entries(byProj)) {
    if (all[0].hasPipeline) {
      const items = [];
      for (const p of all) if (await laneSaved(p)) items.push(p); else unsaved.add(p.key);
      if (items.length)
        await post('/api/launch', { project: proj,
          items: items.map((p) => ({ slug: p.slug, mode: modeOf(p) })) });
    } else
      for (const p of all) {
        if (!(p.launchers || []).length) { alert('No launcher configured for ' + proj + ' — set one up first.'); continue; }
        await post('/api/launch-generic', { project: proj, slug: p.slug, launcher: +modeOf(p) });
      }
  }
  for (const k of [...picked]) if (!unsaved.has(k)) picked.delete(k);
  renderBar();
  afterLaunch();
});
}
/**
 * Starts one pipeline plan now, past the launch gate (quota limit, run slots, the 30 s gap), after the owner confirms.
 * Example: the weekly quota is at 97 % and the plan waits in line → the owner confirms → the run starts at once.
 */
export async function startNow(p) {
  if (!p || !p.hasPipeline || p.hold) return;
  if (!confirm('Start ' + p.slug + ' now?\n\nIt skips the launch gate: the quota limit, the run slots and the 30 s gap.')) return;
  if (!(await laneSaved(p))) return;
  if (picked.delete(p.key)) renderBar();
  await post('/api/launch', { project: p.project, force: true, items: [{ slug: p.slug, mode: modeOf(p) }] });
  afterLaunch();
}
// show the launch at once, then check every second while anything is still starting
export let fastUntil = 0;
export function afterLaunch() { fastUntil = Date.now() + 15000; refresh(); }
// main.js reads the time through this function: a copy of `fastUntil` would keep its first value
export const fastUntilNow = () => fastUntil;
export function showLaunchError(p) {
  if (!p || !p.launch) return;
  ctx.logKey = null;
  setBack(null);
  setIconText(byId('logtitle'), 'warn', 'didn’t start — ' + p.slug);
  byId('logpane').classList.add('open');
  byId('logbody').textContent = p.launch.output +
    '\n\n(the launcher’s full output is in ' + p.project + '/.plans/auto-runs/_dashboard.log)';
}
export async function cleanupRun(p) {
  if (!confirm('Clean up "' + p.slug + '"?\n\nRemoves its worktree and auto/ branch.\n(Automatically refused if the worktree has uncommitted changes or the branch is unmerged — nothing can be lost.)')) return;
  const artifacts = confirm('Also delete its breadcrumbs — report, log and settings in auto-runs/?\n\nOK = delete too · Cancel = keep for history');
  await post('/api/cleanup', { project: p.project, slug: p.slug, artifacts }, true);
}
export async function clearRun(p) {
  if (!confirm('Clear the run record and log for "' + p.slug + '"?\n\nThe repo itself is untouched — this only deletes the dashboard\u2019s tracking of this run.')) return;
  await post('/api/clear-run', { project: p.project, slug: p.slug }, true);
}
export async function archive(p) {
  if (!confirm('Archive "' + p.slug + '" to done/ ?\n\nThe plan file moves out of the active list. You commit the move yourself if the folder is tracked.')) return;
  await post('/api/archive', { project: p.project, slug: p.slug }, true);
  if (ctx.selected === p.key) ctx.selected = null;
}


function bindStartDrag() {
// drag a waiting row of the Starting list onto another one to start it before (upper half) or after (lower half) it
const dropBelow = (el, e) => { const r = el.getBoundingClientRect(); return e.clientY > r.top + r.height / 2; };
const clearDropMarks = () => byId('runstrip').querySelectorAll('.dropt, .dropb').forEach((el) => el.classList.remove('dropt', 'dropb'));
byId('runstrip').addEventListener('dragstart', (e) => {
  const t = e.target.closest && e.target.closest('[data-drag-start]');
  if (!t) return;
  ctx.startDrag = t.dataset.dragStart;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', ctx.startDrag);
  t.classList.add('dragging');
});
byId('runstrip').addEventListener('dragover', (e) => {
  const t = ctx.startDrag && e.target.closest('[data-drag-start]');
  clearDropMarks();
  if (!t || t.dataset.dragStart === ctx.startDrag) return;
  e.preventDefault();
  t.classList.add(dropBelow(t, e) ? 'dropb' : 'dropt');
});
byId('runstrip').addEventListener('drop', async (e) => {
  const t = ctx.startDrag && e.target.closest('[data-drag-start]');
  if (!t) return;
  e.preventDefault();
  const key = ctx.startDrag, dir = dropBelow(t, e) ? 'down' : 'up';
  // the whole order of all projects: the rows that the picker or the search hides keep their places
  const r = await post('/api/start-order', { order: moveNext(ctx.startKeys(), key, t.dataset.dragStart, dir, ctx.shownStartKeys()) });
  if (r.ok) refresh(); else alert('⚠️ ' + (r.error || 'The start order was not saved.'));
});
byId('runstrip').addEventListener('dragend', () => {
  ctx.startDrag = null;
  byId('runstrip').querySelectorAll('.dragging').forEach((el) => el.classList.remove('dragging'));
  clearDropMarks();
  if (ctx.stripStale) { ctx.stripStale = false; renderList(); }
});
}
