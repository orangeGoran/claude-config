import { scopeMuted } from '../../page/js/shell/scope.js';
import { icon, setIconText } from '../../page/js/icons.js';
import { paintWorkerAlarms, problemLines, workerProblems } from './worker-alarm.js';
import { leftText, liveLogHtml, remoteText, runEstimate, runProgress, statusLine, withRemote, workerPill, workerPills, workersHtml, HERE_PICK, pillHtml } from './workers-view.js';
let ctx;
let byId, closeLog, setBack, esc, scopeHas;
/** Sets the page operations, binds the Test line drawer button and starts the read of the branch suites (the red mark). */
export function initTestLine(operations) {
  ctx = operations;
  ({ byId, closeLog, setBack, esc, scopeHas } = ctx);
  byId('testLineBtn').addEventListener('click', () => (lineShowing() ? closeLog() : openTestLine()));
  byId('hdtestline')?.addEventListener('click', () => (lineShowing() ? closeLog() : openTestLine()));
  pollSuite();
  pollPill();
}
// --- 🧪 Test line drawer: the machine-wide line of test runs — the cores in use, the runs that run, the runs that
// wait, the branch suites with a problem, and folds for the rest. Data: GET /api/test-line (the server groups the tickets into runs). Guide: docs/plans-dashboard.md, "Test line".
const LINE_TITLE = 'test line';
let lineTimer = null;   // the one reload timer of the drawer
let linePick = null;   // the pressed pill, the filter of the drawer: null (no filter), HERE_PICK, or the name of a test worker
let lineAnswers = null;   // the answers of the last read: a click on a pill draws them again at once
const openFolds = new Set();   // the keys of the open folds: the 5 s redraw keeps them open
/** Gives the attributes of the `<details>` with the key `key`: its key, and `open` while the viewer has it open. */
const foldAttrs = (key) => ' data-tlfold="' + attr(key) + '"' + (openFolds.has(key) ? ' open' : '');
const MARK_IDS = ['hdmenuBtn', 'testLineBtn'];
const markTitles = new Map();   // id → the title of the button before the red mark
/**
 * Marks the ⋯ button and the 🧪 Test line button with the class `tl-red` and the title `suite red: <project> <branch>, …`
 * while a branch of `branches` (GET /api/suite) is red and its project is not muted; with none, it removes the class and
 * puts the old titles back. It changes no other class (the Scout `flag` stays).
 */
function paintSuiteMark(branches) {
  const red = (branches || []).filter((b) => b.result === 'red' && !scopeMuted(b.project, ctx.state || []));
  for (const id of MARK_IDS) {
    const el = byId(id);
    if (!el) continue;
    if (red.length) {
      if (!markTitles.has(id)) markTitles.set(id, el.title);
      el.classList.add('tl-red');
      el.title = 'suite red: ' + red.map((b) => b.project + ' ' + b.branch).join(', ');
    } else {
      el.classList.remove('tl-red');
      if (markTitles.has(id)) { el.title = markTitles.get(id); markTitles.delete(id); }
    }
  }
}
let suiteTimer = null;   // the one timer of the mark read
/**
 * Reads GET /api/suite, paints the red mark, and reads again in 60 s. A failed read keeps the mark as it is. Before the
 * first project list of the page (ctx.state) no muted project is known, so it waits 1 s and tries again.
 */
async function pollSuite() {
  clearTimeout(suiteTimer); suiteTimer = null;
  const ready = (ctx.state || []).length > 0;
  const s = ready ? await getJson('/api/suite') : null;
  if (s && Array.isArray(s.branches)) paintSuiteMark(s.branches);
  clearTimeout(suiteTimer);
  suiteTimer = setTimeout(pollSuite, ready ? 60000 : 1000);
}
/** Gives the JSON answer of GET `url`, or null when the dashboard did not answer. */
async function getJson(url) {
  try { return await (await fetch(url)).json(); } catch { return null; }
}
const attr = (s) => esc(String(s)).replaceAll('"', '&quot;');
const RESULT_CLASS = { green: 'tl-green', flaky: 'tl-flaky', red: 'tl-redrow', stopped: 'tl-stopped', skipped: 'tl-skipped' };
let suiteMsg = null;   // { text, at }: the error of the last ▶ Run now, shown for 15 s
/** Gives the text of the Result cell: the result, and `running` or `queued` while the branch runs or waits. */
function resultText(b) {
  const now = b.running ? 'running' : b.queued ? 'queued' : '';
  return [b.result || (now ? '' : 'no run yet'), now].filter(Boolean).join(', ');
}
/**
 * Gives the HTML of one file in the "Failed or reason" cell: the file name (with its line) on one line, and the full
 * path in the title. Example: `test/a.test.mjs`, 12 → `<span class="tl-file" title="test/a.test.mjs:12">a.test.mjs:12</span>`.
 */
