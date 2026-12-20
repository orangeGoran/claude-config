// stack-split.js — the plan view above its chat (a project chat in the middle, a narrow pane, a phone): the chat divider
// lies between them as a horizontal bar, and a drag gives the plan view its share of the height. One share for all
// panes, saved as dash-stack-top; no saved share keeps the default layout (features/chat/panel.css, shell/panes.css).

const KEY = 'dash-stack-top';
export const STACK_MIN = 10, STACK_MAX = 85;

/** Gives the share in percent of the plan view for a pointer at `y` in a row that starts at `top` and is `h` px high:
 *  inside STACK_MIN … STACK_MAX, rounded to 0.1. */
export const stackShare = (y, top, h) =>
  Math.round(Math.min(STACK_MAX, Math.max(STACK_MIN, ((y - top) / Math.max(1, h)) * 100)) * 10) / 10;

/** Tells if the chat divider `bar` lies between a plan view and a chat one above the other. */
export const stacked = (bar) => !!bar?.parentElement && getComputedStyle(bar.parentElement).flexDirection === 'column';

/** Sets the share `pct` of the plan view on the page (0: the default layout), and saves it when `save` is true. */
export function setStackTop(pct, save) {
  const b = document.body;
  if (pct) { b.style.setProperty('--stack-top', pct + '%'); b.classList.add('stacktop'); }
  else { b.style.removeProperty('--stack-top'); b.classList.remove('stacktop'); }
  if (save) try { pct ? localStorage.setItem(KEY, String(pct)) : localStorage.removeItem(KEY); } catch {}
}

/** Puts the saved share back (the start of the page). */
export function loadStackTop() {
  let pct = 0;
  try { pct = +localStorage.getItem(KEY) || 0; } catch {}
  setStackTop(pct ? Math.min(STACK_MAX, Math.max(STACK_MIN, pct)) : 0);
}
