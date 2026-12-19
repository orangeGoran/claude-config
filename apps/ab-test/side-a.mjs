// side-a.mjs — side A of the A/B test: the real pipeline run of a merged ticket, measured from its records. It starts no
// session and only reads: the run log and report (.plans/auto-runs/<slug>.log and .md), the Claude transcripts of the
// run and of the plan session, the Codex rollouts, and the background output files of the test line calls.
// Guide: docs/ab-test.md, "Side A".

import { existsSync, mkdirSync, openSync, readFileSync, readSync, closeSync, readdirSync, realpathSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseLog, weightOf } from '../../.claude/scripts/run-usage.mjs';
import { runStats } from '../dashboard/features/insights/run-stats.mjs';
import { defaultRun, takeLock, freeLock } from './sandbox.mjs';
import { activeMinutes, diffStat, logActivity, writeMetrics } from './metrics.mjs';
import { targetOf } from './targets.mjs';
import { checkSlotCalls, codexTestCalls, scopeLines, toolResultTexts, unitFileCount, testTime } from './test-time.mjs';

const LAUNCHED_RE = /^- \*\*Launched\*\*:[ \t]*(.+)$/m;   // the Launched rule of run-stats.mjs
const WORKTREE_RE = /^- \*\*Worktree\*\*:[ \t]*`([^`\n]+)`/m;
/** The start of the user message in which Codex gives the AGENTS.md text to the model. */
export const AGENTS_TEXT = '# AGENTS.md instructions for ';
const DAY_MS = 24 * 60 * 60 * 1000;
const RUN_SLACK_MS = 60 * 1000;   // the slack of codexRunUsage() for the Codex sessions of a run
const PART = 64 * 1024;
const FIRST_LINE_MAX = 1024 * 1024;

/** The default folders of the real records: the Claude projects, the Codex sessions and the background output files. */
export const defaultProjectsDir = () => path.join(os.homedir(), '.claude', 'projects');
export const defaultCodexDir = () => path.join(os.homedir(), '.codex', 'sessions');
/** Gives `{ text, mtimeMs }` of a background output file, or null when it is gone. */
export const defaultTasksText = (file) => {
  try { return { text: readFileSync(file, 'utf8'), mtimeMs: statSync(file).mtimeMs }; } catch { return null; }
};

const tsOf = (o) => { const t = Date.parse(o?.timestamp); return Number.isNaN(t) ? null : t; };
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const addNull = (a, b) => (finite(a) && finite(b) ? a + b : null);
const emptyTokens = () => ({ input: 0, cacheWrite: 0, cacheRead: 0, output: 0 });
const tokSum = (t) => (t ? t.input + t.cacheWrite + t.cacheRead + t.output : null);
const round1 = (v) => (finite(v) ? Math.round(v * 10) / 10 : null);

/** Gives the parsed JSON lines of a file (bad lines are skipped), or [] when it cannot be read. */
const jsonLines = (file) => {
  let text;
  try { text = readFileSync(file, 'utf8'); } catch { return []; }
  const out = [];
  for (const raw of text.split('\n')) {
    if (!raw.trim().startsWith('{')) continue;
    try { out.push(JSON.parse(raw)); } catch { /* a half-written line */ }
  }
  return out;
};

// the first line of a file, read in parts; null when it is longer than FIRST_LINE_MAX (the firstLine() of run-stats.mjs)
const firstLine = (file) => {
  const fd = openSync(file, 'r');
  try {
    const parts = [], buf = Buffer.alloc(PART);
    let pos = 0;
    while (pos < FIRST_LINE_MAX) {
      const n = readSync(fd, buf, 0, PART, pos);
      if (!n) break;
      const i = buf.subarray(0, n).indexOf(10);
      if (i >= 0) { parts.push(Buffer.from(buf.subarray(0, i))); return Buffer.concat(parts).toString('utf8'); }
      parts.push(Buffer.from(buf.subarray(0, n)));
      pos += n;
    }
    return pos >= FIRST_LINE_MAX ? null : Buffer.concat(parts).toString('utf8');
  } finally { closeSync(fd); }
};

// the rollout files of each local day from `from` - 1 day to `to` + 1 day: codexDir/YYYY/MM/DD/*.jsonl (the dayFiles() of run-stats.mjs)
const dayFiles = (codexDir, from, to) => {
  const out = [], pad = (n) => String(n).padStart(2, '0');
  const day = new Date(from - DAY_MS);
  day.setHours(0, 0, 0, 0);
  for (; day.getTime() <= to + DAY_MS; day.setDate(day.getDate() + 1)) {
    const dir = path.join(codexDir, String(day.getFullYear()), pad(day.getMonth() + 1), pad(day.getDate()));
    let names;
    try { names = readdirSync(dir); } catch { continue; }
    for (const n of names.sort()) if (n.endsWith('.jsonl')) out.push(path.join(dir, n));
  }
  return out;
};

/** Gives a root list with each path and its real path (no trailing `/`). */
const rootsOf = (paths) => {
  const out = [];
  for (const p of paths) {
    if (!p) continue;
    const r = String(p).replace(/\/+$/, '');
    out.push(r);
    try { const real = realpathSync(r); if (real !== r) out.push(real); } catch { /* the folder is gone: its path only */ }
  }
  return out;
};

/** Gives the user prompt text of one rollout line (a user message of the model input, or a `user_message` event), else null. */
const promptOfLine = (o) => {
  const p = o?.payload;
  if (o?.type === 'response_item' && p?.type === 'message' && p.role === 'user' && Array.isArray(p.content)) {
    return p.content.filter((c) => c?.type === 'input_text').map((c) => String(c.text ?? '')).join('\n');
  }
  if (o?.type === 'event_msg' && p?.type === 'user_message') return String(p.message ?? '');
  return null;
};

/**
 * Finds the Codex rollouts that start from `from` to `to` (ms, ± `slackMs`) and whose `session_meta` `cwd` is one of
 * `roots`, its real path or a path below one of them. Gives `{ file, cwd, startMs, endMs, prompt, tokens }` per rollout:
 * `endMs` is the last line timestamp (`startMs` when no later line has one), `prompt` the first user message that does
 * not start with the AGENTS.md text, `tokens` the last `total_tokens` of a `token_count` event (null: not measured).
 */
export function rollouts({ codexDir, from, to, roots, slackMs = 0 }) {
  if (!codexDir || !existsSync(codexDir) || !finite(from) || !finite(to)) return [];
  const rs = rootsOf(roots || []);
  const inRoot = (cwd) => typeof cwd === 'string' && rs.some((r) => cwd === r || cwd.startsWith(r + '/'));
  const out = [];
  for (const file of dayFiles(codexDir, from, to)) {
    let meta;
    try { meta = JSON.parse(firstLine(file)); } catch { continue; }
    const p = meta?.payload;
    if (meta?.type !== 'session_meta' || !inRoot(p?.cwd)) continue;
    const startMs = Date.parse(p.timestamp ?? meta.timestamp);
    if (Number.isNaN(startMs) || startMs < from - slackMs || startMs > to + slackMs) continue;
    let prompt = null, tokens = null, endMs = startMs;
    for (const o of jsonLines(file).slice(1)) {
      const ts = tsOf(o);
      if (ts !== null && ts > endMs) endMs = ts;
      if (prompt === null) {
        const t = promptOfLine(o);
        if (t !== null && !t.trimStart().startsWith(AGENTS_TEXT)) prompt = t;
      }
      const isCount = o?.payload?.type === 'token_count' || o?.type === 'token_count';
      const u = (o?.payload?.info ?? o?.info)?.total_token_usage;
      if (isCount && u && finite(u.total_tokens)) tokens = u.total_tokens;
    }
    out.push({ file, cwd: p.cwd, startMs, endMs, prompt, tokens });
  }
  return out;
}

/** Gives the top-level `*.jsonl` files of each project folder of `projectsDir`. */
const topTranscripts = (projectsDir) => {
  const out = [];
  let folders;
  try { folders = readdirSync(projectsDir); } catch { return out; }
  for (const d of folders.sort()) {
    let names;
    try { names = readdirSync(path.join(projectsDir, d)); } catch { continue; }
    for (const n of names.sort()) if (n.endsWith('.jsonl')) out.push(path.join(projectsDir, d, n));
  }
  return out;
};

/** Gives each tool_use of the assistant lines with its line timestamp: `{ ts, name, input }`. */
const toolUsesOf = (lines) => {
  const out = [];
  for (const o of lines) {
    if (o?.type !== 'assistant' || !Array.isArray(o.message?.content)) continue;
    for (const c of o.message.content) if (c?.type === 'tool_use') out.push({ ts: tsOf(o), name: c.name, input: c.input || {} });
  }
  return out;
};

/**
 * Finds the plan session of `slug`: the transcript (any project folder of `projectsDir`, top level) with the first Write
 * whose `file_path` ends with `/.plans/<slug>.md`. Reads only the files changed at or after `from` (ms; no upper
 * bound). Gives `{ file, sessionId, writeMs }`, or null.
 */
export function findPlanSession({ projectsDir, slug, from }) {
  const end = `/.plans/${slug}.md`;
  let best = null;
  for (const file of topTranscripts(projectsDir)) {
    try { if (statSync(file).mtimeMs < from) continue; } catch { continue; }
    for (const u of toolUsesOf(jsonLines(file))) {
      if (u.name !== 'Write' || !String(u.input.file_path ?? '').endsWith(end) || u.ts === null) continue;
      if (!best || u.ts < best.writeMs) best = { file, sessionId: path.basename(file, '.jsonl'), writeMs: u.ts };
      break;
    }
  }
  return best;
}

/**
 * Sums the usage of the assistant lines of the transcript `file` with a timestamp from `from` to `to` (ms), one count
 * per message (`message.id`, else `requestId`, else `<file>#<line index>`; the last usage of a message wins). `seen`
 * (optional Set): the message keys that earlier calls counted; this call skips them and adds its own keys, so one
 * message counts once over many windows and files. Gives `{ tokens, firstMs, lastMs }` (`firstMs` and `lastMs`: null
 * when no line counts).
 */