function fileHtml(file, line) {
  const at = line ? ':' + line : '';
  return '<span class="tl-file" title="' + attr(file + at) + '">' + esc(String(file).split('/').pop() + at) + '</span>';
}
/** Gives the HTML of the "Failed or reason" cell: the failed files with their lines, the flaky files and the reason. */
function failHtml(b) {
  const parts = [];
  if (b.failed?.length) parts.push(b.failed.map((f) => fileHtml(f.file, f.line)).join(', '));
  if (b.flaky?.length) parts.push('flaky: ' + b.flaky.map((f) => fileHtml(f)).join(', '));
  if (b.reason) parts.push(esc(b.reason));
  return parts.join(' · ');
}
/** The results that show above the fold, the worst first. */
const PROBLEMS = ['red', 'flaky', 'stopped'];
/** Gives an age in one unit. Example: 4560000 → "1 h ago"; 20000 → "just now". */
function agoText(ms) {
  const m = Math.floor(Math.max(0, ms) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return m + ' min ago';
  return m < 48 * 60 ? Math.floor(m / 60) + ' h ago' : Math.floor(m / 1440) + ' d ago';
}
/**
 * Gives the row of the branch `b`: the project and the branch (the tip in the title), the failed files or the reason, the
 * result with its age, and ▶ Run now (not on the row of a merge-back run: POST /api/suite/run refuses that branch).
 */
function branchHtml(b) {
  const why = failHtml(b);
  return '<li class="tl-item"><div class="tl-main"><span' + (b.tip ? ' title="tip ' + attr(b.tip.slice(0, 7)) + '"' : '') + '>' + esc(b.project) + ' <b>' + esc(b.branch) + '</b></span>' +
    '</div><div class="tl-side"><span class="' + (RESULT_CLASS[b.result] || 'dim') + '">' + esc(resultText(b)) + '</span>' +
    (b.endedAt ? ' <span class="dim">' + esc(agoText(Date.now() - b.endedAt)) + '</span>' : '') + '</div>' +
    (b.mergeBack ? '' : '<button class="tl-runnow" data-project="' + attr(b.project) + '" data-branch="' + attr(b.branch) + '" aria-label="Run now: ' +
      attr(b.project + ' ' + b.branch) + '">' + icon('play') + 'Run now</button>') + (why ? '<div class="tl-why dim">' + why + '</div>' : '') + '</li>';
}
/**
 * Gives the "Branch suites" section from the GET /api/suite answer `s`, for the projects that the picker holds: the
 * branches with a problem (PROBLEMS, red first), then one fold with the others and their counts, for example
 * "8 other branches  5 green · 1 running · 2 skipped"; a failed answer gives one line.
 */
function suiteHtml(s) {
  if (!s || !Array.isArray(s.branches)) return '<div class="tl-sec dim">Branch suites: the dashboard did not answer.</div>';
  const shown = s.branches.filter((b) => scopeHas(ctx.projScope, b.project, ctx.state));
  const bad = PROBLEMS.flatMap((result) => shown.filter((b) => b.result === result));
  const rest = shown.filter((b) => !bad.includes(b));
  let h = '<div class="tl-sec"><div class="tl-sec-head"><b>Branch suites</b>' +
    (shown.length ? ' <span class="dim">' + (bad.length ? bad.length + ' to look at' : 'no problem') + '</span>' : '') + '</div>';
  if (suiteMsg && Date.now() - suiteMsg.at < 15000) h += '<div class="tl-suite-msg">' + esc(suiteMsg.text) + '</div>';
  if (!shown.length) return h + '<div class="dim">No suite branch in the projects of the picker.</div></div>';
  if (bad.length) h += '<ul class="tl-list">' + bad.map(branchHtml).join('') + '</ul>';
  if (rest.length) {
    const counts = new Map();
    for (const b of rest) {
      const k = b.running ? 'running' : b.queued ? 'queued' : b.result || 'no run yet';
      counts.set(k, (counts.get(k) || 0) + 1);
    }
    h += '<details' + foldAttrs('suites') + '><summary>' + rest.length + (bad.length ? ' other' : '') + (rest.length === 1 ? ' branch' : ' branches') + ' <span class="dim">' +
      esc([...counts].map(([k, n]) => n + ' ' + k).join(' · ')) + '</span></summary><ul class="tl-list">' + rest.map(branchHtml).join('') + '</ul></details>';
  }
  return h + '</div>';
}
/** Binds the ▶ Run now buttons of `body`: POST /api/suite/run, keep the error text of a refused answer, draw again. */
function bindSuite(body) {
  for (const btn of body.querySelectorAll('button.tl-runnow')) {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      let j = null;
      try {
        const r = await fetch('/api/suite/run', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ project: btn.dataset.project, branch: btn.dataset.branch }) });
        j = await r.json();
      } catch { j = null; }
      suiteMsg = j?.ok ? null : { text: j?.error || 'the dashboard did not answer', at: Date.now() };
      await renderTestLine();
    });
  }
}
let updateMsg = null;   // { text, at }: the error of the last Update of a worker, shown for 15 s
/** Binds the Clear, Remove and Update buttons of the test workers in `body`: POST /api/workers/…, keep the error text, draw again. */
function bindUpdate(body) {
  for (const btn of body.querySelectorAll('button[data-tldismiss]')) {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      let j = null;
      try {
        const r = await fetch('/api/workers/dismiss', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: btn.dataset.tldismiss }) });
        j = await r.json();
      } catch { j = null; }
      updateMsg = j?.ok ? null : { text: j?.error || 'the dashboard did not answer', at: Date.now() };
      await renderTestLine();
    });
  }
  for (const btn of body.querySelectorAll('button[data-tlforget]')) {
    btn.addEventListener('click', async () => {
      if (!window.confirm('Remove the test worker ' + btn.dataset.tlforget + ' from the list? It comes back when it connects again.')) return;
      btn.disabled = true;
      let j = null;
      try {
        const r = await fetch('/api/workers/forget', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: btn.dataset.tlforget }) });
        j = await r.json();
      } catch { j = null; }
      updateMsg = j?.ok ? null : { text: j?.error || 'the dashboard did not answer', at: Date.now() };
      await renderTestLine();
    });
  }
  for (const btn of body.querySelectorAll('button[data-tlupdate]')) {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      let j = null;
      try {
        const r = await fetch('/api/workers/update', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: btn.dataset.tlupdate }) });
        j = await r.json();
      } catch { j = null; }
      updateMsg = j?.ok ? null : { text: j?.error || 'the dashboard did not answer', at: Date.now() };
      await renderTestLine();
    });
  }
}
const lineShowing = () => byId('logpane').classList.contains('open') && byId('logtitle').textContent === LINE_TITLE;
/** Opens the 🧪 Test line drawer in the side pane and draws it. */
export function openTestLine() {
  closeLog(); setBack(null);
  setIconText(byId('logtitle'), 'test', LINE_TITLE);
  byId('logpane').classList.add('open');
  byId('logbody').innerHTML = '<div class="setup">loading…</div>';
  renderTestLine();
}
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
/** Gives a wait time in words. Example: 72000 → "1 min 12 s". */
function waitText(ms) {
  const s = Math.round(ms / 1000);
  if (s < 60) return s + ' s';
  const m = Math.floor(s / 60);
  if (m < 60) return m + ' min ' + (s % 60) + ' s';
  return Math.floor(m / 60) + ' h ' + (m % 60) + ' min';
}
/** Gives a link that opens the page item `key` (bindOpen), with the text `html` and the title `title`. */
const openLink = (key, html, title) =>
  '<span class="plink" role="button" tabindex="0" data-open="' + attr(key) + '" title="' + attr(title) + '">' + html + '</span>';
