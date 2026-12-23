// Pure helpers of the shadow conductor (docs/plans-dashboard.md, "The shadow conductor"). A second engine (Codex) gets
// each event batch of the conductor in a read-only sandbox and lists the dash commands that it would run; the dashboard
// compares them with the dash commands that the real conductor ran. No imports: shadow-run.mjs does the files and the runs.

/** The engines that can shadow the conductor (the `shadow` value of conductor.json). */
export const SHADOW_ENGINES = ['codex'];

/** The kinds of a shadow record: an event batch of the watcher, or a message that the owner typed to the conductor. */
export const SHADOW_KINDS = ['batch', 'owner'];

/** The owner's picks of one compared batch: the better side, both the same, or both wrong. */
export const SHADOW_PICKS = ['claude', 'codex', 'same', 'wrong'];

/** The dash commands that only read: they are not actions, so a compare skips them. */
const READ_VERBS = new Set(['ledger', 'events', 'plan', 'lead', 'sprint']);

/** The dash commands that the score does not count: a ledger note is bookkeeping, not a decision. */
const NOT_SCORED = new Set(['note']);

/** The dash commands whose key has the first two words after the verb (a project and a slug, or a group and a sprint). */
const KEY_TWO = new Set(['launch', 'push', 'merge-parent', 'ask-po', 'resume', 'jump', 'propose-sprint', 'merge-back', 'sprint-branch', 'sprint-merge']);

/** The dash commands whose key has the first word after the verb (a project). */
const KEY_ONE = new Set(['send', 'upgrade']);

/**
 * Splits the shell line `s` into words, as a POSIX shell does for quotes: '…' is literal, "…" keeps `\"` and `\\`,
 * and a backslash outside quotes escapes the next character. It does not expand variables.
 * Example: `send acme-web --new "plan #41, then \"ship\""` → ['send', 'acme-web', '--new', 'plan #41, then "ship"'].
 */
export function shellWords(s) {
  const out = [];
  let cur = '', has = false, q = null;
  const t = String(s || '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q === "'") { if (c === "'") q = null; else cur += c; continue; }
    if (q === '"') {
      if (c === '"') q = null;
      else if (c === '\\' && (t[i + 1] === '"' || t[i + 1] === '\\')) cur += t[++i];
      else cur += c;
      continue;
    }
    if (c === "'" || c === '"') { q = c; has = true; continue; }
    if (c === '\\' && i + 1 < t.length) { cur += t[++i]; has = true; continue; }
    if (/\s/.test(c)) { if (has || cur) out.push(cur); cur = ''; has = false; continue; }
    cur += c;
  }
  if (has || cur) out.push(cur);
  return out;
}

