// The Telegram notification rules: which events the owner wants on Telegram. Pure functions: the caller reads and
// writes the rules file (telegram-rules.json in the central folder) and sends the texts.

/** The rule kinds. `dash notify add <kind> …` and POST /api/notify take these names. */
export const RULE_KINDS = ['plan-done', 'quota', 'run-failed', 'idle', 'conductor-asks'];
/** The rules of a new rules file (the owner's choice: a failure, a usage limit and a conductor question). */
export const DEFAULT_RULES = [
  { id: 'r1', kind: 'run-failed' },
  { id: 'r2', kind: 'quota', at: [80, 90] },
  { id: 'r3', kind: 'conductor-asks' },
];
/** The idle time (minutes) of an idle rule with no time. */
export const IDLE_MINUTES = 15;
export const ENGINES = ['claude', 'codex'];
// a quota window whose reset time moved more than this is a new period
const PERIOD_SHIFT_MS = 10 * 60000;
const WINDOW_LABEL = { five_hour: '5-hour', seven_day: 'weekly' };
const SLUG_RX = /^[a-z0-9][a-z0-9-]{0,120}$/;
const BY_RX = /^[a-z0-9][a-z0-9_-]{0,39}$/;
/** The owner of the rules that the owner adds (the page or dash notify with no --group). */
export const BY_OWNER = 'you';

/** Gives `{ rules, state }` of the rules file text `raw` (an object or null). A missing file gives the default rules. */
export const readRules = (raw) => {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.rules)) return { rules: DEFAULT_RULES.map((r) => ({ ...r })), state: {} };
  return { rules: raw.rules.filter((r) => r && RULE_KINDS.includes(r.kind)), state: raw.state && typeof raw.state === 'object' ? raw.state : {} };
};

/**
 * Checks one new rule `input` and gives `{ rule }` (without an id) or `{ error }`.
 * plan-done: `plans` (1 to 20 slugs, with or without the time stamp), `merged` (true: wait for the merge).
 * quota: `at` (1 to 5 whole percents, 1 to 100), `engine` (claude, codex, or none for both).
 * idle: `minutes` (5 to 1440). run-failed and conductor-asks take nothing.
 * `by` is who added the rule: a conductor's group name, or `you` (the default).
 */
export const checkRule = (input) => {
  const r = checkKind(input);
  if (r.error) return r;
  const by = input.by == null || input.by === '' ? BY_OWNER : String(input.by).toLowerCase();
  if (!BY_RX.test(by)) return { error: 'by must be a group name' };
  return { rule: { ...r.rule, by } };
};
const checkKind = (input) => {
  const kind = input && input.kind;
  if (!RULE_KINDS.includes(kind)) return { error: 'kind must be one of: ' + RULE_KINDS.join(', ') };
  if (kind === 'plan-done') {
    const plans = [...new Set((input.plans || []).map((p) => String(p).trim().replace(/\.md$/, '')))];
    if (!plans.length || plans.length > 20 || !plans.every((p) => SLUG_RX.test(p))) return { error: 'plan-done needs 1 to 20 plan slugs' };
    return { rule: { kind, plans, merged: input.merged === true, done: [] } };
  }
  if (kind === 'quota') {
    const at = [...new Set((input.at || []).map(Number))].sort((a, b) => a - b);
    if (!at.length || at.length > 5 || !at.every((n) => Number.isInteger(n) && n >= 1 && n <= 100)) return { error: 'quota needs 1 to 5 percents from 1 to 100' };
    if (input.engine != null && !ENGINES.includes(input.engine)) return { error: 'engine must be claude or codex' };
    return { rule: { kind, at, ...(input.engine ? { engine: input.engine } : {}) } };
  }
  if (kind === 'idle') {
    const minutes = input.minutes == null ? IDLE_MINUTES : Number(input.minutes);
    if (!Number.isInteger(minutes) || minutes < 5 || minutes > 1440) return { error: 'idle needs 5 to 1440 minutes' };
    return { rule: { kind, minutes } };
  }
  return { rule: { kind } };
};

/**
 * Tells if the rules `a` and `b` send the same messages: the same kind and the same values. `id`, `by` and `done` do
 * not count, except for plan-done, where `by` limits the projects (a conductor's rule matches only its group).
 */