export function windowUsage({ file, from, to, seen = null }) {
  const byId = new Map();
  let firstMs = null, lastMs = null;
  jsonLines(file).forEach((o, i) => {
    if (o?.type !== 'assistant' || !o.message?.usage) return;
    const ts = tsOf(o);
    if (ts === null || ts < from || ts > to) return;
    const key = o.message.id ?? o.requestId ?? `${file}#${i}`;
    if (seen?.has(key)) return;
    byId.set(key, o.message.usage);
    if (firstMs === null || ts < firstMs) firstMs = ts;
    if (lastMs === null || ts > lastMs) lastMs = ts;
  });
  if (seen) for (const k of byId.keys()) seen.add(k);
  const tokens = emptyTokens();
  for (const u of byId.values()) {
    tokens.input += num(u.input_tokens); tokens.cacheWrite += num(u.cache_creation_input_tokens);
    tokens.cacheRead += num(u.cache_read_input_tokens); tokens.output += num(u.output_tokens);
  }
  return { tokens, firstMs, lastMs };
}

/** Gives the local time (ms) of the `YYYYMMDD-HHMMSS` start of a slug, or null. */
export function slugMs(slug) {
  const m = String(slug).match(/^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})/);
  if (!m) return null;
  const t = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime();
  return Number.isNaN(t) ? null : t;
}

