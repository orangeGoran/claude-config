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

/**
 * Tells if the focused element is a field that holds the owner's unsaved input: a text input, a checkbox, a select or a text area.
 * A state tick does not draw the open view again while it is true, so a typed text or a ticked box stays.
 * A clicked radio keeps the focus, but the view's radios (the mode, the Lane switch) keep their pick outside the view,
 * so it gives false and the view follows the state. A checkbox stays true: the merge boxes (#mdel, #madmin) exist only in the view.
 * Example: detailTyping({ tagName: 'INPUT', type: 'radio' }) gives false; detailTyping({ tagName: 'TEXTAREA' }) gives true.
 */
export function detailTyping(el) {
  if (!el || !/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) return false;
  return !(el.tagName === 'INPUT' && /^radio$/i.test(el.type || ''));
}
