// Pure helpers of the sprints (features/sprints/routes.mjs).
// No side effects: the server gives the data in, the tests check the result. The only import is the step and value
// lists of ../../engines.mjs, a module with no imports and no side effects, so this module stays pure.
// Guide: docs/plans-dashboard.md, "Sprints".
import { ENGINE_STEPS, isEngineValue } from '../../engines.mjs';

/** A good sprint name: 1 to 40 characters of `a-z 0-9 -`, starting with a letter or digit. It is also a file name. */
export const SPRINT_NAME_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;

const SPRINT_LINE_RE = /^\s*[-*]\s*\*\*Sprint\*\*:\s*(.+?)\s*$/;
const HEADER_RE = /^\s*[-*]\s*\*\*(Status|Priority|Deadline|Everything else|Kind|Engines)\*\*:\s*(.*?)\s*$/;
const ENGINES_LINE_RE = /^\s*[-*]\s*\*\*Engines\*\*:/;
const ANY_HEADER_RE = /^\s*[-*]\s*\*\*[^*]+\*\*:/;
const BASE_LINE_RE = /^\s*[-*]\s*\*\*Base\*\*:(.*)$/;
const TIME_RE = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/;
const REF_RE = /^(?:([\w.-]+\/[\w.-]+))?#(\d{1,7})$/;
const STATUSES = ['proposed', 'active', 'paused', 'ended'];
/** The statuses of a sprint that still owns its tickets: a paused sprint keeps them until it ends. */
export const LIVE_STATUSES = ['proposed', 'active', 'paused'];
/**
 * The internal kinds of a sprint: `short` runs on the base branch, `long` runs on the branch `sprint/<name>`.
 * The file words are different (KIND_WORDS): the code writes `- **Kind**: branch`.
 */
export const KINDS = ['short', 'long'];
/** The words of the Kind line and their kind: `branch` and `long` (old files) give `long`; `base` and `short` give `short`. */
const KIND_WORDS = Object.assign(Object.create(null), { branch: 'long', long: 'long', base: 'short', short: 'short' });
const MAX_TICKETS = 50, MAX_CHECKPOINTS = 20, MAX_HOLDS = 20;
const TEXT_MAX = 1000, ITEM_MAX = 300;

/** Tells if `s` is a good sprint name (SPRINT_NAME_RE). */
export function safeSprintName(s) {
  return typeof s === 'string' && SPRINT_NAME_RE.test(s);
}

/**
 * Reads the `- **Sprint**: <name>` line of a plan header (the text before the first `## ` line, outside ``` fences).
 * Only the first such line counts. Backticks are removed and the name is made lower case.
 * Returns the name when it is a good sprint name, else null.
 */
export function parseSprintLine(content) {
  let fence = false;
  for (const line of String(content || '').split('\n')) {
    if (/^\s*```/.test(line)) { fence = !fence; continue; }
    if (fence) continue;
    if (line.startsWith('## ')) break;
    const m = line.match(SPRINT_LINE_RE);
    if (!m) continue;
    const name = m[1].replace(/`/g, '').trim().toLowerCase();
    return safeSprintName(name) ? name : null;
  }
  return null;
}

/** Gives the branch of the long sprint `name`: `sprint/<name>`. Example: `lang-demo` gives `sprint/lang-demo`. */
export function sprintBranchName(name) {
  return 'sprint/' + name;
}

/**
 * Gives the values of every `- **Base**:` line of a plan header (the lines before the first `## ` line, outside ```
 * fences), with backticks and spaces taken off. An empty line value gives ''. No line gives [].
 * Example: a header with `- **Base**: \`sprint/demo\`` gives `['sprint/demo']`.
 */
export function planBaseValues(content) {
  const out = [];
  let fence = false;
  for (const line of String(content || '').split('\n')) {
    if (/^\s*```/.test(line)) { fence = !fence; continue; }
    if (fence) continue;
    if (line.startsWith('## ')) break;
    const m = line.match(BASE_LINE_RE);
    if (m) out.push(m[1].replace(/`/g, '').trim());
  }
  return out;
}

/**
 * Tells why the `- **Sprint**:` and `- **Base**:` header lines of the plan `planText` do not agree with the sprint kinds
 * (D4 of the long sprint plan), or null when they agree. `sprints` are the loadSprints() items `{ name, sprint }`; a
 * sprint counts as long when its kind is `long` and its status is proposed, active or paused (LIVE_STATUSES).
 * A plan that names a long sprint `<s>` needs `Base: sprint/<s>`; a plan with `Base: sprint/<x>` needs a Sprint line
 * that names the long sprint `<x>`. For such a plan, two header Base lines with different values or an empty value
 * give `the plan's Base header line is not one good value`. A plan with no sprint and no sprint base gives null.
 * Example: `Sprint: demo` (long, active) and `Base: main` gives `the plan is in the long sprint demo: its Base line must be sprint/demo`.
 */
export function sprintBaseProblem(sprints, planText) {
  const name = parseSprintLine(planText);
  const longOf = (n) => (sprints || []).some((x) => x && x.name === n && x.sprint
    && x.sprint.kind === 'long' && LIVE_STATUSES.includes(x.sprint.status));
  const values = planBaseValues(planText);
  const inLong = !!name && longOf(name);
  const sprintBase = values.some((v) => v.startsWith('sprint/'));
  if (!inLong && !sprintBase) return null;
  if (values.some((v) => v === '' || v !== values[0])) return "the plan's Base header line is not one good value";
  const base = values.length ? values[0] : null;
  if (inLong && base !== sprintBranchName(name)) return 'the plan is in the long sprint ' + name + ': its Base line must be ' + sprintBranchName(name);
  if (base && base.startsWith('sprint/')) {
    const x = base.slice('sprint/'.length);
    if (name !== x || !longOf(x)) {
      // the plan names its long sprint, but that sprint ended: say so, not that the Sprint line is missing
      const own = name === x ? (sprints || []).find((y) => y && y.name === x && y.sprint && y.sprint.kind === 'long') : null;
      if (own) return 'the long sprint ' + x + ' is ' + (own.sprint.status || 'without a good Status line') + ': a plan with Base ' + base + ' runs only while it is proposed, active or paused';
      return 'Base ' + base + ' needs a Sprint line that names ' + x + ', a long sprint that is proposed, active or paused';
    }
  }
  return null;
}

