import { icon } from '../../page/js/icons.js';
let ctx;
// the open plan keys of a sprint, in the row order: sprintPeekKeys() of the sprints feature, which main.js passes in ctx
const sprintPeekKeys = (s) => (ctx && ctx.sprintPeekKeys ? ctx.sprintPeekKeys(s) : []);

// the search text of the checklist (only in the open page): `q` as typed, `composing` while an input method builds a
// word, `box` the search box where that word started (a box that left the page ends the word), `timer` the redraw that
// waits for a pause in the typing, `group` the group the query belongs to (another pick clears it)
export const ckSearch = { q: '', composing: false, box: null, timer: 0, group: null };
// the open peek: the sprints of the newest checklist answer, the plan key and the sprint shown, the checklist body it
// came from, the function that opens the full page, `full` (closed by Open full page), `gen` (each paint and each close
// raises it, so an older read paints nothing), `texts` (the plan texts read since this peek opened), and the end of the
// last row blink: `blinkOff` (removes its outline) and `blinkTimer`
export const peekState = { sprints: [], key: '', sprint: '', body: null, openFull: null, full: false, gen: 0, texts: new Map(), blinkOff: null, blinkTimer: 0 };

/**
 * Gives the place of the plan `key` in the list `keys`: `{ i, n, prev, next }`. `i` is its index (-1 when it is not in
 * the list), `n` the length, `prev` and `next` the neighbour keys or null (both null when `i` is -1).
 * Example: (['a', 'b', 'c'], 'b') gives { i: 1, n: 3, prev: 'a', next: 'c' }.
 */
export function peekStep(keys, key) {
  const i = keys.indexOf(key);
  if (i < 0) return { i, n: keys.length, prev: null, next: null };
  return { i, n: keys.length, prev: i > 0 ? keys[i - 1] : null, next: i < keys.length - 1 ? keys[i + 1] : null };
}
/**
 * Gives the key of the plan before (`dir` 'prev') or after (`dir` 'next') the plan `key` in the sprint `sprint` of the
 * checklist answer `sprints`, or null (no neighbour, or `key` is not in the sprint now). It reads the list at the time
 * of the step, so a refresh that removed a plan is respected.
 * Example: a sprint with the open plans [p/a, p/c] (p/b is done now) and (key 'p/a', dir 'next') gives 'p/c'.
 */
export function peekNeighbor(sprints, sprint, key, dir) {
  const s = (sprints || []).find((x) => String(x.name || '') === sprint);
  const st = peekStep(sprintPeekKeys(s), key);
  return dir === 'prev' ? st.prev : st.next;
}
/** Gives true when a GET /api/plan answer with `status` and `text` holds a plan text (a 2xx status, not `(plan not found)`). */
export function peekTextOk(status, text) {
  return status >= 200 && status < 300 && text !== '(plan not found)';
}
/**
 * Gives the text of the plan `p` (GET /api/plan), or null when it cannot be read. A text read since this peek opened
 * comes from its own `Map`; a read that ends after a new peek opened writes only into the `Map` of the peek that started it.
 */
async function peekPlanText(p) {
  const texts = peekState.texts;
  const key = p.project + '/' + p.slug;
  if (texts.has(key)) return texts.get(key);
  try {
    const r = await fetch('/api/plan?project=' + encodeURIComponent(p.project) + '&slug=' + encodeURIComponent(p.slug));
    const text = await r.text();
    if (!peekTextOk(r.status, text)) return null;
    texts.set(key, text);
    return text;
  } catch { return null; }
}
/**
 * Paints the peek of the plan `peekState.key` of the sprint `peekState.sprint` in #peekdlg: the top row (✕, the place
 * "<sprint> · plan 6 of 8", ‹ ›, Open full page), the file name, the project, the title, the step chip, the PR link, the
 * 💡 summary and the plan text. It reads the newest checklist answer (`peekState.sprints`) and the plan list
 * (ctx.find()). A read that ends after a newer paint or a close paints nothing. All text is escaped.
 */
