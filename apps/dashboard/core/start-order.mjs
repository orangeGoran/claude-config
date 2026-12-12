// The start order (docs/plans-dashboard.md, "Start order"): the order in which the owner wants the waiting plans to
// start, one list of `<project>/<slug>` keys for the whole computer. Pure functions; the server reads and writes the file.

// each part starts with no dot, so `..` is never a part
const KEY = /^[A-Za-z0-9_-][A-Za-z0-9._-]*\/[A-Za-z0-9_-][A-Za-z0-9._-]*$/;
/** The most keys the start order keeps. */
export const ORDER_MAX = 200;

/**
 * Gives the valid keys of `list` (`<project>/<slug>` strings), each one time, in their first place, at most ORDER_MAX.
 * Any other value gives an empty list.
 */
export function cleanOrder(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const k of list) if (typeof k === 'string' && KEY.test(k) && !out.includes(k) && out.length < ORDER_MAX) out.push(k);
  return out;
}

/** Gives the place (0 = first) of `key` in `order`, or Infinity when the order does not have it. */
export function rankOf(order, key) {
  const i = (order || []).indexOf(key);
  return i < 0 ? Infinity : i;
}

/**
 * Gives `list` sorted by the place of `keyOf(item)` in `order`: the items in the order first, then the others in their
 * input order. Returns a new array.
 */
export function byOrder(list, keyOf, order) {
  return (list || []).map((x, i) => ({ x, i, r: rankOf(order, keyOf(x)) }))
    .sort((a, b) => a.r - b.r || a.i - b.i).map((o) => o.x);
}

/**
 * Gives the first key of `order` that is in `ready` (a Set of the keys that can start now) and is before `key` in
 * `order`, or null. A key that is not in the order is after every key of the order.
 */
export function firstBlocker(order, ready, key) {
  const r = rankOf(order, key);
  for (let i = 0; i < Math.min(r, (order || []).length); i++) if (order[i] !== key && ready && ready.has(order[i])) return order[i];
  return null;
}

/** Gives the keys of `order` that are in `waiting` (a Set), in their order: the keys of plans that started or left go away. */
export function pruneOrder(order, waiting) {
  return (order || []).filter((k) => waiting.has(k));
}