/** Gives the text of a user line that the person typed (a string, or text blocks; not a tool result), else null. */
const userText = (o) => {
  if (o?.type !== 'user') return null;
  const c = o.message?.content;
  if (typeof c === 'string') return c;
  if (!Array.isArray(c) || c.some((b) => b?.type === 'tool_result')) return null;
  return c.filter((b) => b?.type === 'text').map((b) => String(b.text ?? '')).join('\n');
};

/** Gives the subagent transcripts of the session `sessionId` whose main transcript is `file`. */
const subagentFiles = (file, sessionId) => {
  const dir = path.join(path.dirname(file), sessionId, 'subagents');
  try { return readdirSync(dir).filter((n) => n.endsWith('.jsonl')).sort().map((n) => path.join(dir, n)); } catch { return []; }
};

// a user line that the person typed: text, not a notice that the harness or another session put in the chat
const NOT_TYPED = ['<task-notification>', '<system-reminder>', 'Another Claude session sent a message'];
const typedText = (o) => {
  const t = userText(o);
  if (t === null || !t.trim()) return null;
  const s = t.trimStart();
  return NOT_TYPED.some((p) => s.startsWith(p)) ? null : t;
};
// a Skill call of the assistant line `o` whose input names one of `names`
const skillCallNames = (o, names) => o?.type === 'assistant' && Array.isArray(o.message?.content)
  && o.message.content.some((c) => c?.type === 'tool_use' && c.name === 'Skill' && names.some((n) => JSON.stringify(c.input ?? {}).includes(n)));