/**
 * Tells if the repo `repoState` (an entry of `sprint-merge.json`) needs its daily merge on the local date `day`
 * (`YYYY-MM-DD`): true when there is no entry or its `day` is another date.
 * Example: `mergeDue({ day: '2026-12-13' }, '2026-12-14')` gives true; `mergeDue({ day: '2026-12-14' }, '2026-12-14')` gives false.
 */
export function mergeDue(repoState, day) {
  return !repoState || repoState.day !== day;
}

/**
 * Gives the problem key of a merge result `{ result, tip?, files?, reason? }` (D5 of the sprint merge plan):
 * `conflicts:<tip>:<sorted files>` for `conflicts`, `stopped:<reason>` for `stopped`, and null for `pushed`, `up-to-date`
 * or another word. `tip` is the origin sprint branch sha after the run.
 * Example: `{ result: 'conflicts', tip: 'abc', files: ['b.ts', 'a.ts'] }` gives `conflicts:abc:a.ts,b.ts`.
 */
export function mergeNoted(result) {
  const r = result || {};
  if (r.result === 'conflicts') return 'conflicts:' + (r.tip || '') + ':' + [...(r.files || [])].sort().join(',');
  if (r.result === 'stopped') return 'stopped:' + (r.reason || '');
  return null;
}

/**
 * Gives the events of one repo merge of the sprint `name`: `[]`, or one event when mergeNoted(`after`) is not null and
 * differs from the saved key `before.noted`. A conflict gives `{ type: 'sprint-merge-conflict', sprint, repo, base, files, worktree }`;
 * a stop gives `{ type: 'sprint-merge-stopped', sprint, repo, base, reason, worktree }`. `worktree` is the tilde path.
 * Example: no saved key and `{ result: 'stopped', reason: 'x' }` gives one `sprint-merge-stopped` event; the same stop
 * again (`before.noted` is `stopped:x`) gives `[]`.
 */
export function mergeEvents(name, repo, base, worktree, before, after) {
  const key = mergeNoted(after);
  if (!key || key === (before && before.noted)) return [];
  if (after.result === 'conflicts') {
    return [{ type: 'sprint-merge-conflict', sprint: name, repo, base, files: [...(after.files || [])], worktree }];
  }
  return [{ type: 'sprint-merge-stopped', sprint: name, repo, base, reason: after.reason || '', worktree }];
}

/**
 * Reads a time `YYYY-MM-DD HH:MM` as the local time of this computer. Returns the time in ms,
 * or null when the text has another form or names a date or time that does not exist (for example `2026-02-30`).
 */
export function parseTime(s) {
  const m = String(s == null ? '' : s).match(TIME_RE);
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const t = new Date(y, mo - 1, d, h, mi);
  if (t.getFullYear() !== y || t.getMonth() !== mo - 1 || t.getDate() !== d || t.getHours() !== h || t.getMinutes() !== mi) return null;
  return t.getTime();
}

/**
 * Reads a ticket ref: `#<n>` or `owner/repo#<n>` (n has 1 to 7 digits).
 * Returns `{ ref, repo, number }` (`ref` as written, `repo` null for a bare ref), or null.
 */
export function parseRef(s) {
  const m = String(s == null ? '' : s).match(REF_RE);
  return m ? { ref: m[0], repo: m[1] || null, number: +m[2] } : null;
}

/** Gives the compare form of a parsed ref: `owner/repo#n` in lower case, or `#n`. */
const refKey = (r) => (r.repo ? r.repo.toLowerCase() : '') + '#' + r.number;

/** Tells if the parsed ref `r` matches the chain ticket key `key` (D10): a full ref by equality, a bare one by its number. */
const refMatches = (r, key) => (r.repo ? String(key).toLowerCase() === refKey(r) : String(key).endsWith('#' + r.number));

/** The error of a sprint header with two or more Engines lines (parseSprint()); POST /api/sprint/engines refuses it. */
export const ENGINES_TWICE = 'the header has more than one Engines line';

/** The error of an Engines header line that parseEnginesLine() refuses. */
const ENGINES_ERROR = 'the Engines line is not a list of <step> claude or codex (code-review also claude-lean; steps: ' + ENGINE_STEPS.join(', ') + '), each step once';

/**
 * Reads the value of a `- **Engines**:` header line: a comma list of `<step> <engine>` items (case-insensitive, trimmed),
 * each step of ENGINE_STEPS at most once, each engine a value of that step (isEngineValue(); code-review also `claude-lean`). An empty value gives `{ engines: {} }`.
 * Returns `{ engines }` (step → engine) or `{ error }`.
 * Example: `test codex, Test-Review CODEX` → `{ engines: { test: 'codex', 'test-review': 'codex' } }`; `test gpt` → `{ error }`.
 */