// a word for the action text: plain when it has no space or quote, else in double quotes
// (only `"` gets a backslash: the text is for the owner to read, so a `\n` in a message stays as typed)
const quoteWord = (w) => (/^[A-Za-z0-9_./#@:,=+-]+$/.test(w) ? w : '"' + w.replace(/"/g, '\\"') + '"');

/**
 * Gives the dash call in the shell line `line`, or null: `{ verb, args, text }`. The line runs `dash.mjs` (any path)
 * or starts with `dash`; a `--port <n>` before the verb is dropped. `text` is `dash <verb> <args>` with the words quoted
 * again. A word that runs no CLI (`grep -n x apps/dashboard/dash.mjs`) or a verb that is no word (`| head`) gives null.
 * Example: `node /x/apps/dashboard/dash.mjs --port 4899 send acme-web --new "plan #41"` →
 * `{ verb: 'send', args: ['acme-web', '--new', 'plan #41'], text: 'dash send acme-web --new "plan #41"' }`.
 */
export function dashCall(line) {
  const w = shellWords(line);
  // the CLI runs: `dash` first, or `dash.mjs` first or after `node`; a grep or ls that names the file is no call
  let i = w.findIndex((x) => x === 'dash' || /(^|\/)dash\.mjs$/.test(x));
  if (i < 0 || (w[i] === 'dash' ? i !== 0 : i !== 0 && !/(^|\/)node$/.test(w[i - 1]))) return null;
  i++;
  if (w[i] === '--port') i += 2;
  const verb = w[i];
  if (!verb || !/^[a-z][a-z-]*$/.test(verb)) return null;
  const args = w.slice(i + 1);
  return { verb, args, text: ['dash', verb, ...args].map(quoteWord).join(' ') };
}

/**
 * Tells if the dash call `a` (dashCall()) changes something: every verb but the read verbs, `board` without `--set`,
 * and `notify list`. Example: `{ verb: 'board', args: ['acme'] }` → false; `{ verb: 'note', … }` → true.
 */
export function isWriteCall(a) {
  if (!a || READ_VERBS.has(a.verb)) return false;
  if (a.verb === 'board') return a.args.includes('--set');
  if (a.verb === 'notify') return !a.args.includes('list');
  return true;
}

/**
 * Gives the dash calls that change something in the shell commands `commands` (the Bash commands of a conductor turn),
 * in their order: one call per line of a command.
 * Example: [`node dash.mjs ledger acme`, `node dash.mjs note acme "x"`] → [the note call].
 */
export function dashActions(commands) {
  const out = [];
  for (const c of Array.isArray(commands) ? commands : [])
    for (const line of String(c || '').split('\n')) {
      const a = dashCall(line.trim());
      if (isWriteCall(a)) out.push(a);
    }
  return out;
}

/**
 * Gives the dash calls that change something in the last fenced `dash` block of the shadow's answer `reply`; a line
 * may start with `dash` or with the verb. No block gives null (the shadow did not answer in the asked form); an empty
 * block gives []. Example: "…\n```dash\nnote acme \"x\"\n```" → [the note call].
 */
export function shadowActions(reply) {
  const blocks = [...String(reply || '').matchAll(/```dash[^\S\n]*\n([\s\S]*?)```/g)];
  if (!blocks.length) return null;
  const out = [];
  for (const raw of blocks[blocks.length - 1][1].split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const a = dashCall(/^dash\s/.test(line) ? line : 'dash ' + line);
    if (isWriteCall(a)) out.push(a);
  }
  return out;
}

/**
 * Gives the compare key of the dash call `a`: the verb, then the words after it that name its target (not the flags).
 * Two calls with the same key count as the same action, also when their texts differ.
 * Example: `send acme-web --new "plan #41"` → 'send acme-web'; `launch acme-api lang-api` → 'launch acme-api lang-api';
 * `note acme "x"` → 'note'.
 */
export function actionKey(a) {
  const n = a.verb === 'sprint-merge-session' ? 3 : KEY_TWO.has(a.verb) || a.verb.startsWith('sprint-') ? 2 : KEY_ONE.has(a.verb) ? 1 : 0;
  const pos = [];
  for (let i = 0; i < a.args.length && pos.length < n; i++) {
    if (a.args[i].startsWith('--')) { if (a.args[i] === '--lead' || a.args[i] === '--after') i++; continue; }
    pos.push(a.args[i]);
  }
  return [a.verb, ...pos].join(' ');
}

/**
 * Compares the dash calls of the conductor `claude` with the calls of the shadow `codex`. Gives
 * `{ rows: [{ key, claude, codex, match }], same, total }`: a pair with the same actionKey() is `same`, a call with no
 * pair is `claude` or `codex` (only that side). `claude` and `codex` in a row are the texts of the calls, or null.
 * Example: claude [send acme-web, resume acme-web x], codex [send acme-web, ask acme] → 3 rows, same 1, total 3.
 */
export function compareActions(claude, codex) {
  const left = [...(codex || [])], rows = [];
  for (const a of claude || []) {
    const k = actionKey(a), j = left.findIndex((b) => actionKey(b) === k);
    if (j >= 0) { rows.push({ key: k, claude: a.text, codex: left[j].text, match: 'same' }); left.splice(j, 1); }
    else rows.push({ key: k, claude: a.text, codex: null, match: 'claude' });
  }
  for (const b of left) rows.push({ key: actionKey(b), claude: null, codex: b.text, match: 'codex' });
  return { rows, same: rows.filter((r) => r.match === 'same').length, total: rows.length };
}

const median = (xs) => {
  const s = xs.filter(Number.isFinite).sort((a, b) => a - b);
  if (!s.length) return null;
  return s.length % 2 ? s[(s.length - 1) / 2] : Math.round((s[s.length / 2 - 1] + s[s.length / 2]) / 2);
};

/** Gives the calls of `actions` that are decisions: a ledger note is bookkeeping, so it does not count. */
export const scoredActions = (actions) => (Array.isArray(actions) ? actions : []).filter((a) => !NOT_SCORED.has(a.verb));

/**
 * Gives the state of the shadow record `r` for the judge: `open` (a side is not done, or the shadow's actions are not
 * known), `live` (the shadow read live files, so it could see the conductor's work), `idle` (no side acted, so there is
 * nothing to judge), else `ready`.
 */
export function judgeState(r) {
  if (r?.claude?.status !== 'done' || r?.codex?.status !== 'done' || !Array.isArray(r.codex.actions)) return 'open';
  if (r.codex.readLive) return 'live';
  return scoredActions(r.claude.actions).length || scoredActions(r.codex.actions).length ? 'ready' : 'idle';
}

/**
 * Gives the score of the shadow records `records` of one round (`[{ claude, codex, verdict, pick }]`, shadow-run.mjs):
 * `batches` (all), `idle` and `live` (the records of these judgeState() values), `judged`, `waiting` (ready, with no
 * verdict yet), `better` and `outcome` (the counts of the verdict values), `picks` (a count per SHADOW_PICKS value) and
 * `medianMs` of each side. A turn where no side acted is no match: it only counts in `idle`.
 */
export function shadowScore(records) {
  const rs = Array.isArray(records) ? records : [];
  const state = (s) => rs.filter((r) => judgeState(r) === s);
  const ready = state('ready'), judged = ready.filter((r) => r.verdict);
  const count = (keys, of) => Object.fromEntries(keys.map((k) => [k, judged.filter((r) => r.verdict[of] === k).length]));
  return {
    batches: rs.length, idle: state('idle').length, live: state('live').length, judged: judged.length, waiting: ready.length - judged.length,
    better: count(['claude', 'codex', 'tie'], 'better'), outcome: count(['same', 'partial', 'different'], 'outcome'),
    picks: Object.fromEntries(SHADOW_PICKS.map((p) => [p, rs.filter((r) => r.pick?.pick === p).length])),
    medianMs: { claude: median(rs.map((r) => r.claude?.ms)), codex: median(rs.map((r) => r.codex?.ms)) },
  };
}

/**
 * Gives the intro of a new shadow session of `group`: what the shadow is, the files that it reads in place of the dash
 * read commands (`files`: `{ dir, ledger, events, leads }`), the answer form (one fenced `dash` block), the conductor's
 * own rules `intro`, then the owner's global rules `rules` (the text of ~/.claude/CLAUDE.md, which the real conductor
 * reads too; none when empty).
 */
export function shadowIntro({ group, intro, files, rules = '' }) {
  return [
    'You are the shadow conductor of the project group ' + group + '. You never act: the dashboard runs only the commands of the real conductor. You get the same event batches and the same owner messages as the real conductor, and you say what you would do, so the owner can compare the two. An owner message answers the real conductor, not you: it comes with the real conductor\'s last answer, and a go 1-3 means the steps of that answer.',
    'Your sandbox is read-only and has no network, so no dash command works here. Read these files instead; they show the state at the moment of each batch, and the dashboard writes them again for the next one:',
    '- ' + files.ledger + ' — the output of dash ledger ' + group + '.',
    '- ' + files.events + ' — the output of dash events ' + group + '.',
    '- ' + files.leads + ' — the output of dash lead for each lead chat that a batch names (its full last reply); the batch says when this file is new.',
    'The folder ' + files.dir + ' also holds the copies of ledger.md, owner-ask.json and sprints/ of that moment. You can read them and the plan files in the project folders with plain shell commands (cat, ls, rg). Read no other file of the dashboard (no ../, nothing else below pipeline-dashboard) and no Claude session file: they change while the real conductor works and show its answer, and your answer then does not count.',
    'End each answer with every dash command that changes something and that you would run now, in one fenced block with the language dash, one command per line, without the node path and --port. An empty block means nothing to do. Example:',
    '```dash',
    'send acme-web --new "Run /skill-1-plan for: #41 --max-rounds 2"',
    'note ' + group + ' "pr merged (14:02): #41 api"',
    'ask ' + group + ' "acme-web PR #7 is ready: 1. merge it"',
    '```',
    'Only the commands in the block count as done. After an event batch, the owner does not read your text: what the owner must know, decide or do (a PR that can merge now, a new merge order, a stop) is an ask line. After an owner message, your text is the answer, and the work that it asks for is still a command. Do not only describe work that a command can start: for example, a PR that conflicts with its base is a merge-parent line, unless the files show that it already runs.',
    'The rules of the real conductor follow. Decide as the conductor would; you only list the commands.',
    '',
    String(intro || ''),
    ...(String(rules || '').trim() ? ['', 'The owner\'s global rules follow (the real conductor has them too, as its CLAUDE.md):', '', String(rules).trim()] : []),
  ].join('\n');
}

/**
 * Gives the lead chats that the event batch `text` names in a `lead chat done` or `chat failed` line, each once, in
 * order, as `[{ project, slot }]` (`slot` is `lead`, `lead-2` or `lead-3`).
 * Example: '- 14:00 acme-web lead-2 chat done: …' → [{ project: 'acme-web', slot: 'lead-2' }].
 */
export function leadsNamed(text) {
  const out = [], seen = new Set();
  for (const m of String(text || '').matchAll(/^- \d\d:\d\d (\S+) (lead(?:-[23])?) chat (?:done|failed)/gm)) {
    const k = m[1] + ' ' + m[2];
    if (!seen.has(k)) { seen.add(k); out.push({ project: m[1], slot: m[2] }); }
  }
  return out;
}

/**
 * Gives the line block that tells the shadow what the real conductor ran in its turn before this record: `ran` is the
 * list of its dash commands that change something (the `text` of dashActions()), [] for a turn that changed nothing,
 * or null when that turn is not known (then '').
 * Example: ['dash push acme-web s1'] → 'The real conductor ran in its last turn:\n- dash push acme-web s1'.
 */
export function ranText(ran) {
  if (!Array.isArray(ran)) return '';
  if (!ran.length) return 'The real conductor ran no dash command that changes something in its last turn.';
  return 'The real conductor ran in its last turn:\n' + ran.map((c) => '- ' + c).join('\n');
}

/**
 * Gives the text that the shadow gets for a record of `kind` (SHADOW_KINDS) with the text `text`: an event batch as it
 * is; an owner message with a first line that says so, after the real conductor's last answer `before` (when known),
 * which the owner's message answers. `ran` (see ranText()) comes first, so the shadow knows what is already done;
 * `leads` (the path of the lead replies file, or '') adds a last line that names the file.
 * Example: ('owner', 'go 1-3', '1. [conductor] push …') → 'The real conductor\'s last answer, which the owner answers:\n1. [conductor] push …\n\nMessage from the owner (the conductor got it too):\ngo 1-3'.
 */
export function shadowPrompt(kind, text, before = '', { ran = null, leads = '' } = {}) {
  const head = ranText(ran), tail = leads ? '\n\nThe full last replies of the lead chats of this batch are new in ' + leads + '.' : '';
  const body = kind !== 'owner' ? String(text)
    : (before ? 'The real conductor\'s last answer, which the owner answers:\n' + before + '\n\n' : '') + 'Message from the owner (the conductor got it too):\n' + text;
  return (head ? head + '\n\n' : '') + body + tail;
}

/** The line after each later batch of a shadow session: the answer form again, short. */
export const SHADOW_REMINDER = 'The files show the state of this moment. What the owner must know after an event batch is an ask line, and work is a command, not only text. End with your dash block (an empty block for nothing to do).';
