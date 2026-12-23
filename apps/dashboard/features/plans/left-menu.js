import { esc } from '../../page/js/text.js';
import { icon } from '../../page/js/icons.js';
const escA = (x) => esc(x).replace(/"/g, '&quot;');
let ctx;
export function initLeftMenu(operations) {
  ctx = operations;
  initGroupDrag();
  ctx.byId('q').addEventListener('input', () => { ctx.renderList(); ctx.renderBoard(); });
  ctx.byId('doneOnly').addEventListener('click', () => { ctx.setDoneOnly(!ctx.doneOnly.on); ctx.renderList(); });
}

// collapsed project sections, remembered per browser
export let collapsedProjects;
try { collapsedProjects = new Set(JSON.parse(localStorage.getItem('dash-collapsed') || '[]')); }
catch { collapsedProjects = new Set(); }
export const saveCollapsed = () => {
  try { localStorage.setItem('dash-collapsed', JSON.stringify([...collapsedProjects])); } catch {}
};
// parent plans whose child plans are folded (open is the default), remembered per browser
export let foldedParents;
try { foldedParents = new Set(JSON.parse(localStorage.getItem('dash-folded-parents') || '[]')); }
catch { foldedParents = new Set(); }
export const saveFoldedParents = () => {
  try { localStorage.setItem('dash-folded-parents', JSON.stringify([...foldedParents])); } catch {}
};
// Make the row of a plan or worktree item show in the side list: open its project section (and
// the Worktrees fold of a worktree item), and clear a search that hides it. Call renderList after it.
export function revealInSide(key) {
  const p = ctx.find(key);
  // a project chat and a checklist tab have no sidebar row: they are in their tab and the 💬 list
  if (!p || p.kind === 'chat' || p.kind === 'ck') return;
  const folds = p.kind === 'wt' ? [p.project, 'wt:' + p.project] : [p.project];
  const g = (ctx.state.find((s) => s.name === p.project) || {}).group;
  if (g) folds.push('grp:' + g);   // a hidden group shows its projects again
  if (folds.some((f) => collapsedProjects.has(f))) { folds.forEach((f) => collapsedProjects.delete(f)); saveCollapsed(); }
  const q = ctx.byId('q').value.toLowerCase();
  // every project: the pick switches to the plan's project in renderDetail, so a match outside the pick keeps the search
  if (q && !(p.kind === 'wt' ? ctx.visibleWts(true).includes(p) : ctx.matchesQ(p, q))) ctx.byId('q').value = '';
}
// Scroll the side list so the open plan's row is on screen, below its project's sticky header
// (the header's height changes when its chips wrap, so it is measured each time).
export function scrollToSelected() {
  // a plan in the run strip (running, launched, stopped, waiting on you) shows there, above its project section
  const strip = ctx.byId('runstrip').querySelector('.rp.sel');
  if (strip) {
    const cap = strip.closest('.sgsec')?.querySelector('.cap');   // the row lands below its group's sticky caption
    strip.style.scrollMarginTop = (cap ? cap.offsetHeight + 8 : 8) + 'px';
    strip.scrollIntoView({ block: 'nearest' }); return;
  }
  const el = ctx.byId('side').querySelector('.item.sel');
  if (!el) return;
  const head = el.closest('.pgrp')?.querySelector('.phead');
  el.style.scrollMarginTop = (head ? head.offsetHeight + 8 : 8) + 'px';
  el.scrollIntoView({ block: 'nearest' });
}

/**
 * Gives the fold of group `g` whose projects are `names`, from the fold set `closed` (collapsedProjects):
 * 'hide' (only the group bar), 'min' (only the project headers) or 'open' (projects and plans).
 * A hidden group is the key 'grp:<g>' in the set; a project header alone is the project name in the set.
 */
export const groupFold = (g, names, closed) =>
  closed.has('grp:' + g) ? 'hide' : names.length && names.every((n) => closed.has(n)) ? 'min' : 'open';
/** Moves group `g` one fold on: open → min → hide → open. It changes `closed` and gives the new fold. */
export function groupFoldNext(g, names, closed) {
  const was = groupFold(g, names, closed);
  if (was === 'open') names.forEach((n) => closed.add(n));
  else if (was === 'min') closed.add('grp:' + g);
  else { closed.delete('grp:' + g); names.forEach((n) => closed.delete(n)); }
  return groupFold(g, names, closed);
}
/** Expands or shrinks group `g` (a click on its bar): open → hide, min or hide → open. It changes `closed` and gives the new fold. */
export function groupFoldToggle(g, names, closed) {
  if (groupFold(g, names, closed) === 'open') closed.add('grp:' + g);
  else { closed.delete('grp:' + g); names.forEach((n) => closed.delete(n)); }
  return groupFold(g, names, closed);
}
// one 16 × 16 drawing per fold, so each sits in the middle of its button (text arrows have other sizes and baselines)
const FOLD_SVG = (d) => '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="' + d +
  '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const GROUP_FOLD = {
  open: [FOLD_SVG('M3.5 6 8 10.5 12.5 6'), 'Projects and plans shown. Click to show only the projects'],
  min: [FOLD_SVG('M6 3.5 10.5 8 6 12.5'), 'Only the projects shown. Click to hide them'],
  hide: [FOLD_SVG('M3.5 3.5 8 8 3.5 12.5M8.5 3.5 13 8 8.5 12.5'), 'Projects hidden. Click to show the projects and their plans'],
};
/**
 * Gives the HTML of the group bar of `group` in the sidebar: the fold button (fold `fold`, `repos` projects) and the
 * button that opens the checklist, with the counts `info` (state groupInfo); `on` marks the group shown now.
 */
