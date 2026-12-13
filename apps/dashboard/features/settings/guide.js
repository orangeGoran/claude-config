import { setReview } from '../../page/js/shell/view.js';
let ctx;
let byId, esc, escA, projLook, syncUrl, ckGroups, routerState, chatNoPlan, syncChat, drawHdTabs, drawSessionTabs, renderChecklist, groupOffer, refresh, hueHex, PROJ_HUES, autoShort, copyText, answer, openLauncherSetup, closeLog, startTour;
/** Wires the setup guide to the page. */
export function initGuide(operations) {
  ctx = operations;
  ({ byId, esc, escA, projLook, syncUrl, ckGroups, routerState, chatNoPlan, syncChat, drawHdTabs, drawSessionTabs, renderChecklist, groupOffer, refresh, hueHex, PROJ_HUES, autoShort, copyText, answer, openLauncherSetup, closeLog, startTour } = operations);
  setInterval(recheckGuide, 5000);
  addEventListener('focus', recheckGuide);
byId('onbsteps').addEventListener('click', (e) => {
  const s = e.target.closest('[data-step]');
  if (s) { onbStep = +s.dataset.step; renderGuide(); }
});
byId('onbback').addEventListener('click', () => { onbStep = Math.max(0, onbStep - 1); renderGuide(); });
byId('onbnext').addEventListener('click', () => {
  if (onbStep === ONB_STEPS.length - 1) { closeGuide(); return startTour(); }
  onbStep++; renderGuide();
});
byId('onbskip').addEventListener('click', closeGuide);
byId('onb').addEventListener('click', (e) => { if (e.target === byId('onb')) closeGuide(); });
// returning users come to add a repo: open on "Pick a project" (step 1 "How it works" is one click back)
byId('guidebtn').addEventListener('click', () => openGuide(1));
}
// --- setup guide: what it does (demo) → pick a project; then a tour of the real screen ---
// Machine checks stay out of sight unless one fails: a list of green ticks is a screen
// with nothing to do on it.
const ONB_STEPS = ['How it works', 'Pick a project'];
let onbStep = 0, onbData = null, onbScan = null, onbScanDir = '', onbScanErr = '', onbCopies = [];
export const guideState = { demoScene: 0 };
let onbPaintedStep = -1;
export const onbOpenCards = new Set();   // project roots whose row is expanded (the left list opens one with its guide link)
const CHECK_SVG = '<svg viewBox="0 0 16 16"><path d="M3 8.5l3.2 3.2L13 4.5" fill="none" stroke="currentColor" ' +
  'stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const mark = (c) => '<span class="mk ' + (c.ok ? 'ok' : c.required ? 'bad' : 'warn') + '">' + (c.ok ? CHECK_SVG : '') + '</span>';
