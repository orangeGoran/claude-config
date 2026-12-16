import { icon, setIconText } from '../../page/js/icons.js';
// --- Telegram drawer: the Telegram set-up state, the short-mode switch, a test message, and the rules as a stacked list
// (a title, a dim detail line, the owner chip, an on/off switch and Edit). The form opens for Add rule or Edit, under
// its row; Delete is in the form. Data: GET and POST /api/notify. Guide: docs/plans-dashboard.md, "Telegram".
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

// the rule kinds, in the order of the Kind select, with the label of the select
export const KIND_LABEL = {
  'run-failed': 'A run fails',
  quota: 'Usage reaches a percent',
  'plan-done': 'A plan’s PR opens or merges',
  idle: 'Nothing runs for a time',
  'conductor-asks': 'The conductor asks you',
};
const ENGINE_LABEL = { claude: 'Claude', codex: 'Codex' };
const short = (slug) => String(slug).replace(/^\d{8}-\d{6}-/, '');

/**
 * Gives the title and the detail line of the rule `r`, in plain words.
 * Example: { kind: 'quota', at: [80, 90] } → { title: 'Usage reaches 80%, 90%', detail: 'Claude and Codex · once per threshold per usage period' }.
 */
export function ruleWords(r) {
  if (r.kind === 'run-failed') return { title: 'A run fails', detail: 'With its reason, and URGENT or Can wait' };
  if (r.kind === 'quota') return { title: 'Usage reaches ' + (r.at || []).map((n) => n + '%').join(', '),
    detail: (ENGINE_LABEL[r.engine] || 'Claude and Codex') + ' · once per threshold per usage period' };
  if (r.kind === 'idle') return { title: 'Nothing runs for ' + r.minutes + ' min', detail: 'Once, until a run starts again' };
  if (r.kind === 'conductor-asks') return { title: 'The conductor asks you', detail: 'Its question, when it writes to you' };
  if (r.kind === 'plan-done') {
    const plans = r.plans || [], done = r.done || [];
    return { title: (r.merged ? 'PR merges: ' : 'PR opens: ') + plans.map(short).join(', '),
      detail: done.length + ' of ' + plans.length + ' done' + ' · the rule goes away when all are done' };
  }
  return { title: r.kind, detail: '' };
}

let editing = null;   // null: no form; 'new': the form of a new rule; else the id of the rule in the form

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
    '" placeholder="plan slugs, with or without the time stamp" aria-label="plan slugs">' +
    '<span class="flabel">When</span><label><input type="checkbox" id="tgMerged"' + (r.merged ? ' checked' : '') + '> wait for the merge, not the PR</label>';
  if (kind === 'quota') return '<span class="flabel">Percents</span><input type="text" id="tgAt" value="' + escA((r.at || [80, 90]).join(' ')) +
    '" placeholder="for example 60 80 90" aria-label="percents">' +
    '<span class="flabel">Engine</span><select id="tgEngine" aria-label="engine">' +
    ['', 'claude', 'codex'].map((e) => '<option value="' + e + '"' + ((r.engine || '') === e ? ' selected' : '') + '>' + (ENGINE_LABEL[e] || 'Claude and Codex') + '</option>').join('') + '</select>';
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

/** Gives the HTML of the rule form: for the rule `rule`, or a new rule of `kind` when `rule` is null. */
function formHtml(rule, kind) {
  return '<div class="tg-form" role="group" aria-label="' + (rule ? 'edit rule ' + escA(rule.id) : 'new rule') + '"><div class="pcard-body">' +
    '<span class="flabel">Send when</span><select id="tgKind" aria-label="rule kind"' + (rule ? ' disabled' : '') + '>' +
    Object.keys(KIND_LABEL).map((k) => '<option value="' + k + '"' + (k === kind ? ' selected' : '') + '>' + esc(KIND_LABEL[k]) + '</option>').join('') + '</select>' +
    ruleFields(kind, rule || {}) + '</div><div class="tg-formbar">' +
    (rule ? '<button class="rmbtn" id="tgDelete">' + icon('trash') + 'Delete</button>' : '') + '<span class="tg-grow"></span>' +
    '<button class="pbtn tg-txt" id="tgCancel">Cancel</button>' +
    '<button class="primary" id="tgSave">' + (rule ? 'Save' : 'Add rule') + '</button></div></div>';
}

