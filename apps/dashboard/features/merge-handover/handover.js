// "Finish and merge" in the Merge section of the checklist: the owner picks the PRs that the dashboard may finish and merge.
// Guide: docs/plans-dashboard.md, "Finish and merge".

/** The pick mode of this tab: the group it is open for (null: closed) and the picked PRs (`<project>#<n>`). It starts empty. */
const mhPick = { group: null, on: new Set() };
/** Gives the key of the queue PR `x`. */
const mhKey = (x) => x.project + '#' + x.number;
/** Tells if the owner can pick the queue PR `x`: its last commit is known, it is no fork PR, and it is not handed over now. */
const mhCan = (x) => !!(x && x.head) && x.status !== 'fork' && x.status !== 'closed' && !(x.handover && x.handover.state === 'on');
/** Gives the text of the hand-over button for `n` picked PRs. */
const mhLabel = (n) => (n ? 'Finish and merge ' + n + (n === 1 ? ' PR' : ' PRs') : 'Finish and merge');
/** Gives the text of the button that ticks all `total` PRs, or clears them when all are picked. */
const mhAllLabel = (n, total) => (total && n === total ? 'Select none' : 'Select all');

/** Gives the button at the right of the Merge heading; '' while the owner picks or when no PR of `queues` can be picked. */
export function mhHeadHtml(group, queues) {
  if (mhPick.group === group || !queues.some((q) => q.prs.some(({ x }) => mhCan(x)))) return '';
  return '<button class="mini mh-open" data-mh-open="1" title="Pick the PRs that you checked. The dashboard solves their conflicts, waits for the checks and merges them.">Finish and merge…</button>';
}
/** Gives the bar over the queues while the owner picks. */
export function mhBarHtml(group, queues) {
  if (mhPick.group !== group) return '';
  const can = queues.flatMap((q) => q.prs).filter(({ x }) => mhCan(x)), n = can.filter(({ x }) => mhPick.on.has(mhKey(x))).length;
  return '<div class="mh-bar"><span>Tick the PRs that you checked. The dashboard brings each one up to date, waits for green checks and merges it.</span>' +
    '<span class="mh-btns"><button class="mini" data-mh-all="1"' + (can.length ? '' : ' disabled') + '>' + mhAllLabel(n, can.length) + '</button><button class="mini primary" data-mh-go="1"' + (n ? '' : ' disabled') + '>' + mhLabel(n) + '</button><button class="mini" data-mh-cancel="1">Cancel</button></span></div>';
}
/** Gives the tick box of the queue PR `x` while the owner picks; a PR that cannot be picked gets an empty cell. */
export function mhBoxHtml(group, x, ctx) {
  if (mhPick.group !== group) return '';
  if (!mhCan(x)) return '<span></span>';
  return '<input type="checkbox" class="mh-box" data-mh-pick="' + ctx.escA(mhKey(x)) + '" aria-label="' + ctx.escA('Finish and merge PR #' + x.number) + '"' + (mhPick.on.has(mhKey(x)) ? ' checked' : '') + '>';
}
/**
 * Gives the hand-over part of the row of `x`: `Handed over` with Take back, or `Came back` with the reason and Dismiss.
 * While the owner picks, a PR whose decision sheet has an open box shows that: the hand-over answers it with option A.
 */
export function mhStateHtml(group, x, ctx) {
  const h = x && x.handover;
  const ask = mhPick.group === group && x && x.sheet && x.status !== 'answer'
    ? '<span class="chip warn" title="The decision sheet of this PR has an open question. When you hand the PR over, it gets the recommended answer.">Open questions</span>' : '';
  if (!h || h.state === 'merged') return ask;
  const on = h.state === 'on', cls = on ? (h.owner ? ' warn' : ' live') : ' bad';
  return ask + '<span class="chip' + cls + '" title="' + ctx.escA(h.why || '') + '">' + (on ? 'Handed over' : 'Came back') + '</span>' +
    '<button class="mini" data-mh-back="' + ctx.escA(mhKey(x)) + '" title="' + (on ? 'You finish and merge this PR yourself' : 'Remove this mark') + '">' + (on ? 'Take back' : 'Dismiss') + '</button>' +
    (on && !h.owner ? '' : '<span class="mh-why">' + ctx.esc(h.why || '') + '</span>');
}
/**
 * Binds the controls in `body`, a painted checklist of `group`; `merge` is the `merge` field of GET /api/ledger. `ctx` gives
 * `post` and `renderChecklist`. The hand-over asks one time and names each PR with its target branch.
 */
