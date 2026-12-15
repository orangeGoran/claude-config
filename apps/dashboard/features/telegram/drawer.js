import { icon, setIconText } from '../../page/js/icons.js';
// --- Telegram drawer: the Telegram set-up state, the short-mode switch, a test message, and the rules with add, edit and
// remove. Data: GET and POST /api/notify. Guide: docs/plans-dashboard.md, "Telegram".
let ctx;
let byId, closeLog, setBack, esc, escA, post;
const TITLE = 'telegram';
/** Sets the page operations and binds the ⋯ menu button. */
export function initTelegram(operations) {
  ctx = operations;
  ({ byId, closeLog, setBack, esc, escA, post } = ctx);
  byId('telegramBtn').addEventListener('click', () => (showing() ? closeLog() : openTelegram()));
}
const showing = () => byId('logpane').classList.contains('open') && byId('logtitle').textContent === TITLE;

// the rule kinds, in the order of the Kind select, with the text of the Sends column
const KINDS = {
  'plan-done': 'one message per plan when its PR opens (or merges)',
  quota: 'one message when the Claude or Codex usage reaches a percent',
  'run-failed': 'a failed run, with its reason and URGENT or Can wait',
  idle: 'one message when no plan has run for some minutes',
  'conductor-asks': 'the conductor’s question to you',
};
let editing = null;   // the id of the rule in the form, or null for a new rule

/** Opens the drawer and draws it. */
export function openTelegram() {
  closeLog(); setBack(null);
  editing = null;
  setIconText(byId('logtitle'), 'bell', TITLE);
  byId('logpane').classList.add('open');
  byId('logbody').innerHTML = '<div class="setup">loading…</div>';
  draw();
}

/** Gives the fields of the rule `r` (or a new rule of `kind`) as form HTML. */
export function ruleFields(kind, r = {}) {
  if (kind === 'plan-done') return '<span class="flabel">Plans</span><input type="text" class="mono" id="tgPlans" value="' + escA((r.plans || []).join(' ')) +
    '" placeholder="plan slugs, with or without the time stamp, space between" aria-label="plan slugs">' +
    '<span class="flabel">When</span><label><input type="checkbox" id="tgMerged"' + (r.merged ? ' checked' : '') + '> wait for the merge, not the PR</label>';
  if (kind === 'quota') return '<span class="flabel">Percents</span><input type="text" id="tgAt" value="' + escA((r.at || [80, 90]).join(' ')) +
    '" placeholder="for example 60 80 90" aria-label="percents">' +
    '<span class="flabel">Engine</span><select id="tgEngine" aria-label="engine">' +
    ['', 'claude', 'codex'].map((e) => '<option value="' + e + '"' + ((r.engine || '') === e ? ' selected' : '') + '>' + (e || 'Claude and Codex') + '</option>').join('') + '</select>';
  if (kind === 'idle') return '<span class="flabel">Minutes</span><input type="number" id="tgMinutes" min="5" max="1440" step="1" value="' + escA(String(r.minutes ?? 15)) + '" aria-label="minutes">';
  return '';
}

/** Gives the rule of the form fields for `kind`. Example: quota with "60 80" → { kind: 'quota', at: [60, 80] }. */
export function readRule(kind, val) {
  if (kind === 'plan-done') return { kind, plans: val('tgPlans').split(/[\s,]+/).filter(Boolean), merged: !!val('tgMerged', true) };
  if (kind === 'quota') {
    const engine = val('tgEngine');
    return { kind, at: val('tgAt').split(/[\s,%]+/).filter(Boolean).map(Number), ...(engine ? { engine } : {}) };
  }
  if (kind === 'idle') return { kind, minutes: Number(val('tgMinutes')) };
  return { kind };
}