const readText = (file) => { try { return readFileSync(file, 'utf8'); } catch { return ''; } };
/** Gives the parts of the spans that lie in the interval `iv` (`{ from, to }`, ms). */
const clipSpans = (spans, iv) => spans.filter((s) => s.to >= iv.from && s.from <= iv.to).map((s) => ({ from: Math.max(s.from, iv.from), to: Math.min(s.to, iv.to) }));

/**
 * Merges time windows (`{ from, to }`, ms) into intervals: sorted by start, and 2 windows that overlap or touch become
 * one. Windows with a value that is not a finite number are left out. Example: 0–10 and 5–20 → 0–20; 0–10 and 40–50 stay 2.
 */
export function mergeWindows(windows) {
  const sorted = (windows || []).filter((w) => finite(w?.from) && finite(w?.to))
    .map((w) => ({ from: w.from, to: Math.max(w.from, w.to) })).sort((a, b) => a.from - b.from);
  const out = [];
  for (const w of sorted) {
    const last = out[out.length - 1];
    if (last && w.from <= last.to) last.to = Math.max(last.to, w.to); else out.push({ ...w });
  }
  return out;
}

/**
 * Measures the planning of `slug` (rule: docs/ab-test.md, "Side A"): every session that wrote or edited the plan or one
 * of its validation round files before `runStartMs`. Each writer transcript (top level, changed at or after the slug time)
 * gets one window up to its last such Write or Edit before the run start. The window of the transcript with the first
 * plan Write (findPlanSession()) starts at its last user line that names `skill-1-plan` before that Write; any other
 * window starts at its last Skill call or user line that names `skill-auto-validate-plan` or `skill-1-plan` before its
 * first such Write or Edit, and not before the slug time. Fallbacks, each with a note: the last typed user line, then the
 * slug time (first transcript) or the first timestamp of the transcript, not before the slug time (others). The tokens of each window and of its session's subagent transcripts
 * count once per message over all windows; the Codex rollouts that start in a window (in `repo` or a `cwd` of the
 * transcript) and whose prompt names `<slug>.md` count once per file. The minutes: the windows merged (mergeWindows()),
 * `activeMin` = the sum of activeMinutes() per interval (the line timestamps and tool spans of the windows, and the
 * counted rollouts as spans, clipped to the interval), `wallMin` = the sum of the interval lengths.
 * Gives `{ claude: { tokens, total }, codex: { total, sessions, unmeasured }, min, activeMin, wallMin, from, to,
 * sessions: [{ sessionId, from, to, notes }], notes }` (`min` = `activeMin`; `from`/`to` in ms, the session windows as ISO
 * strings); with no writer transcript the parts are null, `sessions` is [] and the note is `plan session not found`.
 */
