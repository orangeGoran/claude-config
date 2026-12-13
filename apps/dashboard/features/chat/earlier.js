import { icon } from '../../page/js/icons.js';
// The earlier sessions of a conductor chat. A conductor renews its session at its context limit, so the chat pane
// shows only the new session. The Previous session button shows an earlier session read-only in the same list:
// the server reads it with `/api/chat/history?view=<id>`, and the box to type in is hidden until Back to live.

/**
 * Gives the session to show after one step from the shown session `view` in the earlier sessions `list` (newest
 * first, `{ id, at }`): `dir` 'older' goes one session back (from the live session: the newest earlier one),
 * 'newer' one session forward (from the newest earlier one: null, the live session). Gives `view` when no step
 * is left, and null for the live session.
 */
export function earlierStep(list, view, dir) {
  const ids = (list || []).map((s) => s.id), at = view ? ids.indexOf(view) : -1;
  if (dir === 'older') return ids[at + 1] || (at >= 0 ? view : null);
  if (at < 0) return null;
  return at === 0 ? null : ids[at - 1];
}

/**
 * Gives the HTML of the bar over a read-only earlier session `view` of `list` (newest first): its short id, its
 * last write time (`time` formats it), and the Older, Newer and Back to live buttons. Gives '' for the live session.
 */
export function earlierBarHtml(list, view, time, esc) {
  const ids = (list || []).map((s) => s.id), at = view ? ids.indexOf(view) : -1;
  if (at < 0) return '';
  const s = list[at];
  return '<span class="cviewtx">' + icon('history') + esc('Earlier session ' + String(s.id).slice(0, 8) + ' · last message ' + time(s.at) +
      ' · ' + (at + 1) + ' of ' + ids.length + ' · read-only') + '</span><span style="flex:1"></span>' +
    '<button data-earlier="older"' + (at + 1 >= ids.length ? ' disabled' : '') + ' title="Show the session before this one">Older</button>' +
    '<button data-earlier="newer" title="Show the session after this one">Newer</button>' +
    '<button data-earlier="live" title="Show the live session again, with the box to type in">Back to live</button>';
}

/** Paints the Previous session button and the bar of the chat `c` from its state (`c.st.earlier`) and its shown session (`c.view`). */
export function paintEarlier(c, time, esc) {
  const b = c.$('cearlier'), bar = c.$('cview');
  if (!b || !bar) return;
  const list = c.st.earlier || [];
  // the shown session went out of the list (a renewal made it the live one's neighbour): back to live
  if (c.view && !list.some((s) => s.id === c.view)) c.view = null;
  b.hidden = !list.length || !!c.view;
  const html = earlierBarHtml(list, c.view, time, esc);
  if (bar.dataset.html !== html) { bar.innerHTML = html; bar.dataset.html = html; }
  bar.hidden = !html;
  c.root.classList.toggle('cviewing', !!c.view);
}

/** Binds the Previous session button and the bar of the chat `c`; `show()` paints and loads the list again after a step. */
export function bindEarlier(c, show) {
  const b = c.$('cearlier'), bar = c.$('cview');
  if (!b || !bar) return;
  const go = (view) => { if (view === c.view) return; c.view = view; show(); };
  b.addEventListener('click', () => go(earlierStep(c.st.earlier, null, 'older')));
  bar.addEventListener('click', (e) => {
    const t = e.target.closest && e.target.closest('[data-earlier]');
    if (!t || t.disabled) return;
    go(t.dataset.earlier === 'live' ? null : earlierStep(c.st.earlier, c.view, t.dataset.earlier));
  });
}
