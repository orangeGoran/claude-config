// icons.js — the one line-icon set of the page: inline SVG on a 24 grid, no fill, a round stroke in the text color (the
// style of the icon bar). A leaf module with no DOM access, so the page modules, the feature modules and the server
// (routes/page.mjs fills the {{ico:<name>}} marks of page.html) all draw the same shapes.
//
// Use: icon('log') + 'Log' → a button label with the icon in front. The icon has its own gap after it, so do not put a
// space between the icon and the text. icon('x', 'solo') → an icon-only button (no gap; give the button an aria-label).
// icon('external', 'after') → an icon after the text (the gap is before it). A shape with class "f" is filled.
// setIconText(el, 'scout', 'scout') → the element shows the icon and the text, and its textContent stays the plain text.

import { esc } from './text.js';

/** The shapes of each icon (the SVG children), by name. */
export const ICONS = Object.freeze({
  // actions
  x: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  // two panes side by side (Split right, shell/panes.js)
  split: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M12 4.5v15"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z"/>',
  pause: '<path d="M9 5.5v13M15 5.5v13"/>',
  stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="1.5"/>',
  refresh: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4h-4"/>',
  undo: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 4.5v4h4"/>',
  back: '<path d="M9 5.5 4.5 10 9 14.5"/><path d="M4.5 10H14a5 5 0 0 1 5 5v3.5"/>',
  edit: '<path d="M15.5 4.5l4 4L9 19H5v-4z"/><path d="M13.5 6.5l4 4"/>',
  trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5"/>',
  clean: '<path d="M15 3.5 11 11"/><path d="M7.5 11.5h7.5l1.5 2-1 6.5h-8.5l-1-6.5z"/><path d="M10 16v4M13 16v4"/>',
  copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5V6A1.5 1.5 0 0 0 14 4.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/>',
  save: '<path d="M5 4.5h11l3 3v12H5z"/><path d="M8 4.5v4h7v-4M8 19.5v-5h8v5"/>',
  download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14"/>',
  upload: '<path d="M12 20V9M7.5 13.5 12 9l4.5 4.5M5 4.5h14"/>',
  clip: '<path d="M19 11.5l-7.3 7.3a4.5 4.5 0 0 1-6.4-6.4l7.7-7.7a3 3 0 0 1 4.2 4.2l-7.6 7.6a1.5 1.5 0 0 1-2.1-2.1l7-7"/>',
  swap: '<path d="M4.5 8.5h14M15 5l3.5 3.5L15 12M19.5 15.5h-14M9 12l-3.5 3.5L9 19"/>',
  external: '<path d="M10 5.5H5.5v13h13V14M13.5 4.5h6v6M19.5 4.5 11 13"/>',
  more: '<circle class="f" cx="6" cy="12" r="1.5"/><circle class="f" cx="12" cy="12" r="1.5"/><circle class="f" cx="18" cy="12" r="1.5"/>',
  chevRight: '<path d="M9.5 6l6 6-6 6"/>',
  chevDown: '<path d="M6 9.5l6 6 6-6"/>',
  arrowUp: '<path d="M12 19V5M6.5 10.5 12 5l5.5 5.5"/>',
  arrowDown: '<path d="M12 5v14M6.5 13.5 12 19l5.5-5.5"/>',
  updown: '<path d="M12 4v16M8 7.5 12 4l4 3.5M8 16.5 12 20l4-3.5"/>',
  flag: '<path d="M5.5 20.5V4.5M5.5 4.5h11l-2 4 2 4h-11"/>',
  bolt: '<path d="M13 3.5 5.5 13.5H12l-1 7 7.5-10H12z"/>',
  // states
  dot: '<circle class="f" cx="12" cy="12" r="4.5"/>',
  circle: '<circle cx="12" cy="12" r="6.5"/>',
  target: '<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="3"/>',
  wait: '<path d="M7.5 3.5h9M7.5 20.5h9M8.5 3.5V6a3.5 3.5 0 0 0 1.5 2.9L12 12l-2 3.1A3.5 3.5 0 0 0 8.5 18v2.5M15.5 3.5V6a3.5 3.5 0 0 1-1.5 2.9L12 12l2 3.1a3.5 3.5 0 0 1 1.5 2.9v2.5"/>',
  queue: '<rect x="8" y="3" width="8" height="18" rx="3"/><circle cx="12" cy="7.5" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="12" cy="16.5" r="1.3"/>',
  warn: '<path d="M12 4l9 15.5H3z"/><path d="M12 10v4M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  bellOff: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0M4 4l16 16"/>',
  moon: '<path d="M19.5 14.5A8 8 0 1 1 9.5 4.5a6.5 6.5 0 0 0 10 10z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>',
  // things
  board: '<rect x="4" y="4" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1"/>',
  scout: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5M10.5 7.5v6M7.5 10.5h6"/>',
  checklist: '<path d="M4.5 7l1.5 1.5L9 5.5M4.5 13.5l1.5 1.5L9 12M12 7h7.5M12 13.5h7.5M4.5 19h15"/>',
  fleet: '<path d="M3.5 15.5h17l-2.5 4h-12z"/><path d="M6 15.5v-5h12v5M9 10.5v-4h6v4M12 4v2.5"/>',
  test: '<path d="M9.5 3.5h5M10.5 3.5v6L5.5 18a2 2 0 0 0 1.7 3h9.6a2 2 0 0 0 1.7-3l-5-8.5v-6M7.5 14.5h9"/>',
  note: '<path d="M19.5 13v6.5h-15v-15H11"/><path d="M17 3.5l3.5 3.5-8 8H9v-3.5z"/>',
  settings: '<path d="M4.5 7.5h9M18 7.5h1.5M4.5 16.5h1.5M10.5 16.5h9"/><circle cx="15.75" cy="7.5" r="2.25"/><circle cx="8.25" cy="16.5" r="2.25"/>',
  branch: '<circle cx="7" cy="5.5" r="2"/><circle cx="7" cy="18.5" r="2"/><circle cx="17" cy="8" r="2"/><path d="M7 7.5v9M17 10c0 3.5-3 4.5-10 4.5"/>',
  report: '<rect x="5.5" y="5" width="13" height="15.5" rx="2"/><path d="M9.5 3.5h5v3h-5zM9 11h6M9 14.5h6M9 18h3"/>',
  log: '<path d="M6.5 3.5h7l4 4v13h-11z"/><path d="M13.5 3.5v4h4M9 12h6M9 15.5h6"/>',
  usage: '<path d="M4.5 19.5h15M7.5 16v-5M12 16V6.5M16.5 16v-7"/>',
  image: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.5"/><path d="M20.5 16l-5-5-9 8"/>',
  idea: '<path d="M9 17.5h6M10 20.5h4M12 3.5a6 6 0 0 0-3.5 10.9v3.1h7v-3.1A6 6 0 0 0 12 3.5z"/>',
  spark: '<path d="M12 4l1.8 4.7 4.7 1.8-4.7 1.8L12 17l-1.8-4.7-4.7-1.8 4.7-1.8z"/><path d="M18.5 16v4M16.5 18h4"/>',
  history: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9"/><path d="M4.5 4.5V9H9M12 8v4.5l3 2"/>',
  chat: '<path d="M4.5 5.5h15v10h-9l-4.5 3.5v-3.5h-1.5z"/>',
  lead: '<circle cx="12" cy="12" r="8"/><path d="M15.2 8.8l-1.9 4.5-4.5 1.9 1.9-4.5z"/>',
  archive: '<rect x="3.5" y="5" width="17" height="4" rx="1"/><path d="M5 9v10h14V9M10 12.5h4"/>',
  unarchive: '<rect x="3.5" y="5" width="17" height="4" rx="1"/><path d="M5 9v10h14V9M12 17.5v-5.5M9.5 14.5 12 12l2.5 2.5"/>',
  pin: '<path d="M9 3.5h6M10 3.5v6l-3 4h10l-3-4v-6M12 13.5v7"/>',
  unpin: '<path d="M9 3.5h6M10 3.5v6l-3 4h10l-3-4v-6M12 13.5v7M4 4l16 16"/>',
  markUnread: '<path d="M4.5 7.5h10M4.5 7.5v10h15v-5"/><path d="M4.5 8l7.5 5 3-2"/><circle cx="18.5" cy="6.5" r="2.2"/>',
});

/**
 * Gives the inline SVG HTML of the icon `name` (a key of ICONS), with the class "ico" and the extra classes `cls`
 * ('solo': no gap, for an icon-only control; 'after': the gap is before the icon). An unknown name gives ''.
 */
export function icon(name, cls = '') {
  const shapes = ICONS[name];
  if (!shapes) return '';
  return '<svg class="ico' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" aria-hidden="true">' + shapes + '</svg>';
}

/** Replaces each {{ico:<name>}} or {{ico:<name> <classes>}} mark of an HTML text with its icon. Used for page.html. */
export const fillIcons = (html) => html.replace(/\{\{ico:([A-Za-z]+)(?: ([a-z -]+))?\}\}/g, (_, name, cls) => icon(name, cls || ''));

/**
 * Sets the content of the element `el` to the icon `name` and the plain text `text` (escaped). The SVG has no text, so
 * `el.textContent` stays `text`: a check such as `logtitle.textContent === SCOUT_TITLE` keeps working.
 */
export function setIconText(el, name, text) {
  el.innerHTML = icon(name) + esc(String(text));
}
