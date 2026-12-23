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

/** Gives true when `s` is a speed score object (`{ ms, at, v }`) with a number `ms` and a number `at`. */
function hasSpeed(s) {
  return !!s && typeof s === 'object' && Number.isFinite(s.ms) && Number.isFinite(s.at);
}

/**
 * Gives the text and the title of a speed score `speed` (`{ ms, at, v }` or null) at the time `now`. `benchV` is the
 * workload version of the dashboard: a score of another version gets `(old)`; no number `benchV` adds nothing.
 * Example: `{ ms: 40000, at: now - 3 h, v: 1 }`, 1 → `{ text: '40 s', title: 'measured 3 h 0 min ago' }`; null → `–`.
 */
export function speedText(speed, benchV, now) {
  if (!hasSpeed(speed)) return { text: '–', title: 'not measured yet' };
  const old = typeof benchV === 'number' && speed.v !== benchV;
  return { text: seenText(speed.ms) + (old ? ' (old)' : ''), title: 'measured ' + seenText(now - speed.at) + ' ago' };
}

/**
 * Gives the "This Mac" line of the section head from `here` of GET /api/workers, or '' when `here` is not an object
 * (no worker port, or an older dashboard). Example: a score of 35 s from 2 h ago → "This Mac: 35 s, measured 2 h 0 min ago".
 */
function hereLine(here, benchV, now) {
  if (!here || typeof here !== 'object') return '';
  if (here.measuring) return 'This Mac: measuring…';
  if (!hasSpeed(here.speed)) return 'This Mac: not measured yet';
  const s = speedText(here.speed, benchV, now);
  return 'This Mac: ' + s.text + ', ' + s.title;
}

/**
 * Gives the "This Mac log" section from the GET /api/test-line/live answer `v`: the start and end lines of the shown
 * projects (a line with no project always shows), newest first; '' with no line or no answer.
 * Example: "14:50:12 acme-web full 1/1 done exit 0 in 48 s · tests 37 passed, 0 failed".
 */
export function liveLogHtml(v, esc, shown) {
  const lines = (Array.isArray(v?.log) ? v.log : []).filter((l) => !l.project || shown(l.project));
  if (!lines.length) return '';
  const two = (n) => String(n).padStart(2, '0');
  const time = (at) => { const d = new Date(at); return two(d.getHours()) + ':' + two(d.getMinutes()) + ':' + two(d.getSeconds()); };
  return '<div class="tl-suite"><div class="tl-suite-head"><b>This Mac log</b></div><pre class="tl-log">' +
    lines.map((l) => esc(time(l.at) + ' ' + l.text)).reverse().join('\n') + '</pre></div>';
}

/** Gives a time in ms as whole seconds. Example: 125400 → 125. */
function wvSecs(ms) {
  return Math.round(ms / 1000);
}

/**
 * Gives a memory size in KB as text: `310 MB` below 1 GB (whole MB), else `1.8 GB` (one decimal). A copy of bytesText()
 * of apps/test-worker/job-status.mjs: the page cannot import that module.
 */
function wvBytes(kb) {
  if (kb < 1024 * 1024) return Math.round(kb / 1024) + ' MB';
  return (kb / 1024 / 1024).toFixed(1) + ' GB';
}

/**
 * Gives the status line of a job of GET /api/workers, or null when the job has no status. The parts are those of the
 * worker's status line: `<project> <suite> <part>/<parts> · <phase> <s> s · cpu <n>% · mem <size> · <n> procs ·
 * tests <p> passed, <f> failed[, <s> skipped] · now <file>, <file> (+N) · last output <s> s ago`, or
 * `· WARNING: no output for <s> s` when `warn` is true. The two times add `ageMs` (the age of the status), so they go
 * up at each redraw. A null field draws as `-` (`cpu -`, `mem -`, `<phase> - s`, `last output -`) or leaves its part
 * out (procs, tests). Example: elapsedMs 125000, ageMs 5000 → `test 130 s`.
 */
