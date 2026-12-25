import { icon } from '../../page/js/icons.js';
import { copyTip } from '../../page/js/shell/copy.js';
import { bindAutoMerge } from './sprint-auto-merge.js';
let ctx;
export function initSprintShare(operations) { ctx = operations; }

/**
 * Gives the plain text of a merge-back answer (POST /api/sprint/merge-back) for an alert: one line per repo
 * (`<project>: <result>[ #n][: cause][ (forced)]`), then `done: every repo is merged` when `d.done`. An answer with no
 * `repos` gives its `output` (or its `error`).
 */
export function mergeBackText(d) {
  if (!d || !Array.isArray(d.repos)) return String((d && (d.output || d.error)) || 'No answer from the merge-back.');
  const lines = d.repos.map((r) => String(r.project) + ': ' + String(r.result) + (r.number != null ? ' #' + r.number : '') +
    (r.cause ? ': ' + r.cause : '') + (r.forced ? ' (forced)' : ''));
  if (d.done) lines.push('done: every repo is merged');
  return lines.join('\n');
}

/**
 * Gives the plain text of the sprint table cell `td`: each project pill as `@<project>`, the plans of the Plan cell
 * separated by commas, and the white space made single.
 */
function ckCellText(td) {
  const c = td.cloneNode(true);
  c.querySelectorAll('button').forEach((b) => b.remove());
  c.querySelectorAll('.ppill').forEach((p) => p.replaceWith('@' + (p.getAttribute('title') || p.textContent) + ' '));
  c.querySelectorAll('.ck-tk-p').forEach((p, k) => { if (k) p.before(', '); });
  return c.textContent.replace(/\s+/g, ' ').replace(/ ,/g, ',').trim();
}
/**
 * Gives what Copy image and Copy text of the sprint card `card` share: `{ title, sub, status, head, rows }`. `title` is
 * the sprint name, `sub` the done count and the time left, `status` the status sentence (sprintStatus(), from the `data-sprint-status` of the progress line), `head` the column names, and `rows` one `{ cells, bucket, next }`
 * per table row shown now (the pill filter applies): the cell texts, the sprintBucket() key and the Next card mark.
 */
function sprintShareData(card) {
  const txt = (sel) => { const e = card.querySelector(sel); return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; };
  const sub = [txt('.ck-pills-r'), ...[...card.querySelectorAll('.ck-sp-head .ck-sp-meta')].map((e) => e.textContent.trim())].filter(Boolean).join(' · ');
  return { title: 'Sprint ' + txt('.ck-sp-name'), sub, status: (card.querySelector('[data-sprint-status]') || { dataset: {} }).dataset.sprintStatus || '', head: [...card.querySelectorAll('.ck-tt thead th')].map((th) => th.textContent),
    rows: [...card.querySelectorAll('.ck-tt tbody tr')].map((tr) => ({ cells: [...tr.cells].map(ckCellText),
      bucket: ((tr.className.match(/ck-tr-(\w+)/) || [])[1]) || '', next: tr.classList.contains('ck-tr-next') })) };
}
/**
 * Gives the sprint table `d` (sprintShareData()) as plain text for a chat: the title line, the status sentence, then per ticket one line
 * `<#>. <ticket> <item> <repos> — <state>`, and indented lines for its plan and what it waits for. The Next ticket
 * gets "👉". Empty parts are left out.
 */
function sprintShareText(d) {
  const out = [d.title + (d.sub ? ' — ' + d.sub : '')];
  if (d.status) out.push(d.status, '');
  for (const r of d.rows) {
    const [n, item, ref, repo, plan, state, waits] = r.cells;
    out.push((r.next ? '👉 ' : '') + n + '. ' + [ref, item, repo].filter(Boolean).join(' ') + (state ? ' — ' + state : ''));
    if (plan) out.push('   Plan: ' + plan);
    if (waits) out.push('   Waits for: ' + waits);
  }
  return out.join('\n');
}
// the column widths (CSS px) of the shared picture, in the order of the table's columns
const SHARE_COLS = [30, 230, 70, 150, 280, 100, 250];
const SHARE_STATE = { you: '#cb2431', review: '#9a6700', failed: '#cb2431', plan: '#9a6700', going: '#0366d6', planned: '#586069', done: '#116329' };
/**
 * Gives a canvas with the sprint table `d` (sprintShareData()) drawn as a light picture at 2x: the title, the sub line,
 * the status sentence (bold, wrapped), the column names and one row per ticket. Long cell text wraps inside its column; the # column never wraps. The Next
 * row has a yellow background, and the State text has the color of its sprintBucket() key.
 */