/**
 * Gives the cell text of who runs: the project and its worktree, else the folder, else the PID. A worktree that is a
 * plan row (`<project>/<slug>`) or a worktree row (`<project>/wt.<slug>`) of the page is a link that opens it. A run
 * that a dashboard chat started (`r.chat`, a chat row of the page) gets a second line: a link to that chat.
 * The link text leaves out the time stamp of a plan
 * slug (`20261212-000000-demo` → `demo`, the full slug in the title). Example: a chat's run in the worktree `split-panes-chat-object` → "claude-config split-panes-chat-object" (opens the
 * worktree) and "💬 I need window manager…" (opens the chat). A chat title over 60 characters is cut, with the full title on hover.
 */
function whoText(r) {
  let h;
  if (r.project) {
    const key = r.slug && [r.project + '/' + r.slug, r.project + '/wt.' + r.slug].find((k) => ctx.find?.(k));
    const short = esc((r.slug || '').replace(/^\d{8}-\d{6}-(?=.)/, ''));
    h = '<b>' + esc(r.project) + '</b>' + (!r.slug ? '' : ' ' + (key ? openLink(key, short, (key.includes('/wt.') ? 'open the worktree ' : 'open the plan ') + r.slug)
      : '<span class="dim" title="' + attr(r.slug) + '">' + short + '</span>'));
  } else h = r.folder ? '<code>' + esc(r.folder) + '</code>' : 'pid ' + esc(String(r.pid));
  const chat = r.chat && ctx.find?.(r.chat);
  // a plan chat has the plan's own key: the worktree link above already opens it
  if (chat && !h.includes('data-open="' + attr(r.chat) + '"')) {
    const title = String(chat.title || chat.slug || r.chat);
    const short = title.length > 60 ? title.slice(0, 59) + '…' : title;
    h += '<div class="tl-chat">' + openLink(r.chat, icon('chat') + esc(short), 'open the chat: ' + title) + '</div>';
  }
  return h;
}
/**
 * Gives the state text of a run: the running parts and their cores, or what a waiting run needs, plus the parts on test
 * workers (`r.remote`, withRemote()). A run with only remote parts shows only those. Example: "runs 1 of 2 parts (2 cores),
 * 1 of 2 parts on mini".
 */