export function parseEnginesLine(s) {
  const text = String(s == null ? '' : s).replace(/`/g, '').trim();
  const engines = {};
  if (!text) return { engines };
  for (const item of text.split(',')) {
    const words = item.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length !== 2 || !ENGINE_STEPS.includes(words[0]) || !isEngineValue(words[0], words[1]) || words[0] in engines) return { error: ENGINES_ERROR };
    engines[words[0]] = words[1];
  }
  return { engines };
}

/** Tells if `map` is a plain object whose keys are steps of ENGINE_STEPS and whose values are values of their step (isEngineValue()). */
const goodEngines = (map) => !!map && typeof map === 'object' && !Array.isArray(map)
  && Object.entries(map).every(([k, v]) => isEngineValue(k, v));

/**
 * Gives the value of an Engines header line for `map` (step → engine), in ENGINE_STEPS order; '' for an empty map or null.
 * Keys that are not steps and values that are not engines are dropped.
 * Example: `{ 'test-review': 'codex', test: 'codex' }` → `'test codex, test-review codex'`.
 */
export function enginesLine(map) {
  const m = map && typeof map === 'object' ? map : {};
  return ENGINE_STEPS.filter((s) => isEngineValue(s, m[s])).map((s) => s + ' ' + m[s]).join(', ');
}

/**
 * Gives `text` with one Engines header line for `map` (step → engine): it removes every `- **Engines**:` header line
 * (before the first `## ` line, outside ``` fences), then writes one line in the place of the first removed line, or
 * after the last header line (`- **…**:`) when there was none. An empty map writes no line. The rest stays byte for byte.
 * Returns null when the header has no Status line. So an old second Engines line never becomes the value.
 * Example: a header with no Engines line and `{ test: 'codex' }` gets `- **Engines**: test codex` after its last header line.
 */
export function setSprintEngines(text, map) {
  const lines = String(text).split('\n');
  let fence = false, status = false, first = -1, lastHeader = -1;
  const drop = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) { fence = !fence; continue; }
    if (fence) continue;
    if (line.startsWith('## ')) break;
    if (ENGINES_LINE_RE.test(line)) { if (first < 0) first = i; drop.push(i); continue; }
    if (/^\s*[-*]\s*\*\*Status\*\*:/.test(line)) status = true;
    if (ANY_HEADER_RE.test(line)) lastHeader = i;
  }
  if (!status) return null;
  const value = enginesLine(map);
  const newLine = value ? ['- **Engines**: ' + value] : [];
  if (first >= 0) {
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      if (i === first) out.push(...newLine);
      else if (!drop.includes(i)) out.push(lines[i]);
    }
    return out.join('\n');
  }
  lines.splice(lastHeader + 1, 0, ...newLine);
  return lines.join('\n');
}

/**
 * Reads a sprint file (docs/plans-dashboard.md, "Sprints"). Returns
 * `{ status, priority, deadline, deadlineText, everythingElse, kind, engines, goal, tickets: [{ ref, repo, number, label, projects }],
 * checkpoints: [{ id, at, text, refs }], holds, cut, errors }`. `kind` is `long` (Kind line `branch` or `long`) or
 * `short` (Kind line `base` or `short`) (KINDS). With no Kind line, `kind` is `long` while the status is `proposed`
 * and `short` for every other status (a sprint that started on the base branch finishes there).
 * `engines` holds the steps of the Engines line (parseEnginesLine()); `{}` with no line, a bad line or two Engines lines.
 * The header lines come before the first `## ` line;
 * lines inside ``` fences do not count anywhere. The deadline is one more checkpoint, last, with all tickets.
 * `errors` holds one plain sentence per problem; a file with errors still gives all the parts it could read.
 */