export function planSessions({ projectsDir, codexDir, slug, runStartMs, repo }) {
  const none = { claude: null, codex: null, min: null, activeMin: null, wallMin: null, from: null, to: null, sessions: [], notes: ['plan session not found'] };
  const sMs = slugMs(slug);
  if (sMs === null) return none;
  const found = findPlanSession({ projectsDir, slug, from: sMs });
  const planEnd = `/.plans/${slug}.md`;
  const roundRe = new RegExp(`/\\.plans/\\.validations/${slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-validation-round-\\d+\\.md$`);
  const isTarget = (f) => f.endsWith(planEnd) || roundRe.test(f);
  const beforeRun = (ts) => ts !== null && (!finite(runStartMs) || ts < runStartMs);

  const windows = [];
  for (const file of topTranscripts(projectsDir)) {
    try { if (statSync(file).mtimeMs < sMs) continue; } catch { continue; }
    const lines = jsonLines(file);
    const writes = toolUsesOf(lines).filter((u) => (u.name === 'Write' || u.name === 'Edit') && beforeRun(u.ts) && isTarget(String(u.input.file_path ?? '')));
    if (!writes.length) continue;
    const sessionId = path.basename(file, '.jsonl');
    // a first plan Write after the run start is no anchor: the session's pre-run writes follow the other-session rule
    const isFirst = found?.file === file && beforeRun(found.writeMs);
    const anchor = isFirst ? found.writeMs : Math.min(...writes.map((w) => w.ts));
    const names = isFirst ? ['skill-1-plan'] : ['skill-auto-validate-plan', 'skill-1-plan'];
    let from = null, typed = null, firstTs = null;
    for (const o of lines) {
      const ts = tsOf(o);
      if (ts === null) continue;
      if (firstTs === null || ts < firstTs) firstTs = ts;
      // a later session works on a plan that exists: a mark before the slug time belongs to another plan
      if (ts >= anchor || (!isFirst && ts < sMs)) continue;
      const t = userText(o);
      if ((t !== null && names.some((n) => t.includes(n))) || (!isFirst && skillCallNames(o, names))) from = Math.max(from ?? ts, ts);
      if (typedText(o) !== null) typed = Math.max(typed ?? ts, ts);
    }
    const wNotes = [];
    const what = isFirst ? 'no skill-1-plan line before the plan Write' : 'no skill-auto-validate-plan or skill-1-plan line before its first Write';
    if (from === null && typed !== null) { from = typed; wNotes.push(`${what}, the window starts at the last typed user line`); }
    if (from === null) {
      from = isFirst ? sMs : Math.max(firstTs, sMs);
      wNotes.push(`${what}, the window starts at ${isFirst ? 'the slug time' : 'the first timestamp of the transcript (not before the slug time)'}`);
    }
    const to = Math.max(from, ...writes.map((w) => w.ts));
    const cwds = [...new Set(lines.map((o) => o?.cwd).filter((c) => typeof c === 'string' && c))];
    windows.push({ file, sessionId, from, to, cwds, notes: wNotes });
  }
  if (!windows.length) return none;
  windows.sort((a, b) => a.from - b.from);

  const notes = windows.flatMap((w) => w.notes.map((n) => `plan session ${w.sessionId}: ${n}`));
  const seen = new Set(), counted = new Set();
  const tokens = emptyTokens(), codex = { total: 0, sessions: 0, unmeasured: 0 };
  const points = [], spans = [];
  for (const w of windows) {
    for (const f of [w.file, ...subagentFiles(w.file, w.sessionId)]) {
      const u = windowUsage({ file: f, from: w.from, to: w.to, seen });
      for (const k of Object.keys(tokens)) tokens[k] += u.tokens[k];
      const a = logActivity(readText(f));
      points.push(...a.points.filter((p) => p >= w.from && p <= w.to));
      spans.push(...clipSpans(a.spans, w));
    }
    for (const r of rollouts({ codexDir, from: w.from, to: w.to, roots: [repo, ...w.cwds] })) {
      if (counted.has(r.file) || !String(r.prompt ?? '').includes(`${slug}.md`)) continue;
      counted.add(r.file);
      codex.sessions++;
      if (r.tokens === null) codex.unmeasured++; else codex.total += r.tokens;
      spans.push(...clipSpans([{ from: r.startMs, to: r.endMs }], w));   // clipped to the window that counted it
    }
  }
  let activeMin = 0, wallMin = 0;
  for (const iv of mergeWindows(windows)) {
    wallMin += (iv.to - iv.from) / 60000;
    activeMin += activeMinutes({ points: [iv.from, iv.to, ...points.filter((p) => p >= iv.from && p <= iv.to)], spans: clipSpans(spans, iv) }) ?? 0;
  }
  const iso = (ms) => new Date(ms).toISOString();
  return {
    claude: { tokens, total: tokSum(tokens) }, codex, min: activeMin, activeMin, wallMin,
    from: Math.min(...windows.map((w) => w.from)), to: Math.max(...windows.map((w) => w.to)),
    sessions: windows.map((w) => ({ sessionId: w.sessionId, from: iso(w.from), to: iso(w.to), notes: w.notes })), notes,
  };
}

