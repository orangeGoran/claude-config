// The right-hand view of the open plan is drawn again only when its own data changed.
// The page reads /api/state every few seconds, and the state of all projects changes often (the token count
// and the session log of any working run). A new drawing of the open view on each such tick closed its folds,
// moved its scroll and lost a text selection, also when the change was in another plan.

/**
 * Gives the fingerprint of the open item: its key and its data as the page holds it.
 * Two equal fingerprints mean that the right-hand view would draw the same thing.
 * Example: detailSig('demo/a', { slug: 'a', run: { tokens: 5 } }) gives 'demo/a\n{"slug":"a","run":{"tokens":5}}'.
 * An item that is not found (null) gives the key and a dash, so its view is drawn once.
 */
export function detailSig(key, item) {
  return String(key || '') + '\n' + (item ? JSON.stringify(item) : '-');
}
