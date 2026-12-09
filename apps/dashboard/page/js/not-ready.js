// A button that waits for a step next to it (a checkbox, an answer) is "not ready", not disabled.
// It stays clickable and in the tab order (aria-disabled, not the disabled attribute), it looks off,
// and a click says what to do first and points at the control to change.
// A disabled button does nothing on a click and gives no reason, so the owner does not see the step.

/** Marks the button as ready (why is '') or not ready (why is the text that says what to do first). */
export function setReady(btn, why) {
  if (why) { btn.setAttribute('aria-disabled', 'true'); btn.dataset.why = why; }
  else { btn.removeAttribute('aria-disabled'); delete btn.dataset.why; }
}

/** Gives true when the button is not ready. Then it writes the reason into the hint element,
 *  makes the target flash and moves the focus to the first control in the target.
 *  A click handler calls it first and stops when it gives true. */
export function stopIfNotReady(btn, hint, target) {
  if (btn.getAttribute('aria-disabled') !== 'true') return false;
  if (hint) { hint.textContent = btn.dataset.why || ''; hint.hidden = false; }
  if (target) {
    target.classList.remove('nudge');
    void target.offsetWidth;   // restarts the flash when the owner clicks again
    target.classList.add('nudge');
    const ctl = target.matches('input, select, textarea, button') ? target : target.querySelector('input, select, textarea, button');
    (ctl || target).focus({ preventScroll: true });
    target.scrollIntoView({ block: 'nearest' });
  }
  return true;
}

/** Hides the hint element when the button became ready. */
export function clearHint(btn, hint) {
  if (hint && btn.getAttribute('aria-disabled') !== 'true') { hint.hidden = true; hint.textContent = ''; }
}