/** Gives the run start of a report and a parsed log: the earlier of the first `- **Launched**:` value (local time) and the first log timestamp. */
const runStartOf = (reportText, parsed) => {
  const lv = ((String(reportText ?? '').match(LAUNCHED_RE) || [])[1] || '').trim();
  let launched = null;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(lv)) {
    const t = new Date(lv.replace(' ', 'T')).getTime();
    if (!Number.isNaN(t)) launched = t;
  }
  const firstTs = parsed.events.find((e) => typeof e.ts === 'number')?.ts ?? null;
  const starts = [launched, firstTs].filter((t) => t !== null);
  return starts.length ? Math.min(...starts) : null;
};

/** Gives the main transcript of each session id (any project folder of `projectsDir`) and its subagent transcripts. */
const sessionFiles = (projectsDir, sessionIds) => {
  const out = [];
  let folders = [];
  try { folders = readdirSync(projectsDir); } catch { return out; }
  for (const sid of sessionIds) {
    for (const d of folders) {
      const main = path.join(projectsDir, d, `${sid}.jsonl`);
      if (existsSync(main)) out.push(main);
      out.push(...subagentFiles(main, sid));
    }
  }
  return out;
};

/**
 * Builds the side A metrics of the merged run `slug` (shape: docs/ab-test.md, "metrics.json"). `ticket` is the parsed
 * ticket.json (`number`, `pr`, `base`, `merge`), `runsDir` the folder of `<slug>.log` and `<slug>.md`. The cost is the
 * exact cost of the run plus the plan session cost as an estimate (the run's price per weighted token). The run minutes
 * come from the log timestamps and open tool calls plus the Codex rollouts of the run (`split.run` wallMin, activeMin,
 * pausedMin); the top-level `wallMin` and `activeMin` add the planning minutes of planSessions().
 * `target` (targetOf(), or null): the unit files are counted by its `testPattern`, and `target` holds its key.
 */
