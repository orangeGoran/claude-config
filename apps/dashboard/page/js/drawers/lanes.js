import { icon, setIconText } from '../icons.js';
let ctx;
let byId, find, escA, esc, inline, projLook, starting, inLine, ago, picked, renderBar, renderList, closeLog, renderDetail, copyText, setBack, drawScopeBtn;
/** Sets the page operations for the lanes drawer. */
export function initLanes(operations) {
  ctx = operations;
  ({ byId, find, escA, esc, inline, projLook, starting, inLine, ago, picked, renderBar, renderList, closeLog, renderDetail, copyText, setBack, drawScopeBtn } = ctx);
}
// suggest-batch: deterministic lane analysis (plan-lanes.mjs), rendered in the drawer as grouped lists.
// The last run per scope ('*' = all projects, else a project name) stays in localStorage together with
// the plans you ticked (none by default), so reopening shows it at once. Re-run fetches a fresh analysis and clears the ticks.
let lanesRuns = {};
export let lanesAllBusy = false;   // an all-projects request (/api/lanes-all) is on its way: ⚡ All stays disabled
try { lanesRuns = JSON.parse(localStorage.getItem('dash-lanes') || '{}'); } catch {}
const saveLanes = () => { try { localStorage.setItem('dash-lanes', JSON.stringify(lanesRuns)); } catch {} };
const lanesTitle = (scope) => 'suggested launch batch — ' + (scope === '*' ? 'all projects' : scope);
// inline() turns #123 into a link to the repo of the plan opened last, and a link inside the
// clickable subtitle would also unfold it: the subtitle shows the text only
function noLinks(html) {
  const d = document.createElement('div');
  d.innerHTML = html;
  d.querySelectorAll('a').forEach((a) => a.replaceWith(a.textContent));
  return d.innerHTML;
}
// one plan of a recommended batch; plans started or archived since the run can no longer be ticked
function laneRowHtml(projName, b, run) {
  const k = projName + '/' + b.slug, pl = find(k), v = b.validation || {};
  const gone = !pl ? 'no longer listed' : pl.live || pl.worktree ? 'already started' : '';
  const areas = b.areas || [];
  // the skill takes the plan file as its argument, so bake it into the copied command
  const vcmd = '/skill-auto-validate-plan ' + (b.file || '.plans/' + b.slug + '.md');
  return '<div class="lrow' + (gone ? ' gone' : '') + '">' +
    '<input type="checkbox" aria-label="queue this plan" data-bpick="' + escA(k) + '" data-bproj="' + escA(projName) + '"' +
    (!gone && (run.on || []).includes(k) ? ' checked' : '') + (gone ? ' disabled' : '') + '>' +
    '<div class="t">' + (gone ? '<span class="lname">' : '<span class="plink lname" data-open="' + escA(k) + '">') + esc(b.slug) + '</span>' +
    // the title as a one-line subtitle; a click unfolds the full title and the summary
    (pl && (pl.title || pl.summary) ? '<div class="lsubt" role="button" tabindex="0" aria-expanded="false" data-lexp>' +
      (pl.title ? noLinks(inline(pl.title)) : 'details') + '</div>' : '') +
    (pl && pl.summary ? '<div class="ldesc">' + esc(pl.summary) + '</div>' : '') +
    '<div class="lmeta">' +
    (gone ? '<span class="chip live">' + gone + '</span>'
      : (v.claude || v.codex)
        ? '<span class="chip ok">' + icon('check') + 'validated ' + (v.claude || 0) + '× claude · ' + (v.codex || 0) + '× codex</span>'
        : '<span class="chip warn copycmd" data-copy="' + escA(vcmd) + '" title="click to copy: ' + escA(vcmd) + '">not validated · copy command</span>') +
    // the watcher can start a waiting plan by itself while this plan runs on the same files
    (b.sharesWithWaiting || []).map((w) => '<span class="chip warn" title="' +
      escA((w.files || []).join(', ') + '; starts by itself when: ' + (w.conditions || []).join('; ')) + '">!! shares ' +
      (w.files || []).length + ' file(s) with waiting ' + esc(w.slug) + '</span>').join('') +
    '<span class="lareas" title="' + escA(areas.join(', ')) + '">' +
    esc(areas.slice(0, 3).join(' · ') || 'no areas') + (areas.length > 3 ? ' +' + (areas.length - 3) + ' more' : '') + '</span>' +
    '</div></div></div>';
}
// one project as a grouped card: header with a select-all tick, the batch rows, then folded extras
function laneCardHtml(p, run) {
  const look = escA(projLook(p.name).style);
  if (p.error) return '<div class="lcard pcx" style="' + look + '"><div class="lhead"><b>' + esc(p.name) + '</b></div>' +
    '<div class="lnote">' + icon('warn') + esc(p.error) + '</div></div>';
  // a plan that is starting or waits in the launch line (the gate holds it) is no suggestion any more:
  // it leaves the batch and shows under In flight, also in an analysis saved before its launch
  const launching = (b) => { const pl = find(p.name + '/' + b.slug); return !!pl && (starting(pl) || inLine(pl)); };
  const all = p.recommendedBatch || [];
  const batch = all.filter((b) => !launching(b));
  const multi = (p.lanes || []).filter((l) => (l.members || []).length > 1);
  const fl = [...all.filter(launching).map((b) => {
    const pl = find(p.name + '/' + b.slug);
    return { slug: b.slug, autoRunStatus: starting(pl) ? 'starting' : 'in the launch line' };
  }), ...(p.inFlight || []).filter((f) => !all.some((b) => b.slug === f.slug && launching(b)))];
  const link = (s) => '<span class="plink" data-open="' + escA(p.name + '/' + s) + '">' + esc(s) + '</span>';
  let h = '<div class="lcard pcx" style="' + look + '"><div class="lhead">' +
    (batch.length ? '<input type="checkbox" aria-label="select all plans of ' + escA(p.name) + '" data-ball="' + escA(p.name) + '">' : '') +
    '<div class="lhtx"><b>' + esc(p.name) + '</b><span class="lstat">' + p.schedulableCount + ' ready · ' + p.laneCount +
    ' lanes · up to ' + p.maxParallel + ' in parallel' + (p.waitingCount > 0 ? ' · ' + esc(String(p.waitingCount)) + ' waiting' : '') +
    '</span></div></div>';
  h += batch.length ? batch.map((b) => laneRowHtml(p.name, b, run)).join('') : '<div class="lnote">Nothing to start right now.</div>';
  if (multi.length)
    h += '<details class="lmore" open><summary>One at a time — same files (' + multi.length + ')</summary><ul>' +
      multi.map((l) => '<li><span class="dim">' + esc(l.label || 'lane ' + l.lane) + ':</span> ' +
        (l.members || []).map((m) => link(m.slug || m)).join(' → ') + '</li>').join('') + '</ul></details>';
  if (fl.length)
    h += '<details class="lmore"><summary>In flight / awaiting review (' + fl.length + ')</summary><ul>' +
      fl.map((f) => '<li>' + link(f.slug) + ' <span class="dim">— ' +
        esc((f.autoRunStatus || '').split(/[.—]/)[0].trim()) + '</span></li>').join('') + '</ul></details>';
  // plans with a Waits for line the watcher has not seen met: never in the batch, the watcher starts them
  const wt = p.waiting || [];
  if (wt.length)
    h += '<details class="lmore"><summary>Waiting for a condition (' + wt.length + ')</summary><ul>' +
      wt.map((w) => '<li>' + link(w.slug) + ' <span class="dim">— ' + esc((w.conditions || []).join('; ')) + '</span>' +
        (w.note ? '<div class="dim">' + esc(w.note) + '</div>' : '') + '</li>').join('') + '</ul></details>';
  return h + '</div>';
}
function renderLanes(scope) {
  const run = lanesRuns[scope];
  const idle = [];
  let cards = '';
  for (const p of run.projects) {
    const empty = !p.error && !(p.recommendedBatch || []).length && !(p.inFlight || []).length && !(p.waiting || []).length &&
      !(p.lanes || []).some((l) => (l.members || []).length > 1);
    if (empty && scope === '*') idle.push(p.name);
    else cards += laneCardHtml(p, run);
  }
  byId('logbody').innerHTML = '<div class="lanes">' +
    '<div class="lbar"><div class="lsum"><b id="lcount"></b><span class="lsub">analyzed ' + ago(run.at) + '</span></div>' +
    '<button id="lrerun" title="Analyze the backlog again. Your ticks are cleared.">' + icon('refresh') + 'Re-run</button>' +
    '<button class="primary" id="queueAll"></button></div>' +
    cards + (idle.length ? '<p class="lidle">Nothing to start in ' + idle.map(esc).join(', ') + '.</p>' : '') + '</div>';
  wireLanes(scope);
}
// queues the ticked plans (keys "<project>/<slug>") and closes the drawer
function queueBatches(keys) {
  for (const k of keys) {
    const pl = find(k);
    if (pl && !pl.live && !pl.worktree && !starting(pl) && !inLine(pl) && !pl.hold) picked.add(pl.key);
  }
  renderBar(); renderList(); closeLog();
}
// clicks inside the drawer: open a plan, copy a command, tick plans, queue the ticked ones, re-run
function wireLanes(scope) {
  const run = lanesRuns[scope], body = byId('logbody');
  const boxes = [...body.querySelectorAll('[data-bpick]')].filter((el) => !el.disabled);
  const relabel = () => {
    const n = boxes.filter((el) => el.checked).length, all = byId('queueAll');
    byId('lcount').textContent = boxes.length ? n + ' of ' + boxes.length + ' plans selected' : 'No plans can start now';
    setIconText(all, 'check', n && n === boxes.length && n > 1 ? 'Queue all ' + n : 'Queue ' + n);
    all.disabled = !n;
    body.querySelectorAll('[data-ball]').forEach((el) => {
      const mine = boxes.filter((b) => b.dataset.bproj === el.dataset.ball), on = mine.filter((b) => b.checked).length;
      el.disabled = !mine.length;
      el.checked = !!mine.length && on === mine.length;
      el.indeterminate = on > 0 && on < mine.length;
    });
  };
  const remember = () => {
    const on = new Set(run.on || []);
    for (const el of boxes) el.checked ? on.add(el.dataset.bpick) : on.delete(el.dataset.bpick);
    run.on = [...on]; saveLanes(); relabel();
  };
  boxes.forEach((el) => el.addEventListener('change', remember));
  body.querySelectorAll('[data-ball]').forEach((el) => el.addEventListener('change', () => {
    for (const b of boxes) if (b.dataset.bproj === el.dataset.ball) b.checked = el.checked;
    remember();
  }));
  body.querySelectorAll('[data-lexp]').forEach((el) => {
    const flip = () => el.setAttribute('aria-expanded', el.closest('.lrow').classList.toggle('open'));
    el.addEventListener('click', flip);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } });
  });
  body.querySelectorAll('[data-open]').forEach((el) =>
    el.addEventListener('click', () => {
      const k = el.dataset.open;
      if (!find(k)) return; // e.g. archived plans no longer listed
      ctx.selected = k; ctx.tabPreviewNext = true; renderList(); renderDetail(true); // drawer stays open for browsing
    }));
  body.querySelectorAll('[data-copy]').forEach((el) =>
    el.addEventListener('click', async () => {
      if (el.dataset.busy) return;
      const was = el.textContent, cmd = el.dataset.copy;
      el.dataset.busy = '1';
      const ok = await copyText(cmd);
      if (ok) setIconText(el, 'check', 'copied');
      else {
        el.textContent = cmd;               // show the real command so ⌘C grabs it
        const r = document.createRange(); r.selectNodeContents(el);
        const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
      }
      setTimeout(() => { el.textContent = was; delete el.dataset.busy; }, 1600);
    }));
  byId('queueAll').addEventListener('click', () => queueBatches(boxes.filter((el) => el.checked).map((el) => el.dataset.bpick)));
  byId('lrerun').addEventListener('click', () => openLanes(scope, true));
  relabel();
}
// opens the drawer for one project or for all ('*'). Shows the remembered run unless fresh is set.
// For all projects the server refuses until each project has a lane checker; then a dialog gives the prompt that adds them.
// Plans in different repos never share files, so the batches of all projects just add up.
async function openLanes(scope, fresh) {
  ctx.logKey = null;
  setBack(null);
  const title = lanesTitle(scope);
  setIconText(byId('logtitle'), 'bolt', title);
  byId('logpane').classList.add('open');
  if (lanesRuns[scope] && !fresh) return renderLanes(scope);
  byId('logbody').textContent = 'analyzing plan backlog…';
  if (scope === '*') { lanesAllBusy = true; drawScopeBtn(); }
  let d;
  try { d = await (await fetch(scope === '*' ? '/api/lanes-all' : '/api/lanes?project=' + encodeURIComponent(scope))).json(); }
  catch (e) { d = { error: String(e) }; }
  // a project request that ends first leaves the all-projects flag set
  finally { if (scope === '*') lanesAllBusy = false; drawScopeBtn(); }
  // the drawer may show something else by now: then keep a good result, show nothing
  const here = byId('logtitle').textContent === title && byId('logpane').classList.contains('open');
  if (d.missing) {
    if (!here) return;
    closeLog();
    setIconText(byId('seldlgt'), 'warn', 'Can’t suggest a batch for all projects');
    const note = byId('seldlgnote');
    note.textContent = d.missing.map((m) => m.name).join(', ') + (d.missing.length === 1 ? ' has' : ' have') +
      ' no lane checker (.claude/scripts/plan-lanes.mjs), so the dashboard can’t tell which plans can run in parallel. ' +
      'Copy this prompt into Claude Code to add ' + (d.missing.length === 1 ? 'it' : 'them') + ', then click ⚡ All again.';
    note.hidden = false;
    byId('seldlgbody').textContent = d.prompt;
    return byId('seldlg').showModal();
  }
  if (d.error) { if (here) setIconText(byId('logbody'), 'warn', d.error); return; }
  lanesRuns[scope] = { at: Date.now(), projects: scope === '*' ? d.projects : [{ ...d, name: scope }], on: [] };
  saveLanes();
  if (here) renderLanes(scope);
}
export const openSuggest = (projName) => projName && openLanes(projName);
// a project pick asks for that project's batch; all projects and a group pick ask for all projects (no group endpoint)
export const openSuggestAll = () => {
  if (byId('suggestAll').disabled) return;
  if (ctx.projScope && !ctx.projScope.startsWith('group:')) openLanes(ctx.projScope);
  else if (!lanesAllBusy) openLanes('*');
};
