import { scopeMuted } from '../../page/js/shell/scope.js';
import { icon, setIconText } from '../../page/js/icons.js';
import { liveLogHtml, remoteText, statusLine, withRemote, workerPill, workersHtml } from './workers-view.js';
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
// --- 🧪 Test line drawer: the machine-wide line of test runs — the cores in use, the budget, and one row per run in
// line order. Data: GET /api/test-line (the server groups the tickets into runs). Guide: docs/plans-dashboard.md, "Test line".
const LINE_TITLE = 'test line';
let lineTimer = null;   // the one reload timer of the drawer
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
/**
 * Gives the "Branch suites" section from the GET /api/suite answer `s`: one row per branch of the projects that the
 * picker holds, with ▶ Run now (not on the row of a merge-back run, `mergeBack`: POST /api/suite/run refuses that
 * branch); a failed answer gives one line.
 */
function suiteHtml(s) {
  if (!s || !Array.isArray(s.branches)) return '<div class="tl-suite dim">Branch suites: the dashboard did not answer.</div>';
  const shown = s.branches.filter((b) => scopeHas(ctx.projScope, b.project, ctx.state));
  let h = '<div class="tl-suite"><div class="tl-suite-head"><b>Branch suites</b></div>';
  if (suiteMsg && Date.now() - suiteMsg.at < 15000) h += '<div class="tl-suite-msg">' + esc(suiteMsg.text) + '</div>';
  if (!shown.length) return h + '<div class="dim">No suite branch in the projects of the picker.</div></div>';
  h += '<table class="tl-table"><thead><tr><th>Project</th><th>Branch</th><th>Result</th><th>Tip</th><th>When</th>' +
    '<th>Failed or reason</th><th></th></tr></thead><tbody>';
  for (const b of shown) {
    const when = b.endedAt ? waitText(Math.max(0, Date.now() - b.endedAt)) + ' ago' : '';
    h += '<tr><td>' + esc(b.project) + '</td><td><code>' + esc(b.branch) + '</code></td><td class="' +
      (RESULT_CLASS[b.result] || '') + '">' + esc(resultText(b)) + '</td><td class="tl-nowrap"><code>' + esc((b.tip || '').slice(0, 7)) +
      '</code></td><td class="tl-nowrap">' + esc(when) + '</td><td>' + failHtml(b) + '</td><td>' + (b.mergeBack ? '' : '<button class="tl-runnow" data-project="' +
      attr(b.project) + '" data-branch="' + attr(b.branch) + '">' + icon('play') + 'Run now</button>') + '</td></tr>';
  }
  return h + '</tbody></table></div>';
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
 * Example: a chat's run in the worktree `split-panes-chat-object` → "claude-config split-panes-chat-object" (opens the
 * worktree) and "💬 I need window manager…" (opens the chat). A chat title over 60 characters is cut, with the full title on hover.
 */