export function parseSprint(text) {
  const out = {
    status: null, priority: null, deadline: null, deadlineText: null, everythingElse: 'waits', kind: 'short', engines: {},
    goal: '', tickets: [], checkpoints: [], holds: [], cut: '', errors: [],
  };
  const head = {};
  let enginesLines = 0;
  // no prototype: a heading such as `## constructor` must not find an inherited value
  const sections = Object.create(null);
  let section = null, fence = false;
  for (const line of String(text || '').split('\n')) {
    if (/^\s*```/.test(line)) { fence = !fence; continue; }
    if (fence) continue;
    if (line.startsWith('## ')) { section = line.slice(3).trim().toLowerCase(); sections[section] = sections[section] || []; continue; }
    if (section == null) {
      const m = line.match(HEADER_RE);
      if (m && m[1] === 'Engines') enginesLines++;
      if (m && !(m[1] in head)) head[m[1]] = m[2].replace(/`/g, '').trim();
      continue;
    }
    sections[section].push(line);
  }
  const err = (s) => out.errors.push(s);
  // header
  const status = (head.Status || '').toLowerCase();
  if (STATUSES.includes(status)) out.status = status;
  else err('the Status line is missing or is not proposed, active, paused or ended');
  if (/^\d{1,2}$/.test(head.Priority || '') && +head.Priority >= 1 && +head.Priority <= 99) out.priority = +head.Priority;
  else err('the Priority line is missing or is not a number from 1 to 99');
  const dl = parseTime(head.Deadline);
  if (dl != null) { out.deadline = dl; out.deadlineText = head.Deadline; }
  else err('the Deadline line is missing or is not YYYY-MM-DD HH:MM');
  if ('Everything else' in head) {
    const ee = head['Everything else'].toLowerCase();
    if (ee === 'waits' || ee === 'runs') out.everythingElse = ee;
    else err('the Everything else line is not waits or runs');
  }
  if ('Kind' in head) {
    const kind = KIND_WORDS[head.Kind.toLowerCase()];
    if (kind) out.kind = kind;
    else err('the Kind line is not branch or base');
  } else {
    // no Kind line: a proposal runs on its branch once confirmed; a sprint that started before every sprint got a
    // branch keeps running on the base branch
    out.kind = out.status === 'proposed' ? 'long' : 'short';
  }
  // two Engines lines: the launch uses the global engines until the owner fixes the file
  if (enginesLines > 1) err(ENGINES_TWICE);
  else if ('Engines' in head) {
    const e = parseEnginesLine(head.Engines);
    if (e.error) err(e.error);
    else out.engines = e.engines;
  }
  const textOf = (k) => (sections[k] || []).map((l) => l.trim()).filter(Boolean).join(' ');
  const bullets = (k) => (sections[k] || []).map((l) => l.match(/^\s*[-*]\s+(.*?)\s*$/)).filter(Boolean).map((m) => m[1]).filter(Boolean);
  out.goal = textOf('goal');
  out.cut = textOf('cut rule');
  out.holds = bullets('holds');
  if (out.holds.length > MAX_HOLDS) err('the sprint has more than ' + MAX_HOLDS + ' holds');
  // a line of a list section that is not an item of that list is an error, never a dropped ticket or checkpoint
  for (const [k, re, form] of [['tickets', /^\s*\d+\.\s+\S/, '<n>. <ref> <label>'], ['checkpoints', /^\s*[-*]\s+\S/, '- <time> <ref>, <ref>']]) {
    for (const l of sections[k] || []) if (l.trim() && !re.test(l)) err('the ' + k + ' line "' + l.trim().slice(0, 80) + '" is not "' + form + '"');
  }
  // tickets
  const items = (sections.tickets || []).map((l) => l.match(/^\s*\d+\.\s+(.*?)\s*$/)).filter(Boolean).map((m) => m[1]);
  const seen = new Set();
  items.forEach((item, i) => {
    const words = item.split(/\s+/).filter(Boolean);
    const r = parseRef(words[0]);
    if (!r) { err('ticket ' + (i + 1) + ': ' + (words[0] || '(empty)') + ' is not #n or owner/repo#n'); return; }
    const k = refKey(r);
    if (seen.has(k)) { err('ticket ' + r.ref + ' is listed twice'); return; }
    seen.add(k);
    const rest = words.slice(1);
    out.tickets.push({
      ...r,
      label: rest.filter((w) => !/^@\S+$/.test(w)).join(' '),
      projects: rest.filter((w) => /^@\S+$/.test(w)).map((w) => w.slice(1)),
    });
  });
  if (!items.length) err('the sprint has no ticket');
  if (items.length > MAX_TICKETS) err('the sprint has more than ' + MAX_TICKETS + ' tickets');
  // checkpoints
  const cps = bullets('checkpoints');
  if (cps.length > MAX_CHECKPOINTS) err('the sprint has more than ' + MAX_CHECKPOINTS + ' checkpoints');
  for (const c of cps) {
    const m = c.match(/^(\d{4}-\d{2}-\d{2} \d{2}:\d{2})(?:\s+(.*))?$/);
    const timeText = m ? m[1] : null;
    const at = timeText ? parseTime(timeText) : null;
    if (timeText && at == null) { err('checkpoint ' + c + ': the time is not a real YYYY-MM-DD HH:MM'); continue; }
    const parts = String(m ? m[2] || '' : c).split(/[\s,]+/).filter(Boolean);
    const refs = [];
    let bad = false;
    for (const p of parts) {
      const r = parseRef(p);
      if (!r) { err('checkpoint ' + c + ': ' + p + ' is not #n or owner/repo#n'); bad = true; break; }
      if (!seen.has(refKey(r))) { err('checkpoint ' + c + ': ' + r.ref + ' is not a ticket of the sprint'); bad = true; break; }
      refs.push(r.ref);
    }
    if (bad) continue;
    if (!refs.length) { err('checkpoint ' + c + ': it names no ticket'); continue; }
    if (at != null && dl != null && at > dl) { err('checkpoint ' + c + ': the time is after the deadline'); continue; }
    out.checkpoints.push({
      id: (timeText || 'any') + ' ' + refs.join(','),
      at, text: (timeText ? 'by ' + timeText + ': ' : '') + refs.join(', '), refs,
    });
  }
  if (dl != null && out.tickets.length) {
    out.checkpoints.push({
      id: 'deadline ' + out.deadlineText, at: dl,
      text: 'deadline ' + out.deadlineText + ': all tickets', refs: out.tickets.map((t) => t.ref),
    });
  }
  return out;
}

/** The longest "Waits for" note of a sprint ticket (POST /api/sprint/note, dash sprint-note), in characters. */
export const SPRINT_NOTE_MAX = 300;

/** Tells if `v` is a text value that a sprint file can hold on one line: a string with no line end and no ``` fence, of at most `max` characters. */
const lineOk = (v, max) => typeof v === 'string' && v.length <= max && !/[\r\n]/.test(v) && !v.includes('```');

/**
 * Builds the text of a new sprint file from the fields of `POST /api/sprint` (`name`, `goal`, `deadline`, `tickets`,
 * `checkpoints`, `holds`, `cut`, `priority`, `everythingElse`, `kind`, `engines`), with the status `proposed`. Every
 * sprint runs on its branch: the text always has the line `- **Kind**: branch` after the Everything else line. `kind`
 * may be null, empty, `long` or `branch`; `short` and `base` give `{ error: 'bad kind: every sprint runs on its branch
 * sprint/<name>' }`, and any other value gives `{ error: 'bad kind' }`. `engines` (step → engine; null or `{}` = no
 * line) writes `- **Engines**: <enginesLine()>` after the Kind line.
 * Returns the text, or `{ error: 'bad <field>' }` for a field that is not a string (or a list of strings), is too long,
 * has a line end or a ``` fence, or (goal and cut) starts with `#`.
 */
