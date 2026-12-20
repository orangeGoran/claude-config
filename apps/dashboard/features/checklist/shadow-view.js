// shadow-view.js — the Shadow dialog of the conductor bar (docs/plans-dashboard.md, "The shadow conductor"): per event
// batch, the dash actions that the conductor ran next to the actions that the shadow (Codex) would run, the match of
// each action, and the owner's pick of the better side; the score of all kept batches at the top.
import { icon } from '../../page/js/icons.js';

/** The pick buttons of a batch: the stored value (SHADOW_PICKS of conductor/shadow.mjs) and its label. */
const PICKS = [['claude', 'Claude'], ['codex', 'Codex'], ['same', 'Same'], ['wrong', 'Both wrong']];
/** The label of each kind of record (SHADOW_KINDS of conductor/shadow.mjs). */
const KINDS = { batch: 'Event batch', owner: 'Your message' };
/** The text of each match of a compare row. */
const MATCH = { same: 'same', claude: 'only Claude', codex: 'only Codex' };

/** Gives `ms` as seconds (`41 s`) or minutes (`3.2 min`); '' for no number. */
export function shSecs(ms) {
  if (!Number.isFinite(ms)) return '';
  return ms < 120000 ? Math.round(ms / 1000) + ' s' : (ms / 60000).toFixed(1) + ' min';
}

/**
 * Gives the HTML of the score `s` (GET /api/conductor/shadow `score`): the match share, the owner's picks, the median
 * times and the verbs that differ most. `t` gives `esc`. All text is escaped.
 */
export function shScoreHtml(s, t) {
  const pct = (v) => (v == null ? '–' : t.esc(String(v)) + ' %');
  if (!s || !s.batches) return '<p class="dim">No batch yet. The next event batch of the conductor goes to the shadow too.</p>';
  const p = s.picks || {};
  return '<div class="shscore">' +
    '<div><b>' + (s.matchPct == null ? '–' : t.esc(String(s.matchPct)) + ' %') + '</b><span class="dim">actions match (' + t.esc(String(s.compared)) + ' of ' + t.esc(String(s.batches)) + ' compared)' +
      (s.byKind ? ' · events ' + pct(s.byKind.batch) + ' · your messages ' + pct(s.byKind.owner) : '') + '</span></div>' +
    '<div><b>' + PICKS.map(([k]) => t.esc(String(p[k] || 0))).join(' · ') + '</b><span class="dim">your picks: Claude · Codex · same · both wrong</span></div>' +
    '<div><b>' + t.esc(shSecs(s.medianMs?.claude) || '–') + ' / ' + t.esc(shSecs(s.medianMs?.codex) || '–') + '</b><span class="dim">median turn: Claude / Codex</span></div>' +
    '<div><b>' + (s.diffs && s.diffs.length ? s.diffs.map((d) => t.esc(d.verb) + ' ' + t.esc(String(d.n)) + '×').join(', ') : '–') + '</b><span class="dim">where they differ most' +
      (s.notes ? ' · notes (not counted): Claude ' + t.esc(String(s.notes.claude)) + ', Codex ' + t.esc(String(s.notes.codex)) : '') + '</span></div>' +
    '</div>';
}

// one side of a batch: its state, its reply in a fold, and its actions when there is no compare yet
const sideHtml = (who, side, t) => {
  const head = '<div class="shside-h"><span class="chip ' + (who === 'Claude' ? 'shc' : 'shx') + '">' + who + (who === 'Claude' ? ' · acted' : ' · shadow') + '</span>';
  if (!side) return head + '<span class="dim">waiting for the turn</span></div>';
  const st = side.status === 'done' ? t.esc(shSecs(side.ms)) : '<span class="' + (side.status === 'failed' ? 'shbad' : 'dim') + '">' + t.esc(side.status || '') + '</span>';
  const why = side.why || side.error ? '<div class="dim shwhy">' + t.esc(side.why || side.error) + '</div>' : '';
  const noBlock = side.noBlock ? '<div class="shbad shwhy">The answer has no dash block, so its actions are not known.</div>' : '';
  const reply = side.reply ? '<details class="shreply"><summary>Reply</summary><pre>' + t.esc(side.reply) + '</pre></details>' : '';
  const tried = (side.commands || []).filter((c) => /dash/.test(c));
  const blocked = tried.length ? '<div class="dim shwhy">Tried in its sandbox (no network, so nothing ran): ' + tried.map((c) => '<code>' + t.esc(c) + '</code>').join(' ') + '</div>' : '';
  return head + st + '</div>' + why + noBlock + reply + blocked;
};

/**
 * Gives the HTML of one batch record `r` (GET /api/conductor/shadow `records`): the events, both sides, the compare rows
 * (each action with its match) and the pick buttons with the saved pick. `t` gives `esc` and `escA`. All text is escaped.
 */
