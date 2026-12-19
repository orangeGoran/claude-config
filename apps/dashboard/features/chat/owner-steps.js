// The [you] steps of an agent answer as checkboxes: the owner ticks a step, and the chat sends "N done" for it.
// stream.js draws the boxes, panel.js sends the message; the ticks stay in localStorage, so a repaint keeps them.

/**
 * Gives the numbers of the numbered `[you]` steps of a Markdown text, in their order.
 * Example: "1. [you] Merge #4\n2. [conductor] Run x\n3. [you] Paste the link" gives [1, 3].
 */
export function ownerStepNumbers(src) {
  const out = [];
  for (const line of String(src || '').split('\n')) {
    const m = line.match(/^\s*(\d+)[.)]\s+\[you\]\s/i);
    if (m) out.push(+m[1]);
  }
  return out;
}

/**
 * Puts a checkbox in front of each `[you]` step of the HTML that md() gave for `src`. The k-th `<li>[you] ` gets the
 * k-th number of ownerStepNumbers(src); a number in `done` is ticked; `off` disables the boxes (a read-only session).
 * Example: md("1. [you] Merge") with done [1] gives `<li class="ostep done"><input type="checkbox" class="ostepbox" data-ostep="1" checked aria-label="Step 1 done"> <span class="ostept">Merge</span></li>`.
 * Only the box ticks the step: the text is not in a label, so the owner can select and copy it.
 */
export function ownerStepsHtml(html, src, done, off) {
  const nums = ownerStepNumbers(src);
  if (!nums.length) return html;
  const ticked = new Set(done || []);
  let k = 0;
  return html.replace(/<li>\[you\] ([\s\S]*?)<\/li>/gi, (m, body) => {
    const n = nums[k++];
    if (n == null) return m;
    const on = ticked.has(n);
    return '<li class="ostep' + (on ? ' done' : '') + '"><input type="checkbox" class="ostepbox" data-ostep="' + n + '"' +
      (on ? ' checked' : '') + (off ? ' disabled' : '') + ' aria-label="Step ' + n + ' done"> <span class="ostept">' + body + '</span></li>';
  });
}

/** Gives the localStorage key of the ticks of one agent answer: the chat, its session and the answer's place in the log. */
export const ownerStepsKey = (chatKey, session, i) => 'ownerSteps:' + chatKey + ':' + (session || '') + ':' + i;

/** Gives the ticked step numbers saved under `key`, or [] when none are saved or storage is not there. */
export function loadOwnerSteps(key) {
  try { const v = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(v) ? v.filter(Number.isInteger) : []; } catch { return []; }
}

/** Saves step `n` under `key` as ticked (`on`) or not, and gives the message for the agent: "N done" or "N not done". */
export function saveOwnerStep(key, n, on) {
  const s = new Set(loadOwnerSteps(key));
  on ? s.add(n) : s.delete(n);
  try { localStorage.setItem(key, JSON.stringify([...s].sort((a, b) => a - b))); } catch { /* private mode: the tick stays until the next paint */ }
  return n + (on ? ' done' : ' not done');
}
