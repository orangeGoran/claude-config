// --- sticky note ---
// One sticky note over the whole page, the same on every tab. It is kept in this browser
// (localStorage dash-note): { text, color, x, y, w, h, open, min }. 📝 Note in the ⋯ menu shows or hides it;
// A line that starts with ☐ or ☑ is a checkbox (see noteEdit); the mirror under the textarea strikes ☑ lines through.
// × hides it and keeps the text; – minimizes it to a small yellow button at its top-left corner: drag the button to move it, click it to open the note again.
// Drag it by its top bar; drag the grip at its bottom-right corner to resize it (noteSize). A click on the page under the note moves the note off that part (noteDodge).
/** Keeps a note (or the merged card) of size w × h fully inside a vw × vh window. Returns the new top-left corner. */
function noteClamp(x, y, w, h, vw, vh) {
  return { x: Math.max(0, Math.min(x, vw - w)), y: Math.max(0, Math.min(y, vh - h)) };
}
/**
 * Applies one checkbox edit to the note text. key ' ': a "-" alone at the start of a line becomes "☐ ".
 * key 'Enter' on a checkbox line: a new line with "☐ ", or, on an empty checkbox line, the box goes away.
 * key 'click' on the box at the start of a line: ☐ becomes ☑ and back. Returns { text, pos } or null (no change).
 */
function noteEdit(text, pos, key) {
  const ls = text.lastIndexOf('\n', pos - 1) + 1, le = text.indexOf('\n', pos) < 0 ? text.length : text.indexOf('\n', pos);
  const line = text.slice(ls, le), box = /^[☐☑] /.test(line);
  if (key === ' ' && text.slice(ls, pos) === '-') return { text: text.slice(0, ls) + '☐ ' + text.slice(pos), pos: ls + 2 };
  if (key === 'Enter' && box) {
    if (line.length === 2) return { text: text.slice(0, ls) + text.slice(ls + 2), pos: ls };
    return { text: text.slice(0, pos) + '\n☐ ' + text.slice(pos), pos: pos + 3 };
  }
  if (key === 'click' && box && pos - ls <= 1) return { text: text.slice(0, ls) + (line[0] === '☐' ? '☑' : '☐') + text.slice(ls + 1), pos };
  return null;
}
/** Returns the HTML of the note mirror: the text, escaped, with each ☑ line struck through. */
function noteMirrorHtml(text) {
  const e = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return text.split('\n').map((l) => (/^☑ /.test(l) ? '<s>' + e(l) + '</s>' : e(l))).join('\n') + '\n';
}
/**
 * Finds a new place for a note of size w × h at (x, y) that does not cover the focus box f ({ l, t, r, b }) in a vw × vh window.
 * The places it tries: left, right, above and below f, then the four window corners, each gap px from the edge.
 * Returns null when the note does not cover f, or when no place covers less of f. Else returns the place that covers the least of f, the nearest one first.
 */
function noteDodge(x, y, w, h, f, vw, vh, gap) {
  const cover = (px, py) => Math.max(0, Math.min(px + w, f.r) - Math.max(px, f.l)) * Math.max(0, Math.min(py + h, f.b) - Math.max(py, f.t));
  const now = cover(x, y);
  if (!now) return null;
  const tries = [[f.l - gap - w, y], [f.r + gap, y], [x, f.t - gap - h], [x, f.b + gap],
    [gap, gap], [vw - w - gap, gap], [gap, vh - h - gap], [vw - w - gap, vh - h - gap]];
  let best = null, bc = now, bd = Infinity;
  for (const [px, py] of tries) {
    const p = noteClamp(px, py, w, h, vw, vh), c = cover(p.x, p.y), d = Math.hypot(p.x - x, p.y - y);
    if (c < bc || (c === bc && best && d < bd)) { best = p; bc = c; bd = d; }
  }
  return best;
}
/**
 * Moves a note of size w × h at (x, y) to another district (section) when you click the district it is in.
 * ds: the visible districts [{ id, l, t, r, b, at }], at = the time of the last click in it (0 = never). clicked: the id of the clicked district.
 * The note goes to the district you clicked longest ago (on a tie: the one farthest away), at the same relative place.
 * A note that is mostly in another district but hangs over the clicked one moves fully into its own district.
 * Returns null when the note does not touch the clicked district, or when there is no other district.
 */