function sprintShareCanvas(d) {
  const pad = 20, lh = 18, cellPad = 6, W = pad * 2 + SHARE_COLS.reduce((a, b) => a + b, 0), font = '-apple-system, "Segoe UI", sans-serif';
  const cv = document.createElement('canvas'), g = cv.getContext('2d');
  const wrap = (text, w, bold) => {
    g.font = (bold ? '600 ' : '') + '13px ' + font;
    const lines = [];
    let line = '';
    for (const word of String(text).split(' ')) {
      const t = line ? line + ' ' + word : word;
      if (line && g.measureText(t).width > w) { lines.push(line); line = word; } else line = t;
    }
    if (line) lines.push(line);
    return lines.length ? lines : [''];
  };
  // the status sentence wraps over the width of the picture, in bold, under the sub line
  const status = d.status ? wrap(d.status, W - pad * 2, true) : [];
  const layout = d.rows.map((r) => r.cells.map((c, k) => (k === 0 ? [c] : wrap(c, SHARE_COLS[k] - cellPad * 2, k === 2))));
  const rowH = layout.map((cells) => Math.max(...cells.map((l) => l.length)) * lh + cellPad * 2);
  const stTop = pad + 26 + (d.sub ? 20 : 0) + (status.length ? 6 : 0);
  const top = stTop + status.length * lh + 8, headH = 26;
  const H = top + headH + rowH.reduce((a, b) => a + b, 0) + pad;
  cv.width = W * 2; cv.height = H * 2;
  g.scale(2, 2);
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
  g.textBaseline = 'top';
  g.fillStyle = '#24292e'; g.font = '600 17px ' + font; g.fillText(d.title, pad, pad);
  if (d.sub) { g.fillStyle = '#586069'; g.font = '13px ' + font; g.fillText(d.sub, pad, pad + 26); }
  g.fillStyle = '#24292e'; g.font = '600 13px ' + font;
  status.forEach((l, j) => g.fillText(l, pad, stTop + j * lh));
  let x = pad;
  g.fillStyle = '#586069'; g.font = '600 12px ' + font;
  d.head.forEach((h, k) => { g.fillText(h, x + cellPad, top + 6); x += SHARE_COLS[k]; });
  let y = top + headH;
  g.fillStyle = '#d0d7de'; g.fillRect(pad, y - 1, W - pad * 2, 1);
  d.rows.forEach((r, i) => {
    if (r.next) { g.fillStyle = '#fff8c5'; g.fillRect(pad, y, W - pad * 2, rowH[i]); g.fillStyle = '#d4a72c'; g.fillRect(pad, y, 3, rowH[i]); }
    x = pad;
    layout[i].forEach((lines, k) => {
      g.font = (k === 2 ? '600 ' : '') + '13px ' + font;
      g.fillStyle = k === 0 ? '#586069' : k === 5 ? (SHARE_STATE[r.bucket] || '#24292e') : '#24292e';
      lines.forEach((l, j) => g.fillText(l, x + cellPad, y + cellPad + j * lh));
      x += SHARE_COLS[k];
    });
    y += rowH[i];
    g.fillStyle = '#eaeef2'; g.fillRect(pad, y - 1, W - pad * 2, 1);
  });
  return cv;
}
/**
 * Copies the sprint table of the card `card` as `kind` ('img': a PNG picture, else plain text) and gives true when
 * it worked. A picture goes through navigator.clipboard in a secure context, else through POST /api/clipboard-image
 * (the server puts it on the macOS clipboard).
 */