function stateText(r) {
  if (r.remoteOnly) return remoteText(r.remote);
  const remote = remoteText(r.remote);
  return localState(r) + (remote ? ', ' + remote : '');
}
/** Gives the state text of the local parts of a run. */
function localState(r) {
  if (r.running) return 'runs ' + r.running + ' of ' + plural(r.parts, 'part', 'parts') + ' (' + plural(r.cores, 'core', 'cores') + ')' +
    (r.waiting ? ', ' + r.waiting + ' wait' : '');
  return 'waits, needs ' + plural(r.need ?? 1, 'core', 'cores');
}
/**
 * Draws the Test line drawer: the line (lineHtml: GET /api/test-line, the parts on test workers of GET /api/workers and
 * the live status of GET /api/test-line/live), the Branch suites (suiteHtml: GET /api/suite, which also paints the red
 * mark), the Test workers (workersHtml) and the This Mac log (liveLogHtml). A failed read stops only its own part.
 * While the drawer is open, it draws again every 5 s with one timer (lineTimer); the open folds, the filter and the focus stay.
 */
async function renderTestLine() {
  clearTimeout(lineTimer); lineTimer = null;
  if (!lineShowing()) return;
  const [l, s, w, v] = await Promise.all([getJson('/api/test-line'), getJson('/api/suite'), getJson('/api/workers'), getJson('/api/test-line/live')]);
  if (!lineShowing()) return;
  clearTimeout(lineTimer);
  lineTimer = setTimeout(renderTestLine, 5000);
  if (s && Array.isArray(s.branches)) paintSuiteMark(s.branches);
  paintPill(l, w);
  lineAnswers = { l, s, w, v };
  drawTestLine();
}
/**
 * Gives the filter of this draw: the pressed pill (linePick), or null when its pill is not on the drawer (the line or the
 * workers did not answer, or the worker is gone), so a filter never stays on with no pill to turn it off.
 */
function pickNow(l, w) {
  if (linePick === null || !Array.isArray(l?.runs)) return null;
  return linePick === HERE_PICK || (Array.isArray(w?.workers) && w.workers.some((x) => x.name === linePick)) ? linePick : null;
}
/**
 * Draws the drawer from the last answers (lineAnswers). With a pressed pill it shows only that computer: its runs, its
 * worker row and refusal, or the This Mac log. The branch suites belong to no computer, so they show only with no filter.
 */
