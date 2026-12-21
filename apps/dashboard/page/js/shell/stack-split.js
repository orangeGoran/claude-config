// stack-split.js — a card above a chat, with a horizontal bar between them that a drag moves: the plan view above its
// chat (a project chat in the middle, a narrow pane, a phone; the bar is the chat divider) and the "Needs you now" card
// above the conductor chat in the dock (features/checklist/dock.js, the bar is .dsep). The dock has one share for the
// page (on the body). Each split pane has its own plan share (on its .pane element), so a drag in one pane does not move
// the other pane; pane 0 keeps the old key, pane n saves as `<key>-<n>`. No saved share keeps the default layout of its CSS.

/** The kinds of stacks: the saved key, the CSS property on the body and the body class while a share is set. */
export const STACKS = {
  plan: { key: 'dash-stack-top', prop: '--stack-top', cls: 'stacktop' },
  dock: { key: 'dash-dock-top', prop: '--dock-top', cls: 'docktop' },
};
export const STACK_MIN = 10, STACK_MAX = 85;

/** Gives the share in percent of the top card for a pointer at `y` in a column that starts at `top` and is `h` px high:
 *  inside STACK_MIN … STACK_MAX, rounded to 0.1. */
export const stackShare = (y, top, h) =>
  Math.round(Math.min(STACK_MAX, Math.max(STACK_MIN, ((y - top) / Math.max(1, h)) * 100)) * 10) / 10;

/** Tells if the chat divider `bar` lies between a plan view and a chat one above the other. */
export const stacked = (bar) => !!bar?.parentElement && getComputedStyle(bar.parentElement).flexDirection === 'column';

/** Gives the saved key of the stack `kind` on the element `el`: a pane after the first adds its index (`data-pane`). */
const keyOf = (kind, el) => {
  const n = kind === 'plan' && el && el.dataset ? +el.dataset.pane || 0 : 0;
  return STACKS[kind].key + (n ? '-' + n : '');
};

/** Gives the element that holds the share of the stack `kind` for the bar `bar`: its pane for a plan stack, else the body. */
export const stackHost = (bar, kind = 'plan') => (kind === 'plan' && bar?.closest?.('.pane')) || document.body;

/** Sets the share `pct` of the top card of the stack `kind` on the element `el` (default the body; 0: the default
 *  layout), and saves it when `save` is true. */
export function setStackTop(pct, save, kind = 'plan', el = document.body) {
  const k = STACKS[kind];
  if (pct) { el.style.setProperty(k.prop, pct + '%'); el.classList.add(k.cls); }
  else { el.style.removeProperty(k.prop); el.classList.remove(k.cls); }
  if (save) try { const key = keyOf(kind, el); pct ? localStorage.setItem(key, String(pct)) : localStorage.removeItem(key); } catch {}
}

/** Puts the saved share of the stack `kind` back on the element `el` (default the body). */
export function loadStackTop(kind = 'plan', el = document.body) {
  let pct = 0;
  try { pct = +localStorage.getItem(keyOf(kind, el)) || 0; } catch {}
  setStackTop(pct ? Math.min(STACK_MAX, Math.max(STACK_MIN, pct)) : 0, false, kind, el);
}

/** Gives the share in percent of the card above the bar `bar`, with the bar `dy` px lower. */
function shareNow(bar, dy = 0) {
  const col = bar.parentElement.getBoundingClientRect(), top = bar.previousElementSibling?.getBoundingClientRect();
  return stackShare((top ? top.bottom : col.top) + dy, col.top, col.height);
}

/** Starts the drag of the bar `bar` of the stack `kind` at a pointerdown: each move sets the share, the release saves it. */
export function stackDrag(bar, kind = 'plan') {
  const col = bar.parentElement.getBoundingClientRect(), host = stackHost(bar, kind);
  let pct = shareNow(bar);
  const move = (ev) => { pct = stackShare(ev.clientY, col.top, col.height); setStackTop(pct, false, kind, host); };
  document.body.classList.add('dragging', 'dragrow'); bar.classList.add('on');
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', () => {
    document.removeEventListener('pointermove', move);
    document.body.classList.remove('dragging', 'dragrow'); bar.classList.remove('on');
    setStackTop(pct, true, kind, host);
  }, { once: true });
}

/** Moves the bar `bar` of the stack `kind` 40 px up or down for the key `key` (ArrowUp, ArrowDown); gives false for another key. */
export function stackKey(bar, key, kind = 'plan') {
  if (!/^Arrow(Up|Down)$/.test(key)) return false;
  setStackTop(shareNow(bar, key === 'ArrowUp' ? -40 : 40), true, kind, stackHost(bar, kind));
  return true;
}
