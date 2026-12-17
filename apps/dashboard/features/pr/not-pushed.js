import { icon } from '../../page/js/icons.js';
let ctx;

export function initNotPushed(operations) {
  ctx = operations;
  setInterval(localTick, 3000);
}

async function loadLocal(p) {
  if (!(p.pr ? p.worktree : ctx.localOnly(p))) return false;
  const L = ctx.prLocal[p.key];
  let r;
  try {
    r = await (await fetch('/api/local?project=' + encodeURIComponent(p.project) + '&slug=' + encodeURIComponent(p.slug) +
      '&since=' + (L ? L.sig : ''))).json();
  } catch { return false; }
  if (r.same) return false;
  const live = r.ok && !r.none;
  const pr = live ? ctx.parseDiff(r.vsPr) : [], base = live ? ctx.parseDiff(r.vsBase) : [];
  for (const f of [...pr, ...base]) {
    f.src = 'local';
    // a submodule is a folder on disk: its diff is the whole story, there is no file to read
    if (f.hunks.length && f.hunks.every((h) => h.lines.every((l) => l[3].startsWith('Subproject commit')))) { f.full = null; f.fullErr = ''; }
  }
  const fresh = L ? L.fresh : {}, before = {};
  if (L) for (const f of L.pr) before[f.path] = f.hash;
  if (L) for (const f of pr) if (before[f.path] !== f.hash) fresh[f.path] = Date.now();
  ctx.prLocal[p.key] = { sig: r.sig, d: r, pr, base, fresh };
  return true;
}
const localCmpOf = (L) => (L.d.baseError ? 'pr' : ctx.localCmp);   // no base to compare with: vs PR
const localOn = (L) => !!(L && L.d.ok && !L.d.none && (L.d.ahead || L.d.dirty || L.pr.length));
// where each file's changes are: 'local' (only here), 'both' (in the PR, changed again here), 'pr'
function viewFiles(p, df) {
  const L = ctx.prLocal[p.key];
  if (!p.pr) return L && L.d.ok && !L.d.none ? L.base.map((f) => { f.where = null; return f; }) : [];
  if (!localOn(L)) { for (const f of df.files) f.where = null; return df.files; }
  const inPr = new Set(df.files.map((f) => f.path)), inLocal = new Set(L.pr.map((f) => f.path));
  const where = (f) => { f.where = inLocal.has(f.path) ? (inPr.has(f.path) ? 'both' : 'local') : 'pr'; return f; };
  // Only PR is what GitHub has: a file changed again here still shows the PR's own diff
  if (ctx.localShow === 'pr') return df.files.map(where);
  const list = (localCmpOf(L) === 'base' ? L.base : [...L.pr, ...df.files.filter((f) => !inLocal.has(f.path))]).map(where);
  return ctx.localShow === 'local' ? list.filter((f) => f.where !== 'pr') : list;
}
const plural = (k, one, many) => k + ' ' + (k === 1 ? one : many);
function localStrip(p) {
  const L = ctx.prLocal[p.key];
  if (!L || L.d.none) return '';
  const d = L.d;
  if (!d.ok) return '<div class="lstrip"><span class="lwarn">' + icon('warn') + 'Could not read the worktree: ' + ctx.esc(d.output || d.error || '') + '</span></div>';
  if (d.chat) {
    const n = L.base.length;
    return '<div class="lstrip"><span class="ldot' + (d.agentBusy ? ' live' : '') + '"></span><span><b>This chat changed ' + plural(n, 'file', 'files') +
      '</b> in the repo root' + (d.dirty ? ' (' + d.dirty + ' not committed)' : '') + ', compared with ' + ctx.esc(d.base) + ', the last commit on ' +
      ctx.esc(d.branch) + ' before the chat started. A change made only with a shell command is not in the list.</span></div>';
  }
  if (d.noPr) {
    const parts = [d.ahead && plural(d.ahead, 'commit', 'commits'), d.dirty && plural(d.dirty, 'file', 'files') + ' not committed'].filter(Boolean);
    return '<div class="lstrip"><span class="ldot' + (p.live ? ' live' : '') + '"></span><span><b>No PR yet:</b> ' +
      ctx.esc(parts.join(' + ') || 'no changes') + ' on ' + ctx.esc(d.branch) + ', compared with ' + ctx.esc(d.base) +
      (p.live ? ' <span class="dim">· the run is working</span>' : '') + '</span>' +
      (d.branch !== d.wanted ? '<span class="lwarn">' + icon('warn') + 'The worktree is on ' + ctx.esc(d.branch) + ', not ' + ctx.esc(d.wanted) + '.</span>' : '') + '</div>';
  }
  const has = localOn(L), off = d.branch !== d.wanted;
  if (!has && !d.behind && !off) return '';
  const working = d.agentBusy || p.live;
  const parts = [d.ahead && plural(d.ahead, 'commit', 'commits'), d.dirty && plural(d.dirty, 'file', 'files') + ' not committed'].filter(Boolean);
  let h = '<div class="lstrip"><span class="ldot' + (working ? ' live' : '') + '"></span><span><b>Not pushed yet:</b> ' +
    ctx.esc(parts.join(' + ') || 'nothing') + (working ? ' <span class="dim">· the agent is working</span>' : '') + '</span>';
  if (off) h += '<span class="lwarn">' + icon('warn') + 'The worktree is on ' + ctx.esc(d.branch) + ', not ' + ctx.esc(d.wanted) + '.</span>';
  if (d.behind) h += '<span class="lwarn">' + icon('warn') + 'The PR has ' + plural(d.behind, 'commit', 'commits') + ' that the worktree does not have. GitHub will refuse a push.</span>';
  h += '<span style="flex:1"></span>';
  if (!has) return h + '</div>';
  // an option with a reason it cannot be picked is shown, greyed out, with that reason
  const seg = (attr, cur, opts) => '<span class="lseg">' + opts.map(([v, l, t, off]) => '<button data-' + attr + '="' + v + '" class="' +
    (v === cur ? 'on' : '') + '" title="' + ctx.escA(off || t) + '"' + (off ? ' disabled' : '') + '>' + l + '</button>').join('') + '</span>';
  h += '<span class="dim">Show:</span>' + seg('lshow', ctx.localShow, [['all', 'All', 'Every changed file'],
    ['local', 'Only local', 'Only files changed in the worktree'], ['pr', 'Only PR', 'Only files the PR on GitHub changes']]) +
    seg('lcmp', localCmpOf(L), [['pr', 'vs PR (only new)', 'A local file shows only what changed after the last push'],
      ['base', 'vs ' + ctx.esc(ctx.prData[p.key] && ctx.prData[p.key].baseRefName || 'base') + ' (whole)', 'Every file shows the whole change, as reviewers will see it after the push', d.baseError]]);
  const why = working ? 'Wait until the agent stops.' : off ? 'The worktree is on another branch.'
    : d.behind ? 'The PR has commits the worktree does not have. Ask the agent to pull them first.'
    : !d.ahead ? 'Nothing is committed yet. Ask the agent to commit first.' : '';
  h += '<button data-v="ldiscard"' + (working ? ' disabled title="Wait until the agent stops."'
    : ' title="Put the worktree back to the PR\u2019s head commit. Unpushed commits, edits and new files are deleted."') + '>' + icon('undo') + 'Discard local changes</button>';
  h += '<button data-v="lpush" class="lpush"' + (why ? ' disabled title="' + ctx.escA(why) + '"'
    : ' title="' + ctx.escA('git push to ' + d.wanted + (d.dirty ? '. Edits that are not committed stay in the worktree.' : '')) + '"') +
    '>' + icon('upload') + (d.ahead ? 'Push ' + plural(d.ahead, 'commit', 'commits') + ' to PR #' + d.number
      : d.dirty ? 'Commit first, then push' : 'Nothing to push') + '</button>';
  return h + '</div>';
}
/** Binds the strip of localStrip(p) inside the prview element `v` of the view `vw`. */
function bindStrip(p, v, vw = ctx.view) {
  v.querySelectorAll('[data-lshow]').forEach((el) => el.addEventListener('click', () => {
    ctx.localShow = el.dataset.lshow;
    try { localStorage.setItem('dash-local-show', ctx.localShow); } catch {}
    ctx.drawFilesView(p, vw);
  }));
  v.querySelectorAll('[data-lcmp]').forEach((el) => el.addEventListener('click', () => {
    ctx.localCmp = el.dataset.lcmp;
    try { localStorage.setItem('dash-local-cmp', ctx.localCmp); } catch {}
    ctx.drawFilesView(p, vw);
  }));
  const push = v.querySelector('[data-v="lpush"]'), discard = v.querySelector('[data-v="ldiscard"]');
  if (push) push.addEventListener('click', () => localAct(p, 'push', push, 'Pushing…', vw));
  if (discard) discard.addEventListener('click', () => {
    const d = ctx.prLocal[p.key].d;
    if (!confirm('Discard everything that is not pushed in ' + d.wanted + '?\n\n' +
      [d.ahead && plural(d.ahead, 'commit', 'commits'), d.dirty && plural(d.dirty, 'file', 'files') + ' with edits or new'].filter(Boolean).join(', ') +
      ' will be deleted. The worktree goes back to PR #' + d.number + ' as it is on GitHub. This cannot be undone.')) return;
    localAct(p, 'discard', discard, 'Discarding…', vw);
  });
}
async function localAct(p, what, btn, label, vw) {
  const d = ctx.prLocal[p.key].d;
  ctx.busy(true);
  vw.root.querySelectorAll('.lstrip button').forEach((b) => { b.disabled = true; });
  btn.textContent = label;
  let r;
  try {
    r = await ctx.answer(await fetch('/api/local-' + what, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project: p.project, slug: p.slug, head: d.head, prHead: d.prHead, sig: ctx.prLocal[p.key].sig }) }));
  } catch (e) { r = { output: String((e && e.message) || e) }; }
  if (!r.ok) alert('⚠️ ' + (r.output || r.error || 'failed'));
  ctx.prLocal[p.key].sig = '';
  if (what === 'push' && r.ok) {
    // the PR has a new head now: read the state, then the PR and its diff, as ⟳ does
    while (ctx.ticking) await new Promise((res) => setTimeout(res, 100));
    const before = vw.prDraw;
    await ctx.refresh();
    if (vw.prDraw === before) { vw.prDraw = null; await ctx.renderDetail(true, vw); }
  } else {
    await loadLocal(p);
    // another plan or tab opened while the server answered: do not paint this plan's files into it
    if (vw.key === p.key && ctx.prTab[p.key] === 'files') ctx.drawFilesView(p, vw);
  }
  ctx.busy(false);
}
let localTicking = false, localTimer = null;
async function localTick() {
  const vw = ctx.view, p = ctx.selected && ctx.find(ctx.selected), v = vw.$('prview');
  if (localTicking || ctx.monoDragging || document.hidden || !p || !(p.pr ? p.worktree : ctx.localOnly(p)) || ctx.prTab[p.key] !== 'files'
    || !v || !v.classList.contains('pvfiles') || ctx.selectionLive()) return;
  localTicking = true;
  try {
    const df = ctx.prDiff[p.key];
    if (await loadLocal(p) && vw.key === p.key && ctx.prTab[p.key] === 'files' && df && !df.error) ctx.drawFilesView(p, vw);
  } finally { localTicking = false; }
}
const localSoon = () => { clearTimeout(localTimer); localTimer = setTimeout(localTick, 400); };
// "view in diff" on a chat tool line: that file in Files changed
function chatJump(p, file) {
  if (!p || !(p.pr || ctx.localOnly(p))) return;
  ctx.prFile[p.key] = file;
  if (ctx.localShow !== 'all') ctx.localShow = 'all';
  if (ctx.selected === p.key && ctx.prTab[p.key] === 'files' && ctx.view.$('prview')) return ctx.drawFilesView(p);
  ctx.selected = p.key; ctx.prTab[p.key] = 'files'; ctx.lastPrDraw = null;
  ctx.renderList(); ctx.renderDetail(false);
}

export { loadLocal, localOn, viewFiles, localStrip, bindStrip, localSoon, chatJump };
