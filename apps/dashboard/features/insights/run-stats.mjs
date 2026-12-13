// run-stats.mjs — the usage of one pipeline run, for the 📊 Usage pane: the Claude tokens and the
// cost per step (from the run log, through .claude/scripts/run-usage.mjs), the Codex tokens per step
// (from the Codex session files of the run's worktree), the run time, the session time and the
// biggest files that the main sessions read. Writes nothing.
// Guide: docs/plans-dashboard.md, "Run usage of one run".
import { readFileSync, statSync, existsSync, readdirSync, openSync, readSync, closeSync, realpathSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { Worker } from 'node:worker_threads';
import { parseLog, loadSubagents, phaseRows, applyCosts, topInputs } from '../../../../.claude/scripts/run-usage.mjs';
import { defaultProjectsDir } from './ledger.mjs';

const LAUNCHED_RE = /^- \*\*Launched\*\*:[ \t]*(.+)$/m;   // the Launched rule of reportFields() in ledger.mjs
const WORKTREE_RE = /^- \*\*Worktree\*\*:[ \t]*`([^`\n]+)`/m;
const PROMPT_RE = /Use the ([\w.-]+) skill from this repository/;
const CODEX_STEPS = {
  'pipeline-implement': 'implement', 'pipeline-test': 'test',
  'validate-implementation': 'verify › code-review', 'test-review': 'verify › test-review',
};
const CODEX_OTHER = 'codex (other)';
const AGENTS_TEXT = '# AGENTS.md instructions for ';   // the start of the user message that holds the project's AGENTS.md
const DAY_MS = 24 * 60 * 60 * 1000;
const SLACK_MS = 60 * 1000;
const PART = 64 * 1024;
const FIRST_LINE_MAX = 1024 * 1024;
const TOP_FILES = 10;
const NO_LOG = '(no run log)';
const NO_SESSION = '(no finished session in the run log yet)';

const addNull = (a, b) => (a === null || a === undefined || b === null || b === undefined ? null : a + b);
const emptyTokens = () => ({ input: 0, cacheWrite: 0, cacheRead: 0, output: 0 });
const tokSum = (t) => (t ? t.input + t.cacheWrite + t.cacheRead + t.output : 0);
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** The default folder of the Codex session files: ~/.codex/sessions. */
export const defaultCodexDir = () => path.join(os.homedir(), '.codex', 'sessions');

// the Launched time of the report as ms (local time), or null
const launchedMs = (reportText) => {
  const lv = ((String(reportText ?? '').match(LAUNCHED_RE) || [])[1] || '').trim();
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(lv)) return null;
  const t = new Date(lv.replace(' ', 'T')).getTime();   // no offset: local time
  return Number.isNaN(t) ? null : t;
};

// the first line of a file, read in parts; null when it is longer than FIRST_LINE_MAX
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

// the session files of each local day from `from` - 1 day to `to` + 1 day: codexDir/YYYY/MM/DD/*.jsonl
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

/**
 * Finds the Codex sessions of one run and counts their tokens. A session counts when its first line is a
 * `session_meta` line with `originator` `codex_exec`, a `cwd` that is the worktree path or its real path (or below
 * one of them), and a start time from `from` - 1 minute to `to` + 1 minute. The step of a session comes from the
 * first user message after line 1 that holds "Use the <skill> skill from this repository" (not the AGENTS.md message). The tokens of a session are the
 * last `token_count` event with a `total_token_usage`; a session with no such event is "not measured" (null totals).
 * Returns null when `worktree` is empty or `from` or `to` is not a finite number, `{ unavailable }` when `codexDir`
 * does not exist, else `{ sessions: [{ step, input, cached, output, total }], total, input, cached, output, unmeasured, notes }`.
 */
export function codexRunUsage({ worktree, from, to, codexDir = defaultCodexDir() }) {
  if (!worktree || !Number.isFinite(from) || !Number.isFinite(to)) return null;
  if (!existsSync(codexDir)) return { unavailable: 'no ~/.codex/sessions folder' };
  const roots = [String(worktree).replace(/\/+$/, '')];
  try { const real = realpathSync(roots[0]); if (real !== roots[0]) roots.push(real); } catch { /* the worktree is gone: its path only */ }
  const inRoot = (cwd) => typeof cwd === 'string' && roots.some((r) => cwd === r || cwd.startsWith(r + '/'));
  const out = { sessions: [], total: 0, input: 0, cached: 0, output: 0, unmeasured: 0, notes: [] };
  let longLines = 0;
  for (const file of dayFiles(codexDir, from, to)) {
    let head;
    try { head = firstLine(file); } catch { continue; }
    if (head === null) { longLines++; continue; }
    let meta;
    try { meta = JSON.parse(head); } catch { continue; }
    const p = meta?.payload;
    if (meta?.type !== 'session_meta' || p?.originator !== 'codex_exec' || !inRoot(p.cwd)) continue;
    const start = Date.parse(p.timestamp);
    if (Number.isNaN(start) || start < from - SLACK_MS || start > to + SLACK_MS) continue;
    let lines;
    try { lines = readFileSync(file, 'utf8').split('\n'); } catch { continue; }
    let step = null, usage = null;
    for (let i = 1; i < lines.length; i++) {
      const raw = lines[i];
      if (!raw.trim()) continue;
      // only a user message is the prompt: a tool output (a SKILL.md that quotes another prompt) is not, and neither is
      // the user message in which Codex gives the project's AGENTS.md text
      if (step === null && (raw.includes('"role":"user"') || raw.includes('"user_message"')) && !raw.includes(AGENTS_TEXT)) {
        const m = raw.match(PROMPT_RE);
        if (m) step = CODEX_STEPS[m[1]] || CODEX_OTHER;
      }
      if (!raw.includes('token_count')) continue;
      let o;
      try { o = JSON.parse(raw); } catch { continue; }
      const isCount = o?.payload?.type === 'token_count' || o?.type === 'token_count';
      const u = (o?.payload?.info ?? o?.info)?.total_token_usage;
      if (isCount && u && typeof u === 'object') usage = u;
    }
    const s = { step: step || CODEX_OTHER, input: null, cached: null, output: null, total: null };
    if (usage) {
      Object.assign(s, { input: num(usage.input_tokens), cached: num(usage.cached_input_tokens), output: num(usage.output_tokens), total: num(usage.total_tokens) });
      out.total += s.total; out.input += s.input; out.cached += s.cached; out.output += s.output;
    } else out.unmeasured++;
    out.sessions.push(s);
  }
  if (longLines) out.notes.push(`${longLines} Codex files skipped: first line over 1 MB`);
  return out;
}

const newRow = (name) => ({ name, tokens: emptyTokens(), cost: null, wall: null, active: null, maxContext: 0, codex: null });

/**
 * Builds the usage of one run from the text of its log and its report (null: no report) and the change time of the
 * log. Returns `{ claude, runMin, sessionMin, steps, topFiles, codex, codexWhy, notes }`: `claude` is
 * `{ tokens, total, cost, costSource }` (null when the log has no result line), `steps` the rows of all sessions
 * merged by step name (a display-only `verify` subtotal row, `subtotal: true`, before the first `verify ›` row), each
 * with its Codex sessions (`codex`: `{ total, sessions, unmeasured }` or null). Returns null when the log has no
 * result line and no Codex session of the run is found.
 */
export function runStats({ logText, reportText, logMtimeMs, projectsDir = defaultProjectsDir(), codexDir = defaultCodexDir() }) {
  const parsed = parseLog(logText ?? '');
  const notes = [];
  let claude = null, steps = [], sessionMin = null, topFiles = [];
  if (parsed.results.length) {
    const subagents = loadSubagents(parsed.sessionIds, projectsDir);
    const report = phaseRows(parsed, subagents);
    const cost = applyCosts(parsed, report);
    let tokens = null;
    for (const r of parsed.results) {
      if (!r.usage) continue;
      tokens ??= emptyTokens();
      for (const k of Object.keys(tokens)) tokens[k] += r.usage.tokens[k];
    }
    claude = { tokens, total: tokens ? tokSum(tokens) : null, cost: cost.total, costSource: cost.total === null ? null : cost.source };
    const byName = new Map();
    for (const s of report.sessions) {
      for (const r of s.rows) {
        const m = byName.get(r.name);
        if (!m) {
          byName.set(r.name, { ...newRow(r.name), tokens: { ...r.tokens }, cost: r.cost ?? null, wall: r.wall ?? null, active: r.active ?? null, maxContext: r.maxContext });
          continue;
        }
        for (const k of Object.keys(m.tokens)) m.tokens[k] += r.tokens[k];
        m.cost = addNull(m.cost, r.cost); m.wall = addNull(m.wall, r.wall); m.active = addNull(m.active, r.active);
        m.maxContext = Math.max(m.maxContext, r.maxContext);
      }
    }
    steps = [...byName.values()];
    // the minutes of the insights run log: every row but unattributed, null when one timed row has no wall
    let timed = 0;
    for (const r of steps) {
      if (r.name === 'unattributed') continue;
      sessionMin = timed++ ? addNull(sessionMin, r.wall) : r.wall;
    }
    if (!timed) sessionMin = null;
    const files = new Map();
    for (const it of topInputs(parsed).items) {
      // a Read that failed (a missing file, a file over the read limit) put no file into the context
      if (it.tool !== 'Read' || it.error) continue;
      const f = files.get(it.target) || { path: it.target, reads: 0, largest: 0, tokens: 0, carried: 0 };
      f.reads++; f.largest = Math.max(f.largest, it.tokens); f.tokens += it.tokens; f.carried += it.carried;
      files.set(it.target, f);
    }
    topFiles = [...files.values()].sort((a, b) => b.largest - a.largest || b.tokens - a.tokens).slice(0, TOP_FILES);
  }

  // run start: the earlier of the Launched line and the first log timestamp (a relaunch rewrites Launched, not the log)
  const launched = launchedMs(reportText);
  const firstTs = parsed.events.find((e) => typeof e.ts === 'number')?.ts ?? null;
  const starts = [launched, firstTs].filter((t) => t !== null);
  const runStart = starts.length ? Math.min(...starts) : null;
  const runMin = runStart !== null && Number.isFinite(logMtimeMs) ? (logMtimeMs - runStart) / 60000 : null;

  let codex = null, codexWhy = null;
  const worktree = ((String(reportText ?? '').match(WORKTREE_RE) || [])[1] || '').trim();
  if (runStart === null) codexWhy = 'no run start time';
  else if (!worktree) codexWhy = 'no Worktree line in the report';
  else {
    codex = codexRunUsage({ worktree, from: runStart, to: logMtimeMs, codexDir });
    for (const s of codex?.sessions || []) {
      let row = steps.find((r) => r.name === s.step);
      if (!row) {
        row = newRow(s.step);
        // a Codex-only verify › row goes after the last verify › row, so it stays below its subtotal
        const lastSub = s.step.startsWith('verify ›') ? steps.findLastIndex((r) => r.name.startsWith('verify ›')) : -1;
        if (lastSub >= 0) steps.splice(lastSub + 1, 0, row); else steps.push(row);
      }
      row.codex ??= { total: null, sessions: 0, unmeasured: 0 };
      row.codex.sessions++;
      if (s.total === null) row.codex.unmeasured++;
      else row.codex.total = (row.codex.total ?? 0) + s.total;
    }
    if (codex?.notes) notes.push(...codex.notes);
  }
  if (!claude && !codex?.sessions?.length) return null;

  const subs = steps.filter((r) => r.name.startsWith('verify ›'));
  if (subs.length) {
    // a Codex-only row (no Claude turn: no tokens, no cost, no minutes) does not make the Claude sums n/a
    const claudeSubs = subs.filter((r) => !(r.codex && r.cost === null && r.wall === null && tokSum(r.tokens) === 0));
    const all = (k) => (claudeSubs.length && claudeSubs.every((r) => r[k] !== null && r[k] !== undefined) ? claudeSubs.reduce((a, r) => a + r[k], 0) : null);
    const sub = { ...newRow('verify'), subtotal: true, cost: all('cost'), wall: all('wall'), active: all('active'),
      maxContext: Math.max(0, ...subs.map((r) => r.maxContext)) };
    for (const r of subs) for (const k of Object.keys(sub.tokens)) sub.tokens[k] += r.tokens[k];
    const cx = subs.filter((r) => r.codex);
    if (cx.length) {
      const measured = cx.filter((r) => r.codex.total !== null);
      sub.codex = { total: measured.length ? measured.reduce((a, r) => a + r.codex.total, 0) : null,
        sessions: cx.reduce((a, r) => a + r.codex.sessions, 0), unmeasured: cx.reduce((a, r) => a + r.codex.unmeasured, 0) };
    }
    steps.splice(steps.indexOf(subs[0]), 0, sub);
  }
  return { claude, runMin, sessionMin, steps, topFiles, codex, codexWhy, notes };
}

const fmtM = (n) => (n === null || n === undefined ? 'n/a' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(Math.round(n)));
const fmtMin = (m) => (m === null || m === undefined ? 'n/a' : String(Math.round(m * 10) / 10));
const fmtCost = (c) => (c === null || c === undefined ? 'n/a' : c.toFixed(2));
// the page renderer splits a table row on every "|", also on "\|": a cell gets "¦" instead
const cell = (s) => String(s).replace(/\|/g, '¦').replace(/`/g, "'");
const fmtCodex = (c) => {
  if (!c) return '—';
  if (c.total === null) return 'n/a';
  return fmtM(c.total) + (c.unmeasured ? ` (+${c.unmeasured} not measured)` : '');
};

