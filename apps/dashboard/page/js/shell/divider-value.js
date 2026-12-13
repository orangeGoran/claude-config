// The position of each divider (role="separator") for screen readers: aria-valuenow is the
// share of the window width that the pane of the divider takes, in percent (0 to 100).
// The divider between the two sides of a table diff (.dsplit) gives the old side's share of the diff instead.
// This module does nothing when it loads, so feature modules that import it stay importable in Node tests.

/** Gives the share (0 to 1) as a whole percent, clamped to 0..100. A value that is not a finite number gives 0. */
export function dividerPercent(share) {
  if (!Number.isFinite(share)) return 0;
  return Math.min(100, Math.max(0, Math.round(share * 100)));
}

/** Gives the share of the window width that `px` takes. With no window width (Node tests), it gives 0. */
export function widthShare(px) {
  const w = globalThis.innerWidth;
  if (!Number.isFinite(w) || w <= 0) return 0;
  return px / w;
}

/** Gives the three ARIA value attributes of a divider as text for a template string (with a leading space). */
export function dividerAttrs(share) {
  return ' aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + dividerPercent(share) + '"';
}

/** Sets the three ARIA value attributes on the divider `bar`. Does nothing when `bar` is null. */
export function setDividerValue(bar, share) {
  if (!bar) return;
  bar.setAttribute('aria-valuemin', '0');
  bar.setAttribute('aria-valuemax', '100');
  bar.setAttribute('aria-valuenow', String(dividerPercent(share)));
}

/**
 * Keeps the value of the three page dividers (#asplit, #csplit, #lsplit) equal to the width of their pane:
 * once now, on each resize of a pane, and on each window resize. The window resize also sets the value of
 * the file list divider (.tsplit), because the file list has a fixed px width. A missing divider or pane is skipped.
 */
export function watchPageDividers(byId) {
  const pairs = [
    ['asplit', () => document.querySelector('aside')],
    ['csplit', () => byId('chat')],
    ['lsplit', () => byId('logpane')],
  ];
  const setAll = () => pairs.forEach(([id, pane]) => {
    const bar = byId(id), p = pane();
    if (bar && p) setDividerValue(bar, widthShare(p.offsetWidth));
  });
  setAll();
  const obs = new ResizeObserver(setAll);
  pairs.forEach(([, pane]) => { const p = pane(); if (p) obs.observe(p); });
  window.addEventListener('resize', () => {
    setAll();
    document.querySelectorAll('[data-v="ptree"]').forEach((tree) => {
      const bar = tree.parentElement && tree.parentElement.querySelector('.tsplit');
      if (bar) setDividerValue(bar, widthShare(tree.offsetWidth));
    });
  });
}