function drawTestLine() {
  const { l, s, w, v } = lineAnswers;
  const pick = pickNow(l, w), here = pick === null || pick === HERE_PICK;
  const body = byId('logbody');
  const shown = (p) => scopeHas(ctx.projScope, p, ctx.state);
  const focus = focusKey(body.ownerDocument?.activeElement);
  body.innerHTML = '<div class="tl">' + problemLines(workerProblems(w).filter((p) => pick === null || p.name === pick), esc) + lineHtml(l, w, v, pick) + (pick === null ? suiteHtml(s) : '') +
    (updateMsg && Date.now() - updateMsg.at < 15000 ? '<div class="tl-suite-msg">' + esc(updateMsg.text) + '</div>' : '') +
    (pick === HERE_PICK ? '' : workersHtml(pick === null ? w : { ...w, here: null, workers: w.workers.filter((x) => x.name === pick) }, esc, Date.now(), foldAttrs)) +
    (here ? liveLogHtml(v, esc, shown, foldAttrs) : '') + '</div>';
  for (const el of body.querySelectorAll('button[data-tlpill]')) {
    // a click on the pressed pill shows all again
    el.addEventListener('click', () => { linePick = pick === el.dataset.tlpill ? null : el.dataset.tlpill; drawTestLine(); });
  }
  bindSuite(body);
  bindUpdate(body);
  bindOpen(body);
  for (const el of body.querySelectorAll('details[data-tlfold]')) {
    el.addEventListener('toggle', () => { if (el.open) openFolds.add(el.dataset.tlfold); else openFolds.delete(el.dataset.tlfold); });
  }
  if (focus) [...body.querySelectorAll('summary, [data-open], button.tl-runnow, button[data-tlpill], button[data-tlupdate], button[data-tlforget]')].find((el) => focusKey(el) === focus)?.focus({ preventScroll: true });
}
/** Gives the key of a pill, a fold summary, a link or a ▶ Run now button of the drawer, to find it again after a redraw; else ''. */
function focusKey(el) {
  if (!el?.dataset) return '';
  if (el.dataset.tlpill != null) return 'pill ' + el.dataset.tlpill;
  if (el.dataset.tlupdate) return 'update ' + el.dataset.tlupdate;
  if (el.dataset.tlforget) return 'forget ' + el.dataset.tlforget;
  if (el.dataset.open) return 'open ' + el.dataset.open;
  if (el.dataset.branch) return 'run ' + el.dataset.project + ' ' + el.dataset.branch;
  return el.parentElement?.dataset.tlfold ? 'fold ' + el.parentElement.dataset.tlfold : '';
}
/**
 * Binds the worktree links of `body` (click, Enter or Space): selects that plan and draws its view; the drawer stays
 * open, as in the Lanes drawer. A plan that left the list in the meantime does nothing.
 */
function bindOpen(body) {
  for (const el of body.querySelectorAll('[data-open]')) {
    const go = () => {
      const k = el.dataset.open;
      if (!ctx.find?.(k)) return;
      ctx.selected = k; ctx.tabPreviewNext = true; ctx.renderList(); ctx.renderDetail(true);
    };
    el.addEventListener('click', go);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
  }
}
let pillTimer = null;   // the one timer of the header pill read
/**
 * Paints the 🧪 pill of the header (#hdtestline) from the GET /api/test-line answer `l`: the cores in use and the
 * budget, for example "8/10", plus "· 2 wait" while runs wait (then the pill has the class `warn`). The title names
 * the budget and each run of the machine. An answer with no run list keeps the pill as it is. While a test worker of
 * the GET /api/workers answer `w` is live (workerPill), the pill adds " · workers 6/6" (and " (1 off)", and " · 1 refused"
 * with the class `warn` while a worker refused a part in the last 24 h) and the title one line per live worker; with no live worker or a failed read, the pill shows the line part only.
 * A worker that needs the owner (`problems` of `w`) adds " · 1 worker needs you" in red (`tl-down`) and its card on the page.
 */
