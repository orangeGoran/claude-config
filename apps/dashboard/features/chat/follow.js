// The chat log follows the newest text only while the owner wants it. A scroll up stops the follow at once, also a
// small one: the streamed answer paints many times a second, and a "near the end" check (80 px) pulled the owner back
// to the end before one wheel step could leave that zone. The follow starts again only when the owner scrolls down to the end.
// Only the owner stops the follow. WebKit (the Shipyard app) moves the log up by itself: the bounce at the end of a
// trackpad swipe and a running swipe put back an older place after a paint went to the end. Such a move up with no
// input of the owner keeps the follow and goes back to the end.

/** The distance to the end (px) at which a scroll down starts the follow again. */
const FOLLOW_AT_END = 24;
/** The time (ms) after an input of the owner in which a move up counts as the owner's scroll. */
const OWNER_MS = 1000;

/**
 * Gives the new follow state after a scroll of the log. `prev` and `now` are { top, height, view } (scrollTop,
 * scrollHeight, clientHeight). A move up with no shrink of the content stops the follow when `owner` is true (an input
 * of the owner came just before; a shorter content moves the top up by itself); a move down that ends near the end
 * starts it again; else the state stays.
 */
function followAfter(follow, prev, now, owner = true) {
  if (owner && now.top < prev.top - 1 && now.height >= prev.height) return false;
  if (now.top > prev.top && now.height - now.top - now.view < FOLLOW_AT_END) return true;
  return follow;
}

/**
 * Keeps `c.follow` of the chat `c` for its log `L`. A wheel or a key that moves up stops the follow before the scroll
 * event, so a paint between the input and the scroll cannot pull the log back to the end. A move up with no input of
 * the owner (a WebKit bounce, a box under the log that got smaller) keeps the follow and goes back to the end.
 */
function bindFollow(c, L) {
  c.follow = true;
  const read = () => ({ top: L.scrollTop, height: L.scrollHeight, view: L.clientHeight });
  // inputAt: the time of the last input of the owner that can move the log up (a wheel or key up, the end of a press).
  // A wheel down does not count: the bounce at the end of a swipe down comes right after it.
  let last = read(), inputAt = 0, held = false;
  const input = () => { inputAt = Date.now(); };
  const up = () => { input(); c.follow = false; };
  L.addEventListener('scroll', () => {
    const now = read();
    c.follow = followAfter(c.follow, last, now, held || Date.now() - inputAt < OWNER_MS);
    if (c.follow && now.height - now.top - now.view > 1 && !held && Date.now() - inputAt >= OWNER_MS) {
      L.scrollTop = L.scrollHeight;
      last = read();
    } else last = now;
  }, { passive: true });
  L.addEventListener('wheel', (e) => { if (e.deltaY < 0) up(); }, { passive: true });
  L.addEventListener('keydown', (e) => { if (['ArrowUp', 'PageUp', 'Home'].includes(e.key)) up(); });
  // a press in the chat (a text selection, the pinned message above the log, a drag of the scroll bar) is the owner's
  const area = L.parentElement || L;
  area.addEventListener('pointerdown', (e) => {
    held = true; input();
    // the press can end outside the chat (a selection dragged out of it), so the page hears its end
    const doc = L.ownerDocument || area;
    const free = () => { held = false; input(); doc.removeEventListener('pointerup', free); doc.removeEventListener('pointercancel', free); };
    doc.addEventListener('pointerup', free);
    doc.addEventListener('pointercancel', free);
    // a drag of the scroll bar: the scroll event decides, but a paint must not win the race first
    if (e.target === L && e.offsetX >= L.clientWidth) c.follow = false;
  });
  L.addEventListener('touchmove', up, { passive: true });
}

/** Scrolls the log `L` of the chat `c` to its end and follows the new text again (a sent message, a new question). */
function toEnd(c, L) {
  c.follow = true;
  L.scrollTop = L.scrollHeight;
}

/**
 * Keeps the place of the log `L` of the chat `c` (a step box ticked higher up sends a message). Away from the end the
 * follow stops, so the paints of the sent message and of the answer do not pull the owner to the end.
 */
function stayPut(c, L) {
  if (L.scrollHeight - L.scrollTop - L.clientHeight >= FOLLOW_AT_END) c.follow = false;
}

export { FOLLOW_AT_END, OWNER_MS, followAfter, bindFollow, toEnd, stayPut };