export function sideAMetrics({ ticket, repo, slug, runsDir, projectsDir = defaultProjectsDir(), codexDir = defaultCodexDir(), tasksText = defaultTasksText, run = defaultRun, target = null }) {
  const notes = [];
  const logFile = path.join(runsDir, `${slug}.log`);
  const logText = readFileSync(logFile, 'utf8');
  const logMtimeMs = statSync(logFile).mtimeMs;
  let reportText = null;
  try { reportText = readFileSync(path.join(runsDir, `${slug}.md`), 'utf8'); } catch { notes.push('no run report: no Launched time and no Codex sessions of the run'); }
  const stats = runStats({ logText, reportText, logMtimeMs, projectsDir, codexDir });
  if (!stats) notes.push('run-stats: the log has no result line and no Codex session');
  for (const n of stats?.notes || []) notes.push(`run-stats: ${n}`);
  if (stats?.codexWhy) notes.push(`run Codex: ${stats.codexWhy}`);
  const parsed = parseLog(logText);
  const runStart = runStartOf(reportText, parsed);

  const plan = planSessions({ projectsDir, codexDir, slug, runStartMs: runStart, repo });
  notes.push(...plan.notes);

  // the test time split: the Claude sessions of the run and their subagents, then the Codex rollouts of the worktree
  const calls = [], texts = [];
  for (const f of sessionFiles(projectsDir, parsed.sessionIds)) {
    const lines = jsonLines(f);
    calls.push(...checkSlotCalls({ lines, tasksText }));
    texts.push(...toolResultTexts(lines));
  }
  const worktree = ((String(reportText ?? '').match(WORKTREE_RE) || [])[1] || '').trim();
  const codexCalls = [];
  const runRollouts = worktree && runStart !== null ? rollouts({ codexDir, from: runStart, to: logMtimeMs, roots: [worktree], slackMs: RUN_SLACK_MS }) : [];
  for (const r of runRollouts) {
    let text = '';
    try { text = readFileSync(r.file, 'utf8'); } catch { continue; }
    codexCalls.push(...codexTestCalls(text));
  }
  const unit = unitFileCount({ repo, merge: ticket.merge, run, pattern: target ? new RegExp(target.testPattern) : null });
  if (unit.note) notes.push(unit.note);
  const tests = testTime({ calls, codexCalls, scope: scopeLines(texts), unitFiles: unit.count });

  // the Claude and Codex numbers: run + plan session
  const runClaude = stats?.claude ?? null;
  const c = stats?.codex;
  const runCodex = c && !c.unavailable ? { total: c.total, sessions: c.sessions.length, unmeasured: c.unmeasured } : null;
  if (c?.unavailable) notes.push(`run Codex: ${c.unavailable}`);
  const weight = runClaude?.tokens ? weightOf(runClaude.tokens) : 0;
  const planCost = finite(runClaude?.cost) && weight > 0 && plan.claude ? (runClaude.cost / weight) * weightOf(plan.claude.tokens) : null;
  let tokens = null;
  if (runClaude?.tokens && plan.claude) {
    tokens = emptyTokens();
    for (const k of Object.keys(tokens)) tokens[k] = runClaude.tokens[k] + plan.claude.tokens[k];
  }
  const claude = { tokens, total: addNull(runClaude?.total, plan.claude?.total), cost: addNull(runClaude?.cost, planCost), costSource: runClaude?.costSource ?? null };
  const codex = runCodex && plan.codex
    ? { total: addNull(runCodex.total, plan.codex.total), sessions: runCodex.sessions + plan.codex.sessions, unmeasured: runCodex.unmeasured + plan.codex.unmeasured }
    : { total: null, sessions: (runCodex?.sessions ?? 0) + (plan.codex?.sessions ?? 0), unmeasured: (runCodex?.unmeasured ?? 0) + (plan.codex?.unmeasured ?? 0) };

  // the run minutes: the log events plus each Codex rollout of the run as an open span, never the log change time
  const act = logActivity(logText);
  let runWall = null, runActive = null, runPaused = null, endedMs = logMtimeMs;
  if (act.points.length) {
    let lastLog = -Infinity;
    for (const p of act.points) if (p > lastLog) lastLog = p;
    const rSpans = runRollouts.filter((r) => r.startMs <= lastLog + RUN_SLACK_MS).map((r) => ({ from: r.startMs, to: r.endMs }));
    let first = Infinity, last = -Infinity;
    for (const p of [...act.points, ...rSpans.flatMap((s) => [s.from, s.to])]) { if (p < first) first = p; if (p > last) last = p; }
    runActive = activeMinutes({ points: act.points, spans: [...act.spans, ...rSpans] });
    // fewer than 2 different points: no minutes at all (null), as activeMinutes() gives
    runWall = finite(runActive) ? (last - first) / 60000 : null;
    runPaused = finite(runActive) ? runWall - runActive : null;
    endedMs = last;
  } else notes.push('run minutes: the log has no timestamps');

  const startedAt = plan.from ?? runStart;
  return {
    v: 1, ticket: ticket.number, pr: ticket.pr, side: 'a', n: 1, base: ticket.base, models: null,
    startedAt: finite(startedAt) ? new Date(startedAt).toISOString() : null, endedAt: new Date(endedMs).toISOString(),
    wallMin: round1(addNull(runWall, plan.wallMin)), activeMin: round1(addNull(runActive, plan.activeMin)), status: 'merged',
    claude, codex, errors: null, interactions: null, load: null,
    diff: diffStat(repo, ticket.base, ticket.merge, run), reads: null, leak: null, resultCommit: null, notes,
    plan: null, tests,
    split: {
      plan: {
        claude: plan.claude ? { ...plan.claude, cost: planCost, costSource: 'estimate' } : null, codex: plan.codex,
        min: round1(plan.activeMin), activeMin: round1(plan.activeMin), sessions: plan.sessions, notes: plan.notes,
      },
      run: { claude: runClaude, codex: runCodex, wallMin: round1(runWall), activeMin: round1(runActive), pausedMin: round1(runPaused), min: round1(runActive) },
    },
    quality: null, target: target?.key ?? null, setup: null,
  };
}