export function statusLine(j) {
  const s = j && j.status;
  if (!s || typeof s !== 'object') return null;
  const n = (v) => typeof v === 'number' && Number.isFinite(v);
  const age = n(s.ageMs) ? s.ageMs : 0;
  const parts = [(j.project ? j.project + ' ' : '') + j.suite + ' ' + j.part + '/' + j.parts];
  parts.push(s.phase + ' ' + (n(s.elapsedMs) ? wvSecs(s.elapsedMs + age) : '-') + ' s');
  parts.push('cpu ' + (n(s.cpu) ? s.cpu + '%' : '-'));
  parts.push('mem ' + (n(s.rssKb) ? wvBytes(s.rssKb) : '-'));
  if (n(s.procs)) parts.push(s.procs + ' procs');
  if (n(s.pass)) {
    const skip = s.skip === null || s.skip === undefined ? ', - skipped' : n(s.skip) && s.skip > 0 ? ', ' + s.skip + ' skipped' : '';
    parts.push('tests ' + s.pass + ' passed, ' + (n(s.fail) ? s.fail : '-') + ' failed' + skip);
  }
  const files = Array.isArray(s.files) ? s.files : [];
  if (files.length) {
    const more = (n(s.fileCount) ? s.fileCount : files.length) - 2;
    parts.push('now ' + files.slice(0, 2).join(', ') + (more > 0 ? ' (+' + more + ')' : ''));
  }
  const silent = n(s.silentMs) ? wvSecs(s.silentMs + age) : null;
  if (s.warn === true) parts.push('WARNING: no output for ' + (silent === null ? '-' : silent) + ' s');
  else parts.push('last output ' + (silent === null ? '-' : silent + ' s ago'));
  return parts.join(' · ');
}

/**
 * Gives the "Test workers" section of the drawer from the GET /api/workers answer `w`. `esc` escapes text, `now` is the
 * time in ms, `shown(project)` tells if the project picker holds the project. No answer → one line. The head has the
 * This Mac line when `w.here` is an object. An empty list → the section with only that line while this Mac has a score
 * or measures, else ''. Else one row per worker: Worker · OS · Cores (`held/budget`) · Speed (with the age as its title)
 * · Parts (the jobs of shown projects, `+<n> hidden` for the others) · Last seen · State (`on`, `off`, or `not seen` for
 * an on worker with no poll for over 60 s). Under the row of a worker, its refusedLine() (in the warn colour), then each visible job with a status gets one line
 * (`tr.tl-wstatus`, with `tl-warn` when the status warns) that holds statusLine(); a job of a hidden project gets none.
 */
/** How long (ms) the last refusal of a worker shows in the drawer and on the 🧪 pill: 24 h. */
const REFUSED_SHOW_MS = 24 * 60 * 60 * 1000;

/**
 * Gives the refusal line of the worker `x` at the time `now`, or '' when it has no refusal of the last REFUSED_SHOW_MS.
 * Example: `{ reason: 'origin not allowed', project: 'acme-web', at: now - 180000 }` →
 * `last refusal 3 min 0 s ago: origin not allowed (acme-web); the part ran here`.
 */
export function refusedLine(x, now) {
  const r = x && x.refused;
  if (!r || typeof r.reason !== 'string' || typeof r.at !== 'number' || now - r.at > REFUSED_SHOW_MS) return '';
  return 'last refusal ' + seenText(Math.max(0, now - r.at)) + ' ago: ' + r.reason + (r.project ? ' (' + r.project + ')' : '') + '; the part ran here';
}