async function copySprint(card, kind) {
  const d = sprintShareData(card);
  if (kind !== 'img') return ctx.copyText(sprintShareText(d));
  const cv = sprintShareCanvas(d);
  if (window.isSecureContext && navigator.clipboard && window.ClipboardItem) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': new Promise((r) => cv.toBlob(r, 'image/png')) })]);
      return true;
    } catch {}
  }
  const url = cv.toDataURL('image/png');
  const r = await ctx.post('/api/clipboard-image', { png: url.slice(url.indexOf(',') + 1) });
  return !!(r && r.ok);
}
/** The `<group>\n<name>` keys of the Force merge-back walks that run now (their POST has not answered yet). */
const forceBusy = new Set();
/**
 * Binds the buttons of the sprint cards in `body` for the group `group`: the name copy, Copy image and Copy text,
 * the sprint label button, the sprint actions, Force merge-back… of an ended long sprint, Mark done, the engine selects, the filter pills and the conductor buttons of the Next card.
 */
/**
 * Opens the ✎ Edit dialog of the sprint `name` of `group` (#boarddlg, built like the board form of the checklist): a
 * text box with the sprint file (GET /api/sprint). Save sends the text and the loaded text (POST /api/sprint/text) and
 * shows a refusal in the dialog; a good save closes it and paints the checklist again. Cancel, Esc and a click on the
 * backdrop ask first when the text changed. A load error shows in an alert.
 */
async function openSprintEditor(group, name) {
  let d;
  try { d = await fetch('/api/sprint?group=' + encodeURIComponent(group) + '&name=' + encodeURIComponent(name)).then((x) => x.json()); }
  catch (e) { d = { error: String((e && e.message) || e) }; }
  if (!d || d.error || typeof d.text !== 'string') return alert('⚠️ Cannot open the sprint: ' + ((d && d.error) || 'no text'));
  const base = d.text, D = ctx.byId('boarddlg');
  D.classList.add('spedit');
  D.innerHTML = '<form id="speditform" class="grpform"><h3 id="boarddlgt">Edit sprint ' + ctx.esc(name) + '</h3>' +
    '<p class="dim" id="sprinthint">' + ctx.esc(d.path || '') + '</p>' +
    '<textarea id="spedittext" spellcheck="false" aria-labelledby="boarddlgt" aria-describedby="sprinthint">' + ctx.esc(base) + '</textarea>' +
    '<p class="bad" id="spediterr" hidden></p>' +
    '<div class="grpf-acts"><button type="button" id="speditcancel">Cancel</button><button class="primary" type="submit">Save</button></div></form>';
  const box = ctx.byId('spedittext'), errEl = ctx.byId('spediterr');
  const keep = () => box.value !== base && !confirm('Discard your changes to sprint ' + name + '?');
  ctx.byId('speditcancel').addEventListener('click', () => { if (!keep()) D.close(); });
  // #boarddlg is shared with the board form: each close takes the class and these handlers away
  D.oncancel = (e) => { if (keep()) e.preventDefault(); };
  D.onclick = (e) => { if (e.target === D && !keep()) D.close(); };
  D.onclose = () => { D.classList.remove('spedit'); D.oncancel = D.onclick = D.onclose = null; };
  ctx.byId('speditform').addEventListener('submit', async (e) => {
    e.preventDefault();
    let r;
    try { r = await ctx.post('/api/sprint/text', { group, name, text: box.value, base }); }
    catch (err) { r = { error: 'Cannot save the sprint: ' + String((err && err.message) || err) }; }
    if (!r || r.error || r.ok === false) { errEl.textContent = (r && (r.error || r.output)) || 'Cannot save the sprint.'; errEl.hidden = false; return; }
    D.close();
    ctx.renderChecklist(true);
  });
  D.showModal();
  box.focus({ preventScroll: true });
}
/**
 * Opens the Confirm dialog of the proposed sprint `name` of `group` (#boarddlg, built like the board form of the
 * checklist): it names the branch sprint/<name> and the pipeline repos of the group (ctx.state). **Make branches and
 * start** posts `/api/sprint/status` `{ group, name, status: 'active' }`. The box **Run on the base branch (no sprint
 * branch)** (not ticked) changes the text and the button to **Start**, and the post then adds `base: true`; while the post runs, the buttons are off and
 * Esc does not close the dialog. Only an answer with `ok === true` closes it (when the confirm form is still in it)
 * and calls `onDone`; every other answer shows its `error` or `output` text in the dialog and turns the buttons on
 * again (a failed answer after the dialog closed shows nothing more). All text is escaped.
 * Example: openSprintConfirm('acme', 'lang-demo', () => ctx.renderChecklist(true)).
 */