/** The fixed notes of the usage view: what the numbers mean and where they come from. */
export const RUN_STATS_NOTES = Object.freeze([
  'The step costs are estimates from token weights; only the Claude total cost is exact.',
  'The step tokens (assistant turns and subagents) and the Claude total (result lines) can differ.',
  'The file tokens are estimates (characters / 4). Carried = the tokens × the later turns that read them again.',
  'File reads of subagents are not counted: they never enter the main context.',
  'A /decision-sheet Codex review counts under verify › code-review.',
  'Codex sessions are matched by the worktree path and the run time.',
  'The run time includes every pause, also the pause before a resume.',
  'File paths outside the worktree show as ~/… or in full.',
]);

/** Gives the notes of one run: RUN_STATS_NOTES, then the notes that runStats() found (for example skipped Codex files). */
export const runStatsNotes = (stats) => [...RUN_STATS_NOTES, ...(stats?.notes || [])];

/** Formats runStats() as Markdown: the sections Totals, Per step, Biggest files read (top 10) and Notes. */
export function formatRunStats(stats) {
  const out = ['## Totals', ''];
  const c = stats.claude;
  if (!c) out.push('- Claude: no finished session in the run log');
  else {
    const src = c.costSource ? ` (from ${c.costSource})` : '';
    out.push(c.tokens
      ? `- Claude tokens: ${fmtM(c.total)} (input ${fmtM(c.tokens.input)}, cache write ${fmtM(c.tokens.cacheWrite)}, cache read ${fmtM(c.tokens.cacheRead)}, output ${fmtM(c.tokens.output)}); cost $${fmtCost(c.cost)}${src}`
      : `- Claude tokens: n/a; cost $${fmtCost(c.cost)}${src}`);
  }
  const x = stats.codex;
  if (x?.unavailable) out.push(`- Codex: not measured (${x.unavailable})`);
  else if (!x && stats.codexWhy) out.push(`- Codex: not measured (${stats.codexWhy})`);
  else if (!x || !x.sessions.length) out.push('- Codex: no session found for this worktree');
  else {
    const measured = x.sessions.length - x.unmeasured;
    // no measured session: the sums are not 0 but unknown
    const m = (v) => (measured ? fmtM(v) : 'n/a');
    out.push(`- Codex tokens: ${m(x.total)} (${x.sessions.length} session${x.sessions.length === 1 ? '' : 's'}; cached input ${m(x.cached)}, output ${m(x.output)}`
      + (x.unmeasured ? `; ${x.unmeasured} not measured` : '') + ')');
  }
  out.push(`- Run time: ${fmtMin(stats.runMin)} min (run start → last log write)`);
  out.push(`- Session time: ${fmtMin(stats.sessionMin)} min (sum of the step wall minutes)`);

  out.push('', '## Per step', '',
    '| step | Claude tokens | cache read | output | Codex tokens | cost | wall min | active min | max context |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
  for (const r of stats.steps) {
    const name = r.subtotal ? `**${cell(r.name)}**` : cell(r.name);
    out.push(`| ${name} | ${fmtM(tokSum(r.tokens))} | ${fmtM(r.tokens.cacheRead)} | ${fmtM(r.tokens.output)} | ${fmtCodex(r.codex)} | ${fmtCost(r.cost)} | ${fmtMin(r.wall)} | ${fmtMin(r.active)} | ${r.maxContext ? fmtM(r.maxContext) : 'n/a'} |`);
  }

  out.push('', `## Biggest files read (top ${TOP_FILES})`, '');
  if (!stats.topFiles.length) out.push('No file reads in the main sessions.');
  else {
    out.push('| # | file | reads | largest read | all reads | carried |', '| ---: | --- | ---: | ---: | ---: | ---: |');
    stats.topFiles.forEach((f, i) => out.push(`| ${i + 1} | ${cell(f.path)} | ${f.reads} | ${fmtM(f.largest)} | ${fmtM(f.tokens)} | ${fmtM(f.carried)} |`));
  }

  out.push('', '## Notes', '', ...runStatsNotes(stats).map((n) => `- ${n}`));
  return out.join('\n') + '\n';
}

/**
 * Reads the run log and the report of one run and gives the usage text: Markdown, or with `format` 'json' the JSON
 * text `{ stats, notes }` (stats from runStats(), notes from runStatsNotes()) for the page view. A missing log gives
 * "(no run log)"; a log with no finished session and no Codex session gives "(no finished session in the run log
 * yet)" (plain text in both formats). A missing report is read as no report; any other read error is thrown.
 */
export function runStatsText({ logFile, reportFile, projectsDir, codexDir, format = 'md' }) {
  let logText, logMtimeMs;
  try {
    logMtimeMs = statSync(logFile).mtimeMs;
    logText = readFileSync(logFile, 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return NO_LOG;
    throw e;
  }
  let reportText = null;
  try { reportText = readFileSync(reportFile, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  const stats = runStats({ logText, reportText, logMtimeMs, projectsDir, codexDir });
  if (!stats) return NO_SESSION;
  return format === 'json' ? JSON.stringify({ stats, notes: runStatsNotes(stats) }) : formatRunStats(stats);
}

/**
 * Runs runStatsText() in a worker thread (run-stats-worker.mjs), so the server answers other requests while a big log
 * is parsed. Resolves with the text; rejects with the error of runStatsText() (its `code` kept) or of the worker.
 */
export function runStatsTextOffThread({ logFile, reportFile, projectsDir, codexDir, format }) {
  return new Promise((resolve, reject) => {
    let done = false;
    const settle = (fn, v) => { if (!done) { done = true; fn(v); } };
    const w = new Worker(new URL('./run-stats-worker.mjs', import.meta.url), { workerData: { logFile, reportFile, projectsDir, codexDir, format } });
    w.once('message', (m) => {
      if (typeof m?.text === 'string') return settle(resolve, m.text);
      settle(reject, Object.assign(new Error(m?.error || 'run-stats worker failed'), m?.code ? { code: m.code } : {}));
    });
    w.once('error', (e) => settle(reject, e));
    w.once('exit', (c) => settle(reject, new Error('run-stats worker exited with code ' + c)));
  });
}

/**
 * Gives the usage text of one run through `cache` (a Map) under `key`; `build` makes the text (default:
 * runStatsTextOffThread(), off the request path). An entry counts while the log size, the log change time and the
 * report change time are the same and it is younger than `maxAgeMs` (the Codex files and the subagent transcripts can
 * change without a log change). `format` goes to the build ('json' or Markdown); give each format its own key. A request that comes while the same build runs waits for it, so one change starts one
 * build. A missing log gives "(no run log)" and removes the entry; a failed build removes the entry and throws.
 */
export async function cachedRunStatsText(cache, key, { logFile, reportFile, projectsDir, codexDir, format, now = Date.now(), maxAgeMs = 300000, build = runStatsTextOffThread }) {
  if (!existsSync(logFile)) { cache.delete(key); return NO_LOG; }
  let stamp;
  try {
    const st = statSync(logFile);
    let rep = 0;
    try { rep = statSync(reportFile).mtimeMs; } catch { /* no report: 0 */ }
    stamp = st.size + '/' + st.mtimeMs + '/' + rep;
  } catch (e) {
    if (e.code === 'ENOENT') { cache.delete(key); return NO_LOG; }
    throw e;
  }
  const hit = cache.get(key);
  if (hit && hit.stamp === stamp && (hit.pending || now - hit.at < maxAgeMs)) return hit.pending || hit.text;
  // an old entry of another run goes: the Map holds only the runs read in the last maxAgeMs (a running build stays)
  for (const [k, v] of cache) if (!v.pending && now - v.at >= maxAgeMs) cache.delete(k);
  const pending = Promise.resolve().then(() => build({ logFile, reportFile, projectsDir, codexDir, format }));
  const entry = { stamp, at: now, pending };
  cache.set(key, entry);
  let text;
  try { text = await pending; } catch (e) {
    if (cache.get(key) === entry) cache.delete(key);
    throw e;
  }
  // a newer build of the same key (a log change meanwhile) owns the entry: this answer does not replace it
  if (cache.get(key) === entry) {
    if (text === NO_LOG) cache.delete(key);
    else cache.set(key, { stamp, at: now, text });
  }
  return text;
}
