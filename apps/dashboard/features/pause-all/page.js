// ⏸ Pause all in the header: stops the pipeline runs of all projects and holds new ones, until ▶ Resume all.
// Guide: docs/plans-dashboard.md, "Pause all runs".
import { setIconText } from '../../page/js/icons.js';

const PAUSE_ASK = 'Pause all pipeline runs, of all projects?\n\nEach live run stops now; its worktree and report stay, and its current step runs again later. No new run starts by itself.'
  + '\n\nTo run only one plan, use Resume or Start now on it. Resume all starts the stopped runs again, one after another.';

/** Draws the button from the answer `s` of GET /api/pause-all. Example: `{ paused: true, runs: [a, b] }` → "Resume all (2)". */
export function paintPauseAll(btn, s) {
  const n = (s.runs || []).length;
  btn.hidden = false;
  btn.classList.toggle('warn', !!s.paused);
  setIconText(btn, s.paused ? 'play' : 'pause', s.paused ? 'Resume all' + (n ? ' (' + n + ')' : '') : 'Pause all');
  btn.title = s.paused
    ? 'All pipeline runs are paused' + (n ? ':\n' + s.runs.map((r) => r.project + '/' + r.slug).join('\n') : '') + '\nResume or Start now on one plan still works.'
    : 'Stop the pipeline runs of all projects and hold new ones' + (n ? '\n' + n + (n === 1 ? ' run waits' : ' runs wait') + ' to resume' : '');
}

/** Connects the header button. `operations`: `{ byId, post, afterLaunch }`. */
export function initPauseAll({ byId, post, afterLaunch }) {
  const btn = byId('pauseAllBtn');
  let state = null;
  const peek = async () => {
    if (btn.disabled) return;
    try {
      const r = await fetch('/api/pause-all');
      if (!r.ok) return;
      const s = await r.json();
      if (!btn.disabled) paintPauseAll(btn, state = s);
    } catch {}   // a failed request keeps the last state
  };
  btn.addEventListener('click', async () => {
    if (!state || (!state.paused && !confirm(PAUSE_ASK))) return;
    btn.disabled = true;
    try {
      const r = await post('/api/pause-all', { paused: !state.paused });
      if (r.failed?.length) alert('These runs did not stop:\n\n' + r.failed.join('\n'));
    } finally { btn.disabled = false; }
    afterLaunch();
    peek();
  });
  peek();
  setInterval(peek, 10000);
}