async function paintPeek() {
  const gen = ++peekState.gen;
  const D = ctx.byId('peekdlg');
  const key = peekState.key, name = peekState.sprint;
  const s = (peekState.sprints || []).find((x) => String(x.name || '') === name);
  const keys = sprintPeekKeys(s);
  const st = peekStep(keys, key);
  const p = ctx.find(key);
  const sp = ((s && s.tickets) || []).flatMap((t) => t.plans || []).find((x) => x.project + '/' + x.slug === key);
  const step = (sp && sp.step) || (p && p.status) || '';
  // the button holds the direction, not the key: a step reads the neighbour from the newest sprints (peekNeighbor())
  const btn = (k, dir, sym, title) => '<button class="mini" data-peek-step="' + dir + '" title="' + ctx.escA(title) + '" aria-label="' + ctx.escA(title) + '"' + (k ? '' : ' disabled') + '>' + sym + '</button>';
  let h = '<div class="pk-in"><div class="pk-top"><button class="mini" data-peek-close aria-label="Close">' + icon('x', 'solo') + '</button>' +
    '<span class="pk-pos" id="peekt">' + ctx.esc(name + ' · ' + (st.i >= 0 ? 'plan ' + (st.i + 1) + ' of ' + st.n : 'not in the sprint now')) + '</span>' +
    btn(st.prev, 'prev', '‹', 'Previous plan ([)') + btn(st.next, 'next', '›', 'Next plan (])') + '<span class="pk-sp"></span>' +
    '<button class="mini primary" data-peek-full' + (p ? '' : ' disabled') + '>Open full page</button></div>';
  if (!p) h += '<p class="dim">This plan is not in the plan list.</p>';
  else {
    const keep = ctx.mdState.issues; ctx.mdState.issues = ctx.planIssues(p.project, p.issuesUrl);
    try {
      h += '<div class="pk-file dim">' + ctx.esc(p.file || '') + '</div>' +
        '<h2 class="pk-title">' + ctx.projPill(p.project) + ctx.inline(p.title || p.slug) + '</h2>' +
        '<div class="pk-meta">' + (step ? '<span class="chip">' + ctx.esc(String(step).replace(/-/g, ' ')) + '</span>' : '') +
        (p.pr && p.pr.number ? ' <a href="' + ctx.escA(p.pr.url || '#') + '" target="_blank" rel="noopener">PR #' + ctx.esc(String(p.pr.number)) + icon('external', 'after') + '</a>' : '') + '</div>' +
        (p.summary ? '<div class="summary">' + icon('idea') + ctx.esc(p.summary) + '</div>' : '') +
        '<div class="mdc" id="peekmd">loading plan…</div>';
    } finally { ctx.mdState.issues = keep; }
  }
  D.innerHTML = h + '</div>';
  if (!p) return;
  const text = await peekPlanText(p);
  if (gen !== peekState.gen || !D.open) return;
  const el = ctx.byId('peekmd');
  if (!el) return;
  if (text == null) { el.textContent = 'Cannot read the plan.'; return; }
  const keep = ctx.mdState.issues; ctx.mdState.issues = ctx.planIssues(p.project, p.issuesUrl);
  try { el.innerHTML = ctx.md(text); } finally { ctx.mdState.issues = keep; }
}
/**
 * Sets the newest sprints of the checklist answer `sprints` for the peek. While the peek is open, it updates only its
 * place text and the enabled state of ‹ ›, so a plan that a refresh added or removed is a step away; the plan text stays
 * as it is (D5).
 */
export function peekSyncSteps(sprints) {
  peekState.sprints = sprints || [];
  const D = ctx && ctx.byId('peekdlg');
  if (!D || !D.open || !D.querySelector) return;
  const s = peekState.sprints.find((x) => String(x.name || '') === peekState.sprint);
  const st = peekStep(sprintPeekKeys(s), peekState.key);
  const pos = D.querySelector('#peekt');
  if (pos) pos.textContent = peekState.sprint + ' · ' + (st.i >= 0 ? 'plan ' + (st.i + 1) + ' of ' + st.n : 'not in the sprint now');
  for (const [dir, k] of [['prev', st.prev], ['next', st.next]]) {
    const b = D.querySelector('[data-peek-step="' + dir + '"]');
    if (b) b.disabled = !k;
  }
}
/**
 * Opens the peek of the plan `key` of the sprint `sprint`, from the checklist `body`. `openFull(key)` opens the full
 * plan page (Open full page). A peek that was closed reads the plan texts again.
 */
export function openPeek(body, key, sprint, openFull) {
  const D = ctx.byId('peekdlg');
  if (!D.open) peekState.texts = new Map();
  Object.assign(peekState, { body, key, sprint, openFull, full: false });
  paintPeek();
  if (!D.open) D.showModal();
}
/**
 * Makes the row of the plan shown last blink once in the checklist: the first plan link of that plan and sprint that is
 * on screen. A row within 60 px of the top or bottom edge of the window scrolls to the middle. Nothing happens when no
 * such row is on screen.
 */
