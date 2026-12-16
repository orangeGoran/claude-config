import { icon } from '../../page/js/icons.js';
let ctx;
export function initPrView(operations) { ctx = operations; }

/** Draws the PR of plan p (its merge box, actions and description) into the prview part of the view `vw`. */
export function drawPr(p, vw = ctx.view) {
  const { prData, byId, esc, prNotes, prErr, prSections, splitPrBody, prMoreOpen, prStatusOpen, closePr, prAct, setReady, clearHint, stopIfNotReady, prTaskRender, mdState, prSecIsOpen, prFoldOpen, prBodyHtml, prSecOpen, savePrSec, prMdOpen, foldKeys } = ctx;
  const d = prData[p.key], pv = vw.$('prview');
  if (!pv) return;
  if (d.error) { pv.innerHTML = '<div class="metabox">' + icon('warn') + esc(d.error) + '</div>'; return; }
  const open = d.state === 'OPEN', c = d.checks;
  pv.className = 'pvpr';
  pv.style.padding = '';
  // what GitHub checks before a merge: one line each, folded under one status line.
  // why: the short reasons on the status line; warns: what the merge confirm repeats
  const lines = [], warns = [], why = [];
  const line = (cls, ic, html, warn, short) => {
    lines.push('<div class="mline ' + cls + '"><span class="ic">' + ic + '</span><span>' + html + '</span></div>');
    if (warn) warns.push(warn);
    if (short) why.push(short);
  };
  if (open) {
    if (d.isDraft) line('warn', icon('warn', 'solo'), '<b>Draft</b> · mark it ready for review first', null, 'draft');
    if (c.failed.length) line('bad', icon('x', 'solo'), '<b>' + c.failed.length + ' check' + (c.failed.length > 1 ? 's' : '') + ' failed:</b> ' +
      esc(c.failed.join(', ')) + (c.passed ? ' <span class="dim">· ' + c.passed + ' passed</span>' : ''), c.failed.join(', ') + ' failed',
      c.failed.length + ' check' + (c.failed.length > 1 ? 's' : '') + ' failed');
    else if (c.running) line('warn', icon('dot', 'solo'), '<b>' + c.running + ' check' + (c.running > 1 ? 's' : '') + ' still running</b>' +
      (c.passed ? ' <span class="dim">· ' + c.passed + ' passed</span>' : ''), c.running + ' checks still running', 'checks running');
    else if (c.passed) line('ok', icon('check', 'solo'), 'All ' + c.passed + ' checks passed');
    if (d.reviewDecision === 'APPROVED') line('ok', icon('check', 'solo'), 'Approved');
    else if (d.reviewDecision === 'CHANGES_REQUESTED') line('bad', icon('x', 'solo'), '<b>Changes requested</b>', 'changes were requested', 'changes requested');
    else if (d.reviewDecision === 'REVIEW_REQUIRED') line('warn', icon('warn', 'solo'), '<b>Review required</b> <span class="dim">· nobody has approved yet</span>', 'nobody has approved', 'review required');
    if (d.mergeable === 'CONFLICTING') line('bad', icon('x', 'solo'), '<b>Conflicts with ' + esc(d.baseRefName) + '</b> · resolve them in the worktree, then push', null, 'conflicts');
    else if (d.mergeable === 'MERGEABLE') line('ok', icon('check', 'solo'), 'No conflicts with <code>' + esc(d.baseRefName) + '</code>');
    else line('dim', '…', 'GitHub is still checking for conflicts', null, 'checking conflicts');
  }
  // GitHub's own verdict: BLOCKED means a branch rule is not met (usually a required approval);
  // BEHIND means the rules want the branch up to date with the base, and the base has moved on
  // (no admin way past BEHIND: merging the base in is the fix)
  const behind = open && !d.isDraft && d.mergeable !== 'CONFLICTING' && d.mergeStateStatus === 'BEHIND';
  const rules = open && !d.isDraft && d.mergeable !== 'CONFLICTING' && d.mergeStateStatus === 'BLOCKED';
  const admin = !!(d.merge && d.merge.admin);
  if (behind) line('bad', icon('x', 'solo'), '<b>Not up to date with <code>' + esc(d.baseRefName) + '</code></b> · ' +
    (d.behindBy > 0 ? esc(d.baseRefName) + ' has ' + d.behindBy + ' commit' + (d.behindBy > 1 ? 's' : '') + ' this branch does not have, and ' : '') +
    'the branch rules need them merged in first. Click <b>/merge-parent</b> in the chat to merge ' + esc(d.baseRefName) + ' in.',
    null, 'behind ' + d.baseRefName);
  else if (rules) line('bad', icon('x', 'solo'), '<b>GitHub blocks the merge</b> · ' + (d.reviewDecision === 'REVIEW_REQUIRED'
    ? 'the branch rules need an approving review' : c.failed.length || c.running ? 'the branch rules need the checks to pass'
    : 'a branch rule is not met yet') + (admin ? '' : '. Ask someone to approve it on GitHub.'), null, 'blocked by branch rules');
  const blocked = d.isDraft || d.mergeable === 'CONFLICTING' || behind;
  const canMerge = open && !blocked && !(rules && !admin);
  const methods = (d.merge && d.merge.methods.length) ? d.merge.methods : ['merge'];
  const pick = methods.includes(ctx.mergeMethod) ? ctx.mergeMethod : methods.includes(d.merge && d.merge.default) ? d.merge.default : methods[0];
  const LABEL = { merge: 'Merge commit', squash: 'Squash and merge', rebase: 'Rebase and merge' };
  const notes = prNotes[p.key], err = prErr[p.key];
  // the status line: ready or not, and why, in a few words; the full list unfolds under it
  const head = canMerge
    ? (why.length ? ['warn', icon('warn', 'solo'), '<b>Ready to merge</b> <span class="dim">· ' + esc(why.join(' · ')) + '</span>']
      : ['ok', icon('check', 'solo'), '<b>Ready to merge</b>'])
    : ['bad', icon('x', 'solo'), '<b>Not ready to merge:</b> ' + esc(why.join(' · '))];
  // the evidence-first body (a top-level "Checks and details" block) gets the section layout; any other body the old one
  const secs = prSections(d.body || '');
  const parts = secs ? null : splitPrBody(d.body || '');
  const moreOpen = parts && (prMoreOpen[p.key] != null ? prMoreOpen[p.key] : !parts.dec);
  const meta = '<div class="prmeta"><b class="prtitle">' + esc(d.title) + '</b> <span class="dim">#' + d.number + '</span>' +
    '<span style="flex:1"></span><span class="btns" data-v="practs"></span></div>';
  const size = '<span class="dim"><code>' + esc(d.baseRefName) + '</code> ← <code>' + esc(d.headRefName) + '</code> · </span>' +
    '<span class="add">+' + d.additions + '</span> <span class="del">−' + d.deletions + '</span>' +
    ' <span class="dim">· ' + d.changedFiles + ' files · ' + d.commits + ' commits</span>';
  pv.innerHTML =
    (err ? '<div class="merr" role="alert"><b>GitHub refused' + (err.action === 'merge' ? ' the merge' : '') + ':</b> ' +
      esc(err.text) + '</div>' : '') +
    (d.state === 'MERGED' && notes ? '<div class="mergednote"><b>Merged into ' + esc(d.baseRefName) + '.</b>' +
      notes.map((n) => '<div' + (n.startsWith('Not pulled') ? ' class="notpulled"' : '') + '>' + esc(n) + '</div>').join('') + '</div>' : '') +
    (open ? '<div class="mbox" data-v="mbox"><details data-v="mstat"' + (prStatusOpen.has(p.key) ? ' open' : '') + '>' +
      '<summary class="mline mhead ' + head[0] + '"><span class="ic">' + head[1] + '</span><span>' + head[2] + '</span>' +
        '<span style="flex:1"></span><span class="dim mtoggle">details</span></summary>' + lines.join('') + '</details>' +
      (canMerge ? '<div class="mfoot">' +
        '<select data-v="mmethod" aria-label="merge method">' + methods.map((m) => '<option value="' + m + '"' + (m === pick ? ' selected' : '') + '>' + LABEL[m] + '</option>').join('') + '</select>' +
        '<label><input type="checkbox" data-v="mdel" checked> Delete the branch on GitHub</label><span style="flex:1"></span>' +
        (rules ? '<label data-v="madminl" title="You are an admin of this repo: gh pr merge --admin"><input type="checkbox" data-v="madmin"> Merge as admin, past the branch rules</label>' : '') +
        '<button class="merge" data-v="mgo" aria-describedby="' + vw.id('mwhy') + '">Merge into ' + esc(d.baseRefName) + '</button>' +
        '<div class="whyoff" data-v="mwhy" id="' + vw.id('mwhy') + '" role="status" hidden></div></div>' : '') +
      '</div>' : '') +
    // the title, the PR actions and the size line show above the body in both layouts, so an older body (for example a
    // bootstrap upgrade PR) shows the same stats as a pipeline PR
    '<div class="prhead">' + meta + '<div class="prsize">' + size + '</div></div>' +
    (secs ? '<div class="mdc prbody" data-v="prbody"></div>'
    : (parts.dec ? '<div class="mdc prbody prdec" data-v="prdec"></div>' : '') +
      '<details class="prmore" data-v="prmore"' + (moreOpen ? ' open' : '') + '><summary>' +
        (parts.dec ? 'Full PR description' : 'PR description') + '</summary>' +
        '<div class="mdc prbody" data-v="prbody"></div></details>');
  vw.$('mstat')?.addEventListener('toggle', (e) => e.target.open ? prStatusOpen.add(p.key) : prStatusOpen.delete(p.key));
  vw.$('prmore')?.addEventListener('toggle', (e) => { prMoreOpen[p.key] = e.target.open; });
  const A = vw.$('practs');
  if (open) {
    const btn = (label, fn, cls) => {
      const b = document.createElement('button');
      b.textContent = label; if (cls) b.className = cls;
      b.addEventListener('click', () => { A.querySelectorAll('button').forEach((x) => (x.disabled = true)); fn(); });
      A.appendChild(b);
    };
    if (!d.isDraft) btn('Back to draft', () => prAct(p, { action: 'draft' }, vw));
    btn('Close PR', () => closePr(p, vw).then(() => { if (vw.key === p.key) drawPr(p, vw); }), 'danger');
  }
  // GitHub blocks a normal merge: the button waits for the admin box, and a click on it points at the box
  const go = vw.$('mgo'), adm = vw.$('madmin'), mwhy = vw.$('mwhy');
  const mergeReady = () => {
    setReady(go, adm && !adm.checked ? 'GitHub blocks a normal merge. Tick "Merge as admin" first, or get an approval on GitHub.' : '');
    clearHint(go, mwhy);
  };
  if (go) mergeReady();
  if (adm) adm.addEventListener('change', mergeReady);
  if (go) go.addEventListener('click', async () => {
    if (stopIfNotReady(go, mwhy, vw.$('madminl'))) return;
    const method = vw.$('mmethod').value, del = vw.$('mdel').checked, asAdmin = !!(adm && adm.checked);
    if (!confirm('Merge PR #' + d.number + ' into ' + d.baseRefName + ' (' + LABEL[method].toLowerCase() + ')' +
      (asAdmin ? ' as admin, past the branch rules' : '') + '?' +
      (warns.length ? '\n\nWarnings: ' + warns.join('; ') + '.' : '') +
      '\n\nAfter the merge, ' + d.baseRefName + ' is pulled in ' + p.project + ' (fast-forward only, not in the worktree).')) return;
    ctx.mergeMethod = method;
    try { localStorage.setItem('dash-merge-method', method); } catch {}
    go.disabled = true; go.textContent = 'Merging…';
    await prAct(p, { action: 'merge', method, deleteBranch: del, head: d.headRefOid, admin: asAdmin }, vw);
  });
  // GitHub task lists: each box writes the description back, like ticking it on github.com.
  // The boxes are numbered in the order of the description, as the server counts them.
  const { render, count } = prTaskRender(open);
  // the PR's own repo, for the pictures of its body (not mdState.issues, which other renderers swap for a moment)
  mdState.prImg = { project: p.project, number: d.number,
    repo: ((p.issuesUrl || '').match(/github\.com\/([^/]+\/[^/]+)\/issues\/$/) || [])[1] || '' };
  try {
    if (secs) {
      const isOpen = (t, def) => def ? prSecIsOpen(t)
        : (Object.hasOwn(prFoldOpen, p.key + '\n' + t) && !!prFoldOpen[p.key + '\n' + t]);
      vw.$('prbody').innerHTML = prBodyHtml(secs, render, isOpen) || '<p class="dim">No description.</p>';
    } else {
      const pre = render(parts.pre), dec = render(parts.dec), post = render(parts.post);
      if (vw.$('prdec')) vw.$('prdec').innerHTML = dec;
      vw.$('prbody').innerHTML = pre + post || '<p class="dim">No description.</p>';
    }
  } finally { mdState.prImg = null; }
  // a section fold choice is saved per title for every PR; the event at insert time repeats the value and saves nothing
  pv.querySelectorAll('details.prsec[data-sec]').forEach((el) => el.addEventListener('toggle', () => {
    const t = el.dataset.sec;
    if (el.open !== prSecIsOpen(t)) { prSecOpen[t] = el.open; savePrSec(); }
  }));
  pv.querySelectorAll('details.prfold[data-sec]').forEach((el) => el.addEventListener('toggle', () => {
    prFoldOpen[p.key + '\n' + el.dataset.sec] = el.open;
  }));
  // a fold inside the text opens again after a repaint (new PR data from GitHub, an action, a change of the open plan)
  const mdFolds = [...pv.querySelectorAll('details.mdfold')];
  foldKeys(mdFolds.map((el) => el.querySelector('summary')?.textContent || '')).forEach((k, i) => {
    const el = mdFolds[i], key = p.key + '\n' + k;
    if (prMdOpen[key]) el.open = true;
    el.addEventListener('toggle', () => { prMdOpen[key] = el.open; });
  });
  // a picture that does not load becomes a link to the original address
  pv.querySelectorAll('img.primg').forEach((img) => img.addEventListener('error', () => {
    const a = document.createElement('a'), orig = img.dataset.orig || '';
    if (orig.startsWith('https://')) { a.href = orig; a.target = '_blank'; }
    a.textContent = 'Picture did not load: ' + (img.alt || orig);
    img.replaceWith(a);
  }, { once: true }));
  pv.querySelectorAll('[data-task]').forEach((el) => el.addEventListener('change', () => {
    pv.querySelectorAll('[data-task]').forEach((x) => (x.disabled = true));
    prAct(p, { action: 'task', index: +el.dataset.task, count: count(), was: !el.checked }, vw);
  }));
}
