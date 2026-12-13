import { icon } from '../../page/js/icons.js';
let ctx;
export function initJumpCard(operations) { ctx = operations; }

/**
 * Gives the part of a ledger.md text that the checklist shows: without `# ` title lines, without the help line
 * of the template ("Goals, holds and notes of this group. …"), and without `## ` sections that have no text.
 * Gives '' when nothing is written.
 */
function ledgerBody(text) {
  const parts = String(text || '').replace(/\r\n/g, '\n').split(/^(?=## )/m);
  const out = [];
  for (const part of parts) {
    const lines = part.split('\n').filter((l) => !/^# /.test(l) && !l.startsWith('Goals, holds and notes of this group.'));
    const head = lines[0] && lines[0].startsWith('## ') ? lines.shift() : null;
    const rest = lines.join('\n').trim();
    if (rest) out.push((head ? head + '\n\n' : '') + rest);
  }
  return out.join('\n\n');
}
// the PR boxes of the Contracts jump card that the owner unticked ("<project>\n<path>#<n>", or
// "<project>\n<path>\n<sprint>#<n>" for a sprint card), for the open page only
const ckJumpOff = new Set();
/**
 * Gives the HTML of the "Contracts jump" box for the `contracts` items of GET /api/ledger, or '' when there are none.
 * `off` holds the unticked PR boxes. It has no side effects.
 */
function jumpCardHtml(items, off) {
  if (!Array.isArray(items) || !items.length) return '';
  const n7 = (x) => ctx.esc(String(x || '').slice(0, 7) || '—');
  const prLink = (p) => (p.url ? '<a href="' + ctx.escA(p.url) + '" target="_blank">#' + ctx.esc(String(p.number)) + '</a>' : '#' + ctx.esc(String(p.number)));
  const nums = (list) => list.map((p) => '#' + String(p.number)).join(', ');
  let h = '<div class="ck-box"><h3>Contracts jump</h3>';
  for (const it of items) {
    // a sprint card has its own key, so its Confirm and its PR boxes do not mix with the base card of the same path
    const key = String(it.project) + '\n' + String(it.path) + (it.sprint ? '\n' + String(it.sprint) : '');
    const branch = ctx.esc(String(it.branch || '?'));
    const confirm = '<button class="mini" data-jconfirm="' + ctx.escA(key) + '">Confirm</button>';
    h += '<div class="ck-jump"><div class="ck-key">' + ctx.projPill(it.project) + ' <b>' + ctx.esc(String(it.path)) + '</b>' +
      (it.sprint ? ' · sprint ' + ctx.esc(String(it.sprint)) : '') + ' <span class="dim">' +
      n7(it.pin) + ' → ' + n7(it.tip) + ' (origin/' + branch + ')</span></div>';
    const st = it.state;
    // the drafts of the upstream are left out of a jump: say so, else "no open PR" is wrong while drafts are open
    const draftNote = (it.drafts || []).length ? ' (' + ctx.esc(nums(it.drafts)) + (it.drafts.length === 1 ? ' is a draft' : ' are drafts') + ', left out)' : '';
    if (st === 'unchecked') h += '<div class="dim">Not checked yet. The watcher checks once a minute.</div>';
    else if (st === 'error') h += '<div class="bad">' + ctx.esc(String(it.error || 'error')) + '</div>';
    else if (st === 'up-to-date') h += '<div class="dim">Not behind origin/' + branch + '. No open, non-draft PR upstream' + draftNote + '.</div>';
    else if (st === 'diverged') h += '<div class="dim">The pin is ahead of origin/' + branch + ' or on another line. No jump is offered.</div>';
    else if (st === 'blocked') {
      h += '<div>A jump plan is on its way:</div>';
      for (const b of it.blockers || []) {
        if (!b.slug) { h += '<div class="bad">Cannot read the open PRs of this repo: ' + ctx.esc(String(b.error || '')) + '. No jump is offered until they can be read.</div>'; continue; }
        h += '<div class="ck-row"><a href="#" data-sopen="' + ctx.escA(String(it.project) + '/' + b.slug) + '">' + ctx.esc(String(b.slug)) + '</a>' +
          (b.pr ? ' ' + prLink(b.pr) + ' <span class="dim">' + ctx.esc(String(b.pr.state || '').toLowerCase()) + '</span>' : '') +
          (b.pushed === true ? ' <span class="chip ok">pushed' + icon('check', 'after') + '</span>' : b.pushed === false ? ' <span class="chip warn">not on origin yet' + icon('x', 'after') + '</span>' : '') + '</div>' +
          (b.pushed === false && b.push ? '<pre class="ck-push">' + ctx.esc(String(b.push)) + '</pre>' : '');
      }
      h += '<div class="dim">Archive the plan to get a new recommendation.</div>';
    } else if (st === 'batch') {
      h += '<div>Recommended: one jump after ' + ctx.esc(nums(it.recommended || [])) + draftNote + '</div>';
      for (const p of it.recommended || []) {
        const n = String(p.number);
        h += '<label><input type="checkbox" data-jkey="' + ctx.escA(key) + '" data-jpr="' + ctx.escA(n) + '"' + (off && off.has(key + '#' + n) ? '' : ' checked') + '> ' +
          prLink(p) + ' ' + ctx.esc(String(p.title || '')) + '</label>';
      }
      h += confirm;
    } else if (st === 'now') h += '<div>No open, non-draft PR upstream' + draftNote + '. Jump now to ' + n7(it.tip) + '.</div>' + confirm;
    h += '</div>';
  }
  return h + '</div>';
}
/** Binds the PR boxes and the Confirm buttons of the Contracts jump box in `body`, after each paint of the checklist. */
function bindJumpCard(body) {
  body.querySelectorAll('[data-jpr]').forEach((c) => c.addEventListener('change', () => {
    const k = c.dataset.jkey + '#' + c.dataset.jpr;
    if (c.checked) ckJumpOff.delete(k); else ckJumpOff.add(k);
  }));
  body.querySelectorAll('[data-jconfirm]').forEach((btn) => btn.addEventListener('click', async () => {
    const [project, path, sprint] = btn.dataset.jconfirm.split('\n');
    // the key holds a line end: compared here, not in an attribute selector
    const prs = [...body.querySelectorAll('[data-jpr]')].filter((c) => c.dataset.jkey === btn.dataset.jconfirm && c.checked)
      .map((c) => +c.dataset.jpr);
    if (prs.length > 50) return alert('Pick at most 50 PRs.');
    try {
      const r = await ctx.post('/api/contracts/jump', sprint ? { project, path, prs, sprint } : { project, path, prs });
      if (r && r.error) alert('⚠️ ' + r.error);
    } catch (e) { alert('⚠️ Cannot write the jump plan: ' + String((e && e.message) || e)); }
    body._ck = null;
    ctx.renderChecklist(true);
  }));
}

export { ledgerBody, ckJumpOff, jumpCardHtml, bindJumpCard };