async function draw() {
  let d;
  try { d = await (await fetch('/api/notify')).json(); } catch { d = null; }
  if (!showing()) return;
  if (!d || !Array.isArray(d.rules)) { byId('logbody').innerHTML = '<div class="setup"><p class="dim">The dashboard did not answer. Try again.</p></div>'; return; }
  const rule = editing && editing !== 'new' ? d.rules.find((r) => r.id === editing) : null;
  if (editing && editing !== 'new' && !rule) editing = null;
  const kind = rule ? rule.kind : (byId('tgKind')?.value || 'run-failed');
  let h = '<div class="setup tg">';
  // the set-up state: one line, and the steps while it is not set up
  h += '<div class="tg-status">';
  if (d.ready) {
    h += '<div class="tg-line"><span class="tg-ok">' + icon('check') + 'Connected</span><span class="dim">chat ' + esc(String(d.chatId)) + '</span>' +
      '<span class="tg-grow"></span><button class="pbtn tg-txt" id="tgTest">' + icon('play') + 'Send test</button></div>' +
      '<label class="tg-line tg-switchrow"><input type="checkbox" role="switch" class="tg-switch" id="tgShort"' + (d.short ? ' checked' : '') +
      '><span>Short messages <span class="dim">· only the first line</span></span></label>';
  } else {
    h += '<div class="tg-line"><span class="tg-warn">' + icon('warn') + 'Not connected</span><span class="dim">the rules wait until it is</span></div>' +
      '<ol class="tg-steps"><li>In Telegram, open @BotFather, send /newbot and copy the token.</li><li>Open your bot and press Start.</li>' +
      '<li>In this repo, run:<pre class="mono">printf \'{"token":"%s"}\\n\' \'PASTE_TOKEN\' &gt; ~/.claude/pipeline-dashboard/telegram.json\nnode apps/dashboard/features/telegram/setup.mjs</pre></li></ol>';
  }
  h += '</div>';
  // the rules
  const on = d.rules.filter((r) => !r.off).length;
  h += '<div class="tg-head"><b>Rules</b><span class="dim">' + on + ' of ' + d.rules.length + ' on</span><span class="tg-grow"></span>' +
    (editing === 'new' ? '' : '<button class="pbtn tg-txt" id="tgAdd">' + icon('plus') + 'Add rule</button>') + '</div>';
  if (editing === 'new') h += formHtml(null, kind);
  h += '<p class="hint">Only these rules send a message. Ask a conductor in its chat to add one; its rules show its group.</p>';
  if (!d.rules.length) h += '<p class="dim">No rules: no message is sent.</p>';
  h += '<ul class="tg-list">' + d.rules.map((r) => {
    const w = ruleWords(r);
    const full = r.kind === 'plan-done' ? ' title="' + escA(r.plans.join(' ')) + '"' : '';
    return '<li class="tg-rule' + (r.off ? ' tg-off' : '') + (r.id === editing ? ' tg-editing' : '') + '">' +
      '<label class="tg-toggle" title="' + (r.off ? 'paused: click to turn on' : 'on: click to pause') + '"><input type="checkbox" role="switch" class="tg-switch" data-tgon="' + escA(r.id) + '"' +
        (r.off ? '' : ' checked') + ' aria-label="' + escA(w.title) + ': on or paused"></label>' +
      '<div class="tg-text"><div class="tg-title"' + full + '>' + esc(w.title) + '</div>' +
      '<div class="tg-detail dim">' + esc(w.detail) + '</div></div>' +
      '<span class="chip" title="added by ' + escA(r.by || 'you') + '">' + esc(r.by || 'you') + '</span>' +
      (r.id === editing ? '' : '<button class="pbtn" data-tgedit="' + escA(r.id) + '" aria-label="edit ' + escA(w.title) + '" title="Edit">' + icon('edit', 'solo') + '</button>') +
      (r.id === editing ? formHtml(r, kind) : '') + '</li>';
  }).join('') + '</ul></div>';
  byId('logbody').innerHTML = h;
  bind(d, kind);
}

function bind(d, kind) {
  const val = (id, checked) => { const el = byId(id); return !el ? '' : checked ? el.checked : el.value.trim(); };
  const body = byId('logbody');
  byId('tgTest')?.addEventListener('click', () => post('/api/notify', { action: 'send', text: 'Test message from the dashboard.' }).then((r) => { if (r.ok) alert('✅ Sent. Check Telegram.'); }));
  byId('tgShort')?.addEventListener('change', (e) => post('/api/notify', { action: 'settings', short: e.target.checked }).then(() => draw()));
  byId('tgAdd')?.addEventListener('click', () => { editing = 'new'; draw().then(() => byId('tgKind')?.focus()); });
  byId('tgKind')?.addEventListener('change', () => draw());
  body.querySelectorAll('[data-tgon]').forEach((el) => el.addEventListener('change', () =>
    post('/api/notify', { action: 'pause', id: el.dataset.tgon, off: !el.checked }).then(() => draw())));
  body.querySelectorAll('[data-tgedit]').forEach((el) => el.addEventListener('click', () => { editing = el.dataset.tgedit; draw(); }));
  byId('tgCancel')?.addEventListener('click', () => { editing = null; draw(); });
  byId('tgDelete')?.addEventListener('click', async () => {
    const r = d.rules.find((x) => x.id === editing);
    if (!r || !confirm('Delete this rule?\n\n' + ruleWords(r).title)) return;
    await post('/api/notify', { action: 'remove', id: r.id });
    editing = null;
    draw();
  });
  byId('tgSave')?.addEventListener('click', async () => {
    const rule = readRule(kind, val);
    const r = await post('/api/notify', editing !== 'new' ? { action: 'update', id: editing, rule } : { action: 'add', rule });
    if (!r.ok) { if (!r.output) alert('⚠️ ' + (r.error || 'The rule was not saved.')); return; }
    if (r.existing) alert('This rule exists already: ' + r.line);
    editing = null;
    draw();
  });
}
