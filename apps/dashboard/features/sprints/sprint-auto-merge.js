// The merge setting of a sprint on its card: may the dashboard merge the ready PRs into sprint/<name>?
// Guide: docs/plans-dashboard.md, "The merge setting of a sprint".
/**
 * Gives the HTML of the merge setting row of the sprint `s` (an item of GET /api/ledger `sprints`): one checkbox per
 * project of the group (`projects`; one checkbox for the sprint with one project or none), and one line per PR that waits for the owner. A sprint on the base branch gets a text and no checkbox. A sprint with file errors gets
 * its checkbox only while the setting is on, so the owner can switch it off. A sprint that is not active or paused gives ''.
 * `ctx` gives `esc` and `escA`. It has no side effects.
 * Example: `autoMerge: { on: true, waiting: [{ pull: 'example/acme-api#13', url, reason: 'a check is red' }] }` gives the
 * ticked box and `#13 waits for you: a check is red`. An item with `done: true` (what the dashboard did) gives `#13: <reason>`.
 */
export function autoMergeHtml(s, ctx) {
  const m = s.autoMerge;
  if (!m || (s.status !== 'active' && s.status !== 'paused')) return '';
  const row = (h) => '<div class="ck-sp-am">' + h + '</div>';
  if (s.kind !== 'long') return row('<span class="dim">Automatic merge: not possible, this sprint works on the base branch</span>');
  const broken = (s.errors || []).length > 0;
  const into = 'Merge ready PRs into ' + ctx.esc('sprint/' + s.name), many = (m.projects || []).length > 1 ? m.projects : null;
  const one = (on, text, project) => (broken && !on ? '' : '<label class="ck-sp-am-l"><input type="checkbox" data-sprint-auto="' + ctx.escA(s.name) + '"' +
    (project ? ' data-project="' + ctx.escA(project) + '"' : '') + (on ? ' checked' : '') + '><span>' + text + '</span></label>');
  const box = broken && !m.on ? '' : !many ? one(m.on, into)
    : '<div class="ck-sp-am-p" role="group" aria-label="' + ctx.escA('Merge ready PRs into sprint/' + s.name) + '"><span>' + into + ':</span>' + many.map((p) => one(p.on, ctx.esc(p.name), p.name)).join('') + '</div>';
  return row(box +
    (broken ? '<div class="bad">Automatic merge: stopped, the sprint file has errors</div>' : '') +
    (m.error ? '<div class="bad">Automatic merge: ' + ctx.esc(m.error) + '</div>' : '') +
    (m.waiting || []).map((w) => '<div class="ck-sp-am-w"><a href="' + ctx.escA(w.url) + '" target="_blank" rel="noopener" title="' + ctx.escA(w.pull) + '">' +
      ctx.esc('#' + String(w.pull).split('#').pop()) + '</a>' + (w.done ? ': ' : ' waits for you: ') + ctx.esc(w.reason) + '</div>').join(''));
}
/**
 * Binds the merge setting checkboxes in `body`, a painted checklist of `group`. Switching on asks the owner first, and a
 * cancel puts the box back; switching off asks nothing. A change is saved at once (POST /api/sprint/auto-merge), then the
 * checklist is painted again and the box keeps the focus, unless another control has it. `ctx` gives `post` and `renderChecklist`.
 */
export function bindAutoMerge(body, group, ctx) {
  body.querySelectorAll('[data-sprint-auto]').forEach((box) => box.addEventListener('change', async () => {
    const name = box.dataset.sprintAuto, project = box.dataset.project, on = box.checked;
    if (on && !confirm('Let the dashboard merge the PRs of ' + (project ? project + ' in ' : '') + 'sprint ' + name + ' into sprint/' + name + '? It merges only with green checks, no conflict and no open question. The PR to the base branch stays with you.')) {
      box.checked = false;
      return;
    }
    box.disabled = true;
    try {
      const r = await ctx.post('/api/sprint/auto-merge', { group, name, on, ...(project ? { project } : {}) });
      if (!r || r.error) alert('⚠️ ' + ((r && r.error) || 'Cannot save the merge setting.'));
    } catch (e) { alert('⚠️ Cannot save the merge setting: ' + String((e && e.message) || e)); }
    body._ck = null;
    await ctx.renderChecklist(true);
    // the disabled box lost the focus: it goes to the new box of the same sprint, unless the owner moved on to another control
    if (document.activeElement && document.activeElement !== document.body) return;
    const again = [...body.querySelectorAll('[data-sprint-auto]')].find((b) => b.dataset.sprintAuto === name && b.dataset.project === project);
    if (again) again.focus({ preventScroll: true });
  }));
}