export const sameRule = (a, b) => {
  const key = (r) => JSON.stringify([r.kind, [...(r.plans || [])].sort(), !!r.merged, r.at || [], r.engine || '', r.minutes ?? '',
    r.kind === 'plan-done' ? r.by || BY_OWNER : '']);
  return key(a) === key(b);
};

/** Gives the next free rule id (`r<n>`) of `rules`. */
export const nextId = (rules) => 'r' + (Math.max(0, ...rules.map((r) => Number(String(r.id).slice(1)) || 0)) + 1);

/** Gives one line per rule for `dash notify list`. Example: `r4 plan-done 0412-login 0413-export (1 of 2 done) · by shop`. */
export const ruleLine = (r) => ruleText(r) + ' · by ' + (r.by || BY_OWNER) + (r.off ? ' · paused' : '');
const ruleText = (r) => {
  if (r.kind === 'plan-done') return r.id + ' plan-done ' + r.plans.join(' ') + (r.merged ? ' --merged' : '') + ' (' + (r.done || []).length + ' of ' + r.plans.length + ' done)';
  if (r.kind === 'quota') return r.id + ' quota ' + r.at.join(' ') + (r.engine ? ' --engine ' + r.engine : '');
  if (r.kind === 'idle') return r.id + ' idle ' + r.minutes;
  return r.id + ' ' + r.kind;
};

/** Tells if the plan `slug` (the full slug of a run branch) is the plan `want` of a rule: the same slug, or the slug without its time stamp. */
export const samePlan = (slug, want) => slug === want || slug.replace(/^\d{8}-\d{6}-/, '') === want;
const branchSlug = (branch) => (/^auto\/(.+)$/.exec(String(branch || '')) || [])[1] || null;

/**
 * Gives the Telegram texts of the watcher events `events` of the project `proj` (`{ name, short }`), their cards and the
 * changed rules: `{ texts, cards, rules, changed }`. A plan-done rule with all its plans done leaves `rules`.
 * `cards` has one card `{ text, link, slug, run }` per text, in the same order: a PR card has no URL line (its link is
 * the PR address); a run card (`run: true`) has the link `link(slug)`. The texts are not redacted here.
 * `urgency(slug)` gives the urgency line of a failed run (see urgencyLine()); `link(slug)` gives the Open link of a run.
 * With a `run-failed` rule, a failed `run-outcome` gives `<label> · run failed · <slug>` with its status, or, when the event
 * has `blocked` (core/blocked.mjs), `<label> · run blocked · <slug>` with the reason and the next step. An event whose
 * `blocked` is `old` or `repeat` (an old lost run, a second event of the same lost session) gives no text. A lost event of
 * a new session PID, and another block whose event has no `previousBlocked`, give their text also when the previous
 * outcome was failed.
 */
export const eventTexts = (rules, proj, events, { urgency = () => '', link = () => null } = {}) => {
  const texts = [], cards = [];
  let changed = false;
  let out = rules.map((r) => ({ ...r }));
  const label = proj.short || proj.name;
  for (const e of events) {
    if ((e.type === 'pr-opened' || e.type === 'pr-merged') && branchSlug(e.branch)) {
      const slug = branchSlug(e.branch);
      for (const r of out) {
        if (r.kind !== 'plan-done' || r.merged !== (e.type === 'pr-merged')) continue;
        // a conductor's rule names the plans of its own group only
        if (r.by && r.by !== BY_OWNER && proj.group !== r.by) continue;
        const want = r.plans.find((p) => samePlan(slug, p) && !(r.done || []).includes(p));
        if (!want) continue;
        r.done = [...(r.done || []), want];
        changed = true;
        const all = r.done.length === r.plans.length;
        const lines = [label + ' · PR #' + e.number + (e.type === 'pr-merged' ? ' merged' : ' opened') + ' · ' + (e.title || slug),
          r.plans.length > 1 ? r.done.length + ' of ' + r.plans.length + ' done' + (all ? ': all plans of this rule are done.' : '') : ''];
        texts.push([...lines, e.url || ''].filter(Boolean).join('\n'));
        // the card shows the PR address as its Open link, not as a line
        cards.push({ text: lines.filter(Boolean).join('\n'), link: e.url || null, slug, run: false });
      }
      out = out.filter((r) => r.kind !== 'plan-done' || (r.done || []).length < r.plans.length);
    }
    if (e.type === 'run-outcome' && (e.blocked?.old || e.blocked?.repeat)) continue;
    // a new block gives a text also when the run was failed already: a lost event that is not a repeat (a new session
    // PID), or another block when the saved entry was not blocked (FAILED to BLOCKED)
    const newBlock = !!e.blocked && (e.blocked.kind === 'lost' || !e.previousBlocked);
    if (e.type === 'run-outcome' && e.outcome === 'failed' && (e.previous !== 'failed' || newBlock) && out.some((r) => r.kind === 'run-failed')) {
      const text = (e.blocked
        ? [label + ' · run blocked · ' + e.slug, 'Reason: ' + e.blocked.reason, 'Next: ' + e.blocked.next, urgency(e.slug)]
        : [label + ' · run failed · ' + e.slug, 'Reason: ' + (e.status || 'unknown'), urgency(e.slug)]).filter(Boolean).join('\n');
      texts.push(text);
      cards.push({ text, link: link(e.slug), slug: e.slug, run: true });
    }
  }
  return { texts, cards, rules: out, changed };
};