export function sprintText(f) {
  f = f || {};
  const text = (v, opt) => (v == null || v === '' ? opt : lineOk(v, TEXT_MAX) && !/^\s*#/.test(v));
  const list = (v, opt) => (v == null ? opt : Array.isArray(v) && (opt || v.length > 0) && v.every((x) => lineOk(x, ITEM_MAX) && x.trim()));
  if (!safeSprintName(f.name)) return { error: 'bad name' };
  if (!text(f.goal, false)) return { error: 'bad goal' };
  if (!lineOk(f.deadline, 16) || parseTime(f.deadline) == null) return { error: 'bad deadline' };
  if (!list(f.tickets, false)) return { error: 'bad tickets' };
  if (!list(f.checkpoints, true)) return { error: 'bad checkpoints' };
  if (!list(f.holds, true)) return { error: 'bad holds' };
  if (!text(f.cut, true)) return { error: 'bad cut' };
  if (!Number.isInteger(f.priority) || f.priority < 1 || f.priority > 99) return { error: 'bad priority' };
  const ee = f.everythingElse == null ? 'waits' : f.everythingElse;
  if (ee !== 'waits' && ee !== 'runs') return { error: 'bad everythingElse' };
  if (f.kind === 'short' || f.kind === 'base') return { error: 'bad kind: every sprint runs on its branch ' + sprintBranchName(f.name) };
  if (!(f.kind == null || f.kind === '' || f.kind === 'long' || f.kind === 'branch')) return { error: 'bad kind' };
  if (f.engines != null && !goodEngines(f.engines)) return { error: 'bad engines' };
  const eng = enginesLine(f.engines);
  const t = (s) => s.trim();
  return [
    '# Sprint: ' + f.name, '',
    '- **Status**: proposed',
    '- **Priority**: ' + f.priority,
    '- **Deadline**: ' + f.deadline,
    '- **Everything else**: ' + ee, '- **Kind**: branch',
    ...(eng ? ['- **Engines**: ' + eng] : []), '',
    '## Goal', '', t(f.goal), '',
    '## Tickets', '', ...f.tickets.map((x, i) => (i + 1) + '. ' + t(x)), '',
    '## Checkpoints', '', ...(f.checkpoints || []).map((x) => '- ' + t(x)), ...((f.checkpoints || []).length ? [''] : []),
    '## Holds', '', ...(f.holds || []).map((x) => '- ' + t(x)), ...((f.holds || []).length ? [''] : []),
    '## Cut rule', '', ...(f.cut ? [t(f.cut), ''] : []),
  ].join('\n');
}

/**
 * Gives `text` with the value of its first `- **<key>**:` header line (`Status`, `Priority`, `Deadline` or
 * `Everything else`) replaced by `value`; the rest stays byte for byte. Returns null when the header has no such line.
 * Example: `setSprintHeader(text, 'Deadline', '2026-12-05 20:00')` moves the deadline.
 */
export function setSprintHeader(text, key, value) {
  const lines = String(text).split('\n');
  const esc = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp('^(\\s*[-*]\\s*\\*\\*' + esc + '\\*\\*:\\s*)(.*?)(\\s*)$');
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) { fence = !fence; continue; }
    if (fence) continue;
    if (line.startsWith('## ')) break;
    const m = line.match(re);
    if (m) { lines[i] = m[1] + value + m[3]; return lines.join('\n'); }
  }
  return null;
}

/**
 * Gives `text` with one more ticket line in its `## Tickets` section: `item` (`<ref> <label> @<project>…`) goes after
 * the ticket `after` (a ref), or last when `after` is empty. The ticket lines get the numbers 1, 2, 3… again; the rest
 * stays byte for byte. Returns the text, or `{ error }`: `bad ticket` (not one line of at most 300 characters that
 * starts with a ref), `already in the sprint` (a ticket of the same number and repo), `after: <ref> is not a ticket of
 * the sprint`, `the sprint has no Tickets section`.
 * Example: tickets `1. #41 a` and `2. #58 b`, `addSprintTicket(text, '#73 c', '#41')` gives `1. #41 a`, `2. #73 c`, `3. #58 b`.
 */
export function addSprintTicket(text, item, after) {
  if (!lineOk(item, ITEM_MAX) || !item.trim()) return { error: 'bad ticket' };
  const r = parseRef(item.trim().split(/\s+/)[0]);
  if (!r) return { error: 'bad ticket' };
  const lines = String(text).split('\n');
  let fence = false, inTickets = false, head = -1;
  const rows = []; // indexes of the ticket lines
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) { fence = !fence; continue; }
    if (fence) continue;
    if (line.startsWith('## ')) { inTickets = line.slice(3).trim().toLowerCase() === 'tickets'; if (inTickets && head < 0) head = i; continue; }
    if (inTickets && /^\s*\d+\.\s+\S/.test(line)) rows.push(i);
  }
  if (head < 0) return { error: 'the sprint has no Tickets section' };
  const refOf = (i) => parseRef(lines[i].replace(/^\s*\d+\.\s+/, '').split(/\s+/)[0]);
  // the same rule as a plan's ticket (plansSprintTicket()): the same number, the same repo when both name one
  const same = (a, b) => a && b && a.number === b.number && (!a.repo || !b.repo || a.repo.toLowerCase() === b.repo.toLowerCase());
  if (rows.some((i) => same(refOf(i), r))) return { error: 'already in the sprint' };
  let at;
  if (after) {
    const a = parseRef(String(after).trim());
    const k = a && rows.findIndex((i) => same(refOf(i), a));
    if (!a || k < 0) return { error: 'after: ' + after + ' is not a ticket of the sprint' };
    at = rows[k] + 1;
  } else if (rows.length) {
    at = rows[rows.length - 1] + 1;
  } else {
    // a Tickets section with no ticket yet: keep the empty line under the heading
    at = lines[head + 1] === '' ? head + 2 : head + 1;
  }
  lines.splice(at, 0, '0. ' + item.trim());
  fence = false; inTickets = false;
  let n = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) { fence = !fence; continue; }
    if (fence) continue;
    if (line.startsWith('## ')) { inTickets = line.slice(3).trim().toLowerCase() === 'tickets'; continue; }
    if (inTickets) lines[i] = line.replace(/^(\s*)\d+(\.\s+\S)/, (_, s, rest) => s + (++n) + rest);
  }
  return lines.join('\n');
}

