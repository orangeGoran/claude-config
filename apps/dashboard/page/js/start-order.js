// The ↑ ↓ buttons of the Starting list (docs/plans-dashboard.md, "Start order"). Pure; app.js sends the result.

/**
 * Gives a copy of `keys` with `key` moved to just before `target` (`dir` 'up') or just after it (`dir` 'down').
 * `target` is the row next to it on the screen, so a row that the project picker hides keeps its place.
 * Gives `keys` unchanged (a copy) when `key` or `target` is not in it, or both are the same.
 */
export function moveNext(keys, key, target, dir) {
  const list = [...(keys || [])];
  if (key === target || !list.includes(key) || !list.includes(target)) return list;
  list.splice(list.indexOf(key), 1);
  const t = list.indexOf(target);
  list.splice(dir === 'up' ? t : t + 1, 0, key);
  return list;
}