// the open plan's project color as a band on top of the view `vw` (shell/view.js)
export function markDetailProject(name, vw = ctx.view) {
  const d = vw.root;
  d.classList.toggle('pcx', !!name);
  d.style.removeProperty('--ph'); d.style.removeProperty('--pc');
  if (name) { const [k, v] = projLook(name).style.split(':'); d.style.setProperty(k, v); }
}
// with a group, the empty area shows its checklist (renderChecklist); `byUser` is true when the owner asked for it
// (all projects: the group picked last; a group pick: that group; a single-project pick: no checklist). It draws into the
// view `vw` (shell/view.js)
export function renderEmptyDetail(byUser, vw = ctx.view) {
  ctx.scopeKey = null;   // a plan opened again after this is checked against the pick again
  syncUrl();
  markDetailProject(null, vw);
  const pickGroup = ctx.projScope.startsWith('group:') ? ctx.projScope.slice(6) : null;
  if (pickGroup) ctx.checkGroup = pickGroup;
  // with two panes, an empty pane shows the checklist only when the owner asked for it; then it covers the other pane
  const two = (ctx.panes?.count() || 1) > 1;
  const checklist = !ctx.boardOn && ckGroups(ctx.state).length && (!ctx.projScope || pickGroup) && (!two || !!byUser || document.body.classList.contains('paneone'));
  document.body.classList[checklist && two ? 'add' : 'remove']('paneone');
  // a group checklist keeps its conductor or lead chat (renderChecklist shows it); else the chat area is hidden
  // on Insights the right area is hidden: its chat stream closes too
  if (!checklist || routerState.pageNow === 'insights' || (ctx.ch && !chatNoPlan(ctx.ch.p))) syncChat(null);
  drawHdTabs(null);
  drawSessionTabs();
  setReview(vw, false);
  const d = vw.root;
  if (checklist) {
    // the checklist stays on screen while its next answer loads: only a first paint shows "loading…"
    if (!(d.firstElementChild && d.firstElementChild.classList.contains('ckmain'))) {
      d.innerHTML = '<div class="ckmain"><span class="dim">loading…</span></div>';
      d._ck = null;
    }
    renderChecklist(byUser);
    return;
  }
  d._ck = null;
  // two or more projects of one client without a group: say what a group is for and where to make one
  const canGroup = ctx.state.some((s) => groupOffer(s.client, ctx.state));
  d.innerHTML = ctx.state.length ? '<span class="dim">Select a plan on the left.</span>' + (canGroup
    ? '<div class="ck-tip"><b>Tip:</b> repos that work on one product can share one checklist: what needs you, what waits, ' +
      'and the goals of the product. Click <b>＋ Group these repos</b> next to a client name on the left.</div>' : '')
    : '<div class="welcome"><h2>Hand off the work. Review the result.</h2><p>Describe a change in a plan ' +
      'file. Claude Code implements and tests it in the background. You come back to a diff.</p>' +
      '<button class="primary" data-guide="">Get started</button></div>';
  d.querySelectorAll('[data-guide]').forEach((el) => el.addEventListener('click', () => openGuide(0)));
}
export function openGuide(step) {
  onbStep = step || 0; onbPaintedStep = -1;
  guideState.demoScene = 0;
  byId('onb').classList.add('open');
  renderGuide();
  loadGuide(false);
}
export function closeGuide() {
  byId('onb').classList.remove('open');
  try { sessionStorage.setItem('dash-guide-closed', '1'); } catch {}
  refresh();
}
// quiet: a background re-check — repaint only when a check changed, and never while
// the user is typing in one of the guide's inputs
async function loadGuide(rescan, quiet) {
  const scanUrl = '/api/scan' + (onbScanDir ? '?dir=' + encodeURIComponent(onbScanDir) : '');
  const before = JSON.stringify([onbData, onbScan, onbScanErr]);
  try {
    const [o, sc] = await Promise.all([
      fetch('/api/onboarding').then((r) => r.json()),
      rescan || !onbScan ? fetch(scanUrl).then((r) => r.json()) : null,
    ]);
    onbData = o;
    if (sc && sc.error) onbScanErr = sc.error;
    else if (sc) { onbScan = sc; onbScanErr = ''; }
  } catch (e) { if (!quiet) onbScanErr = 'Could not reach the server: ' + e; }
  if (!byId('onb').classList.contains('open')) return;
  if (quiet && (before === JSON.stringify([onbData, onbScan, onbScanErr])
    || byId('onbbody').contains(document.activeElement) && document.activeElement.tagName === 'INPUT')) return;
  renderGuide();
}
// A fix made in another window (a pasted prompt, an edited settings.json) has to show
// up here without a click on "Check again".
let guideBusy = false;
async function recheckGuide() {
  if (guideBusy || onbStep !== 1 || document.hidden || !byId('onb').classList.contains('open')) return;
  guideBusy = true;
  try { await loadGuide(true, true); } finally { guideBusy = false; }
}
// every copyable string goes through an index, so no text has to survive an attribute
const cp = (t) => { onbCopies.push(t); return onbCopies.length - 1; };
const cmdRow = (t) => '<div class="cmdrow"><code>' + esc(t) + '</code><button class="sm" data-cp="' + cp(t) + '">Copy</button></div>';
function checkHtml(c, projName, root) {
  let h = '<div class="ck">' + mark(c) + '<div class="bd"><span class="lb">' + esc(c.label) + '</span>' +
    (c.required ? '' : '<span class="opt-tag">optional</span>') +
    (c.detail ? '<span class="dt">' + esc(c.detail) + '</span>' : '');
  if (!c.ok) {
    h += '<div class="why">' + esc(c.why || '') + '</div><div class="fix">';
    if (c.fixCmd) h += cmdRow(c.fixCmd);
    if (c.fixPrompt) h += '<details class="pr" data-pk="' + escA((root || '') + '|' + c.label) + '"><summary>Prompt for Claude Code, run in this repo ' +
      '<button class="sm" data-cp="' + cp(c.fixPrompt) + '">Copy prompt</button></summary>' +
      '<div class="promptbox">' + esc(c.fixPrompt) + '</div></details>';
    if (c.action === 'launchers' && projName)
      h += '<button class="sm" data-lset="' + escA(projName) + '">Set up a launcher by hand</button>';
    h += '</div>';
  }
  return h + '</div></div>';
}
function projRow(p, registered) {
  const open = onbOpenCards.has(p.root);
  const missing = p.checks.filter((c) => !c.ok);
  const req = missing.filter((c) => c.required);
  const stateTxt = p.level === 'green' ? 'Ready'
    : p.level === 'amber' ? 'Ready · ' + missing.length + ' tip' + (missing.length === 1 ? '' : 's')
    : 'Needs ' + req.length + ' thing' + (req.length === 1 ? '' : 's');
  let h = '<div class="prow"><div class="prow-head" data-card="' + escA(p.root) + '">' +
    '<div style="flex:1;min-width:0"><div class="prow-name">' + esc(p.name) + '</div>' +
    '<div class="prow-path">' + esc(p.display) + '</div></div>' +
    '<span class="prow-state ' + p.level + '">' + (p.level === 'green' ? CHECK_SVG.replace('<svg', '<svg width="13" height="13"') : '') +
    stateTxt + '</span>' +
    (registered ? '<span class="dim" style="font-size:12px">added</span>'
      : '<button class="sm ' + (p.level === 'red' ? '' : 'primary') + '" data-add="' + escA(p.root) + '">Add</button>') +
    '<span class="dim" style="width:12px">' + (open ? '−' : '+') + '</span></div>';
  if (!open) return h + '</div>';
  h += '<div class="prow-body">' + p.checks.map((c) => checkHtml(c, registered ? p.name : null, p.root)).join('');
  h += '<div class="prow-actions">';
  if (!registered)
    h += '<input data-nm="' + escA(p.root) + '" value="' + escA(p.name) + '" aria-label="project name" title="project name">' +
      '<input data-cl="' + escA(p.root) + '" value="' + escA(p.client) + '" aria-label="client" title="client — groups projects in the sidebar">' +
      // the color it would get as the next project; sent only when changed, so it stays automatic otherwise
      '<input type="color" data-gc="' + escA(p.root) + '" value="' + hueHex(PROJ_HUES[ctx.state.length % PROJ_HUES.length]) +
        '" aria-label="project color" title="project color on cards and the plan header">' +
      '<input data-gs="' + escA(p.root) + '" maxlength="12" size="8" placeholder="' + escA(autoShort(p.name, p.client)) +
        '" aria-label="short tag" title="short tag on the plan cards — empty means automatic">';
  if (p.fixAll)
    h += '<button class="sm" data-cp="' + cp(p.fixAll) + '" title="one prompt covering every item above that Claude can fix">' +
      'Copy one prompt that fixes all of it</button>';
  if (registered) h += '<button class="sm" data-recheck="1">Check again</button>';
  return h + '</div></div></div>';
}
const DEMO = [
  ['You write a plan', 'A markdown file in the repo that says what to change and how to check it.'],
  ['Claude does the work', 'In the background: it edits, runs the tests and reviews itself. No prompts, no babysitting.'],
  ['You review the diff', 'You come back to finished code, ready for you to check and commit.'],
];
const demoHtml = () =>
  '<div class="demo"><div><div class="win s' + guideState.demoScene + '"><div class="win-bar">' +
  ['.plans/rate-limit-login.md', 'rate-limit-login', 'rate-limit-login'][guideState.demoScene] +
  '<span class="st"><i></i>' + ['draft', 'running', 'ready for review'][guideState.demoScene] + '</span></div>' +
  '<div class="scene' + (guideState.demoScene === 0 ? ' on' : '') + '">' +
    '<div class="ln h"># Plan: Rate-limit the login endpoint</div>' +
    '<div class="ln m">## Goal</div><div class="ln">Five attempts per minute per IP, then 429.</div>' +
    '<div class="ln m">## Steps</div><div class="ln">1. Add a guard in src/auth/</div>' +
    '<div class="ln">2. Apply it to POST /login</div><div class="ln">3. Test the 6th attempt fails</div></div>' +
  '<div class="scene' + (guideState.demoScene === 1 ? ' on' : '') + '">' +
    '<div class="ln m">reading the plan</div><div class="ln">create  src/auth/rate-limit.guard.ts</div>' +
    '<div class="ln">edit    src/auth/login.controller.ts</div><div class="ln">create  test/auth/rate-limit.spec.ts</div>' +
    '<div class="ln">run     pnpm test <span class="pass">48 passed</span></div>' +
    '<div class="ln">review  <span class="pass">no findings</span></div></div>' +
  '<div class="scene' + (guideState.demoScene === 2 ? ' on' : '') + '">' +
    '<div class="ln m">src/auth/login.controller.ts</div>' +
    '<div class="ln del">-  @Post("login")</div><div class="ln add">+  @Post("login") @UseGuards(RateLimitGuard)</div>' +
    '<div class="ln m">src/auth/rate-limit.guard.ts  (new)</div>' +
    '<div class="ln add">+  const LIMIT = 5, WINDOW_MS = 60_000;</div>' +
    '<div class="ln add">+  if (hits(ip) > LIMIT) throw new TooManyRequests();</div></div>' +
  '</div><div class="demo-nav"><button class="sm" data-scene="' + (guideState.demoScene + 2) % 3 + '"' +
    (guideState.demoScene === 0 ? ' disabled' : '') + ' aria-label="previous">‹</button>' + (guideState.demoScene + 1) + ' of 3' +
    (guideState.demoScene < 2 ? '<button class="sm nx" data-scene="' + (guideState.demoScene + 1) + '">Next: ' +
      DEMO[guideState.demoScene + 1][0] + ' ›</button>' : '') + '</div>' +
  '</div><div class="caps">' + DEMO.map((d, i) => '<button data-scene="' + i + '" class="' +
    (i === guideState.demoScene ? 'on' : '') + '"><b>' + (i + 1) + '. ' + d[0] + '</b><span>' + d[1] + '</span></button>').join('') +
  '</div></div>';