function whoText(r) {
  let h;
  if (r.project) {
    const key = r.slug && [r.project + '/' + r.slug, r.project + '/wt.' + r.slug].find((k) => ctx.find?.(k));
    h = esc(r.project) + (!r.slug ? '' : ' ' + (key ? openLink(key, esc(r.slug), key.includes('/wt.') ? 'open the worktree' : 'open the plan') : '<span class="dim">' + esc(r.slug) + '</span>'));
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
 * Draws the Test line drawer from GET /api/test-line: the head line (cores in use, budget, old slot files), one row per
 * run of the projects that the picker holds (a run with no project always shows), and one line for the hidden runs.
 * The parts that run on a test worker (GET /api/workers) join their run, and the Test workers section (workersHtml) comes
 * after the line; a failed workers read stops neither part. Then comes the Branch suites section of GET /api/suite
 * (suiteHtml), which also paints the red mark. GET /api/test-line/live gives the status lines of the local parts and the
 * This Mac log at the end (liveLogHtml); when it fails, only those are missing.
 * While the drawer is open, it draws again every 5 s with one timer (lineTimer).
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
  const body = byId('logbody');
  const shown = (p) => scopeHas(ctx.projScope, p, ctx.state);
  body.innerHTML = lineHtml(l, w, v) + workersHtml(w, esc, Date.now(), shown) + suiteHtml(s) + liveLogHtml(v, esc, shown);
  bindSuite(body);
  bindOpen(body);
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
 */
function paintPill(l, w) {
  const el = byId('hdtestline');
  if (!el || !l || !Array.isArray(l.runs)) return;
  const wait = l.waitingRuns || 0;
  const wp = workerPill(w, Date.now());
  el.innerHTML = icon('test') + esc(String(l.used)) + '/' + esc(String(l.budget)) + (wait ? ' · ' + esc(String(wait)) + ' wait' : '') +
    (wp ? ' · ' + esc(wp.text) + (wp.off ? ' (' + wp.off + ' off)' : '') + (wp.refused ? ' · ' + esc(String(wp.refused)) + ' refused' : '') : '');
  el.classList.toggle('warn', wait > 0 || !!wp?.refused);
  const who = (r) => r.project ? r.project + (r.slug ? ' ' + r.slug : '') : r.folder || 'pid ' + r.pid;
  // the parts on test workers join their run, as in the drawer: a part on a worker is no empty line
  const runs = withRemote(l.runs, w && Array.isArray(w.workers) ? w.jobs : null);
  const tip = 'Test line: ' + l.used + '/' + l.budget + ' cores in use · budget ' + l.budget + ' of ' + l.cores + ' cores' +
    (runs.length ? '\n' + runs.map((r) => (r.remoteOnly ? 'remote' : r.place + '.') + ' ' + who(r) + (r.suite ? ' · ' + r.suite : '') + ' · ' + stateText(r)).join('\n')
      : '\nThe line is empty.') + (wp ? '\nTest workers:\n' + wp.lines.join('\n') : '') + '\nClick: open the test line';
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
/**
 * Gives the HTML of the line part of the drawer from the GET /api/test-line answer `l` and the GET /api/workers answer `w`:
 * the parts on test workers join their run (withRemote), and a run whose parts all run on workers gets its own row.
 * Under a run, each local part of the GET /api/test-line/live answer `v` gets one status line, as under a worker row.
 */
function lineHtml(l, w, v) {
  // an error answer (for example HTTP 500 with { error }) has no run list: the same message as no answer
  if (!l || !Array.isArray(l.runs)) return '<div class="setup">The dashboard did not answer. It tries again in 5 s.</div>';
  let h = '<div class="tl-head"><div><b>' + esc(String(l.used)) + '/' + esc(String(l.budget)) + '</b> cores in use · budget ' +
    esc(String(l.budget)) + ' of ' + esc(String(l.cores)) + ' cores' +
    (l.oldSlots ? ' · ' + plural(l.oldSlots, 'old slot file', 'old slot files') + ' (projects not upgraded)' : '') + '</div></div>';
  // a GET /api/workers answer without a worker list counts as no answer: no remote part
  const runs = withRemote(l.runs, w && Array.isArray(w.workers) ? w.jobs : null);
  if (!l.tickets?.length && !runs.length) {
    // old slot files hold cores with no ticket: the head line counts them, so do not call the line empty
    return h + '<div class="setup">' + (l.oldSlots ? 'No ticket in the line: only old slot files hold cores.' : 'The line is empty.') + '</div>';
  }
  const shown = runs.filter((r) => !r.project || scopeHas(ctx.projScope, r.project, ctx.state));
  // all runs hidden: no empty table head, only the hidden runs line
  if (shown.length) h += '<table class="tl-table"><thead><tr><th>#</th><th>Who</th><th>Suite</th><th>State</th><th>In line</th></tr></thead><tbody>';
  for (const r of shown) {
    const on = r.running || r.remote?.some((x) => x.state === 'run');
    h += '<tr' + (on ? ' class="tl-run"' : '') + '><td class="tl-nowrap">' + esc(r.remoteOnly ? 'remote' : String(r.place)) + '</td><td>' + whoText(r) + '</td><td>' +
      esc(r.suite || '') + '</td><td>' + esc(stateText(r)) + '</td><td>' +
      (r.inLineMs != null ? 'in line ' + esc(waitText(r.inLineMs)) : '') +
      '</td></tr>';
    for (const j of !r.remoteOnly && Array.isArray(v?.jobs) ? v.jobs : []) {
      const text = j.pid === r.pid && j.project === r.project && statusLine(j);
      if (text) h += '<tr class="tl-wstatus' + (j.status.warn ? ' tl-warn' : '') + '"><td colspan="5">' + esc(text) + '</td></tr>';
    }
  }
  if (shown.length) h += '</tbody></table>';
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
