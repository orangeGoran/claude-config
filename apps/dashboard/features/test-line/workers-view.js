// The test workers in the 🧪 Test line drawer and pill: pure helpers, no `document`. Data: GET /api/workers
// (`{ workers, jobs }`, feature test-workers), read beside GET /api/test-line. Guide: docs/plans-dashboard.md, "Test workers".
// No top-level name here is also a top-level name of drawer.js: the drawer test puts both texts into one function body.

/** Gives true when `w` is a GET /api/workers answer with a worker list. Any other answer counts as no answer. */
function workersAnswer(w) {
  return !!w && typeof w === 'object' && Array.isArray(w.workers);
}

/** Gives `n` with its noun. Example: 1, 'part', 'parts' → "1 part". */
function wvCount(n, one, many) {
  return n + ' ' + (n === 1 ? one : many);
}

/** Gives a time span in words. Example: 3000 → "3 s"; 72000 → "1 min 12 s". */
function seenText(ms) {
  const s = Math.round(Math.max(0, ms) / 1000);
  if (s < 60) return s + ' s';
  const m = Math.floor(s / 60);
  if (m < 60) return m + ' min ' + (s % 60) + ' s';
  return Math.floor(m / 60) + ' h ' + (m % 60) + ' min';
}

/**
 * Gives the text of the remote parts of a run. `remote` is `[{ worker, part, parts }]`.
 * Example: one part of 3 on `mini` → "1 of 3 parts on mini"; no remote part → ''.
 */
export function remoteText(remote) {
  if (!Array.isArray(remote) || !remote.length) return '';
  const total = Math.max(...remote.map((x) => Number(x.parts) || 0), remote.length);
  const names = [...new Set(remote.map((x) => x.worker))].join(', ');
  return remote.length + ' of ' + wvCount(total, 'part', 'parts') + ' on ' + names;
}

/**
 * Gives a new run list with the remote parts of `jobs` (the `jobs` of GET /api/workers). It changes no run of `runs`.
 * A job joins the run with its `pid` and its `project` (the project is compared only when both are not null): the run gets
 * `remote: [{ worker, part, parts, state }]`. The jobs of one pid with no run give one remote-only run
 * (`remoteOnly: true`, no place, no local part), placed after the line runs.
 * Example: the run of pid 4242 with 2 local parts and the job `4242-7-1` on `mini` → the run with `remote` of 1 part.
 */
export function withRemote(runs, jobs) {
  const list = (Array.isArray(runs) ? runs : []).map((r) => ({ ...r }));
  if (!Array.isArray(jobs)) return list;
  const extra = [];
  const sameProject = (a, b) => a == null || b == null || a === b;
  for (const j of [...jobs].sort((a, b) => (a.part || 0) - (b.part || 0))) {
    const part = { worker: j.worker, part: j.part, parts: j.parts, state: j.state };
    const run = list.find((r) => r.pid === j.pid && sameProject(r.project, j.project)) ||
      extra.find((r) => r.pid === j.pid && r.project === (j.project ?? null));
    if (run) { run.remote = [...(run.remote || []), part]; continue; }
    extra.push({ place: null, project: j.project ?? null, slug: null, folder: null, suite: j.suite, pid: j.pid, parts: j.parts,
      running: 0, waiting: 0, cores: 0, need: null, remote: [part], remoteOnly: true });
  }
  return [...list, ...extra];
}

/**
 * Gives the "Test workers" section of the drawer from the GET /api/workers answer `w`. `esc` escapes text, `now` is the
 * time in ms, `shown(project)` tells if the project picker holds the project. No answer → one line; an empty list → ''.
 * Else one row per worker: Worker · OS · Cores (`held/budget`) · Parts (the jobs of shown projects, `+<n> hidden` for the
 * others) · Last seen · State (`on`, `off`, or `not seen` for an on worker with no poll for over 60 s).
 */
export function workersHtml(w, esc, now, shown) {
  if (!workersAnswer(w)) return '<div class="tl-workers dim">Test workers: the dashboard did not answer.</div>';
  if (!w.workers.length) return '';
  const jobs = new Map((Array.isArray(w.jobs) ? w.jobs : []).map((j) => [j.id, j]));
  const t = (x) => esc(String(x));
  let h = '<div class="tl-workers"><div class="tl-suite-head"><b>Test workers</b></div>' +
    '<table class="tl-table"><thead><tr><th>Worker</th><th>OS</th><th>Cores</th><th>Parts</th><th>Last seen</th><th>State</th></tr></thead><tbody>';
  for (const x of w.workers) {
    const own = (Array.isArray(x.jobs) ? x.jobs : []).map((id) => jobs.get(id)).filter(Boolean);
    const vis = own.filter((j) => j.project == null || shown(j.project));
    const parts = vis.map((j) => (j.project ? j.project + ' ' : '') + j.suite + ' ' + j.part + '/' + j.parts);
    if (own.length > vis.length) parts.push('+' + (own.length - vis.length) + ' hidden');
    const cores = x.budget == null ? '–' : (x.held || 0) + '/' + x.budget;
    const seen = x.seenAt == null ? '–' : seenText(now - x.seenAt) + ' ago';
    const state = x.off ? 'off' : !x.polling && (x.seenAt == null || now - x.seenAt > 60000) ? 'not seen' : 'on';
    // short cells stay on one line (.tl-table td breaks anywhere); only the Parts cell wraps
    h += '<tr' + (x.off ? ' class="tl-off"' : '') + '><td>' + t(x.name) + '</td><td class="tl-nowrap">' + t(x.os || '–') + '</td><td class="tl-nowrap">' +
      t(cores) + '</td><td>' + t(parts.join(', ')) + '</td><td class="tl-nowrap">' + t(seen) + '</td><td class="tl-nowrap">' + t(state) + '</td></tr>';
  }
  return h + '</tbody></table></div>';
}

/**
 * Gives the worker part of the 🧪 pill from the GET /api/workers answer `w` at the time `now`, or null with no answer
 * or no live worker. A live worker is on and polled in the last 2 min, or holds a job. Gives `{ text, off, lines }`:
 * the text sums `held` and `budget` of the live workers, `off` counts the live workers that are off, and `lines` has one
 * title line per live worker. Example: `mini` holds 6 of 6 → `{ text: 'workers 6/6', off: 0, lines:
 * ['mini (darwin): 6/6 cores, 1 part, seen 3 s ago'] }`.
 */
export function workerPill(w, now) {
  if (!workersAnswer(w)) return null;
  const live = w.workers.filter((x) => (x.jobs?.length || 0) > 0 || (x.held || 0) > 0 ||
    (!x.off && x.seenAt != null && now - x.seenAt <= 120000));
  if (!live.length) return null;
  const held = live.reduce((n, x) => n + (x.held || 0), 0);
  const budget = live.reduce((n, x) => n + (x.budget || 0), 0);
  const lines = live.map((x) => x.name + ' (' + (x.os || '–') + '): ' + (x.held || 0) + '/' + (x.budget ?? '–') + ' cores, ' +
    wvCount(x.jobs?.length || 0, 'part', 'parts') + ', ' + (x.seenAt == null ? 'not seen yet' : 'seen ' + seenText(now - x.seenAt) + ' ago') +
    (x.off ? ', off' : ''));
  return { text: 'workers ' + held + '/' + budget, off: live.filter((x) => x.off).length, lines };
}