/** Gives `text` with its Status line set to `status` (setSprintHeader()); null when it has no Status line. */
export function setSprintStatus(text, status) {
  return setSprintHeader(text, 'Status', status);
}

/**
 * Gives `text` with its Kind header line set to `- **Kind**: <value>`: it replaces the first `- **Kind**:` header line
 * (before the first `## ` line, outside ``` fences), or adds the line after the last header line (`- **…**:`) when the
 * header has none. The rest stays byte for byte. Returns null when the header has no Status line.
 * Example: Confirm writes `setSprintKind(setSprintStatus(text, 'active'), 'branch')`; a header with no Kind line and the
 * last line `- **Everything else**: waits` gets `- **Kind**: branch` after it.
 */
export function setSprintKind(text, value) {
  const lines = String(text).split('\n');
  let fence = false, status = false, kind = -1, lastHeader = -1;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) { fence = !fence; continue; }
    if (fence) continue;
    if (line.startsWith('## ')) break;
    if (kind < 0 && /^\s*[-*]\s*\*\*Kind\*\*:/.test(line)) kind = i;
    if (/^\s*[-*]\s*\*\*Status\*\*:/.test(line)) status = true;
    if (ANY_HEADER_RE.test(line)) lastHeader = i;
  }
  if (!status) return null;
  const newLine = '- **Kind**: ' + value;
  if (kind >= 0) lines[kind] = newLine;
  else lines.splice(lastHeader + 1, 0, newLine);
  return lines.join('\n');
}

/**
 * Gives the note key of the ticket ref `ref` (`#n` or `owner/repo#n`): `#n`, or `owner/repo#n` in lower case.
 * Returns null for a text that is no ref. Example: `Example/Acme-Web#41` gives `example/acme-web#41`.
 */
export function sprintRefKey(ref) {
  const r = parseRef(ref);
  return r ? refKey(r) : null;
}

/**
 * Tells if a plan of `project` whose Tickets line gives `planTickets` (`[{ repo, number }]`, parseTickets()) works on a
 * ticket of `tickets` (the parseSprint() tickets of a sprint): the same number, the same repo when both name one, and
 * the plan's repo is one of the ticket's `@project` names (a ticket with none takes every repo). The same rule as the
 * rows with no Sprint line in sprintView(). Example: `#737 @acme-web` takes an acme-web plan with `Tickets: #737`.
 */
export function plansSprintTicket(tickets, planTickets, project) {
  return (tickets || []).some((t) => (!(t.projects || []).length || t.projects.includes(project))
    && (planTickets || []).some((p) => p.number === t.number && (!p.repo || !t.repo || p.repo.toLowerCase() === t.repo.toLowerCase())));
}

/**
 * Gives the view of the sprint `name` (a parseSprint() result) for the checklist. `rows` are the planRows() rows of the
 * group. A row counts for a ticket when it names the ticket and its `sprint` is `name`, or when it has no Sprint line
 * and is in a repo of the ticket (`@project`; a ticket with no `@project` takes every repo) (D10). A row of another
 * sprint never counts. Each ticket gets `done` and `plans` (each with `parent` and `hold`); a ticket is done when its plans that
 * count (the plans that are not parent plans, as workRows() of groups.mjs) are all done; a repo of the ticket with no plan does not keep it
 * open. Each checkpoint gets
 * `reached`, `missed`, `reachedAt` and `missedAt` (from `saved`, the sprint's entry of sprint-state.json, or null).
 * A checkpoint with a `reachedAt` is never `missed`: it was reached once.
 * `marks` (the sprint's entry of sprint-done.json: `{ <ref key>: { at } }`, sprintRefKey()) holds the tickets that the
 * owner or the conductor marked done by hand (work done with no plan): such a ticket is `done`, and its `doneByHand`
 * is the mark time (else null). Example: `#1120` closed by a PR with no plan, marked done, counts as done.
 * The sprint is `done` when its deadline checkpoint is reached.
 */
export function sprintView(name, sprint, rows, saved, now, marks) {
  const own = (rows || []).filter((r) => r.sprint === name || !r.sprint);
  const tickets = sprint.tickets.map((t) => {
    const inRepo = (r) => r.sprint === name || !(t.projects || []).length || t.projects.includes(r.project);
    const match = own.filter((r) => inRepo(r) && (r.keys || []).some((k) => refMatches(t, k)));
    // a parent plan is never launched: like buildChain(), only its child plans count when the ticket has them
    const work = match.filter((r) => !r.parent);
    const counted = work.length ? work : match;
    // a repo of the ticket with no plan keeps it open only while no plan of the ticket is done: tickets often name
    // both repos when only one needs work (the page's sprintNeed() uses the same rule)
    const mark = (marks || {})[refKey(t)];
    const doneByHand = mark && typeof mark.at === 'string' ? mark.at : null;
    const done = !!doneByHand || (counted.length > 0 && counted.every((r) => r.step === 'done'));
    return { ...t, done, doneByHand, plans: match.map(({ project, slug, title, step, pr, archived, parent, hold }) => ({ project, slug, title: title || '', step, pr, archived, parent: !!parent, hold: !!hold })) };
  });
  const doneOf = new Map(tickets.map((t) => [refKey(t), t.done]));
  const s = saved || {};
  const checkpoints = sprint.checkpoints.map((c) => {
    const reached = c.refs.every((ref) => doneOf.get(refKey(parseRef(ref))) === true);
    const reachedAt = (s.reached || {})[c.id] || null;
    return {
      ...c, reached, missed: c.at != null && now > c.at && !reached && !reachedAt,
      reachedAt, missedAt: (s.missed || {})[c.id] || null,
    };
  });
  const last = checkpoints.find((c) => c.id.startsWith('deadline '));
  return { ...sprint, name, tickets, checkpoints, done:last ? last.reached : tickets.length > 0 && tickets.every((t) => t.done) };
}