async function draw() {
  let d;
  try { d = await (await fetch('/api/notify')).json(); } catch { d = null; }
  if (!showing()) return;
  if (!d || !Array.isArray(d.rules)) { byId('logbody').innerHTML = '<div class="setup"><p class="dim">The dashboard did not answer. Try again.</p></div>'; return; }
  const rule = editing && d.rules.find((r) => r.id === editing);
  if (editing && !rule) editing = null;
  const kind = rule ? rule.kind : (byId('tgKind')?.value || 'plan-done');
  let h = '<div class="setup tg">';
  // the set-up state
  h += '<div class="pcard"><div class="pcard-body">';
  if (d.ready) {
    h += '<span class="flabel">Status</span><span>' + icon('check') + 'Ready · chat ' + esc(String(d.chatId)) +
      ' <button class="pbtn" id="tgTest">' + icon('play') + 'Send test</button></span>' +
      '<span class="flabel">Messages</span><label><input type="checkbox" id="tgShort"' + (d.short ? ' checked' : '') + '> short: only the first line</label>';
  } else {
    h += '<span class="flabel">Status</span><span>' + icon('warn') + 'Not set up. The rules wait until it is.</span>';
  }
  h += '</div>';
  if (!d.ready) h += '<div class="pcard-foot">In Telegram, open @BotFather, send /newbot and copy the token. Open your bot and press Start. Then, in this repo:' +
    '<pre class="mono">printf \'{"token":"%s"}\\n\' \'PASTE_TOKEN\' &gt; ~/.claude/pipeline-dashboard/telegram.json\nnode apps/dashboard/features/telegram/setup.mjs</pre></div>';
  h += '</div>';
  // the rules
  h += '<p class="hint">Only these rules send a message. A conductor adds rules when you ask it in its chat; its rules show its group in By.</p>';
  h += d.rules.length ? '<table class="tg-table"><thead><tr><th>Rule</th><th>Sends</th><th>By</th><th></th></tr></thead><tbody>' +
    d.rules.map((r) => '<tr' + (r.id === editing ? ' class="tg-editing"' : '') + '><td class="mono">' + esc(r.line.replace(/ · by .*$/, '')) + '</td><td>' + esc(KINDS[r.kind] || '') +
      '</td><td>' + esc(r.by || 'you') + '</td><td class="tg-acts"><button class="pbtn" data-tgedit="' + escA(r.id) + '">' + icon('edit') + 'Edit</button>' +
      '<button class="rmbtn" data-tgrm="' + escA(r.id) + '">' + icon('trash') + 'Delete</button></td></tr>').join('') + '</tbody></table>'
    : '<p class="dim">No rules: no message is sent.</p>';
  // the form: a new rule, or the rule in edit
  h += '<div class="pcard"><div class="pcard-head"><b>' + (rule ? 'Edit ' + esc(rule.id) : 'New rule') + '</b></div><div class="pcard-body">' +
    '<span class="flabel">Kind</span><select id="tgKind" aria-label="rule kind"' + (rule ? ' disabled' : '') + '>' +
    Object.keys(KINDS).map((k) => '<option value="' + k + '"' + (k === kind ? ' selected' : '') + '>' + k + '</option>').join('') + '</select>' +
    ruleFields(kind, rule || {}) + '</div><div class="pcard-foot">' + esc(KINDS[kind]) +
    ' <span style="flex:1"></span>' + (rule ? '<button class="pbtn" id="tgCancel">Cancel</button>' : '') +
    '<button class="primary" id="tgSave">' + (rule ? 'Save' : icon('plus') + 'Add rule') + '</button></div></div>';
  h += '</div>';
  byId('logbody').innerHTML = h;
  bind(d, kind);
}

function bind(d, kind) {
  const val = (id, checked) => { const el = byId(id); return !el ? '' : checked ? el.checked : el.value.trim(); };
  byId('tgTest')?.addEventListener('click', () => post('/api/notify', { action: 'send', text: 'Test message from the dashboard.' }).then((r) => { if (r.ok) alert('✅ Sent. Check Telegram.'); }));
  byId('tgShort')?.addEventListener('change', (e) => post('/api/notify', { action: 'settings', short: e.target.checked }).then(draw));
  byId('tgKind').addEventListener('change', draw);
  byId('logbody').querySelectorAll('[data-tgedit]').forEach((el) => el.addEventListener('click', () => { editing = el.dataset.tgedit; draw(); }));
  byId('logbody').querySelectorAll('[data-tgrm]').forEach((el) => el.addEventListener('click', async () => {
    const r = d.rules.find((x) => x.id === el.dataset.tgrm);
    if (!r || !confirm('Delete rule ' + r.id + '?\n\n' + r.line)) return;
    await post('/api/notify', { action: 'remove', id: r.id });
    if (editing === r.id) editing = null;
    draw();
  }));
  byId('tgCancel')?.addEventListener('click', () => { editing = null; draw(); });
  byId('tgSave').addEventListener('click', async () => {
    const rule = readRule(kind, val);
    const r = await post('/api/notify', editing ? { action: 'update', id: editing, rule } : { action: 'add', rule });
    if (!r.ok) { if (!r.output) alert('⚠️ ' + (r.error || 'The rule was not saved.')); return; }
    if (r.existing) alert('This rule exists already: ' + r.line);
    editing = null;
    draw();
  });
}