function openSprintConfirm(group, name, onDone) {
  const D = ctx.byId('boarddlg'), branch = 'sprint/' + name;
  const repos = (ctx.state || []).filter((s) => s.group === group && s.hasPipeline).map((s) => s.name).join(', ');
  const branchText = 'Confirm makes the branch ' + branch + ' in each repo of the group: ' + repos +
    '. The plans of this sprint run and open PRs on that branch. The base branch stays clean until the merge-back at the end of the sprint.';
  const baseText = 'Confirm starts the sprint with no sprint branch in each repo of the group: ' + repos +
    '. The plans of this sprint run and open PRs on the base branch (develop or main). There is no merge-back.';
  const BRANCH_GO = 'Make branches and start', BASE_GO = 'Start';
  D.innerHTML = '<form id="spconfirmform" class="grpform"><h3 id="boarddlgt">Start sprint ' + ctx.esc(name) + '</h3>' +
    '<p id="spconfirmtext">' + ctx.esc(branchText) + '</p>' +
    '<label class="spconfirm-base"><input type="checkbox" id="spconfirmbase"> Run on the base branch (no sprint branch)</label>' +
    '<p class="bad" id="spconfirmerr" hidden></p>' +
    '<div class="grpf-acts"><button type="button" id="spconfirmcancel">Cancel</button><button class="primary" type="submit" id="spconfirmgo">' + BRANCH_GO + '</button></div></form>';
  const form = ctx.byId('spconfirmform'), errEl = ctx.byId('spconfirmerr'), go = ctx.byId('spconfirmgo'), cancel = ctx.byId('spconfirmcancel');
  let busy = false;
  // #boarddlg is shared with the Board and PO logins forms: the close takes these listeners away
  const ac = new AbortController();
  D.addEventListener('cancel', (e) => { if (busy) e.preventDefault(); }, { signal: ac.signal });
  D.addEventListener('close', () => ac.abort(), { signal: ac.signal });
  cancel.addEventListener('click', () => { if (!busy) D.close(); });
  const fail = (text) => { errEl.textContent = text; errEl.hidden = false; };
  // the base branch box: the text and the button say what Confirm then does
  const textEl = ctx.byId('spconfirmtext'), baseBox = ctx.byId('spconfirmbase');
  baseBox.addEventListener('change', () => {
    textEl.textContent = baseBox.checked ? baseText : branchText;
    go.textContent = baseBox.checked ? BASE_GO : BRANCH_GO;
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    busy = true;
    const onBase = baseBox.checked === true;
    go.disabled = cancel.disabled = baseBox.disabled = true;
    const label = go.textContent;
    go.textContent = onBase ? 'Starting…' : 'Making branches…';
    let r;
    try { r = await ctx.post('/api/sprint/status', onBase ? { group, name, status: 'active', base: true } : { group, name, status: 'active' }); }
    catch (err) { r = { error: 'Cannot start the sprint: ' + String((err && err.message) || err) }; }
    busy = false;
    if (r && r.ok === true) {
      if (form.isConnected) D.close();
      onDone();
      return;
    }
    go.disabled = cancel.disabled = baseBox.disabled = false;
    go.textContent = label;
    const text = (r && (r.error || r.output)) || 'Cannot start the sprint.';
    // a browser can close the dialog on a second Esc while the post runs: a late answer shows nothing more (plan step 15)
    if (!D.open || !form.isConnected) return;
    fail(text);
  });
  D.showModal();
  go.focus({ preventScroll: true });
}
function bindSprintBox(body, group) {
  // a click (or Enter or Space) on a sprint name copies the name; a tooltip above the name says the result for 2 s
  body.querySelectorAll('[data-sprint-name]').forEach((el) => {
    const copy = async () => {
      let ok = false;
      try { ok = await ctx.copyText(el.dataset.sprintName); } catch {}
      copyTip(el, ok);
    };
    el.addEventListener('click', copy);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); copy(); } });
  });
  // Copy image / Copy text of a sprint table; the button says the result for 1.5 s
  body.querySelectorAll('[data-sprint-copy]').forEach((b) => b.addEventListener('click', async () => {
    const label = b.innerHTML, card = b.closest('.ck-sprint');
    b.disabled = true;
    let ok = false;
    try { ok = !!card && await copySprint(card, b.dataset.sprintCopy); } catch {}
    b.innerHTML = ok ? icon('check') + 'Copied' : 'Copy failed';
    setTimeout(() => { b.innerHTML = label; b.disabled = false; }, 1500);
  }));
  // the sprint label button opens the GitHub search of the labelled tickets in a new tab
  body.querySelectorAll('[data-sprint-label]').forEach((b) => b.addEventListener('click', () => window.open(b.dataset.sprintLabel, '_blank', 'noopener')));
  body.querySelectorAll('[data-sprint-act]').forEach((b) => b.addEventListener('click', async (e) => {
    // a button in a fold's summary (✎ Edit of a history row) does not open or close the fold
    if (e) e.preventDefault();
    const act = b.dataset.sprintAct, name = b.dataset.sprint;
    if (act === 'ended' && !confirm('End sprint ' + name + '?\nA sprint with its own branch stays in the list until its merge-back PRs are merged.')) return;
    if (act === 'discard' && !confirm('Discard the proposed sprint ' + name + '? Its file is removed; the conductor can propose it again.')) return;
    if (act === 'merge') {
      // "Merge <base> now" of a long sprint: the merges run in the background; the sync line shows them (POST /api/sprint/merge)
      b.disabled = true;
      try {
        const r = await ctx.post('/api/sprint/merge', { group, name });
        if (!r || r.error || r.ok === false) alert('⚠️ ' + ((r && (r.error || r.output)) || 'Cannot start the merge.'));
      } catch (e) { alert('⚠️ Cannot start the merge: ' + String((e && e.message) || e)); }
      body._ck = null;
      ctx.renderChecklist(true);
      return;
    }
    // ✎ Edit opens the sprint file in the dialog of the page
    if (act === 'open') return openSprintEditor(group, name);
    // Confirm of a proposed sprint opens the dialog that makes the sprint branches
    if (act === 'confirm') return openSprintConfirm(group, name, () => { body._ck = null; ctx.renderChecklist(true); });
    try {
      const r = act === 'discard' ? await ctx.post('/api/sprint/discard', { group, name })
        : await ctx.post('/api/sprint/status', { group, name, status: act });
      if (r && r.error) alert('⚠️ ' + r.error);
    } catch (e) { alert('⚠️ Cannot change the sprint: ' + String((e && e.message) || e)); }
    body._ck = null;
    ctx.renderChecklist(true);
  }));
  // Force merge-back… of an ended long sprint: the next PR opens past the full suite hold (POST /api/sprint/merge-back, force)
  // the Next card of a merging sprint has the same walk with no force (data-sprint-back)
  body.querySelectorAll('[data-sprint-force], [data-sprint-back]').forEach((b) => {
    const force = b.dataset.sprintForce != null, name = force ? b.dataset.sprintForce : b.dataset.sprintBack, key = group + '\n' + name;
    // a state tick draws the button again while its walk runs: the new button stays disabled too
    if (forceBusy.has(key)) b.disabled = true;
    b.addEventListener('click', async (e) => {
      // the button is in a fold's summary: it does not open or close the fold
      if (e) e.preventDefault();
      if (forceBusy.has(key)) return;
      if (force && !confirm('Force the merge-back of sprint ' + name + '? The next PR opens even when the full suite of sprint/' + name + ' is red or has not run.')) return;
      // the walk can take a while (git, gh): a second click does not start a second merge-back
      b.disabled = true;
      forceBusy.add(key);
      try {
        const r = await ctx.post('/api/sprint/merge-back', { group, name, ...(force ? { force: true } : {}) });
        alert(mergeBackText(r));
      } catch (e) { alert('⚠️ Cannot run the merge-back: ' + String((e && e.message) || e)); }
      finally { forceBusy.delete(key); }
      body._ck = null;
      ctx.renderChecklist(true);
    });
  });
  // ✓ Mark done / Undo of a sprint row: a ticket whose work was done with no plan (POST /api/sprint/done)
  body.querySelectorAll('[data-sprint-done]').forEach((b) => b.addEventListener('click', async () => {
    const done = b.dataset.sprintDone === '1', name = b.dataset.sprint, ref = b.dataset.ref;
    if (done && !confirm('Mark ' + ref + ' done? Use it only when its work was done with no plan.')) return;
    b.disabled = true;
    try {
      const r = await ctx.post('/api/sprint/done', { group, name, ref, done });
      if (!r || r.error) alert('⚠️ ' + ((r && r.error) || 'Cannot mark the ticket.'));
    } catch (e) { alert('⚠️ Cannot mark the ticket: ' + String((e && e.message) || e)); }
    body._ck = null;
    ctx.renderChecklist(true);
  }));
  // the engine row of a live sprint: a pick is saved at once (POST /api/sprint/engines), so a state tick keeps it;
  // renderChecklist() paints no tick while a select has the focus, and the blur paints what waited, also when the
  // focus went to the next engine select (Tab): that paint keeps the focus on it
  body.querySelectorAll('[data-sprint-engine]').forEach((sel) => {
    sel.addEventListener('change', async () => {
      const name = sel.dataset.sprint, step = sel.dataset.sprintEngine;
      sel.disabled = true;
      try {
        const r = await ctx.post('/api/sprint/engines', { group, name, engines: { [step]: sel.value } });
        if (!r || r.error) alert('⚠️ ' + ((r && r.error) || 'Cannot save the engine.'));
      } catch (e) { alert('⚠️ Cannot save the engine: ' + String((e && e.message) || e)); }
      // the disabled select lost the focus: after the paint, the focus goes back to this step's select of the sprint
      sel.disabled = false;
      body._ck = null;
      await ctx.renderChecklist(true);
      const again = [...body.querySelectorAll('select[data-sprint-engine]')]
        .find((s) => s.dataset.sprintEngine === step && s.dataset.sprint === name);
      if (again && !again.disabled && document.activeElement !== again) again.focus({ preventScroll: true });
    });
    // the blur is the owner's act: it paints a changed answer also when the focus is now on the next engine select.
    // A press on another control of the card also blurs the select: the paint then waits until after its click, else
    // the paint replaces the pressed button before the mouse comes up and the click is lost
    sel.addEventListener('blur', () => {
      // a save in progress disabled the select (that can blur it): the change handler paints after the save, so a paint
      // now would show the old pick while the save runs
      if (sel.disabled) return;
      if (body.querySelector(':active')) window.addEventListener('pointerup', () => setTimeout(() => ctx.renderChecklist(true), 0), { once: true });
      else ctx.renderChecklist(true);
    });
  });
  bindAutoMerge(body, group, ctx);
  // a filter pill of a sprint card shows one section of its tickets (or all of them)
  body.querySelectorAll('[data-sprint-tab]').forEach((b) => b.addEventListener('click', () => {
    ctx.ckSprintTab.set(b.dataset.sprint, b.dataset.sprintTab);
    body._ck = null;
    ctx.renderChecklist(true);
  }));
  // "Ask the conductor to plan" of a sprint's Next card: sends its message to the conductor chat and shows that chat
  body.querySelectorAll('[data-ck-cond-plan]').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    try {
      const r = await ctx.post('/api/chat/send', { group, slug: 'conductor', text: b.dataset.ckCondPlan });
      if (!r || !r.ok) { alert('⚠️ ' + ((r && (r.output || r.error)) || 'The conductor did not get the message.')); b.disabled = false; return; }
    } catch (e) { alert('⚠️ Cannot send to the conductor: ' + String((e && e.message) || e)); b.disabled = false; return; }
    ctx.ckChat = null;
    body._ck = null;
    ctx.renderChecklist(true);
  }));
  // "Turn on the conductor" of a sprint's Next card: the same ctx.post as the conductor switch
  body.querySelectorAll('[data-ck-cond-on]').forEach((b) => b.addEventListener('click', async () => {
    try {
      const r = await ctx.post('/api/conductor', { group, on: true });
      if (r && r.error) alert('⚠️ ' + r.error);
    } catch (e) { alert('⚠️ Cannot save the conductor switch: ' + String((e && e.message) || e)); }
    body._ck = null;
    ctx.renderChecklist(true);
  }));
}

export { bindSprintBox, openSprintEditor, openSprintConfirm };
