// The drag and the ↑ ↓ buttons of the Starting list (docs/plans-dashboard.md, "Start order"). Pure; main.js sends the result.

/**
 * Gives a copy of `keys` (the start order of all projects) after the owner moved `key` to just before `target`
 * (`dir` 'up') or just after it (`dir` 'down'). `shown` are the keys on the screen (a project pick or a search hides
 * the others; default: all of `keys`). Only the shown keys change places, among the places they had: a hidden key keeps
 * its place. Example: keys a b c d, shown b d, d moved before b: a d c b.
 * Gives `keys` unchanged (a copy) when `key` or `target` is not shown, or both are the same.
 */
export function moveNext(keys, key, target, dir, shown = keys) {
  const all = [...(keys || [])];
  const vis = (shown || []).filter((k) => all.includes(k));
  if (key === target || !vis.includes(key) || !vis.includes(target)) return all;
  vis.splice(vis.indexOf(key), 1);
  const t = vis.indexOf(target);
  vis.splice(dir === 'up' ? t : t + 1, 0, key);
  // the shown keys go back into the places that the shown keys had, in their new order
  const isShown = new Set(vis);
  let i = 0;
  return all.map((k) => (isShown.has(k) ? vis[i++] : k));
}
