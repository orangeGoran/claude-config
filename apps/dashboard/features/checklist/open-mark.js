// The mark of the open plan in the checklist: the row of the plan that the focused pane shows looks as the open row of the
// plan list (`.item.sel`), so the owner sees where the open plan is in "Needs you now".

/**
 * Marks the "Needs you now" rows of the plan `key` (`<project>/<slug>`, null: none) in the checklist place `body`, and
 * removes the mark of the other rows. The first time a painted `body` gets another key, it scrolls to the marked row when
 * that row is out of view; a repaint with the same key keeps the place the owner scrolled to.
 * Example: markOpenPlan(dock.body, 'acme-web/20261201-090000-invoice-filter').
 */
export function markOpenPlan(body, key) {
  if (!body) return;
  let first = null;
  for (const row of body.querySelectorAll('.ck-yrow')) {
    const link = row.querySelector('[data-sopen]');
    const on = !!key && !!link && link.dataset.sopen === key;
    row.classList.toggle('sel', on);
    if (on) { row.setAttribute('aria-current', 'true'); first ||= row; } else row.removeAttribute('aria-current');
  }
  if (!body._ck || body._openKey === key) return;   // not painted yet: the first paint scrolls
  body._openKey = key;
  if (!first) return;
  // only the card scrolls (scrollIntoView() can also move the page); in the dock, the card around `body` is the part that scrolls
  const box = body.closest('.dck') || body;
  const r = first.getBoundingClientRect(), b = box.getBoundingClientRect();
  if (r.top < b.top || r.bottom > b.bottom) box.scrollTop += r.top - b.top - (b.height - r.height) / 2;
}