export function paintDemo() {
  const host = byId('demohost');
  if (!host) return;
  host.innerHTML = demoHtml();
  host.querySelectorAll('[data-scene]').forEach((el) => el.addEventListener('click', () => {
    guideState.demoScene = +el.dataset.scene; paintDemo();
  }));
}
// the reader moves the demo on — an autoplay kept turning the page before it was read
function startDemo() { paintDemo(); }
function renderGuide() {
  onbCopies = [];
  byId('onbsteps').innerHTML = ONB_STEPS.map((t, i) => '<span data-step="' + i + '" class="' +
    (i === onbStep ? 'on' : i < onbStep ? 'done' : '') + '"><b>' + (i + 1) + '</b>' + t + '</span>').join('');
  const d = onbData;
  const regd = d ? d.projects : [];
  let h = '', next = 'Continue', nextOff = false;
  if (onbStep === 0) {
    h += '<h2>Hand off the work. Review the result.</h2><p class="lead">Plans runs your Claude Code setup ' +
      'without you at the keyboard. You write down what to change, it does the work in the background, ' +
      'and you come back to code that is ready for review.</p><div id="demohost"></div>';
    const bad = d ? d.system.filter((c) => !c.ok) : [];
    if (bad.length) {
      const hard = bad.some((c) => c.required);
      h += '<div class="alert' + (hard ? '' : ' soft') + '"><p><b>' +
        (hard ? 'Fix this before your first run' : 'Optional, but worth doing') + '</b></p>' +
        bad.map((c) => checkHtml(c)).join('') + '</div>';
    }
    next = 'Get started';
  } else if (onbStep === 1) {
    h += '<h2>Which repo should Claude work in?</h2><p class="lead">These are the repos found next to this ' +
      'one. <b>Ready</b> ones can run plans now. For the others, open the row: each missing piece comes ' +
      'with a prompt you paste into Claude Code, and it sets it up for you.</p>';
    if (regd.length) h += '<h3>Added</h3>' + regd.map((p) => projRow(p, true)).join('');
    h += '<h3>Found in ' + (onbScan ? esc(onbScan.roots.join(', ')) : '…') + '</h3>';
    if (onbScanErr) h += '<p style="color:var(--bad)">' + esc(onbScanErr) + '</p>';
    if (!onbScan) h += '<p class="dim">Looking for repos…</p>';
    else if (!onbScan.candidates.length) h += '<p class="dim">Nothing new here.</p>';
    else h += onbScan.candidates.map((p) => projRow(p, false)).join('');
    h += '<div class="scanrow"><input id="scandir" placeholder="Look somewhere else, e.g. ~/code" value="' +
      escA(onbScanDir) + '"><button class="sm" id="scanbtn">Look</button></div>';
    nextOff = !regd.length;
    next = 'Show me around';
  }
  // a repaint must not close an open prompt, drop a typed name or jump the scroll
  const B0 = byId('onbbody'), top = onbStep === onbPaintedStep ? B0.scrollTop : 0;
  const openPk = new Set([...B0.querySelectorAll('details[open][data-pk]')].map((x) => x.dataset.pk));
  const typed = ['data-nm', 'data-cl'].flatMap((a) =>
    [...B0.querySelectorAll('[' + a + ']')].map((x) => [a, x.getAttribute(a), x.value]));
  B0.innerHTML = h;
  B0.querySelectorAll('details[data-pk]').forEach((x) => { if (openPk.has(x.dataset.pk)) x.open = true; });
  typed.forEach(([a, k, v]) => {
    const x = [...B0.querySelectorAll('[' + a + ']')].find((i) => i.getAttribute(a) === k);
    if (x) x.value = v;
  });
  B0.scrollTop = top;
  onbPaintedStep = onbStep;
  byId('onbback').style.visibility = onbStep ? '' : 'hidden';
  byId('onbnext').textContent = next;
  byId('onbnext').disabled = nextOff;
  byId('onbnext').title = nextOff ? 'Add a repo first' : '';
  if (onbStep === 0) startDemo();
  const B = byId('onbbody');
  B.querySelectorAll('[data-cp]').forEach((el) => el.addEventListener('click', async (e) => {
    e.preventDefault(); e.stopPropagation();
    const was = el.textContent, ok = await copyText(onbCopies[+el.dataset.cp]);
    el.textContent = ok ? 'Copied' : 'Copy failed — select it by hand';
    setTimeout(() => (el.textContent = was), 1600);
  }));
  B.querySelectorAll('input[data-gc]').forEach((el) => el.addEventListener('input', () => { el.dataset.touched = '1'; }));
  B.querySelectorAll('[data-card]').forEach((el) => el.addEventListener('click', () => {
    const k = el.dataset.card;
    onbOpenCards.has(k) ? onbOpenCards.delete(k) : onbOpenCards.add(k);
    renderGuide();
  }));
  B.querySelectorAll('[data-add]').forEach((el) => el.addEventListener('click', async (e) => {
    e.stopPropagation();   // the button sits in the row header, which toggles on click
    const root = el.dataset.add;
    const cand = onbScan.candidates.find((c) => c.root === root);
    // a collapsed row has no inputs — add it under the suggested name and client
    const val = (attr, dflt) => {
      const inp = [...B.querySelectorAll('[' + attr + ']')].find((x) => x.getAttribute(attr) === root);
      return inp ? inp.value.trim() : dflt;
    };
    el.disabled = true; el.textContent = 'Adding…';
    const r = await answer(await fetch('/api/add-project', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ root, name: val('data-nm', cand.name), client: val('data-cl', cand.client),
        plansDir: cand.plansDir, short: val('data-gs', ''),
        color: B.querySelector('[data-gc="' + CSS.escape(root) + '"][data-touched]')?.value || '' }) }));
    if (!r.ok) { alert(r.output); el.disabled = false; el.textContent = 'Add'; return; }
    onbScan.candidates = onbScan.candidates.filter((c) => c.root !== root);
    await loadGuide(false);
    refresh();
  }));
  B.querySelectorAll('[data-lset]').forEach((el) => el.addEventListener('click', () => {
    byId('onb').classList.remove('open');
    openLauncherSetup(el.dataset.lset, () => { closeLog(); openGuide(onbStep); });
  }));
  B.querySelectorAll('[data-recheck]').forEach((el) => el.addEventListener('click', () => loadGuide(true)));
  const sb = byId('scanbtn');
  if (sb) {
    const go = () => { onbScanDir = byId('scandir').value.trim(); onbScan = null; renderGuide(); loadGuide(true); };
    sb.addEventListener('click', go);
    byId('scandir').addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  }
}