/**
 * Gives the short form of one sprint of sprintsState() for the Chats side view:
 * `{ name, status, priority, deadline, deadlineText, ticketsDone, ticketsTotal, projects }`.
 * `ticketsDone` counts the tickets that are done. `projects` is the sorted list of the `@project` words of the
 * tickets and the projects of their plans, each once.
 * Example: 4 tickets, 1 done, one with `@acme-api` → `ticketsDone: 1, ticketsTotal: 4, projects: ['acme-api']`.
 */
export function sprintBrief(s) {
  const tickets = Array.isArray(s.tickets) ? s.tickets : [];
  const projects = new Set();
  for (const t of tickets) {
    for (const p of t.projects || []) projects.add(p);
    for (const p of t.plans || []) if (p.project) projects.add(p.project);
  }
  return {
    name: s.name, status: s.status, priority: s.priority ?? null, deadline: s.deadline ?? null, deadlineText: s.deadlineText ?? null,
    ticketsDone: tickets.filter((t) => t.done).length, ticketsTotal: tickets.length, projects: [...projects].sort(),
  };
}

/**
 * Gives the report of the sprint view `view` (sprintView()) for the history: `{ startedAt, endedAt, plans, merged,
 * minutes, tokens, cost, top }`. Its plans are the plans of its tickets and the rows of `rows` (planRows()) whose Sprint
 * line names it, each once; a parent plan does not count (it never runs). `usage(key)` gives `{ tokens, cost }` of the
 * plan "project/slug" or null (planUsage()); `minutes(key)` gives its run minutes or null (runMinutes()). `times` holds
 * `confirmed` and `ended`, the ISO times of the sprint's last `sprint-confirmed` and `sprint-ended` events.
 * `merged` counts the plans with a merged PR. `minutes`, `tokens` and `cost` are null when no plan has the value. `top`
 * holds the 3 tickets with the most tokens: `{ ref, label, tokens, cost }`.
 * Example: 2 plans of 1200 and 800 tokens, one merged → `plans: 2, merged: 1, tokens: 2000`.
 */
export function sprintReport(view, rows, { usage, minutes, times = {} }) {
  const plans = new Map();
  const add = (p) => { if (!p.parent) plans.set(p.project + '/' + p.slug, p); };
  for (const t of view.tickets || []) (t.plans || []).forEach(add);
  for (const r of rows || []) if (r.sprint === view.name) add(r);
  const sum = (vals) => (vals.some((v) => typeof v === 'number') ? vals.reduce((a, v) => a + (typeof v === 'number' ? v : 0), 0) : null);
  const use = new Map([...plans.keys()].map((k) => [k, usage(k)]));
  const top = (view.tickets || []).map((t) => {
    const us = [...new Set((t.plans || []).filter((p) => !p.parent).map((p) => p.project + '/' + p.slug))].map((k) => use.get(k)).filter(Boolean);
    return { ref: t.ref, label: t.label || '', tokens: sum(us.map((u) => u.tokens)), cost: sum(us.map((u) => u.cost)) };
  }).filter((t) => t.tokens).sort((a, b) => b.tokens - a.tokens).slice(0, 3);
  const cost = sum([...use.values()].map((u) => u && u.cost));
  return {
    startedAt: times.confirmed || null, endedAt: times.ended || null, plans: plans.size,
    merged: [...plans.values()].filter((p) => p.pr && p.pr.state === 'MERGED').length,
    minutes: sum([...plans.keys()].map((k) => minutes(k))),
    tokens: sum([...use.values()].map((u) => u && u.tokens)),
    cost: cost == null ? null : Math.round(cost * 100) / 100, top,
  };
}

/**
 * Compares the checkpoints of a sprintView() with `saved`(`{ reached: { <id>: at }, missed: { <id>: at } }`).
 * A checkpoint that is reached and not in `saved.reached` gives a `sprint-checkpoint` event; one whose time passed,
 * that is not reached and not in `saved.missed` or `saved.reached`, gives a `sprint-checkpoint-missed` event.
 * Returns `{ state, events }`: `state` is `saved` plus the new ids (ISO time of `now`), `events` are
 * `{ type, sprint, checkpoint, id }` with the sprint name of `view.name`.
 */
export function checkpointChanges(view, saved, now) {
  const s = saved || {};
  const state = { reached: { ...(s.reached || {}) }, missed: { ...(s.missed || {}) } };
  const events = [];
  const at = new Date(now).toISOString();
  for (const c of view.checkpoints || []) {
    if (c.reached && !state.reached[c.id]) {
      state.reached[c.id] = at;
      events.push({ type: 'sprint-checkpoint', sprint: view.name, checkpoint: c.text, id: c.id });
    } else if (!c.reached && c.at != null && now > c.at && !state.missed[c.id] && !state.reached[c.id]) {
      // a checkpoint reached once stays reached: a later plan for one of its tickets is no miss
      state.missed[c.id] = at;
      events.push({ type: 'sprint-checkpoint-missed', sprint: view.name, checkpoint: c.text, id: c.id });
    }
  }
  return { state, events };
}