export function bindHandover(body, group, merge, ctx) {
  const each = (sel, ev, fn) => body.querySelectorAll(sel).forEach((el) => el.addEventListener(ev, () => fn(el)));
  const paint = () => { body._ck = null; return ctx.renderChecklist(true); };
  const all = (merge || []).flatMap((q) => q.prs.map((x) => ({ x, base: q.base })));
  const can = all.filter(({ x }) => mhCan(x));
  const picked = () => can.filter(({ x }) => mhPick.on.has(mhKey(x)));
  const count = () => {
    const n = picked().length;
    body.querySelectorAll('[data-mh-go]').forEach((b) => { b.disabled = !n; b.textContent = mhLabel(n); });
    body.querySelectorAll('[data-mh-all]').forEach((b) => { b.textContent = mhAllLabel(n, can.length); });
  };
  const send = async (url, data) => {
    try {
      const r = await ctx.post(url, data);
      if (r && !r.error && r.ok !== false) return true;
      alert('⚠️ ' + ((r && (r.error || r.output)) || 'Cannot save the hand-over.'));
    } catch (e) { alert('⚠️ Cannot save the hand-over: ' + String((e && e.message) || e)); }
    return false;
  };
  const close = () => { mhPick.group = null; mhPick.on.clear(); };
  each('[data-mh-open]', 'click', () => { mhPick.group = group; mhPick.on.clear(); paint(); });
  each('[data-mh-cancel]', 'click', () => { close(); paint(); });
  each('[data-mh-pick]', 'change', (box) => {
    if (box.checked) mhPick.on.add(box.dataset.mhPick); else mhPick.on.delete(box.dataset.mhPick);
    count();
  });
  each('[data-mh-all]', 'click', () => {
    const on = picked().length < can.length;
    mhPick.on.clear();
    if (on) can.forEach(({ x }) => mhPick.on.add(mhKey(x)));
    body.querySelectorAll('[data-mh-pick]').forEach((box) => { box.checked = mhPick.on.has(box.dataset.mhPick); });
    count();
  });
  each('[data-mh-go]', 'click', async (btn) => {
    const list = picked();
    if (!list.length || !confirm('Finish and merge ' + (list.length === 1 ? 'this PR' : 'these ' + list.length + ' PRs') + '?\n\n' +
      list.map(({ x, base }) => x.project + ' #' + x.number + ' → ' + base + (x.sheet ? ' (open questions)' : '')).join('\n') +
      (list.some(({ x }) => x.sheet) ? '\n\nOpen questions of a decision sheet get the recommended answer (option A).' : '') +
      '\n\nEach one merges when it has no conflict and green checks. A PR that needs a code change comes back to you.')) return;
    btn.disabled = true;
    let method = null;
    try { method = localStorage.getItem('dash-merge-method'); } catch {}
    if (await send('/api/merge/hand-over', { group, method, prs: list.map(({ x }) => ({ project: x.project, slug: x.slug, number: x.number, head: x.head })) })) close();
    await paint();
  });
  each('[data-mh-back]', 'click', async (btn) => {
    btn.disabled = true;
    const at = btn.dataset.mhBack.lastIndexOf('#');
    await send('/api/merge/take-back', { group, project: btn.dataset.mhBack.slice(0, at), number: +btn.dataset.mhBack.slice(at + 1) });
    await paint();
  });
}
