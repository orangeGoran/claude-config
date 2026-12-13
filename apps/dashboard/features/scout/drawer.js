import { icon, setIconText } from '../../page/js/icons.js';
let ctx;
/** Sets the page operations and binds the Scout drawer button. */
export function initScout(operations) {
  ctx = operations;
  ({ byId, closeLog, setBack, scopeSet, openBoard, find, esc, escA, copyText, openFromBoard, renderList, renderDetail, post, refresh } = ctx);
  byId('scoutBtn').addEventListener('click', () => (byId('logpane').classList.contains('open') && byId('logtitle').textContent === SCOUT_TITLE ? closeLog() : openScout()));
}
let byId, closeLog, setBack, scopeSet, openBoard, find, esc, escA, copyText, openFromBoard, renderList, renderDetail, post, refresh;
// --- 🔭 Scout drawer: the setup steps this Mac still needs, each project's last run, the log, ▶ Run now.
// The header button shows ○ while a step is missing and ⚠ when the last run had a failed check.
const SCOUT_TITLE = 'scout';
const scoutHealth = (s) => !s.config || (s.mac && !s.installed) || s.projects.some((p) => !p.registered || (p.aws && !p.aws.ok)) ? 'off'
  : s.projects.some((p) => p.lastRun && p.lastRun.warnings && p.lastRun.warnings.length) ? 'warn' : 'ok';
