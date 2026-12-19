// The chat log follows the newest text only while the owner wants it. A scroll up stops the follow at once, also a
// small one: the streamed answer paints many times a second, and a "near the end" check (80 px) pulled the owner back
// to the end before one wheel step could leave that zone. The follow starts again only when the owner scrolls down to the end.

/** The distance to the end (px) at which a scroll down starts the follow again. */
const FOLLOW_AT_END = 24;

/**
 * Gives the new follow state after a scroll of the log. `prev` and `now` are { top, height, view } (scrollTop,
 * scrollHeight, clientHeight). A move up with no shrink of the content stops the follow (a shorter content moves the
 * top up by itself); a move down that ends near the end starts it again; else the state stays.
 */
function followAfter(follow, prev, now) {
  if (now.top < prev.top - 1 && now.height >= prev.height) return false;
  if (now.top > prev.top && now.height - now.top - now.view < FOLLOW_AT_END) return true;
  return follow;
}

/**
 * Keeps `c.follow` of the chat `c` for its log `L`. A wheel or a key that moves up stops the follow before the scroll
 * event, so a paint between the input and the scroll cannot pull the log back to the end.
 */
function bindFollow(c, L) {
  c.follow = true;
  const read = () => ({ top: L.scrollTop, height: L.scrollHeight, view: L.clientHeight });
  let last = read();
  L.addEventListener('scroll', () => { const now = read(); c.follow = followAfter(c.follow, last, now); last = now; }, { passive: true });
  L.addEventListener('wheel', (e) => { if (e.deltaY < 0) c.follow = false; }, { passive: true });
  L.addEventListener('keydown', (e) => { if (['ArrowUp', 'PageUp', 'Home'].includes(e.key)) c.follow = false; });
  // a drag of the scroll bar or a swipe up: the scroll event decides, but a paint must not win the race first
  L.addEventListener('pointerdown', (e) => { if (e.target === L && e.offsetX >= L.clientWidth) c.follow = false; });
  L.addEventListener('touchmove', () => { c.follow = false; }, { passive: true });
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

export { FOLLOW_AT_END, followAfter, bindFollow, toEnd, stayPut };