export function groupBarHtml(group, info, on, fold = 'open', repos = 0) {
  const n = (info && info.tickets) || 0, you = (info && info.needsYou) || 0;
  const [foldIco, tip] = GROUP_FOLD[fold] || GROUP_FOLD.open;
  return '<div class="grpbar' + (on ? ' on' : '') + '"><button class="grpfold" data-grpfold="' + escA(group) + '" data-fold="' + fold + '" title="' + tip +
    '" aria-label="' + escA(group) + ': ' + tip + '">' + foldIco + '</button>' +
    '<button class="grpopen" data-ckgroup="' + escA(group) + '" aria-pressed="' + !!on +
    '" title="Open the checklist of ' + escA(group) + ' and ' + (fold === 'open' ? 'hide' : 'show') + ' its projects">' +
    '<span class="grpname">' + icon('checklist') + esc(group) + '</span><span class="grpcnt">' + n + ' ticket' + (n === 1 ? '' : 's') +
    (fold === 'hide' ? ' · ' + repos + ' repo' + (repos === 1 ? '' : 's') + ' hidden' : '') + '</span>' +
    (you ? '<span class="grpyou">' + you + ' needs you</span>' : '') + '</button></div>';
}

/** The order of the sprint rows in a group box: as the sprint pills of the checklist tab. */
const SPRINT_ORDER = ['active', 'paused', 'merging', 'proposed'];
/**
 * Gives the HTML of the sprint rows of `group` in its sidebar box: one button per live sprint of `sprints` (the
 * `chatsInfo.sprints` of /api/state), active first, then paused, merging, then proposed. A row holds the state dot, the name, a
 * state chip when the sprint is not active, a small progress line and the done count. The row of `cur` (the sprint that
 * the open checklist tab shows; null: no checklist tab of the group is open) is marked; a `cur` that is no live sprint
 * marks the first row, as the checklist tab then shows the first sprint. A click (`data-grpspr`) opens that sprint in the checklist tab. Gives '' with no
 * live sprint. All text is escaped.
 * Example: grpSprintsHtml('shop', [{ name: 'tw', status: 'active', ticketsDone: 1, ticketsTotal: 4 }], 'tw') gives one
 * marked row "tw 1/4" with a green dot and a line at 25 %.
 */