function noteDistrict(x, y, w, h, ds, clicked) {
  const cx = x + w / 2, home = ds.find((d) => cx >= d.l && cx < d.r), c = ds.find((d) => d.id === clicked);
  if (!home || !c || x + w <= c.l || x >= c.r) return null;
  const mid = (d) => (d.l + d.r) / 2;
  const to = home.id !== clicked ? home
    : ds.filter((d) => d.id !== clicked).sort((a, b) => a.at - b.at || Math.abs(mid(b) - mid(c)) - Math.abs(mid(a) - mid(c)))[0];
  if (!to) return null;
  const rel = (v, lo, span) => (span > 0 ? Math.min(1, Math.max(0, (v - lo) / span)) : 0.5);
  const fx = rel(x, home.l, home.r - home.l - w), fy = rel(y, home.t, home.b - home.t - h);
  return { x: Math.round(to.l + fx * Math.max(0, to.r - to.l - w)), y: Math.round(to.t + fy * Math.max(0, to.b - to.t - h)) };
}
/** Returns the new size of a note at (x, y) after a resize to w × h: at least 160 × 110 px, and never past the right or bottom edge of a vw × vh window. */
function noteSize(w, h, x, y, vw, vh) {
  return { w: Math.round(Math.max(160, Math.min(w, vw - x))), h: Math.round(Math.max(110, Math.min(h, vh - y))) };
}
// --- end sticky note math ---
export function initStickyNote(byId) {
let note = { text: '', color: 'yellow', x: null, y: null, w: 240, h: 180, open: false, min: false, tilt: -1.5 };
/** Gives the note a new small random tilt (1.2° to 2.2°, left or right), like paper stuck on by hand. */
const noteRetilt = () => { note.tilt = Math.round((Math.random() < 0.5 ? -1 : 1) * (1.2 + Math.random()) * 10) / 10; };
try { note = { ...note, ...JSON.parse(localStorage.getItem('dash-note') || '{}') }; } catch {}
const saveNote = () => { try { localStorage.setItem('dash-note', JSON.stringify(note)); } catch {} };
function placeNote() {
  const el = byId('note');
  if (note.x == null) { note.x = window.innerWidth - note.w - 40; note.y = 90; }
  const p = noteClamp(note.x, note.y, el.offsetWidth || note.w, el.offsetHeight || note.h, window.innerWidth, window.innerHeight);
  note.x = p.x; note.y = p.y;
  el.style.left = p.x + 'px'; el.style.top = p.y + 'px';
  el.style.setProperty('--tilt', note.tilt + 'deg');
}
function paintNote() {
  const el = byId('note'), fab = byId('notefab');
  el.hidden = !note.open || note.min;
  fab.hidden = !note.open || !note.min;
  el.dataset.color = note.color;   // the round button stays yellow
  el.style.width = note.w + 'px'; el.style.height = note.h + 'px';
  if (byId('notetext').value !== note.text) byId('notetext').value = note.text;
  paintMirror();
  fab.title = (note.text.trim().split('\n')[0] || 'Open the sticky note').slice(0, 80);
  byId('noteBtn').setAttribute('aria-pressed', String(note.open));
  if (!el.hidden) placeNote();
  if (!fab.hidden) placeFab();
}
/** Puts the round button of a minimized note at the note's top-left corner, kept inside the window. */
function placeFab() {
  const fab = byId('notefab');
  if (note.x == null) { note.x = window.innerWidth - note.w - 40; note.y = 90; }
  const p = noteClamp(note.x, note.y, fab.offsetWidth || 40, fab.offsetHeight || 40, window.innerWidth, window.innerHeight);
  fab.style.left = p.x + 'px'; fab.style.top = p.y + 'px';
}
function paintMirror() {
  const m = byId('notemirror');
  m.innerHTML = noteMirrorHtml(byId('notetext').value);
  m.scrollTop = byId('notetext').scrollTop;
}
function showNote(open) {
  note.open = open; note.min = false; saveNote(); paintNote();
  if (open) byId('notetext').focus();
}
// the ⋯ menu button: a minimized note opens again, else it shows or hides the note
byId('noteBtn').addEventListener('click', () => showNote(note.min || !note.open));
byId('notex').addEventListener('click', () => showNote(false));
byId('notemin').addEventListener('click', () => { note.min = true; saveNote(); paintNote(); });
// the round button: drag it to move it (the note opens at that place), a click without a drag opens the note
let fabDragged = false;
byId('notefab').addEventListener('pointerdown', (e) => {
  const fab = byId('notefab'), sx = e.clientX, sy = e.clientY, dx = sx - fab.offsetLeft, dy = sy - fab.offsetTop;
  fabDragged = false;
  const move = (ev) => {
    if (!fabDragged && Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) < 5) return;
    if (!fabDragged) { fabDragged = true; document.body.classList.add('notedrag'); }
    note.x = ev.clientX - dx; note.y = ev.clientY - dy; placeFab();
  };
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', () => {
    document.removeEventListener('pointermove', move);
    document.body.classList.remove('notedrag');
    if (fabDragged) saveNote();
  }, { once: true });
});
byId('notefab').addEventListener('click', () => { if (fabDragged) { fabDragged = false; return; } showNote(true); });
byId('notetext').addEventListener('input', (e) => { note.text = e.target.value; saveNote(); paintMirror(); });
byId('notetext').addEventListener('scroll', () => { byId('notemirror').scrollTop = byId('notetext').scrollTop; });
// checkboxes: "-" and a space at the start of a line makes a box, Enter continues the list, a click on a box checks it
const noteApply = (e, key) => {
  const ta = byId('notetext');
  if (ta.selectionStart !== ta.selectionEnd) return;
  const r = noteEdit(ta.value, ta.selectionStart, key);
  if (!r) return;
  e.preventDefault();
  ta.value = r.text; ta.setSelectionRange(r.pos, r.pos);
  note.text = r.text; saveNote(); paintMirror();
};
byId('notetext').addEventListener('keydown', (e) => {
  if ((e.key === ' ' || e.key === 'Enter') && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey && !e.isComposing) noteApply(e, e.key);
});
byId('notetext').addEventListener('click', (e) => noteApply(e, 'click'));
byId('note').querySelectorAll('[data-color]').forEach((b) => b.addEventListener('click', () => {
  note.color = b.dataset.color; saveNote(); paintNote();
}));
byId('notebar').addEventListener('pointerdown', (e) => {
  if (e.target.closest('button')) return;
  e.preventDefault();
  const el = byId('note'), dx = e.clientX - el.offsetLeft, dy = e.clientY - el.offsetTop;
  const move = (ev) => { note.x = ev.clientX - dx; note.y = ev.clientY - dy; placeNote(); };
  document.body.classList.add('notedrag');
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', () => {
    document.removeEventListener('pointermove', move);
    document.body.classList.remove('notedrag');
    noteRetilt(); placeNote(); saveNote();
  }, { once: true });
});
// the resize grip at the bottom-right corner: drag it to change the size, the new size is kept
byId('notegrip').addEventListener('pointerdown', (e) => {
  e.preventDefault(); e.stopPropagation();
  const el = byId('note'), sx = e.clientX, sy = e.clientY, sw = el.offsetWidth, sh = el.offsetHeight;
  const move = (ev) => {
    const z = noteSize(sw + ev.clientX - sx, sh + ev.clientY - sy, note.x, note.y, window.innerWidth, window.innerHeight);
    note.w = z.w; note.h = z.h;
    el.style.width = z.w + 'px'; el.style.height = z.h + 'px';
  };
  document.body.classList.add('noteresize');
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', () => {
    document.removeEventListener('pointermove', move);
    document.body.classList.remove('noteresize');
    saveNote();
  }, { once: true });
});
window.addEventListener('resize', () => { if (note.open) paintNote(); });
// the note runs away from your focus: a click or a mouse-wheel scroll in the district the note is in (side pane, plan list, middle page, chat)
// sends the note (or its round button) to another district (noteDistrict). A click outside the districts (the header) moves it off
// the clicked part only (noteDodge); a scroll there does not move it. A click or a scroll on the note itself keeps it in place.
// The side pane (#logpane: logs, reports) opens left of the chat. It comes first and cuts the districts that start left of it at its left edge;
// the chat right of it stays a district.
// In the file view of a PR the file list ([data-v="ptree"]) is a district of its own: it cuts the middle page at its right edge
// (at its bottom edge when the list sits above the diff, 600 px or less).
const noteDistricts = [['pane', '#logpane'], ['list', 'aside'], ['tree', '[data-v="ptree"]'], ['main', '#detail'], ['main', '#board'], ['chat', '#chat']];
const noteClickAt = {};
/** Returns the visible districts of the page, with the time of the last click in each. An open side pane cuts the districts that start left of it at its left edge;
 * a district that starts at or right of its right edge (the chat) stays as it is.
 * The file list of the file view cuts the middle page at its right edge. */