function peekBlink() {
  const body = peekState.body;
  if (!body) return;
  const sel = '[data-sopen="' + CSS.escape(peekState.key) + '"][data-peek-sprint="' + CSS.escape(peekState.sprint) + '"]';
  const a = [...body.querySelectorAll(sel)].find((x) => x.offsetParent !== null);
  const tr = a && a.closest('tr');
  if (!tr) return;
  // a row near an edge goes to the middle: at the bottom edge the "Jump to bottom" button covers it
  const r = tr.getBoundingClientRect();
  if (r.top < 60 || r.bottom > window.innerHeight - 60) tr.scrollIntoView({ block: 'center' });
  // a second blink in a row ends the first one and stops its timer, so the first cannot cut the second short
  clearTimeout(peekState.blinkTimer);
  if (peekState.blinkOff) peekState.blinkOff();
  tr.classList.remove('ck-blink');
  void tr.offsetWidth;   // a second blink in a row starts the animation again
  tr.classList.add('ck-blink');
  const off = () => tr.classList.remove('ck-blink');
  tr.addEventListener('animationend', off, { once: true });
  peekState.blinkOff = off;
  peekState.blinkTimer = setTimeout(off, 1200);
}
/**
 * Binds the search box #ckq of the checklist `body`: typing redraws the checklist (`repaint`) 150 ms after the last
 * character, and at once when an input method ends a word; Esc clears a query, and leaves an empty box.
 */
export function bindCkSearch(body, repaint) {
  const box = body.querySelector('#ckq');
  if (!box) return;
  box.addEventListener('compositionstart', () => { ckSearch.composing = true; ckSearch.box = box; });
  box.addEventListener('compositionend', () => { ckSearch.composing = false; ckSearch.q = box.value; clearTimeout(ckSearch.timer); repaint(); });
  box.addEventListener('input', () => {
    ckSearch.q = box.value;
    if (ckSearch.composing) return;
    clearTimeout(ckSearch.timer);
    ckSearch.timer = setTimeout(repaint, 150);
  });
  box.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    // Esc while an input method builds a word only stops the word: it does not close the drawer behind the box
    if (e.isComposing) { e.stopPropagation(); return; }
    e.preventDefault(); e.stopPropagation();
    clearTimeout(ckSearch.timer);
    if (box.value) { box.value = ''; ckSearch.q = ''; repaint(); } else box.blur();
  });
}
/** Binds the peek dialog #peekdlg, the keys [ and ] of the peek and the key / of the checklist search. */
export function initChecklistPeek(operations) {
  ctx = operations;
  const D = ctx.byId('peekdlg');
  D.addEventListener('click', (e) => {
    const r = D.getBoundingClientRect();
    // only a click on the dark area closes it: the empty part and the scroll bar of the sheet are inside the box. A key
    // click (Enter, Space, the [ ] keys) has the place 0, 0 and its target is a button, so only the dialog's own target counts
    if (e.target === D && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) return D.close();
    const t = e.target.closest ? e.target : null;
    if (!t) return;
    if (t.closest('[data-peek-close]')) return D.close();
    const step = t.closest('[data-peek-step]');
    if (step && !step.disabled) {
      // D4: the neighbour comes from the newest checklist answer; a plan that left the sprint repaints as "not in the sprint now"
      const k = peekNeighbor(peekState.sprints, peekState.sprint, peekState.key, step.dataset.peekStep);
      if (k) peekState.key = k;
      paintPeek();
      return;
    }
    const full = t.closest('[data-peek-full]');
    if (full && !full.disabled) {
      peekState.full = true;
      D.close();
      peekState.openFull(peekState.key);
    }
  });
  D.addEventListener('close', () => {
    ++peekState.gen;   // a read on its way paints nothing
    if (!peekState.full) peekBlink();
  });
  document.addEventListener('keydown', (e) => {
    if (D.open && (e.key === '[' || e.key === ']') && !e.metaKey && !e.ctrlKey && !e.isComposing) {
      e.preventDefault();
      const b = D.querySelector('[data-peek-step][title^="' + (e.key === '[' ? 'Previous' : 'Next') + '"]');
      if (b && !b.disabled) b.click();
      return;
    }
    if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
    if (ctx.keysOwned() || ctx.paletteOpen() || document.querySelector('dialog[open]')) return;
    const t = e.target;
    if (t && ((t.closest && t.closest('input, textarea, select')) || t.isContentEditable)) return;
    const box = document.getElementById('ckq');
    if (!box || !box.offsetParent) return;
    e.preventDefault();
    box.focus();
    box.select();
  });
}