export function grpSprintsHtml(group, sprints, cur) {
  const list = SPRINT_ORDER.flatMap((st) => (Array.isArray(sprints) ? sprints : []).filter((s) => s && s.status === st));
  if (!list.length) return '';
  const mark = cur == null ? null : list.some((s) => String(s.name || '') === cur) ? cur : String(list[0].name || '');
  return '<div class="grpspr" role="list" aria-label="' + escA('Sprints of ' + group) + '">' + list.map((s) => {
    const name = String(s.name || ''), done = +s.ticketsDone || 0, total = +s.ticketsTotal || 0;
    const pc = total ? ((done / total) * 100).toFixed(1) : '0';
    const on = name === mark;
    return '<button class="grpsrow' + (on ? ' on' : '') + '" role="listitem" data-grpspr="' + escA(name) + '" data-grpspr-of="' + escA(group) + '"' +
      (on ? ' aria-current="true"' : '') + ' title="' + escA('Open sprint ' + name + ': ' + done + ' of ' + total + ' tickets done') + '">' +
      '<i class="ck-sdot ' + (s.status === 'active' ? 'ok' : 'warn') + '" aria-hidden="true"></i><span class="grpsn">' + esc(name) + '</span>' +
      (s.status !== 'active' ? '<span class="chip warn">' + esc(s.status) + '</span>' : '') +
      '<span class="ck-bar ck-bar-mini" aria-hidden="true"><i class="ck-bar-done" style="width:' + pc + '%"></i></span>' +
      '<span class="grpscnt">' + done + '/' + total + '</span></button>';
  }).join('') + '</div>';
}
/** Tells if the sidebar offers "＋ Group these repos" for `client`: two or more of its projects in `projects` have no group. */
export const groupOffer = (client, projects) => projects.filter((s) => s.client === client && !s.group).length >= 2;
/**
 * Puts the registered projects `names` in group `group` ('' takes them out of their group) through POST /api/registry,
 * the save of ⚙ Settings, so the same name rules apply. Gives the answer: { ok, output, warnings } or { error }.
 */
export async function saveGroups(names, group) {
  const reg = await (await fetch('/api/registry')).json();
  for (const entry of reg) if (names.includes(entry.name)) entry.group = group;
  return ctx.answer(await fetch('/api/registry', { method: 'POST',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projects: reg }) }));
}
// drag a project header onto a group box to put the project in that group, or onto a client name to take it out
let dragProj = null;
/**
 * Gives the group that the project `proj` (a /api/state project) joins when it is dropped on `el`: the group of the
 * group box under it, or '' (no group) on a client name when the project has a group. Gives null when the drop changes nothing.
 */
function projDropGroup(el, proj) {
  if (!el || !el.closest || !proj) return null;
  const box = el.closest('[data-grp]');
  if (box) return box.dataset.grp === (proj.group || '') ? null : box.dataset.grp;
  return el.closest('.ghead[data-client]') && proj.group ? '' : null;
}
const dragClear = () => ctx.byId('side').querySelectorAll('.dropok').forEach((el) => el.classList.remove('dropok'));
function initGroupDrag() {
  ctx.byId('side').addEventListener('dragstart', (e) => {
    const h = e.target.closest && e.target.closest('[data-drag-proj]');
    dragProj = h ? ctx.state.find((s) => s.name === h.dataset.dragProj) || null : null;
    if (!dragProj) return;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', dragProj.name);
    document.body.classList.toggle('pdrag-out', !!dragProj.group);   // the client names say "drop here to take it out"
  });
  ctx.byId('side').addEventListener('dragover', (e) => {
    dragClear();
    if (projDropGroup(e.target, dragProj) === null) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    e.target.closest('[data-grp], .ghead[data-client]').classList.add('dropok');
  });
  ctx.byId('side').addEventListener('drop', async (e) => {
    const g = projDropGroup(e.target, dragProj), proj = dragProj;
    dragClear(); document.body.classList.remove('pdrag-out'); dragProj = null;
    if (g === null) return;
    e.preventDefault();
    try {
      const r = await saveGroups([proj.name], g);
      if (!r.ok) alert('⚠️ ' + (r.error || r.output || 'Cannot save the group.'));
      else if (r.warnings && r.warnings.length) alert('⚠️ ' + r.warnings.join('\n'));
    } catch (err) { alert('⚠️ Cannot save the group: ' + String((err && err.message) || err)); }
    ctx.refresh();
  });
  ctx.byId('side').addEventListener('dragend', () => { dragClear(); document.body.classList.remove('pdrag-out'); dragProj = null; });
}
