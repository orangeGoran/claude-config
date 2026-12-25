// A "Jump to bottom" or "Jump to top" button over the foot of a scrolling list, shown while the list is away from that end.
// It sits in a zero-height box right after the list, so a repaint of the list keeps it.
import { icon } from '../icons.js';
function jumpButton(L, title, label, away, target) {
  const wrap = document.createElement('div');
  wrap.className = 'jumpwrap';
  wrap.innerHTML = '<button class="jumpbtn" hidden title="' + title + '" aria-label="' + label.text + '">' + icon(label.icon) + label.text + '</button>';
  L.after(wrap);
  const b = wrap.firstChild;
  let queued = false;
  const update = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; b.hidden = !away(); });
  };
  b.addEventListener('click', () => L.scrollTo({ top: target(), behavior: 'smooth' }));
  L.addEventListener('scroll', update, { passive: true });
  new MutationObserver(update).observe(L, { childList: true, subtree: true, characterData: true });
  new ResizeObserver(update).observe(L);
  update();
}
/** Adds a "Jump to bottom" button to the list L, shown while the list is not at its end. */
function jumpToBottom(L) {
  jumpButton(L, 'Jump to the latest', { icon: 'arrowDown', text: 'Jump to bottom' },
    () => L.scrollHeight - L.scrollTop - L.clientHeight >= 80, () => L.scrollHeight);
}
/** Adds a "Jump to top" button to the list L, shown once the list is scrolled down by more than a few rows. */
function jumpToTop(L) {
  jumpButton(L, 'Jump to the top of the list', { icon: 'arrowUp', text: 'Jump to top' }, () => L.scrollTop >= 300, () => 0);
}
/** Gives the index of the message to pin: the last one whose bottom is above the top of the view (viewTop),
 *  or -1 when every message is still in or below the view. Each box is { top, bottom } in screen pixels, in page order. */
function pinnedAsk(boxes, viewTop) {
  let at = -1;
  boxes.forEach((b, n) => { if (b.bottom <= viewTop) at = n; });
  return at;
}
/** Gives the { text, title } of the pin for the message element `msg` (or null). A message that the dashboard sent shows
 *  its text without the "event" tag, and its title does not call it yours. */
function pinLabel(msg) {
  const event = !!msg && msg.classList.contains('event');
  const from = event ? msg.querySelector('.cytext') : msg;
  const text = (from ? from.textContent : '').replace(/\s+/g, ' ').trim();
  return event ? { text: text || 'Message from the dashboard', title: 'Sent by the dashboard: click to scroll to it' }
    : { text: text || 'Your message (image)', title: 'Your message: click to scroll to it' };
}
// Your last message, pinned over the top of the chat log once it has scrolled out of view: a long answer
// does not hide what you asked. A click on it scrolls back to the message. Built like jumpToBottom.
function pinLastAsk(L) {
  const wrap = document.createElement('div');
  wrap.className = 'pinwrap';
  wrap.innerHTML = '<button class="pinask" hidden title="Your message: click to scroll to it"><span></span></button>';
  L.before(wrap);
  const b = wrap.firstChild, label = b.firstChild;
  let queued = false, target = null;
  const update = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      const asks = [...L.querySelectorAll('.cyou')];
      // a message under the pin is hidden too: it counts as scrolled out, so the pin never covers a newer message
      const at = pinnedAsk(asks.map((el) => el.getBoundingClientRect()), L.getBoundingClientRect().top + (b.hidden ? 0 : b.offsetHeight) + 4);
      target = at < 0 ? null : asks[at];
      b.hidden = !target;
      if (!target) return;
      const pin = pinLabel(target.querySelector('.amsg.you'));
      label.textContent = pin.text;
      b.title = pin.title;
    });
  };
  b.addEventListener('click', () => { if (target) target.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
  L.addEventListener('scroll', update, { passive: true });
  new MutationObserver(update).observe(L, { childList: true, subtree: true, characterData: true });
  new ResizeObserver(update).observe(L);
  update();
}
/** Gives the index of the first item whose bottom is below the top of the view (viewTop), or -1 when none is.
 *  rect(item) gives the item's { top, bottom } in screen pixels; the items are in page order. */
function firstInView(items, viewTop, rect) {
  for (let n = 0; n < items.length; n++) if (rect(items[n]).bottom > viewTop) return n;
  return -1;
}
// A list keeps the line you read when its box changes size (a window or pane resize, a taller composer). The text
// wraps again and every line moves, so a kept scrollTop would show another part of the list. At the end, it stays at the end.
function keepReadingPlace(L) {
  let place = null;
  const rect = (el) => el.getBoundingClientRect();
  const remember = (force) => {
    if (!L.clientHeight) return;   // a hidden list keeps the last place
    // a scroll or repaint between the resize and its observer would record the place that already moved
    if (!force && place && (place.w !== L.clientWidth || place.h !== L.clientHeight)) return;
    const top = rect(L).top;
    let el = L;
    for (let depth = 0; depth < 8 && el.children.length; depth++) {   // down to the paragraph or table row at the top
      const kids = el.children, at = firstInView(kids, top, rect);
      if (at < 0) break;
      el = kids[at];
    }
    place = { end: L.scrollHeight - L.scrollTop - L.clientHeight < 80, el, off: rect(el).top - top, w: L.clientWidth, h: L.clientHeight };
  };
  let queued = false;
  const later = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; remember(); });
  };
  L.addEventListener('scroll', () => remember(), { passive: true });
  new MutationObserver(later).observe(L, { childList: true, subtree: true, characterData: true });
  new ResizeObserver(() => {
    if (!place || !L.clientHeight) return;
    if (place.end) L.scrollTop = L.scrollHeight;
    else if (place.el !== L && L.contains(place.el)) L.scrollTop += rect(place.el).top - rect(L).top - place.off;
    remember(true);
  }).observe(L);
  remember();
}

export { jumpToBottom, jumpToTop, pinnedAsk, pinLabel, pinLastAsk, firstInView, keepReadingPlace };