/**
 * Writes `runs/a-1/metrics.json` of the sandbox `dir` for the merged run `slug`. `repo` is the main checkout (the
 * `--repo` option, else ticket.json `repo`); `deps` gives `runsDir`, `projectsDir`, `codexDir`, `tasksText` and `run`.
 * Refuses a sandbox with no ticket.json, holds the sandbox lock, and keeps the `quality`, `quality2` (judge v2), `quality3` (judge v3) and `checks` (with `checksCommit`) of an
 * existing A metrics file and its `tests` when they are not null (with the note `tests: kept from the earlier side-a`).
 * A target ticket (ticket.json `target`) reads its target from the targets file of the harness root `root`.
 * Gives `{ file, metrics }`.
 */
export function writeSideA({ dir, slug, repo = null, root = null, deps = {} }) {
  let ticket;
  try { ticket = JSON.parse(readFileSync(path.join(dir, 'ticket.json'), 'utf8')); } catch { throw new Error(`no sandbox in ${dir}: run prepare first`); }
  const target = ticket.target ? targetOf(root, ticket.target) : null;
  const main = repo ?? ticket.repo;
  takeLock(dir, 'a-1');
  try {
    const runDir = path.join(dir, 'runs', 'a-1');
    mkdirSync(runDir, { recursive: true });
    const file = path.join(runDir, 'metrics.json');
    let old = null;
    try { old = JSON.parse(readFileSync(file, 'utf8')); } catch { /* the first side-a call */ }
    const metrics = sideAMetrics({
      ticket, repo: main, slug, runsDir: deps.runsDir ?? path.join(main, '.plans', 'auto-runs'),
      projectsDir: deps.projectsDir, codexDir: deps.codexDir, tasksText: deps.tasksText, run: deps.run, target,
    });
    metrics.quality = old?.quality ?? null;
    if (old?.quality2 !== undefined) metrics.quality2 = old.quality2;
    if (old?.quality3 !== undefined) metrics.quality3 = old.quality3;
    // the script checks of the merge commit (variants): the merge does not change, so they stay
    if (old?.checks !== undefined) { metrics.checks = old.checks; metrics.checksCommit = old.checksCommit ?? null; }
    // the background output files that the split reads can be gone now (a restart of the Mac): keep a good earlier split
    if (old?.tests != null) { metrics.tests = old.tests; metrics.notes.push('tests: kept from the earlier side-a'); }
    writeMetrics(file, metrics);
    return { file, metrics };
  } finally { freeLock(dir); }
}