function paintPill(l, w) {
  paintWorkerAlarms(w, { byId, esc, open: openTestLine });
  const el = byId('hdtestline');
  if (!el || !l || !Array.isArray(l.runs)) return;
  const wait = l.waitingRuns || 0;
  const wp = workerPill(w, Date.now());
  const down = workerProblems(w);
  el.innerHTML = icon('test') + esc(String(l.used)) + '/' + esc(String(l.budget)) + (wait ? ' · ' + esc(String(wait)) + ' wait' : '') +
    (wp ? ' · ' + esc(wp.text) + (wp.off ? ' (' + wp.off + ' off)' : '') + (wp.refused ? ' · ' + esc(String(wp.refused)) + ' refused' : '') : '') +
    (down.length ? ' · ' + plural(down.length, 'worker needs you', 'workers need you') : '');
  el.classList.toggle('tl-down', down.length > 0);
  el.classList.toggle('warn', wait > 0 || !!wp?.refused);
  const who = (r) => r.project ? r.project + (r.slug ? ' ' + r.slug : '') : r.folder || 'pid ' + r.pid;
  // the parts on test workers join their run, as in the drawer: a part on a worker is no empty line
  const runs = withRemote(l.runs, w && Array.isArray(w.workers) ? w.jobs : null);
  const tip = 'Test line: ' + l.used + '/' + l.budget + ' cores in use · budget ' + l.budget + ' of ' + l.cores + ' cores' +
    (runs.length ? '\n' + runs.map((r) => (r.remoteOnly ? 'remote' : r.place + '.') + ' ' + who(r) + (r.suite ? ' · ' + r.suite : '') + ' · ' + stateText(r)).join('\n')
      : '\nThe line is empty.') + (wp ? '\nTest workers:\n' + wp.lines.join('\n') : '') + down.map((p) => '\n' + p.title + '. ' + p.text).join('') + '\nClick: open the test line';
  el.title = tip;
  el.setAttribute('aria-label', tip);
  el.hidden = false;
}
/** Reads GET /api/test-line and GET /api/workers, paints the header pill, and reads again in 10 s with one timer (pillTimer). */
async function pollPill() {
  clearTimeout(pillTimer); pillTimer = null;
  const [l, w] = await Promise.all([getJson('/api/test-line'), getJson('/api/workers')]);
  paintPill(l, w);
  clearTimeout(pillTimer);
  pillTimer = setTimeout(pollPill, 10000);
}
/** Gives where a run runs: the test worker or this Mac for a run of one part, else the parts and their places. */
function whereText(r) {
  if (r.parts > 1) return stateText(r);
  return 'on ' + (r.remote?.length && !r.running ? [...new Set(r.remote.map((x) => x.worker))].join(', ') : 'this Mac');
}
/**
 * Gives the row of a run that runs. `jobs` are its running parts, here and on the test workers. It shows who runs, the
 * suite, the time, the test counts, the time left (from earlier runs; not while a part waits) and the place; failed tests and a silent part stand out. A click on that line opens
 * the details: the parts and cores, and the full status line of each part.
 */
function runHtml(r, jobs) {
  const p = runProgress(jobs);
  const line = [];
  if (p?.fail) line.push('<span class="tl-bad">' + esc(p.fail + ' failed') + '</span>');
  const est = r.waiting ? undefined : runEstimate(jobs);
  // more tests than in the last run: the old total is wrong, so only the count shows
  if (est?.total && (est.done ?? 0) <= est.total) line.push(esc((est.done === null ? '' : est.done + ' of ') + '~' + est.total + ' tests'));
  else if (p?.pass != null) line.push(esc(p.pass + ' passed'));
  if (est !== undefined) line.push(esc(leftText(est)));
  if (p?.phase) line.push(esc(p.phase === 'wait' ? 'starting' : p.phase));   // wait: the worker still does the git or install step of another job
  line.push(esc(whereText(r)));
  if (p?.silentMs != null) line.push('<span class="tl-warn">' + esc('no output for ' + waitText(p.silentMs)) + '</span>');
  const more = [stateText(r), ...jobs.map(statusLine).filter(Boolean)];
  return '<li class="tl-item tl-run"><div class="tl-main">' + whoText(r) + '<details' + foldAttrs('run ' + r.pid + ' ' + (r.project || '')) + '><summary>' + line.join(' · ') +
    '</summary><div class="tl-more">' + more.map((x) => '<div>' + esc(x) + '</div>').join('') + '</div></details></div>' + sideHtml(r, p?.ms) + '</li>';
}
/** Gives the right side of a run row: the suite and a time `ms` (none when null). */
const sideHtml = (r, ms) => '<div class="tl-side">' + esc(r.suite || '') + (ms != null ? ' <span class="dim">' + esc(waitText(ms)) + '</span>' : '') + '</div>';
/** Gives the row of a run that waits: who waits, the cores that it needs, the suite and the time in line. */
const waitHtml = (r) => '<li class="tl-item"><div class="tl-main">' + whoText(r) + '<div class="dim">' + esc(stateText(r)) +
  (r.inLineMs != null ? ' · in line ' + esc(waitText(r.inLineMs)) : '') + '</div></div>' + sideHtml(r, null) + '</li>';
