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
 * Gives the "This Mac log" fold from the GET /api/test-line/live answer `v`: the start and end lines of the shown
 * projects (a line with no project always shows), newest first; '' with no line or no answer. `fold(key)` gives the
 * attributes of a fold that stays open over a redraw.
 * Example: "14:50:12 acme-web full 1/1 done exit 0 in 48 s · tests 37 passed, 0 failed".
 */
export function liveLogHtml(v, esc, shown, fold) {
  const lines = (Array.isArray(v?.log) ? v.log : []).filter((l) => !l.project || shown(l.project));
  if (!lines.length) return '';
  const two = (n) => String(n).padStart(2, '0');
  const time = (at) => { const d = new Date(at); return two(d.getHours()) + ':' + two(d.getMinutes()) + ':' + two(d.getSeconds()); };
  return '<div class="tl-sec"><details' + fold('log') + '><summary><b>This Mac log</b> <span class="dim">' + wvCount(lines.length, 'line', 'lines') +
    '</span></summary><pre class="tl-log">' + lines.map((l) => esc(time(l.at) + ' ' + l.text)).reverse().join('\n') + '</pre></details></div>';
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
 * Gives the short progress of the running parts `jobs` of one run (each with the `status` of statusLine()), or null when
 * no part has a status: `ms` is the time of the longest part, `pass` and `fail` are the sums (null with no count yet),
 * `phase` is the phase when no part tests yet, and `silentMs` is the longest silence of a part that warns, else null.
 * Example: two parts with 30 and 45 passed tests, 12 s and 14 s old → `{ ms: 14000, pass: 75, fail: 0, phase: null, silentMs: null }`.
 */
export function runProgress(jobs) {
  const list = jobs.map((j) => j.status).filter((s) => s && typeof s === 'object');
  if (!list.length) return null;
  const nums = (get) => list.map(get).filter((n) => typeof n === 'number' && Number.isFinite(n));
  const sum = (a) => (a.length ? a.reduce((x, y) => x + y, 0) : null);
  const max = (a) => (a.length ? Math.max(...a) : null);
  const age = (s, ms) => (typeof ms === 'number' ? ms + (s.ageMs || 0) : null);
  return { ms: max(nums((s) => age(s, s.elapsedMs))), pass: sum(nums((s) => s.pass)), fail: sum(nums((s) => s.fail)),
    phase: list.some((s) => s.phase === 'test') ? null : list[0].phase || null,
    silentMs: list.some((s) => s.warn === true) ? max(nums((s) => (s.warn === true ? age(s, s.silentMs) : null))) ?? 0 : null };
}

/**
 * Gives the estimate of the running parts `jobs` of one run, each with the `estimate` of the server (null with no earlier
 * run): `{ done, total, usualMs, leftMs }`. `done` and `total` are sums (null when a part has none), and the part with
 * the most time left gives the two times. Gives null when a part has no earlier run, and undefined when nothing can be
 * said: no part, a part that does not test yet, or an answer with no estimates.
 * Example: parts with 30 of 40 and 45 of 60 tests, 5 s and 20 s left → `{ done: 75, total: 100, usualMs, leftMs: 20000 }`.
 */
export function runEstimate(jobs) {
  if (!jobs.length || jobs.some((j) => j.status?.phase !== 'test' || j.estimate === undefined)) return undefined;
  if (jobs.some((j) => !j.estimate)) return null;
  const sum = (list) => (list.some((n) => typeof n !== 'number') ? null : list.reduce((a, b) => a + b, 0));
  const slow = jobs.map((j) => j.estimate).reduce((a, b) => (b.leftMs > a.leftMs ? b : a));
  return { done: sum(jobs.map((j) => (j.status.pass == null ? null : j.status.pass + (j.status.fail || 0) + (j.status.skip || 0)))),
    total: sum(jobs.map((j) => j.estimate.total)), usualMs: slow.usualMs, leftMs: slow.leftMs };
}

/**
 * Gives the time text of a runEstimate() `e`: `~3 min 30 s left`, `almost done` up to 10 % over the usual time, then
 * `2 min 0 s over the usual time`; null → `no estimate yet`; undefined → ''.
 */
export function leftText(e) {
  if (e === undefined) return '';
  if (e === null) return 'no estimate yet';
  if (e.leftMs > 0) return '~' + seenText(e.leftMs) + ' left';
  return -e.leftMs <= e.usualMs / 10 ? 'almost done' : seenText(-e.leftMs) + ' over the usual time';
}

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

/** What each refusal means and what to do, by its reason (REFUSED of apps/test-worker/worker.mjs). */
const REFUSED_HELP = {
  'origin not allowed': 'The worker started with --repo and this repo is not in that list. Add the repo to its command, or start it with no --repo.',
  'commit not on origin': 'No branch on origin has the commit. Push the branch, then run again.',
  'install failed': 'The install command of the project failed on the worker, or took more than 20 min.',
  'submodules failed': 'The worker could not update the submodules. Check that it can read each submodule repo.',
  'old wrapper': 'The commit has no .claude/scripts/check-slot-remote.mjs. Run /bootstrap-project --upgrade in the project.',
  'setup failed': 'Git could not get the commit on the worker (clone, fetch or checkout), or the worker had an error of its own, for example a full disk.',
  'options not allowed': 'The run used a test option that a worker does not accept.',
  'needs macos': 'The test needs macOS and this worker has another OS.',
  'patch failed': 'The uncommitted changes of the run could not be put on the commit.',
  'snapshot too big': 'A file of the run is over 128 MB.',
  'snapshot failed': 'The files of the run could not be sent to the worker or built there.',
  'snapshot changed': 'A file of the run changed while the files went to the worker, for example an edit or a build. The next run can work with no change.',
};

/**
 * Gives the HTML of the refusal of the worker `x` at the time `now`, or '' with no refusedLine(): one fold in the warn
 * colour whose summary is that line; inside are what the reason means, the job and the failed step, and the error text.
 * A refusal with no `detail` comes from a worker with older code: a line says how to update it.
 */
function refusedHtml(x, esc, now, fold) {
  const line = refusedLine(x, now);
  if (!line) return '';
  const r = x.refused, d = r.detail;
  const step = d && d.step && d.step !== 'wait' ? 'failed step: ' + d.step : '';
  const how = d && d.timedOut ? 'stopped: too slow' : d && d.code != null ? 'exit ' + d.code : '';
  const job = r.suite ? 'test run: ' + r.suite + (r.parts > 1 ? ' ' + r.part + '/' + r.parts : '') + (r.sha ? ' at ' + String(r.sha).slice(0, 7) : '') : '';
  const facts = [job, step, how].filter(Boolean).join(' · ');
  const rows = [REFUSED_HELP[r.reason] || '', facts, d ? '' : 'This worker sends no details: it runs older code. Update claude-config on that computer and start the worker again.'];
  return '<details' + fold('refused ' + x.name) + '><summary class="tl-warn">' + esc(x.name + ': ' + line) + '</summary><div class="tl-more">' +
    rows.filter(Boolean).map((t) => '<div>' + esc(t) + '</div>').join('') + (d && d.text ? '<pre class="tl-log">' + esc(d.text) + '</pre>' : '') + '</div></details>';
}

/** What stopped an update of a worker, by the failed step (UPDATE_STEPS of features/test-workers/worker-port.mjs). */
const UPDATE_HELP = {
  branch: 'its claude-config checkout is not on main',
  fetch: 'it could not read origin',
  merge: 'its claude-config checkout has local commits or changes',
  check: 'the new code does not start, so the old code runs on',
};

/**
 * Gives the update line of the worker `x`, or '' when its code is up to date: the text and an Update button. While it
 * updates it has no button. A worker whose code cannot update itself gets the text how to do it by hand.
 * Example: `mini runs old code (a1b2c3d, 2 changes behind)` and the button.
 */
function updateHtml(x, esc, now) {
  const line = (text, button) => '<div class="tl-update"><span class="tl-warn">' + esc(x.name + ' ' + text) + '</span>' + button + '</div>';
  if (workerState(x, now) === 'not seen' || x.seenAt == null) return '';
  if (x.updating) return line('updates' + (x.held ? ': it starts again after its running tests' : '…'), '');
  if (x.version === null) return line('runs code that cannot update itself. Once by hand on that computer: git pull in claude-config, then start the worker again.', '');
  if (!x.behind || !x.canUpdate) return '';
  const why = x.updateError ? '. The last update failed: ' + (UPDATE_HELP[x.updateError] || x.updateError) : '';
  return line('runs old code (' + x.version.slice(0, 7) + ', ' + wvCount(x.behind, 'change', 'changes') + ' behind)' + why,
    '<button type="button" class="tl-doupdate" data-tlupdate="' + esc(x.name).replaceAll('"', '&quot;') + '" title="Finish the running tests, pull main and start again">Update</button>');
}

/** Gives the state of the worker `x`: `on`, `off`, `updating`, or `not seen` for an on worker with no poll for over 60 s. */
function workerState(x, now) {
  // a worker that updates sends no poll while its last tests run; 3 min with no poll and no test is a lost one
  if (x.updating && !x.off && ((x.held || 0) > 0 || now - x.seenAt < 180000)) return 'updating';
  return x.off ? 'off' : !x.polling && (x.seenAt == null || now - x.seenAt > 60000) ? 'not seen' : 'on';
}

/** The filter value of the This Mac pill. A worker name is never empty, so it cannot be the same. */
export const HERE_PICK = '';

/**
 * Gives one pill of the drawer: a button that filters the drawer by the computer `key`, pressed while `pick` is that key.
 * `cls` is its state class, `use` the text after the name, `title` its tooltip. Example: "mini 6/8".
 */
export function pillHtml(key, pick, cls, name, use, esc, title) {
  const attrText = (s) => esc(String(s)).replaceAll('"', '&quot;');
  return '<button type="button" class="chip' + cls + '" data-tlpill="' + attrText(key) + '" aria-pressed="' + (pick === key) + '"' +
    (title ? ' title="' + attrText(title) + '"' : '') + '>' + esc(String(name)) + ' <b>' + esc(use) + '</b></button>';
}

/**
 * Gives the worker pills at the top of the drawer (after the This Mac pill) from the GET /api/workers answer `w`: one pill per worker with its name
 * and its cores in use of its budget, for example "mini 6/8"; an `off` or `not seen` worker shows that state in place of
 * the cores, unless it still holds cores. `pick` is the key of the pressed pill (pillHtml). No answer or no worker → ''.
 */
export function workerPills(w, esc, now, pick) {
  if (!workersAnswer(w) || !w.workers.length) return '';
  return w.workers.map((x) => {
    const state = workerState(x, now), held = x.held || 0;
    const use = [held || state === 'on' ? held + '/' + (x.budget ?? '–') : '', state === 'on' ? '' : state].filter(Boolean).join(' · ');
    const cls = state === 'not seen' ? ' tl-warn' : held ? ' tl-busy' : '';
    return pillHtml(x.name, pick, cls, x.name, use, esc);
  }).join('');
}

/**
 * Gives the "Test workers" section of the drawer from the GET /api/workers answer `w`. `esc` escapes text, `now` is the
 * time in ms, `fold(key)` gives the attributes of a fold that stays open over a redraw. No answer → one line. The section
 * is one fold: its summary counts the workers per state and the cores of the workers that are on, for example
 * "2 on · 10/16 cores"; inside is one row per worker: Worker · OS · Cores (`held/budget`) · Speed (with the age as its
 * title) · Last seen · State · Version (the commit of its code), and the This Mac speed line when `w.here` is an object. The parts of a worker are not here:
 * the run list names them. A refusedHtml() fold and an updateHtml() line stand before it, in the warn colour, so a closed fold hides no problem.
 * An empty list → only the This Mac line while this Mac has a score or measures, else ''.
 */
export function workersHtml(w, esc, now, fold) {
  if (!workersAnswer(w)) return '<div class="tl-sec dim">Test workers: the dashboard did not answer.</div>';
  const here = hereLine(w.here, w.benchV, now);
  const t = (x) => esc(String(x));
  if (!w.workers.length) {
    return here && (hasSpeed(w.here.speed) || w.here.measuring) ? '<div class="tl-sec"><b>Test workers</b> <span class="dim">' + t(here) + '</span></div>' : '';
  }
  const by = (state) => w.workers.filter((x) => workerState(x, now) === state);
  const on = by('on'), lost = by('not seen').length, off = by('off').length, updating = by('updating').length;
  const sum = (key) => on.reduce((n, x) => n + (x[key] || 0), 0);
  let h = '<div class="tl-sec">';
  for (const x of w.workers) h += refusedHtml(x, esc, now, fold) + updateHtml(x, esc, now);
  h += '<details' + fold('workers') + '><summary><b>Test workers</b> <span class="dim">' + on.length + ' on' +
    (on.length ? ' · ' + sum('held') + '/' + sum('budget') + ' cores' : '') + (off ? ' · ' + off + ' off' : '') + (updating ? ' · ' + updating + ' updating' : '') + '</span>' +
    (lost ? '<span class="tl-warn"> · ' + lost + ' not seen</span>' : '') + '</summary>' +
    // the box of the table scrolls sideways on a narrow screen, so it takes the focus (a keyboard can scroll it)
    '<div class="tl-scroll" tabindex="0" role="region" aria-label="Test workers"><table class="tl-table"><thead><tr><th>Worker</th><th>OS</th><th>Cores</th><th>Speed</th><th>Last seen</th><th>State</th><th>Version</th></tr></thead><tbody>';
  for (const x of w.workers) {
    const speed = speedText(x.speed, w.benchV, now);
    const cells = [x.os || '–', x.budget == null ? '–' : (x.held || 0) + '/' + x.budget, null, x.seenAt == null ? '–' : seenText(now - x.seenAt) + ' ago', workerState(x, now), x.version ? x.version.slice(0, 7) : '–'];
    h += '<tr' + (x.off ? ' class="tl-off"' : '') + '><td>' + t(x.name) + '</td>' + cells.map((c) => c === null
      ? '<td class="tl-nowrap" title="' + t(speed.title) + '">' + t(speed.text) + '</td>' : '<td class="tl-nowrap">' + t(c) + '</td>').join('') + '</tr>';
  }
  return h + '</tbody></table></div>' + (here ? '<div class="dim tl-note">' + t(here) + '</div>' : '') + '</details></div>';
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