/**
 * Gives the urgency line of a failed run of the plan `slug`. `waiting` are the slugs of the plans whose Waits for
 * line names it; `sprint` is the name of the active sprint of its plan, or null.
 * Example: `URGENT: 0415-audit waits for it; its ticket is in the active sprint dec-w3.`
 */
export const urgencyLine = ({ waiting = [], sprint = null }) => {
  const why = [];
  if (waiting.length) why.push(waiting.slice(0, 3).join(', ') + (waiting.length > 3 ? ' and ' + (waiting.length - 3) + ' more' : '') + (waiting.length === 1 ? ' waits' : ' wait') + ' for it');
  if (sprint) why.push('its ticket is in the active sprint ' + sprint);
  return why.length ? 'URGENT: ' + why.join('; ') + '.' : 'Can wait: no plan waits for it, and it is in no active sprint.';
};

/**
 * Gives the quota texts and the new state for the usage `windows` (`{ claude: [...], codex: [...] }`, each window
 * `{ name, pct, resetsAt, reset }`). Each threshold of a quota rule sends once per window period; a reset window, or a
 * `resetsAt` that moved more than PERIOD_SHIFT_MS (a reading can shift it by some seconds), starts the period again. One window sends at most one text per call (the highest new threshold).
 */
export const quotaTexts = (rules, windows, state, now = Date.now()) => {
  const texts = [];
  const next = { ...(state || {}) };
  for (const r of rules) {
    if (r.kind !== 'quota') continue;
    for (const engine of r.engine ? [r.engine] : ENGINES) {
      for (const w of (windows && windows[engine]) || []) {
        if (!w || typeof w.pct !== 'number' || !w.name) continue;
        const key = r.id + ':' + engine + ':' + w.name;
        let s = next[key];
        if (!s || Math.abs(s.resetsAt - (w.resetsAt || 0)) > PERIOD_SHIFT_MS || w.reset) s = { resetsAt: w.resetsAt || 0, sent: [] };
        const fresh = r.at.filter((t) => w.pct >= t && !s.sent.includes(t));
        if (fresh.length) {
          const top = fresh[fresh.length - 1];
          s = { ...s, sent: [...s.sent, ...fresh] };
          const at = w.resetsAt ? new Date(w.resetsAt) : null;
          texts.push((engine === 'claude' ? 'Claude' : 'Codex') + ' ' + (WINDOW_LABEL[w.name] || w.name) + ' usage ' + w.pct + '% (alert at ' + top + '%)'
            + (at && at.getTime() > now ? '\nResets ' + at.toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : ''));
        }
        next[key] = s;
      }
    }
  }
  // the keys of removed rules leave the state
  for (const k of Object.keys(next)) if (!rules.some((r) => r.kind === 'quota' && k.startsWith(r.id + ':'))) delete next[k];
  return { texts, state: next };
};

/**
 * Gives the idle text (or null) and the new idle state `{ since, sent }`. `running` is the count of the runs of all
 * projects now. With no idle rule the state is null.
 */
export const idleText = (rules, running, state, now = Date.now()) => {
  const r = rules.find((x) => x.kind === 'idle');
  if (!r) return { text: null, state: null };
  if (running > 0) return { text: null, state: { since: null, sent: false } };
  const s = state && state.since != null ? state : { since: now, sent: false };
  if (!s.sent && now - s.since >= r.minutes * 60000) return { text: 'Nothing has run for ' + r.minutes + ' minutes. No plan is running in any project.', state: { ...s, sent: true } };
  return { text: null, state: s };
};
