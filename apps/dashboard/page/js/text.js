// Text helpers of the page: `BT` (a backtick) and `esc()` (escapes `&`, `<`, `>` for HTML text).
// `page/js/main.js`, `page/js/markdown.js` and the tests import them.
/** A backtick, so a regex of the renderer can name it inside a string. */
export const BT = String.fromCharCode(96);
/** Gives the text `x` with `&`, `<` and `>` escaped for HTML text, or '' for no value. It keeps quotes: an attribute value uses escA(). */
export const esc = (x) => (x || '').replace(/[&<>]/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