/**
 * Gives the plans in the order of the run slots (D11): first the plans whose `sprint` names one of the active
 * `sprints` (`[{ name, priority, tickets }]`), by sprint priority, sprint name, the position of the plan's first ticket in
 * the sprint's tickets (a plan with no listed ticket after the others) and slug; then all other plans in their input order.
 * `keysOf(plan)` gives the plan's chain ticket keys. Returns a new array; the input is not changed.
 */
export function slotOrder(plans, sprints, keysOf) {
  const byName = new Map((sprints || []).map((s) => [s.name, s]));
  const first = [], rest = [];
  for (const p of plans || []) {
    const s = p.sprint ? byName.get(p.sprint) : null;
    if (!s) { rest.push(p); continue; }
    const keys = keysOf(p) || [];
    const i = (s.tickets || []).findIndex((t) => keys.some((k) => refMatches(t, k)));
    first.push({ p, s, pos: i < 0 ? Infinity : i });
  }
  first.sort((a, b) => a.s.priority - b.s.priority || (a.s.name < b.s.name ? -1 : a.s.name > b.s.name ? 1 : 0)
    || a.pos - b.pos || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return [...first.map((x) => x.p), ...rest];
}

/**
 * Gives the merge-back order of the pipeline repos of a group (D2): `repos` is `[{ project, role, subs, contracts }]`
 * (`role` the `registry.role` of the repo's `.claude/bootstrap.json` or null, `subs` its watched submodule paths,
 * `contracts` true for the contracts repo). The rank is 0 for a repo with role `backend` and no watched submodule, 2 for
 * a repo with a watched submodule (the frontend) and 1 for every other repo; the same rank goes by project name.
 * Returns a new array of the unchanged items.
 * Example: `[acme-web (subs ['contracts']), acme-api (role 'backend')]` gives `[acme-api, acme-web]`.
 */
export function mergeBackOrder(repos) {
  const rank = (r) => ((r.subs || []).length ? 2 : r.role === 'backend' ? 0 : 1);
  return [...(repos || [])].sort((a, b) => rank(a) - rank(b) || (a.project < b.project ? -1 : a.project > b.project ? 1 : 0));
}

/**
 * Gives the state of the merge-back PR of one repo (D7, D9) from `rows` (the PR_JQ shape): only the rows with
 * `headRefName === branch` and `baseRefName === base` count. Any open row gives `{ state: 'open', pr }`; else the newest
 * merged row (highest number) whose `headRefOid` covers `sprintSha` (`isAncestor(sha)` is true when `sprintSha` is an
 * ancestor of or equal to `sha`) gives `{ state: 'merged', pr }`; else a newest closed row with a higher number than
 * every merged row gives `{ state: 'closed', pr }`; else a newest merged row that does not cover it gives
 * `{ state: 'none', after: <its number> }`; else `{ state: 'none' }`.
 * Example: acme-api with #31 merged at the tip of sprint/lang-demo gives `{ state: 'merged', pr: #31 }`; after one more
 * commit on sprint/lang-demo it gives `{ state: 'none', after: 31 }`.
 */
export function mergeBackPr(rows, branch, base, sprintSha, isAncestor) {
  const mine = (rows || []).filter((r) => r && r.headRefName === branch && r.baseRefName === base)
    .sort((a, b) => (+b.number || 0) - (+a.number || 0));
  const open = mine.find((r) => r.state === 'OPEN');
  if (open) return { state: 'open', pr: open };
  const merged = mine.find((r) => r.state === 'MERGED');
  const closed = mine.find((r) => r.state === 'CLOSED');
  if (merged && isAncestor(merged.headRefOid)) return { state: 'merged', pr: merged };
  // D3: a newest PR that was closed stops the walk, also after an older merged PR that does not cover the tip
  if (closed && (!merged || (+closed.number || 0) > (+merged.number || 0))) return { state: 'closed', pr: closed };
  if (merged) return { state: 'none', after: merged.number };
  return { state: 'none' };
}

/** The results of a repo that let the merge-back walk go on to the next repo (D3). */
const MERGE_BACK_DONE = ['merged', 'skipped', 'nothing to merge'];

/**
 * Tells if a merge-back is done (D3): true when every repo of `repos` (`[{ result }]`) is `merged`, `skipped` or
 * `nothing to merge`. Example: `acme-api: merged`, `acme-web: open` gives false.
 */
export function mergeBackDone(repos) {
  return (repos || []).every((r) => MERGE_BACK_DONE.includes(r.result));
}

/**
 * Gives the tickets of the sprint `name` that are also in another proposed, active or paused sprint of `others`
 * (`[{ name, status, tickets }]`; ended sprints and `name` itself do not count) (D18). Two refs are the same ticket
 * when both are equal (lower case), or when one is a bare `#n` and the other a full ref with the same number: that pair
 * is marked `may: true` (a bare ref can mean any repo of the group).
 * Returns `[{ ref, sprints: [{ name, status, may? }] }]` in ticket order, only tickets with at least one other sprint.
 */
export function sprintOverlaps(name, tickets, others) {
  const out = [];
  for (const t of tickets || []) {
    const hits = [];
    for (const o of others || []) {
      if (o.name === name || !LIVE_STATUSES.includes(o.status)) continue;
      let hit = null;
      for (const u of o.tickets || []) {
        if (refKey(t) === refKey(u)) { hit = 'same'; break; }
        if ((!t.repo || !u.repo) && t.number === u.number) hit = 'may';
      }
      if (hit) hits.push(hit === 'may' ? { name: o.name, status: o.status, may: true } : { name: o.name, status: o.status });
    }
    if (hits.length) out.push({ ref: t.ref, sprints: hits });
  }
  return out;
}