export function shRecordHtml(r, t) {
  const c = r.compare;
  const rows = c ? (c.rows.length ? '<div class="shrows">' + c.rows.map((x) => '<div class="shrow sh-' + t.escA(x.match) + '"><span class="chip">' + t.esc(MATCH[x.match] || x.match) + '</span>' +
    '<div>' + (x.claude ? '<code>' + t.esc(x.claude) + '</code>' : '<span class="dim">–</span>') + '</div>' +
    '<div>' + (x.codex ? '<code>' + t.esc(x.codex) + '</code>' : '<span class="dim">–</span>') + '</div></div>').join('') + '</div>'
    : '<p class="dim">Both did nothing.</p>') : '';
  const when = Number.isFinite(r.at) ? new Date(r.at).toLocaleString() : '';
  const picked = r.pick?.pick;
  const owner = r.kind === 'owner';
  return '<li class="shrec" data-sh-id="' + t.escA(r.id) + '">' +
    '<div class="shrec-h"><span class="chip' + (owner ? ' shown' : '') + '">' + t.esc(KINDS[r.kind] || KINDS.batch) + '</span><b>' + t.esc(when) + '</b>' +
    (c ? '<span class="chip">' + t.esc(String(c.same)) + ' of ' + t.esc(String(c.total)) + ' actions match</span>' : '') + '</div>' +
    (owner ? '<pre class="shsaid">' + t.esc(r.text || '') + '</pre>' : '<details class="shev"><summary>Events</summary><pre>' + t.esc(r.text || '') + '</pre></details>') +
    '<div class="shcols"><div>' + sideHtml('Claude', r.claude, t) + '</div><div>' + sideHtml('Codex', r.codex, t) + '</div></div>' + rows +
    '<div class="shpick"><span class="dim">Better:</span>' + PICKS.map(([k, label]) => '<button type="button" class="mini' + (picked === k ? ' shon' : '') + '" data-sh-pick="' + k + '">' + t.esc(label) + '</button>').join('') +
    '<input class="shwhyin" type="text" maxlength="500" placeholder="Why (optional)" aria-label="Why" value="' + t.escA(r.pick?.why || '') + '"></div></li>';
}

let ctx;
/** The dialog: the element, its group, the last answer's text (a repaint only on a change) and the poll timer. */
const sh = { el: null, group: null, sig: '', timer: null };

/** Loads GET /api/conductor/shadow of the dialog's group and paints it, unless a why box has the focus. */
async function load() {
  const g = sh.group;
  if (!g || !sh.el?.open) return;
  let r;
  try { r = await fetch('/api/conductor/shadow?group=' + encodeURIComponent(g)).then((x) => x.json()); } catch { return; }
  if (g !== sh.group || !r || r.error) return;
  const sig = JSON.stringify(r);
  if (sig === sh.sig || sh.el.contains(document.activeElement) && document.activeElement.matches('.shwhyin')) return;
  sh.sig = sig;
  // the open folds stay open over a repaint
  const open = new Set([...sh.el.querySelectorAll('details[open]')].map((d) => d.closest('[data-sh-id]')?.dataset.shId + ':' + d.className));
  sh.el.querySelector('.shtop').innerHTML = shScoreHtml(r.score, ctx);
  sh.el.querySelector('.shl').innerHTML = (r.records || []).map((x) => shRecordHtml(x, ctx)).join('');
  for (const d of sh.el.querySelectorAll('details')) if (open.has(d.closest('[data-sh-id]')?.dataset.shId + ':' + d.className)) d.open = true;
}

/** Saves the pick of the button `b` with the why text of its batch: POST /api/conductor/shadow/pick. */
async function savePick(b) {
  const li = b.closest('[data-sh-id]');
  let r;
  try { r = await ctx.post('/api/conductor/shadow/pick', { group: sh.group, id: li.dataset.shId, pick: b.dataset.shPick, why: li.querySelector('.shwhyin').value }); }
  catch (e) { r = { error: String((e && e.message) || e) }; }
  if (!r || r.error) return alert('⚠️ ' + ((r && r.error) || 'Cannot save the pick'));
  li.querySelectorAll('[data-sh-pick]').forEach((x) => x.classList.toggle('shon', x === b));
  sh.sig = '';
}

/**
 * Makes the Shadow dialog (#shdlg) at the end of the page body and binds it: a pick button saves, the ✕, the backdrop
 * and Esc close it. operations: esc, escA, post.
 */
export function initShadowView(operations) {
  ctx = operations;
  if (sh.el || typeof document === 'undefined' || !document.body) return;
  const el = document.createElement('dialog');
  el.id = 'shdlg'; el.className = 'keysdlg shdlg'; el.setAttribute('aria-labelledby', 'shdlgt');
  el.innerHTML = '<div class="keyshead"><h2 id="shdlgt">' + icon('split') + 'Shadow compare <span class="shn dim"></span></h2>' +
    '<button type="button" class="mini" data-sh-close aria-label="Close">' + icon('x', 'solo') + '</button></div>' +
    '<p class="dim shhint">Each event batch goes to the conductor and to Codex. Only the conductor acts; Codex lists what it would do, in a read-only sandbox with no network. Pick the better answer.</p>' +
    '<div class="shtop"></div><ul class="shl" aria-label="Compared batches"></ul>';
  document.body.append(el);
  sh.el = el;
  el.addEventListener('click', (e) => {
    const t = e.target.closest ? e.target : null;
    if (t === el || (t && t.closest('[data-sh-close]'))) return el.close();
    const b = t && t.closest('[data-sh-pick]');
    if (b) savePick(b);
  });
  el.addEventListener('close', () => { clearInterval(sh.timer); sh.timer = null; });
}

/** Opens the Shadow dialog for `group` and loads it again every 5 seconds while it is open. */
export function openShadowView(group) {
  if (!sh.el || !group) return;
  if (group !== sh.group) { sh.group = group; sh.sig = ''; sh.el.querySelector('.shtop').innerHTML = ''; sh.el.querySelector('.shl').innerHTML = '<li class="dim">Loading…</li>'; }
  sh.el.querySelector('.shn').textContent = group;
  sh.el.showModal();
  load();
  clearInterval(sh.timer);
  sh.timer = setInterval(load, 5000);
}
