// --- project scope ---
// The pick of the header picker: '' is all projects, '<project>' is one project, 'group:<group>' is one group of repos.
/** Gives true when the pick `scope` holds `project`. `projects` is the /api/state list ({ name, group, client, … }). */
export function scopeHas(scope, project, projects) {
  if (!scope || scope === project) return true;
  if (!scope.startsWith('group:')) return false;
  const e = projects.find((s) => s.name === project);
  return !!e && e.group === scope.slice(6);
}
/** Gives `scope` when it holds `project`, else `project` (the pick that shows the project). */
export function scopeFor(scope, project, projects) {
  return scopeHas(scope, project, projects) ? scope : project;
}
/**
 * Gives the list of recent picks `list` with the pick `v` first, without doubles, at most `max` long.
 * '' (all projects) is not a recent pick: it gives `list` unchanged.
 */
export function scopeRecentAdd(list, v, max = 4) {
  if (!v) return list;
  return [v, ...list.filter((x) => x !== v)].slice(0, max);
}
/**
 * Gives the recent picks of `list` that the header shows as one-click chips: picks that are still in `projects`,
 * not the current pick `cur`, at most `n`. The first one is the pick that Ctrl+` goes back to.
 */
export function scopeRecentShown(list, cur, projects, n = 2) {
  return list.filter((v) => v && v !== cur && scopeValid(v, projects) === v).slice(0, n);
}
/** Gives `scope` when its project or group is in `projects`, else '' (all projects). */
export function scopeValid(scope, projects) {
  if (!scope) return '';
  const g = scope.startsWith('group:') ? scope.slice(6) : null;
  return projects.some((s) => (g ? s.group === g : s.name === scope)) ? scope : '';
}
/**
 * Gives the rows of the picker in sidebar order: all projects, then per client its name, then its projects.
 * The first project of a group puts the group row at its place, followed by every project of that group in that client.
 */
export function scopeMenu(projects) {
  const rows = [{ kind: 'all', value: '' }];
  for (const c of [...new Set(projects.map((s) => s.client))]) {
    rows.push({ kind: 'client', label: c });
    const mine = projects.filter((s) => s.client === c), done = new Set();
    for (const s of mine) {
      if (!s.group) { rows.push({ kind: 'project', value: s.name, label: s.name, indent: false }); continue; }
      if (done.has(s.group)) continue;
      done.add(s.group);
      rows.push({ kind: 'group', value: 'group:' + s.group, label: s.group, repos: projects.filter((o) => o.group === s.group).length });
      for (const o of mine) if (o.group === s.group) rows.push({ kind: 'project', value: o.name, label: o.name, indent: true });
    }
  }
  return rows;
}
/**
 * Gives the pick from the `proj` URL value `param` (null when the URL has none): '*' gives '', another value stays.
 * With no value, it gives `stored` at page start (`atStart`), else '' (Back to an entry from before the picker).
 */
export function scopeFromUrl(param, stored, atStart) {
  if (param === '*') return '';
  if (param != null) return param;
  return atStart ? stored : '';
}
/** Gives the `proj` URL value of the pick: '*' for all projects, else the pick. */
export function scopeToUrl(scope) { return scope ? scope : '*'; }
/**
 * Gives the new pick when the open plan `key` of `project` is outside the pick `scope`, else null.
 * The same key as the last check (`lastKey`) gives null: a redraw of the same plan never changes the pick.
 */
export function scopeOpenSwitch(scope, lastKey, key, project, projects) {
  if (key === lastKey || scopeHas(scope, project, projects)) return null;
  return scopeFor(scope, project, projects);
}
/**
 * Gives the project names that the bell of the picker value `value` changes: '' (all projects) gives [],
 * 'group:<g>' gives every project of group g, a project name gives [value] when it is in `projects`, else [].
 */
export function muteNames(value, projects) {
  if (!value) return [];
  if (value.startsWith('group:')) { const g = value.slice(6); return projects.filter((s) => s.group === g).map((s) => s.name); }
  return projects.some((s) => s.name === value) ? [value] : [];
}
/** Gives true when muteNames(value, projects) is not empty and every one of those projects has `mute: true`. */
export function scopeMuted(value, projects) {
  const names = muteNames(value, projects);
  return names.length > 0 && names.every((n) => projects.some((s) => s.name === n && s.mute === true));
}
/**
 * Tells if the alert of the item `it` is muted (its project has `mute: true` in `projects`). An item that left the
 * lists (`it` is null) still has its project in its key `key` (`<project>/<slug>`).
 */
export function alertMuted(it, key, projects) {
  const k = String(key || ''), i = k.indexOf('/');
  return scopeMuted(it ? it.project : i > 0 ? k.slice(0, i) : k, projects);
}
/**
 * Puts the bell saves of the last 15 s (`local`: name → { on, at }) on the new /api/state list `projects`, so an
 * answer that started before a save does not bring back the old value. It removes from `local` each save that is
 * older than 15 s at `now`, whose project is gone, or that `projects` already shows.
 */
export function applyMuteLocal(projects, local, now) {
  for (const [name, m] of Object.entries(local)) {
    const e = projects.find((s) => s.name === name);
    if (now - m.at > 15000 || !e || !!e.mute === m.on) { delete local[name]; continue; }
    if (m.on) e.mute = true; else delete e.mute;
  }
}
// --- end project scope ---