export function workersHtml(w, esc, now, shown) {
  if (!workersAnswer(w)) return '<div class="tl-workers dim">Test workers: the dashboard did not answer.</div>';
  const here = hereLine(w.here, w.benchV, now);
  // the box of the table scrolls sideways on a narrow screen, so it takes the focus (a keyboard can scroll it)
  const headOf = (table) => '<div class="tl-workers"' + (table ? ' tabindex="0" aria-label="Test workers"' : '') +
    '><div class="tl-suite-head"><b>Test workers</b>' + (here ? ' <span class="dim">' + esc(here) + '</span>' : '') + '</div>';
  if (!w.workers.length) return here && (hasSpeed(w.here.speed) || w.here.measuring) ? headOf(false) + '</div>' : '';
  const jobs = new Map((Array.isArray(w.jobs) ? w.jobs : []).map((j) => [j.id, j]));
  const t = (x) => esc(String(x));
  let h = headOf(true) +
    '<table class="tl-table"><thead><tr><th>Worker</th><th>OS</th><th>Cores</th><th>Speed</th><th>Parts</th><th>Last seen</th><th>State</th></tr></thead><tbody>';
  for (const x of w.workers) {
    const own = (Array.isArray(x.jobs) ? x.jobs : []).map((id) => jobs.get(id)).filter(Boolean);
    const vis = own.filter((j) => j.project == null || shown(j.project));
    const parts = vis.map((j) => (j.project ? j.project + ' ' : '') + j.suite + ' ' + j.part + '/' + j.parts);
    if (own.length > vis.length) parts.push('+' + (own.length - vis.length) + ' hidden');
    const cores = x.budget == null ? '–' : (x.held || 0) + '/' + x.budget;
    const seen = x.seenAt == null ? '–' : seenText(now - x.seenAt) + ' ago';
    const state = x.off ? 'off' : !x.polling && (x.seenAt == null || now - x.seenAt > 60000) ? 'not seen' : 'on';
    const speed = speedText(x.speed, w.benchV, now);
    // short cells stay on one line (.tl-table td breaks anywhere); only the Parts cell wraps
    h += '<tr' + (x.off ? ' class="tl-off"' : '') + '><td>' + t(x.name) + '</td><td class="tl-nowrap">' + t(x.os || '–') + '</td><td class="tl-nowrap">' +
      t(cores) + '</td><td class="tl-nowrap" title="' + t(speed.title) + '">' + t(speed.text) + '</td><td>' + t(parts.join(', ')) + '</td><td class="tl-nowrap">' + t(seen) + '</td><td class="tl-nowrap">' + t(state) + '</td></tr>';
    // the last refusal of the worker, in the warn colour: a refusal of its setup repeats for each run
    const refused = refusedLine(x, now);
    if (refused) h += '<tr class="tl-wstatus tl-warn"><td colspan="7">' + t(refused) + '</td></tr>';
    for (const j of vis) {
      const line = statusLine(j);
      if (line) h += '<tr class="tl-wstatus' + (j.status.warn === true ? ' tl-warn' : '') + '"><td colspan="7">' + t(line) + '</td></tr>';
    }
  }
  return h + '</tbody></table></div>';
}

/**
 * Gives the worker part of the 🧪 pill from the GET /api/workers answer `w` at the time `now`, or null with no answer
 * or no live worker. A live worker is on and polled in the last 2 min, or holds a job. Gives `{ text, off, refused, lines }`:
 * the text sums `held` and `budget` of the live workers, `off` counts the live workers that are off, `refused` the live
 * workers with a refusedLine(), and `lines` has one title line per live worker (with `, speed <s>` for a worker with a
 * speed score, and `, <refused line>` for a refusal). Example: `mini` holds 6 of 6 → `{ text: 'workers 6/6', off: 0, lines:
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
    (hasSpeed(x.speed) ? ', speed ' + speedText(x.speed, w.benchV, now).text : '') + (x.off ? ', off' : '') +
    (refusedLine(x, now) ? ', ' + refusedLine(x, now) : ''));
  return { text: 'workers ' + held + '/' + budget, off: live.filter((x) => x.off).length, refused: live.filter((x) => refusedLine(x, now)).length, lines };
}