function paintScoutBtn(s) {
  const h = scoutHealth(s), b = byId('scoutBtn');
  b.innerHTML = icon('scout') + 'Scout' + (h === 'off' ? icon('circle', 'after') : h === 'warn' ? icon('warn', 'after') : '');
  // the Scout button is in the ⋯ menu: a dot on the menu button shows that it needs a look
  byId('hdmenuBtn').classList.toggle('flag', h !== 'ok');
  b.title = h === 'off' ? 'The scout is not fully set up on this Mac: open it for the steps'
    : h === 'warn' ? 'A check failed in the last scout run: open it for the log' : 'The scout: last runs, log and setup';
}
export const scoutPeek = () => fetch('/api/scout').then((r) => r.json()).then(paintScoutBtn).catch(() => {});
export function openScout() {
  closeLog(); setBack(null);
  setIconText(byId('logtitle'), 'scout', SCOUT_TITLE);
  byId('logpane').classList.add('open');
  byId('logbody').innerHTML = '<div class="setup">loading…</div>';
  renderScout();
}
let scoutWasRunning = false;
let scoutPick = null, scoutPage = 0;   // the run shown (project + at; null = the newest) and the history page
const SC_PAGE = 8;
const scClock = (sec) => Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
const nextSeven = () => {
  const d = new Date(); d.setHours(7, 0, 0, 0);
  if (d <= new Date()) d.setDate(d.getDate() + 1);
  return (d.getDate() === new Date().getDate() ? 'today' : 'tomorrow') + ' 07:00';
};
// the Board, filtered to one tag: a check name ("security"), or "scout" for every proposal.
// The tag filter is not saved: the link filters this visit only, and a reload brings back the tag you set yourself.
// The pick goes to all projects (the link promises every proposal), and that pick is saved.
function boardWithTag(tag) {
  ctx.boardF.tag = tag;
  scopeSet('');
  closeLog(); openBoard();
}
// one run of one project as a card: its steps, the proposals it wrote, what resolved itself, what waits
function scoutRunCard(r, live) {
  const openLink = (slug, title) => find(r.project + '/' + slug)
    ? '<a href="#" data-sopen="' + escA(r.project + '/' + slug) + '">' + esc(title) + '</a>' : '<span>' + esc(title) + '</span>';
  let h = '<div class="sc-card"><div class="sc-head"><b>' + esc(r.project) + '</b><span class="dim">' +
    (live ? 'running now' : esc(new Date(r.at).toLocaleString()) + (r.seconds != null ? ' · ' + r.seconds + ' s' : '')) + '</span></div>';
  if (!live && r.summary) h += '<div class="sc-sum">' + (r.made && r.made.length
    ? '<a href="#" data-stag="scout">' + esc(r.summary) + ' →</a>' : esc(r.summary)) + '</div>';
  h += '<ol class="sc-steps">';
  for (const x of r.steps || []) {
    const st = !x.secs ? 'now' : x.failed ? 'bad' : 'ok';
    const tag = (x.tags || []).length === 1 ? x.tags[0] : 'scout';
    h += '<li class="' + st + '" data-stag="' + escA(tag) + '" title="Open the Board with the proposals of this check">' +
      '<span class="sc-ic">' + (st === 'now' ? '<span class="sc-spin"></span>' : icon(st === 'bad' ? 'warn' : 'check', 'solo')) + '</span>' +
      '<div class="sc-body"><div class="sc-what">' + esc(x.what) + '<span class="sc-secs">' + esc(x.secs || '') + '</span></div>' +
      (x.result ? '<div class="sc-res">' + esc(x.result) + '</div>' : '') +
      (x.why ? '<div class="sc-why">' + esc(x.why) + '</div>' : '') +
      ((x.made || []).length ? '<ul class="sc-made">' + x.made.map((m) => '<li>' + openLink(m.slug, m.title) + '<span class="sc-secs">' + esc(m.secs || '') + '</span></li>').join('') + '</ul>' : '') +
      '</div></li>';
  }
  h += '</ol>';
  const fold = (cls, label, list, line) => list && list.length ? '<details class="sc-skip ' + cls + '"><summary>' + label + '</summary><ul>' + list.map(line).join('') + '</ul></details>' : '';
  h += fold('res', icon('check') + (r.resolved || []).length + ' proposal(s) resolved on their own, archived', r.resolved, (k) => '<li>' + openLink(k.slug, k.title) + '</li>');
  h += fold('', icon('pause') + (r.held || []).length + ' finding(s) wait for room: too many proposals wait for you', r.held, (k) => '<li>' + esc(k.title) + '</li>');
  h += fold('', icon('bellOff') + (r.muted || []).length + ' finding(s) muted', r.muted, (k) => '<li>' + esc(k.title) + ' <span class="dim">— ' + esc(k.why) + '</span></li>');
  h += fold('', (r.skipped || []).length + ' finding(s) already proposed', r.skipped, (k) => '<li>' + esc(k.title) + ' <span class="dim">— ' + esc(k.why.replace(/ as \S+$/, '')) + '</span></li>');
  return h + '</div>';
}
async function renderScout() {
  const showing = () => byId('logpane').classList.contains('open') && byId('logtitle').textContent === SCOUT_TITLE;
  if (!showing()) return;
  const s = await (await fetch('/api/scout')).json();
  if (!showing()) return;
  paintScoutBtn(s);
  // a project whose runs predate the run records (scout-runs.json) still has its lastRun
  const runs = s.projects.flatMap((p) => (p.runs && p.runs.length ? p.runs : p.lastRun ? [{ ...p.lastRun, project: p.name, steps: [],
    summary: p.lastRun.findings + ' finding(s), ' + p.lastRun.proposed + ' new proposal(s)' }] : [])).sort((x, y) => y.at.localeCompare(x.at));
  const last = runs[0];

  // 0. what the scout is: two lines always, how it works on demand (open until the first run)
  let h = '<div class="setup sc"><div class="sc-card sc-about"><div class="sc-sub">' +
    '<b>The scout looks for work in your projects once a day</b> (07:00): red or flaky CI, stuck PRs, security alerts, production errors and slow endpoints. ' +
    'Each new finding becomes a proposal in the <a href="#" data-stag="scout">Board\u2019s Proposed column</a>. Nothing is planned or built until you confirm it.</div>' +
    '<details class="sc-howto" id="scoutAbout"' + (scoutAboutOpen ?? !runs.length ? ' open' : '') + '><summary>How it works</summary><ul>' +
    '<li><b>✓ Confirm</b> on a proposal opens a new chat that runs <code>/skill-1-plan</code> on it; then your usual flow: validation, Ready, ▶ Launch.</li>' +
    '<li><b>✕ Dismiss</b> archives it. The scout proposes it again only when it gets 2× worse.</li>' +
    '<li>A finding is proposed once. A proposal whose problem goes away before you confirm it (PR merged, alert closed, CI green) is archived as <i>resolved</i>. At most 15 wait per project.</li>' +
    '<li>It learns: a check is muted after you dismiss its last 5 proposals, a finding after 3 proposals you never confirmed (see <b>Checks</b> below).</li>' +
    '<li>Below: the last run step by step (click a step to see its proposals on the Board), earlier runs, setup on this Mac and the raw log.</li>' +
    '</ul><p class="hint">Guide: <code>' + esc(s.docs) + '</code></p></details></div>';

  // 1. status
  if (s.running) {
    const took = s.startedAt ? Math.max(0, Math.round((Date.now() - Date.parse(s.startedAt)) / 1000)) : null;
    const cur = ((s.current && s.current.projects) || []).flatMap((p) => p.steps || []).filter((x) => !x.secs).pop();
    h += '<div class="sc-card sc-status run"><div class="sc-big"><span class="sc-spin"></span>Running' + (took != null ? ' <span class="sc-time">' + scClock(took) + '</span>' : '') + '</div>' +
      '<div class="sc-sub">' + esc(cur ? cur.what + '…' : 'starting…') + ' You can close this panel: the run goes on.</div></div>';
  } else {
    const warns = last && last.warnings && last.warnings.length;
    const waiting = ctx.plans.filter((p) => p.status === 'proposed' && !p.archived).length;
    h += '<div class="sc-card sc-status' + (warns ? ' warn' : '') + '"><div class="sc-row"><div>' +
      (last ? '<div class="sc-big">' + (warns ? icon('warn') + last.warnings.length + ' check(s) failed' : icon('check') + 'Last run ok') + '</div>' +
        '<div class="sc-sub">' + esc(new Date(last.at).toLocaleString()) + ' · ' + esc(last.summary) + (s.installed ? ' · next ' + nextSeven() : '') + '</div>'
        : '<div class="sc-big">No run yet</div><div class="sc-sub">' + (s.installed ? 'First run ' + nextSeven() + ', or now.' : 'Finish the setup below, then run it.') + '</div>') +
      (waiting ? '<div class="sc-sub"><a href="#" data-stag="scout">' + waiting + ' proposal(s) wait for you on the Board →</a></div>' : '') +
      '</div><button class="primary" id="scoutRun"' + (!s.config ? ' disabled' : '') + '>' + icon('play') + 'Run now</button></div></div>';
  }

  // 2. the run: the live one, the picked one, or the newest of each project
  if (s.running && s.current) for (const r of s.current.projects) h += scoutRunCard(r, true);
  else {
    const pick = scoutPick && runs.find((r) => r.project + '@' + r.at === scoutPick);
    for (const r of pick ? [pick] : s.projects.map((p) => runs.find((r) => r.project === p.name)).filter(Boolean)) h += scoutRunCard(r, false);
  }

  // 3. what the scout learned: per check, what it found and what you did with its proposals
  const NAMES = { 'ci-red': 'Red CI', flaky: 'Flaky tests', 'stuck-prs': 'Stuck PRs', security: 'Security alerts', 'prod-errors': 'Production errors', 'slow-endpoints': 'Slow endpoints' };
  for (const p of s.projects) {
    const L = p.learn || { mutedChecks: {}, mutedKeys: {}, stats: {} }, runsBy = p.checkRuns || {};
    const checks = (p.checksOn || Object.keys(NAMES)).filter((c) => NAMES[c]);
    if (!Object.keys(runsBy).length && !Object.keys(L.stats || {}).length) continue;
    h += '<div class="sc-card"><div class="sc-head"><b>Checks' + (s.projects.length > 1 ? ' · ' + esc(p.name) : '') + '</b>' +
      '<span class="dim">what each check found, and what you did with its proposals</span></div><table class="sc-hist sc-checks"><thead><tr>' +
      '<th>Check</th><th title="Runs without a failure">Runs</th><th>Found</th><th>Proposed</th><th title="Confirmed" aria-label="Confirmed">' + icon('check', 'solo') + '</th><th title="Dismissed" aria-label="Dismissed">' + icon('x', 'solo') + '</th><th title="Resolved on its own" aria-label="Resolved on its own">' + icon('refresh', 'solo') + '</th><th></th></tr></thead><tbody>' +
      checks.map((c) => {
        const r = runsBy[c] || { runs: 0, found: 0, quiet: 0 }, st = (L.stats || {})[c] || {}, muted = (L.mutedChecks || {})[c];
        const note = muted ? '<span class="sc-mute" title="' + escA(muted) + '">' + icon('bellOff') + 'muted</span> <button class="mini" data-sunmute="check" data-p="' + escA(p.name) + '" data-v="' + escA(c) + '">Unmute</button>'
          : r.quiet >= 14 ? '<span class="dim" title="It still runs: a green check costs almost nothing">0 found in ' + r.quiet + ' runs</span>' : '';
        return '<tr' + (muted ? ' class="muted"' : '') + '><td data-stag="' + escA(c) + '" title="Open the Board with this check\u2019s proposals">' + esc(NAMES[c]) + '</td><td>' + r.runs + '</td><td>' + r.found + '</td><td>' + (st.proposed || 0) + '</td>' +
          '<td>' + (st.confirmed || 0) + '</td><td>' + (st.dismissed || 0) + '</td><td>' + (st.resolved || 0) + '</td><td>' + note + '</td></tr>';
      }).join('') + '</tbody></table>';
    const keys = Object.entries(L.mutedKeys || {});
    if (keys.length) h += '<div class="sc-mkeys"><b>' + icon('bellOff') + 'Muted findings</b><ul>' + keys.map(([k, v]) => '<li><span>' + esc(v.title) + ' <span class="dim">— ' + esc(v.why) + '</span></span>' +
      '<button class="mini" data-sunmute="key" data-p="' + escA(p.name) + '" data-v="' + escA(k) + '">Unmute</button></li>').join('') + '</ul></div>';
    h += '<p class="hint">A check is muted after you dismiss its last 5 proposals in a row; a finding after 3 proposals with no confirm. It still runs and counts. A confirm, or a proposal that resolves on its own, breaks the row.</p></div>';
  }

  // 4. earlier runs, a page at a time
  if (runs.length > 1) {
    const pages = Math.ceil(runs.length / SC_PAGE);
    scoutPage = Math.min(scoutPage, pages - 1);
    const shown = scoutPick || (runs[0].project + '@' + runs[0].at);
    h += '<div class="sc-card"><div class="sc-head"><b>Runs</b><span class="dim">' + runs.length + ' kept</span></div><table class="sc-hist">' +
      runs.slice(scoutPage * SC_PAGE, (scoutPage + 1) * SC_PAGE).map((r) => {
        const id = r.project + '@' + r.at;
        return '<tr data-srun="' + escA(id) + '"' + (id === shown ? ' class="on"' : '') + '><td>' + esc(new Date(r.at).toLocaleString()) + '</td>' +
          (s.projects.length > 1 ? '<td>' + esc(r.project) + '</td>' : '') +
          '<td>' + (r.made || []).length + ' new</td><td>' + (r.resolved || []).length + ' resolved</td>' +
          '<td>' + ((r.warnings || []).length ? '<span class="bad">' + icon('warn') + r.warnings.length + '</span>' : '<span class="okc">' + icon('check', 'solo') + '</span>') + '</td></tr>';
      }).join('') + '</table>' +
      (pages > 1 ? '<div class="sc-pager"><button class="mini" data-spage="-1"' + (scoutPage ? '' : ' disabled') + '>‹ Newer</button><span class="dim">' +
        (scoutPage + 1) + ' / ' + pages + '</span><button class="mini" data-spage="1"' + (scoutPage < pages - 1 ? '' : ' disabled') + '>Older ›</button></div>' : '') + '</div>';
  }

  // 4. setup: one line when every step is done
  const steps = [];
  const step = (ok, text, cmd, note) => steps.push({ ok, html: '<div class="sstep ' + (ok ? 'ok' : 'todo') + '"><span>' + icon(ok ? 'check' : 'circle', 'solo') + '</span><div>' + text +
    (!ok && cmd ? '<div class="scmd"><code>' + esc(cmd) + '</code><button class="mini" data-scopy="' + escA(cmd) + '">Copy</button></div>' : '') +
    (!ok && note ? '<div class="hint">' + note + '</div>' : '') + '</div></div>' });
  step(s.config, 'Config file <code>' + esc(s.configPath) + '</code>', 'cp ' + s.example + ' ' + s.configPath, 'Then edit it: one entry per project, keyed by its dashboard name.');
  for (const p of s.projects) {
    step(p.registered, '<b>' + esc(p.name) + '</b> is on the dashboard', '', 'Add it in ⚙ settings, with the same name as in the config.');
    if (p.aws) step(p.aws.ok, '<b>' + esc(p.name) + '</b>: AWS profile <code>' + esc(p.aws.profile) + '</code>', 'aws configure --profile ' + p.aws.profile,
      'Paste the access key of the read-only scout user (guide → Read-only AWS access). Never a root or admin profile.');
  }
  if (s.mac) step(s.installed, 'Daily job at 07:00 (launchd)', 'node ' + s.script + ' --install');
  if (s.mac) step(s.notifier, 'Notifications open this page when clicked (optional)', 'npm run build-app (Shipyard, with its icon) or brew install terminal-notifier', 'Without one of them, a click on a scout notification opens Script Editor.');
  const missing = steps.filter((x) => !x.ok).length;
  h += '<details class="sc-card sc-fold"' + (missing ? ' open' : '') + '><summary>' + (missing ? icon('circle') + 'Setup: ' + missing + ' step(s) left' : icon('check') + 'Setup on this Mac: all ' + steps.length + ' steps done') + '</summary>' +
    steps.map((x) => x.html).join('') + '<p class="hint">Guide: <code>' + esc(s.docs) + '</code></p></details>';

  // 5. the raw log, for reading by hand
  h += '<details class="sc-card sc-fold" id="scoutRaw"' + (scoutRawOpen ? ' open' : '') + '><summary>Raw log <span class="dim">' + esc(s.logPath) + ' · last 200 lines</span></summary>' +
    '<pre class="slog" id="scoutLog" tabindex="0" aria-label="Scout log">' + esc(s.log || 'No runs yet.') + '</pre></details></div>';

  const body = byId('logbody');
  const top = body.scrollTop;
  body.innerHTML = h;
  body.scrollTop = top;
  const lg = byId('scoutLog'); lg.scrollTop = lg.scrollHeight;
  byId('scoutRaw').addEventListener('toggle', (e) => { scoutRawOpen = e.target.open; });
  byId('scoutAbout').addEventListener('toggle', (e) => { scoutAboutOpen = e.target.open; });
  body.querySelectorAll('[data-scopy]').forEach((b) => b.addEventListener('click', async () => {
    const ok = await copyText(b.dataset.scopy);
    b.textContent = ok ? 'Copied' : 'Copy failed';
    setTimeout(() => { b.textContent = 'Copy'; }, 1500);
  }));
  body.querySelectorAll('[data-sopen]').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault(); e.stopPropagation();
    closeLog();
    if (ctx.boardOn) openFromBoard(a.dataset.sopen);
    else { ctx.selected = a.dataset.sopen; renderList(); renderDetail(true); }
  }));
  body.querySelectorAll('[data-stag]').forEach((el) => el.addEventListener('click', (e) => {
    if (e.target.closest('[data-sopen]')) return;
    e.preventDefault(); boardWithTag(el.dataset.stag);
  }));
  body.querySelectorAll('[data-sunmute]').forEach((el) => el.addEventListener('click', async () => {
    const r = await post('/api/scout/unmute', { project: el.dataset.p, [el.dataset.sunmute]: el.dataset.v });
    if (r.ok) renderScout();
  }));
  body.querySelectorAll('[data-srun]').forEach((el) => el.addEventListener('click', () => { scoutPick = el.dataset.srun; renderScout(); }));
  body.querySelectorAll('[data-spage]').forEach((el) => el.addEventListener('click', () => { scoutPage += +el.dataset.spage; renderScout(); }));
  byId('scoutRun')?.addEventListener('click', async () => { const r = await post('/api/scout/run', {}); if (r.ok) { scoutPick = null; renderScout(); } });
  // while it runs, follow it; when it ends, the new proposals come onto the board
  if (s.running) setTimeout(renderScout, 1500);
  else if (scoutWasRunning) refresh();
  scoutWasRunning = s.running;
}
let scoutRawOpen = false;
let scoutAboutOpen = null;   // null: open until the first run, then folded; after a click, what you chose