function noteDistrictBoxes() {
  let boxes = noteDistricts.map(([id, sel]) => [id, document.querySelector(sel)])
    .filter(([, el]) => el && !el.hidden && el.offsetWidth)
    .map(([id, el]) => { const r = el.getBoundingClientRect(); return { id, l: r.left, t: r.top, r: r.right, b: r.bottom, at: noteClickAt[id] || 0 }; });
  const tree = boxes.find((d) => d.id === 'tree');
  // at 600 px or less the file list sits above the diff, as wide as the page: it cuts the middle page at its bottom edge.
  // It is checked first, with a small slack: the card border of .prfiles puts the list 1 px inside the middle page.
  const stacked = (d) => d.b > tree.b && Math.abs(d.l - tree.l) <= 12 && Math.abs(d.r - tree.r) <= 12;
  if (tree) boxes = boxes.map((d) => (d.id !== 'main' ? d : stacked(d) ? { ...d, t: Math.max(d.t, tree.b) }
    : d.l <= tree.l && d.r > tree.r ? { ...d, l: Math.max(d.l, tree.r) } : d));
  const pane = boxes.find((d) => d.id === 'pane');
  if (!pane) return boxes;
  return boxes.map((d) => (d === pane || d.l >= pane.r ? d : { ...d, r: Math.min(d.r, pane.l) })).filter((d) => d.r - d.l >= 40);
}
/** Returns the focus box of a click: the clicked block (at least 160 × 28 px), cut to 640 × 400 px around the click. */
function noteFocusBox(target, cx, cy) {
  let el = target instanceof Element ? target : target.parentElement;
  while (el && el.parentElement && el !== document.body) {
    const r = el.getBoundingClientRect();
    if (r.width >= 160 && r.height >= 28) break;
    el = el.parentElement;
  }
  const r = el.getBoundingClientRect();
  return { l: Math.max(r.left, cx - 320), t: Math.max(r.top, cy - 200), r: Math.min(r.right, cx + 320), b: Math.min(r.bottom, cy + 200) };
}
/** Moves the note away from the place of the click or the wheel scroll e (see above). scroll: true for a wheel event, which moves the note only inside a district. */
function noteRunAway(e, scroll) {
  if (!note.open || note.x == null || e.target.closest?.('#note, #notefab')) return;
  const el = byId(note.min ? 'notefab' : 'note');
  if (!el.offsetWidth) return;
  const hit = noteDistricts.find(([, sel]) => e.target.closest?.(sel));
  if (!hit && scroll) return;
  if (hit) noteClickAt[hit[0]] = Date.now();
  const p = hit ? noteDistrict(note.x, note.y, el.offsetWidth, el.offsetHeight, noteDistrictBoxes(), hit[0]) : noteDodge(note.x, note.y, el.offsetWidth, el.offsetHeight, noteFocusBox(e.target, e.clientX, e.clientY), window.innerWidth, window.innerHeight, 12);
  if (!p) return;
  el.classList.add('noteslide');
  note.x = p.x; note.y = p.y; noteRetilt();
  if (note.min) placeFab(); else placeNote();
  saveNote();
  setTimeout(() => el.classList.remove('noteslide'), 260);
}
document.addEventListener('pointerdown', (e) => noteRunAway(e, false), true);
document.addEventListener('wheel', (e) => noteRunAway(e, true), { capture: true, passive: true });
// another shipyard.test tab changed the note
window.addEventListener('storage', (e) => {
  if (e.key !== 'dash-note') return;
  try { note = { ...note, ...JSON.parse(e.newValue || '{}') }; } catch {}
  paintNote();
});
paintNote();
}
// --- end sticky note ---

export { noteClamp };