/**
 * Gives the HTML of the line part of the drawer from the GET /api/test-line answer `l`, the GET /api/workers answer `w` and
 * the GET /api/test-line/live answer `v`: the pills with the cores in use of this Mac and of each worker, the "Running" list, and the "Waiting" list in line
 * order. The parts on test workers join their run (withRemote), and a run whose parts all run on workers gets its own row.
 * `pick` (pickNow) keeps only the runs with a part on that computer; a run on two computers shows under both.
 */
function lineHtml(l, w, v, pick) {
  // an error answer (for example HTTP 500 with { error }) has no run list: the same message as no answer
  if (!l || !Array.isArray(l.runs)) return '<div class="tl-sec">The dashboard did not answer. It tries again in 5 s.</div>';
  let h = '<div class="tl-pills">' + pillHtml(HERE_PICK, pick, l.used ? ' tl-busy' : '', 'This Mac', l.used + '/' + l.budget, esc, 'cores in use · budget ' + l.budget + ' of ' + l.cores + ' cores') +
    workerPills(w, esc, Date.now(), pick) + '</div>' +
    (l.oldSlots && (pick === null || pick === HERE_PICK) ? '<div class="dim tl-note">' + plural(l.oldSlots, 'old slot file', 'old slot files') + ' (projects not upgraded)</div>' : '');
  // a GET /api/workers answer without a worker list counts as no answer: no remote part
  const jobs = w && Array.isArray(w.workers) && Array.isArray(w.jobs) ? w.jobs : [];
  const all = withRemote(l.runs, jobs);
  const runs = pick === null ? all : all.filter((r) => (pick === HERE_PICK ? r.running || r.waiting || !r.remote?.length : r.remote?.some((x) => x.worker === pick)));
  if (pick !== null && !runs.length) return h + '<div class="tl-sec dim">No test run on ' + (pick === HERE_PICK ? 'this Mac' : esc(pick)) + '.</div>';
  if (!l.tickets?.length && !runs.length) {
    // old slot files hold cores with no ticket: the head line counts them, so do not call the line empty
    return h + '<div class="tl-sec dim">' + (l.oldSlots ? 'No ticket in the line: only old slot files hold cores.' : 'The line is empty.') + '</div>';
  }
  const shown = runs.filter((r) => !r.project || scopeHas(ctx.projScope, r.project, ctx.state));
  const on = shown.filter((r) => r.running || r.remote?.some((x) => x.state === 'run'));
  const wait = shown.filter((r) => !on.includes(r));
  // the same match as withRemote: a missing project matches each project
  const partsOf = (r) => [...(!r.remoteOnly && Array.isArray(v?.jobs) ? v.jobs : []), ...jobs]
    .filter((j) => j.pid === r.pid && (j.project == null || r.project == null || j.project === r.project))
    .map((j) => (j.id && v?.remote && j.id in v.remote ? { ...j, estimate: v.remote[j.id] } : j));
  const list = (name, rows) => (rows.length ? '<div class="tl-sec"><div class="tl-sec-head"><b>' + name + '</b> <span class="dim">' + rows.length + '</span></div><ul class="tl-list">' +
    rows.join('') + '</ul></div>' : '');
  h += list('Running', on.map((r) => runHtml(r, partsOf(r)))) + list('Waiting', wait.map(waitHtml));
  const hidden = runs.filter((r) => !shown.includes(r));
  if (hidden.length) {
    // name the hidden projects and the runs that only wait, so "12/12 in use" over an empty table is clear;
    // a remote-only run does not wait in this line
    const cores = hidden.reduce((n, r) => n + (r.cores || 0), 0);
    const waits = hidden.filter((r) => !r.running && !r.remoteOnly).length;
    const projs = [...new Set(hidden.map((r) => r.project))].join(', ');
    h += '<div class="dim tl-hidden">' + plural(hidden.length, 'run', 'runs') + ' of projects the picker hides (' + esc(projs) + '): ' +
      plural(cores, 'core', 'cores') + (waits ? ', ' + waits + ' waiting' : '') + '</div>';
  }
  return h;
}
