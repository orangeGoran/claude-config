#!/usr/bin/env node
// insights.mjs — the insights run log: one JSON line per finished pipeline run of every
// registered project, in ~/.claude/pipeline-dashboard/insights.jsonl.
//
//   node apps/dashboard/insights.mjs --migrate [--dry-run]
//
// Each line holds `v: 2`, the project, the slug, the size and change time of the run's log
// and report (`src`), the launch and end times, the mode, the outcome, the status, the PR, the
// review rounds, the review findings, the revert checks, the cost, the tokens, and the cost and
// minutes of each phase. An older `v: 1` line has no quality fields. The last line of a project + slug
// pair is the valid one. The dashboard's event watcher (server.mjs, "event watcher") adds the
// line of a new run by itself; the --migrate command adds the lines of all old runs. Both call
// syncLedger(), which holds insights.jsonl.lock while it reads and appends.
// Guide: docs/plans-dashboard.md, "Insights run log".
import {
  readFileSync, readdirSync, statSync, existsSync, mkdirSync, appendFileSync, writeFileSync,
  linkSync, unlinkSync, renameSync, realpathSync, openSync, readSync, closeSync,
} from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { parseLog, loadSubagents, phaseRows, applyCosts, sumModelUsage } from '../../.claude/scripts/run-usage.mjs';

/** The path of the ledger file. */
export const LEDGER = path.join(os.homedir(), '.claude', 'pipeline-dashboard', 'insights.jsonl');
/** A "running" report older than this, with no live process, is a finished (dead) run. The value of STALE_RUN_MS in server.mjs. */
export const DEFAULT_STALE_MS = 30 * 60 * 1000;

const FAILED_RETRY_MS = 10 * 60 * 1000;
const LOCK_UNREADABLE_MS = 10000;
const OUTCOMES = ['running', 'needs-you', 'failed'];
const LAUNCHED_RE = /^- \*\*Launched\*\*:[ \t]*(.+)$/m;
const MODE_RE = /^- \*\*Mode\*\*:\s*([\w-]+)/m;   // the Mode rule of parseReport() in server.mjs
const OUTCOME_RE = /^- \*\*Outcome\*\*:\s*(\S+)/m;
const STATUS_RE = /^## Status:\s*(.+)$/m;
const PR_RE = /^PR: *(https:\/\/\S+\/pull\/(\d+))/gm;
const USAGE_FIELDS = ['results', 'cost', 'costSource', 'tokens', 'phases', 'minutes'];
const CARRIED = ['outcome', 'mode', 'pr', 'launched', 'rounds', 'findings', 'revert'];
const defaultProjectsDir = () => path.join(os.homedir(), '.claude', 'projects');

const cents = (x) => (x === null ? null : Math.round(x * 100) / 100);
const tenths = (x) => (x === null ? null : Math.round(x * 10) / 10);
const addNull = (a, b) => (a === null || a === undefined || b === null || b === undefined ? null : a + b);

// the status-word rule of outcomeOf() in server.mjs; an unknown status gives null (not 'running')
const statusOutcome = (status) =>
  /^(VERIFIED|REVIEWED|COMMITTED|FINISHED|PR OPEN)/i.test(status) ? 'needs-you'
  : /^(BLOCKED|FAILED|ENDED)/i.test(status) ? 'failed' : null;

// the Outcome value that counts (parseReport()), or null
const reportOutcomeWord = (text) => {
  const raw = ((String(text ?? '').match(OUTCOME_RE) || [])[1] || '').toLowerCase();
  return OUTCOMES.includes(raw) ? raw : null;
};

/** Reads the report fields of a ledger line from the report text. A missing report or field gives null. */
function reportFields(reportText) {
  if (reportText == null) return { launched: null, mode: null, outcome: null, status: null, pr: null };
  const text = String(reportText);
  const status = ((text.match(STATUS_RE) || [])[1] || '').trim() || null;
  const word = reportOutcomeWord(text);
  // a "failed" that the status words do not confirm is stale: a chat fixed the run later (pipelineRunInfo())
  const stale = word === 'failed' && statusOutcome(status || '') !== 'failed';
  const outcome = (!stale && word) || statusOutcome(status || '');
  const lv = ((text.match(LAUNCHED_RE) || [])[1] || '').trim();
  let launched = null;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(lv)) {
    const d = new Date(lv.replace(' ', 'T'));   // no offset: local time
    if (!Number.isNaN(d.getTime())) launched = d.toISOString();
  }
  const prs = [...text.matchAll(PR_RE)];
  const last = prs.at(-1);
  return {
    launched,
    mode: (text.match(MODE_RE) || [])[1] || null,
    outcome,
    status: status ? status.slice(0, 80) : null,
    pr: last ? { number: +last[2], url: last[1] } : null,
  };
}

/** The format version of the ledger lines that runRecord() writes. A line with a lower `v` is upgraded by syncLedger(). */
const LINE_V = 2;
const ROUND_RE = /^\s*[-*]\s+\**Round ([1-9]\d*)\b/;
const FINDING_RE = /^\s*(?:[-*]\s+)?\**F(\d+)\**(?:\s+\([^)\n]*\))?\.\**(?:\s|$)/;
const STATE_RE = /^\**(fixed|deferred|decided)\b/i;
const REVERT_RE = /^\s*Revert checks: (\d+) killed(?:\s*\([^)\n]*\))?, (\d+) survived(?:\s*\([^)\n]*\))?, (\d+) invalid\b/;

/**
 * Reads the quality fields of a ledger line from the report text: `rounds` (the highest review round),
 * `findings` (the review findings by state: fixed, deferred, decided, other) and `revert` (the revert checks
 * killed, survived and invalid). Only the lines under `## Verification` and `## Code review` give rounds and
 * findings, and only the lines under `## Test review` give the revert checks. A missing report or line gives null.
 */
function qualityFields(reportText) {
  const none = { rounds: null, findings: null, revert: null };
  if (reportText == null) return none;
  const review = [], tests = [];
  let sect = null;
  for (const line of String(reportText).split('\n')) {
    if (line.startsWith('## ')) { sect = line.slice(3).trim(); continue; }
    if (sect === 'Verification' || sect === 'Code review') review.push(line);
    else if (sect === 'Test review') tests.push(line);
  }
  let rounds = null, seen = false;
  const states = new Map();
  for (const line of review) {
    const r = ROUND_RE.exec(line);
    if (r) { seen = true; rounds = Math.max(rounds ?? 0, +r[1]); continue; }
    const f = FINDING_RE.exec(line);
    if (!f) continue;
    const part = line.split(' — ').slice(1).map((p) => p.trim()).filter((p) => STATE_RE.test(p)).at(-1);
    // a number that shows twice counts once, with its last line (no state part: other)
    states.set(+f[1], part ? STATE_RE.exec(part)[1].toLowerCase() : 'other');
  }
  let findings = null;
  if (seen || states.size) {
    findings = { fixed: 0, deferred: 0, decided: 0, other: 0 };
    for (const s of states.values()) findings[s]++;
  }
  let revert = null;
  for (const line of tests) {
    const m = REVERT_RE.exec(line);
    if (m) revert = { killed: +m[1], survived: +m[2], invalid: +m[3] };
  }
  return { rounds, findings, revert };
}

/** Builds the usage fields of a ledger line from the log text (the calls and order of run-usage.mjs main()). */
function usageFields(logText, projectsDir) {
  const parsed = parseLog(logText ?? '');
  if (!parsed.results.length) return { results: 0, cost: null, costSource: null, tokens: null, phases: {}, minutes: null };
  const subagents = loadSubagents(parsed.sessionIds, projectsDir);
  const rows = phaseRows(parsed, subagents);
  const cost = applyCosts(parsed, rows);
  let tokens = null;
  for (const r of parsed.results) {
    if (!r.usage) continue;
    tokens ??= { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 };
    for (const k of Object.keys(tokens)) tokens[k] += r.usage.tokens[k];
  }
  const phases = {};
  let minutes, timed = 0;
  for (const s of rows.sessions) {
    for (const r of s.rows) {
      const p = phases[r.name];
      phases[r.name] = p ? { cost: addNull(p.cost, r.cost), wall: addNull(p.wall, r.wall), active: addNull(p.active, r.active) }
        : { cost: r.cost ?? null, wall: r.wall ?? null, active: r.active ?? null };
      if (r.name === 'unattributed') continue;
      minutes = timed++ ? addNull(minutes, r.wall) : (r.wall ?? null);
    }
  }
  for (const p of Object.values(phases)) { p.cost = cents(p.cost); p.wall = tenths(p.wall); p.active = tenths(p.active); }
  return {
    results: parsed.results.length,
    cost: cents(cost.total),
    costSource: cost.total === null ? null : cost.source,
    tokens,
    phases,
    minutes: timed ? tenths(minutes) : null,
  };
}

/**
 * Makes one ledger line (an object, `v: 2`) for one run.
 * When `previous` has the same log size and log change time as `src`, the usage fields
 * (results, cost, costSource, tokens, phases, minutes) come from `previous` and the log is
 * not parsed (`logText` can be null). Else the log is parsed with run-usage.mjs, and the
 * subagent transcripts are read from `projectsDir`. The report fields and the quality fields
 * (rounds, findings, revert) come from `reportText` (null: no report). An outcome, mode, PR,
 * launch time, rounds, findings or revert that is null keeps the value of `previous`.
 */
export function runRecord({ project, slug, logText, reportText, src, previous = null, projectsDir = defaultProjectsDir() }) {
  const reuse = previous && previous.src && src
    && previous.src.logSize === src.logSize && previous.src.logMtimeMs === src.logMtimeMs;
  const usage = reuse ? Object.fromEntries(USAGE_FIELDS.map((k) => [k, previous[k] ?? null])) : usageFields(logText, projectsDir);
  const rep = { ...reportFields(reportText), ...qualityFields(reportText) };
  for (const k of CARRIED) if (rep[k] == null && previous && previous[k] != null) rep[k] = previous[k];
  return {
    v: LINE_V, project, slug, src,
    launched: rep.launched,
    ended: new Date(src.logMtimeMs).toISOString(),
    mode: rep.mode, outcome: rep.outcome, status: rep.status, pr: rep.pr,
    rounds: rep.rounds, findings: rep.findings, revert: rep.revert,
    ...usage,
  };
}

// a Map of "project/slug" -> its last valid line
const parseLedger = (text) => {
  const out = new Map();
  for (const raw of String(text).split('\n')) {
    const t = raw.trim();
    if (!t) continue;
    let o;
    try { o = JSON.parse(t); } catch { continue; }
    if (!o || typeof o !== 'object' || o.v == null || !o.project || !o.slug || !o.src || typeof o.src !== 'object') continue;
    out.set(o.project + '/' + o.slug, o);
  }
  return out;
};

/**
 * Reads the ledger. Returns a Map of `project + '/' + slug` to the last line of that pair.
 * Empty lines, unparsable lines and lines without v, project, slug and src are skipped.
 * A missing file gives an empty Map.
 */
export function readLedger(file = LEDGER) {
  let text = '';
  try { text = readFileSync(file, 'utf8'); } catch { return new Map(); }
  return parseLedger(text);
}

// the last read of the run log by runMinutes(): read again only when its size or change time changes
let minutesRead = { stamp: '', map: new Map() };
/**
 * Gives the minutes that the last finished run of `key` ("project/slug") ran, from the run log `file`
 * (the wall time of its sessions, without the pauses between them), or null when the log has no number.
 */
export function runMinutes(key, file = LEDGER) {
  const m = cachedLedger(file)?.get(key)?.minutes;
  return typeof m === 'number' && m >= 0 ? m : null;
}

// the Map of readLedger(file), read again only when the size or change time of the file changes; null: no file
const cachedLedger = (file) => {
  let st;
  try { st = statSync(file); } catch { return null; }
  const stamp = file + ':' + st.size + ':' + st.mtimeMs;
  if (minutesRead.stamp !== stamp) minutesRead = { stamp, map: readLedger(file) };
  return minutesRead.map;
};

/** The fewest past runs that an ETA uses; a project with fewer uses the runs of all projects. */
export const ETA_MIN_RUNS = 5;
// the value at the fraction q of the sorted numbers `s` (nearest rank)
const quantile = (s, q) => s[Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))))];

/**
 * Gives the expected end of a "to PR" run that runs now, from the past runs of the run log: `run` is
 * `{ project, startedAt }` (an ISO time), `runs` are run log records, `now` is ms. A past run counts when its mode is
 * `pr`, it has a PR, a launch time and an end time, and it ran longer than this run has run until now (so a slow run
 * gets a later ETA). The runs of the same project count when there are at least ETA_MIN_RUNS of them, else the runs of
 * all projects. Gives `{ at, from, to, n, scope }` (`at` the median end, `from`/`to` the 25 % and 75 % ends, as ms;
 * `n` the runs used; `scope` 'project' or 'all'), or null when no time is known or fewer than ETA_MIN_RUNS runs count.
 */
export function runEta(run, runs, now) {
  const start = Date.parse(run && run.startedAt);
  if (Number.isNaN(start)) return null;
  const ran = now - start;
  const past = [];
  for (const r of runs || []) {
    if (!r || r.mode !== 'pr' || !r.pr || !r.launched) continue;
    const d = Date.parse(r.ended) - Date.parse(r.launched);
    if (d > 0 && d > ran) past.push({ project: r.project, d });
  }
  const own = past.filter((p) => p.project === run.project);
  const use = own.length >= ETA_MIN_RUNS ? own : past;
  if (use.length < ETA_MIN_RUNS) return null;
  const s = use.map((p) => p.d).sort((a, b) => a - b);
  return { at: start + quantile(s, 0.5), from: start + quantile(s, 0.25), to: start + quantile(s, 0.75), n: s.length,
    scope: use === own ? 'project' : 'all' };
}

/** Gives runEta() of `run` from the run log `file` (read through the same cache as runMinutes()). */
export function runEtaNow(run, now = Date.now(), file = LEDGER) {
  const map = cachedLedger(file);
  return map ? runEta(run, map.values(), now) : null;
}

// the token count of a tokens object: input, cache write, cache read and output together (insTokens() of the page)
const tokSum = (t) => (t ? (Number(t.input) || 0) + (Number(t.cacheWrite) || 0) + (Number(t.cacheRead) || 0) + (Number(t.output) || 0) : 0);
// adds a cost to a part: null stays null only while no line had a cost
const addCost = (part, c) => { if (typeof c === 'number' && Number.isFinite(c)) part.cost = Math.round(((part.cost ?? 0) + c) * 10000) / 10000; };

// the last read of both logs by planUsage(): read again only when the size or change time of one of them changes
let usageRead = { stamp: null, map: new Map() };
/**
 * Gives the token use of all sessions of one plan, `key` ("project/slug"): the last pipeline run of the run log `runFile`
 * and every turn of the plan's own chat (kind 'plan') in the chat usage log `chatFile`.
 * Gives `{ tokens, cost, run: { tokens, cost } | null, chat: { tokens, cost, turns } | null }`, or null when neither log
 * has data for the plan. `tokens` is the token count (input, cache write, cache read and output together); a `cost` is
 * null when no line of it has a cost, and the total cost counts only the parts with a cost. A given `run`
 * ({ tokens, cost }, of liveRunUsage() for a run that runs now) takes the place of the run of the run log.
 */
export function planUsage(key, { runFile = LEDGER, chatFile = CHAT_LEDGER, run } = {}) {
  const stampOf = (f) => { try { const st = statSync(f); return st.size + ':' + st.mtimeMs; } catch { return '-'; } };
  const stamp = runFile + ':' + stampOf(runFile) + '|' + chatFile + ':' + stampOf(chatFile);
  if (usageRead.stamp !== stamp) {
    const map = new Map();
    for (const [k, line] of readLedger(runFile)) {
      if (!line.tokens && typeof line.cost !== 'number') continue;
      map.set(k, { run: { tokens: tokSum(line.tokens), cost: typeof line.cost === 'number' ? line.cost : null }, chat: null });
    }
    let text = '';
    try { text = readFileSync(chatFile, 'utf8'); } catch {}
    for (const raw of text.split('\n')) {
      let o;
      try { o = JSON.parse(raw); } catch { continue; }
      if (!o || o.v !== 1 || o.kind !== 'plan' || !o.project || !o.slug || !o.tokens) continue;
      const k = o.project + '/' + o.slug;
      const e = map.get(k) || { run: null, chat: null };
      e.chat ??= { tokens: 0, cost: null, turns: 0 };
      e.chat.tokens += tokSum(o.tokens);
      e.chat.turns += Number.isInteger(o.turns) && o.turns > 0 ? o.turns : 1;
      addCost(e.chat, o.cost);
      map.set(k, e);
    }
    usageRead = { stamp, map };
  }
  const saved = usageRead.map.get(key) || { run: null, chat: null };
  const e = run === undefined ? saved : { run, chat: saved.chat };
  if (!e.run && !e.chat) return null;
  const out = { tokens: 0, cost: null, run: e.run, chat: e.chat };
  for (const part of [e.run, e.chat]) if (part) { out.tokens += part.tokens; addCost(out, part.cost); }
  return out;
}

// run log path -> { size, rest, done: { tokens, cost }, open: Map(message id -> tokens) }: what liveRunUsage() read
const liveReads = new Map();
/**
 * Gives the tokens and the cost of the run log `file` of a run that runs now: `{ tokens, cost, live: true }`, or null
 * when the log is missing or has no usage yet. A finished session counts the tokens and the cost of its result lines
 * (all models, subagents too); the session that runs now counts the usage of its assistant messages so far (one per
 * message id, its last line), with no cost. Each call reads only the bytes that came after the last call; a log that got
 * shorter is read again from the start. A line that matches `resetAt` starts the count again: only the sessions after the
 * last such line count (a log that more runs append to, such as the bootstrap upgrade log).
 */
export function liveRunUsage(file, cache = liveReads, { resetAt } = {}) {
  let size;
  try { size = statSync(file).size; } catch { cache.delete(file); return null; }
  let st = cache.get(file);
  if (!st || size < st.size) st = { size: 0, rest: '', done: { tokens: 0, cost: null }, open: new Map() };
  if (size > st.size) {
    const buf = Buffer.alloc(size - st.size);
    const fd = openSync(file, 'r');
    try { readSync(fd, buf, 0, buf.length, st.size); } finally { closeSync(fd); }
    const lines = (st.rest + buf.toString('utf8')).split('\n');
    st.rest = lines.pop();
    for (const raw of lines) {
      if (resetAt && resetAt.test(raw)) { st.done = { tokens: 0, cost: null }; st.open = new Map(); continue; }
      if (!raw.startsWith('{')) continue;
      let o;
      try { o = JSON.parse(raw); } catch { continue; }
      if (o?.type === 'result') {
        const u = sumModelUsage(o.model_usage_since_last_result);
        if (u) { st.done.tokens += tokSum(u.tokens); if (u.hasCost) addCost(st.done, u.cost); }
        else for (const t of st.open.values()) st.done.tokens += t;
        st.open = new Map();
      } else if (o?.type === 'assistant' && o.message?.usage) {
        const u = o.message.usage;
        st.open.set(o.message.id || 'line' + st.open.size, tokSum({ input: u.input_tokens, cacheWrite: u.cache_creation_input_tokens,
          cacheRead: u.cache_read_input_tokens, output: u.output_tokens }));
      }
    }
    st.size = size;
  }
  cache.set(file, st);
  let tokens = st.done.tokens;
  for (const t of st.open.values()) tokens += t;
  return tokens > 0 || st.done.cost != null ? { tokens, cost: st.done.cost, live: true } : null;
}

/**
 * Tells if a plan text is a parent plan. The rule is a copy of `looksRoadmap` in
 * .claude/scripts/plan-lanes.mjs, so the dashboard and the lane checker agree: true when a
 * heading in the first 5 lines says "master plan" or "parent plan" (a word such as
 * `/merge-parent` is not enough), or the text before the first `## ` heading says
 * "Master plan.", "Parent plan." or "parent roadmap".
 */
export function isParentPlan(text) {
  const t = String(text ?? '');
  return /^#.*\b(master plan|parent plan)\b/im.test(t.split('\n').slice(0, 5).join('\n'))
    || /\bMaster plan\.|\bParent plan\.|\bparent roadmap\b/i.test(t.split(/\n## /)[0]);
}

// the *.md names of a folder, not recursive (the count of planFiles() and doneFiles() in server.mjs); a missing folder gives []
const mdFiles = (dir) => {
  try { return readdirSync(dir).filter((f) => f.endsWith('.md')); }
  catch { return []; }
};

// plansDir -> Map(file name -> { mtimeMs, size, parent }): the isParentPlan() answer of each open plan file
const parentCache = new Map();

/**
 * Counts the plan files of one project. `open` is the number of `*.md` files in `plansDir`,
 * `parent` the number of those that isParentPlan() matches (a file that cannot be read is not a
 * parent), `done` the number of `*.md` files in `doneDir`. A missing folder gives 0.
 * A file is read again only when its size or change time changed since the last call (`cache`);
 * the others take their last answer. Returns `{ open, parent, done }`.
 */
export function planCounts({ plansDir, doneDir }, cache = parentCache) {
  const open = plansDir ? mdFiles(plansDir) : [];
  const old = cache.get(plansDir) || new Map(), now = new Map();
  let parent = 0;
  for (const n of open) {
    const f = path.join(plansDir, n);
    try {
      const st = statSync(f), o = old.get(n);
      const e = o && o.mtimeMs === st.mtimeMs && o.size === st.size ? o
        : { mtimeMs: st.mtimeMs, size: st.size, parent: isParentPlan(readFileSync(f, 'utf8')) };
      now.set(n, e);
      if (e.parent) parent++;
    } catch {}
  }
  // only the files that are in the folder now: a removed file leaves the cache
  if (plansDir) cache.set(plansDir, now);
  return { open: open.length, parent, done: doneDir ? mdFiles(doneDir).length : 0 };
}

/**
 * Gives the time stamps 'YYYYMMDD-HHMMSS' of the plan files of one project (open in `plansDir` and finished in `doneDir`),
 * taken from the file names `YYYYMMDD-HHMMSS-<slug>.md`, oldest first. A name with no stamp is left out; a missing folder gives none.
 */
export function planStamps({ plansDir, doneDir }) {
  const out = [];
  for (const dir of [plansDir, doneDir]) for (const n of dir ? mdFiles(dir) : []) {
    const m = /^(\d{8}-\d{6})-/.exec(n);
    if (m) out.push(m[1]);
  }
  return out.sort();
}

const RUN_FIELDS = ['project', 'slug', 'launched', 'ended', 'mode', 'outcome', 'pr', 'rounds', 'findings', 'revert',
  'results', 'cost', 'tokens', 'phases', 'minutes'];
const runTime = (r) => { const t = Date.parse(r.launched || r.ended); return Number.isNaN(t) ? 0 : t; };

/**
 * Makes the run list of GET /api/insights from the Map of readLedger(). Keeps the lines with
 * `v` 1 or 2, copies only the fields project, slug, launched, ended, mode, outcome, pr, rounds,
 * findings, revert, results, cost, tokens, phases and minutes (a missing field gives null, so a
 * `v: 1` line has no quality data; a missing `phases` gives {}), and sorts the runs newest first
 * by `launched`, else `ended`.
 */
export function insightsRuns(ledger) {
  const out = [];
  for (const line of ledger.values()) {
    if (!line || (line.v !== 1 && line.v !== LINE_V)) continue;
    const r = {};
    for (const k of RUN_FIELDS) r[k] = line[k] ?? null;
    if (!r.phases || typeof r.phases !== 'object') r.phases = {};
    out.push(r);
  }
  return out.sort((a, b) => runTime(b) - runTime(a));
}

/**
 * Tells if the pipeline of a slug runs now: true when
 * `pgrep -f '[s]kill-auto-pipeline <slug>\.md'` exits 0 (the pattern of pipelineLive() in server.mjs).
 * Every error (no match, no pgrep, a timeout) gives false.
 */
export function pgrepLive(slug) {
  const pattern = `[s]kill-auto-pipeline ${String(slug).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.md`;
  try { execFileSync('pgrep', ['-f', pattern], { stdio: 'ignore', timeout: 5000 }); return true; } catch { return false; }
}

// ---------- the ledger lock (the algorithm of the watcher lock in server.mjs) ----------
const psCommand = (pid) => {
  try { return execFileSync('ps', ['-p', String(pid), '-o', 'command='], { encoding: 'utf8', timeout: 5000 }).trim(); }
  catch { return null; }
};
// only ESRCH means dead: a live holder that this process cannot signal (EPERM) keeps the lock
const pidAlive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
let ownCommand = null;
// link() fails when the file exists, so only one process gets it, and the lock is never half written
const linkLock = (lockFile) => {
  ownCommand ||= psCommand(process.pid);
  if (!ownCommand) return 'no-ps';
  const tmp = lockFile + '.' + process.pid;
  writeFileSync(tmp, JSON.stringify({ pid: process.pid, cmd: ownCommand, startedAt: new Date().toISOString() }));
  try { linkSync(tmp, lockFile); return 'ok'; } catch { return 'busy'; } finally { try { unlinkSync(tmp); } catch {} }
};
// stale: unreadable and older than 10 s, a dead PID, or a PID that another program has now
const lockState = (lockFile) => {
  let raw;
  try { raw = readFileSync(lockFile, 'utf8'); } catch { return { gone: true }; }
  let l = null;
  try { l = JSON.parse(raw); } catch {}
  if (!l || typeof l !== 'object') {
    try { return { stale: Date.now() - statSync(lockFile).mtimeMs > LOCK_UNREADABLE_MS, pid: null }; } catch { return { gone: true }; }
  }
  const pid = l.pid ?? null;
  if (!pid || !pidAlive(pid)) return { stale: true, pid };
  // a ps call that fails says nothing: a live holder is never judged stale on it
  const cmd = psCommand(pid);
  if (cmd != null && cmd !== l.cmd) return { stale: true, pid };
  return { stale: false };
};

/**
 * Takes the ledger lock file when it is free or stale.
 * Returns 'ok' (this process holds it now), 'busy' (another live process holds it) or
 * 'no-ps' (ps gave no command line for this process, so the lock cannot name it).
 */
export function takeLedgerLock(lockFile) {
  const first = linkLock(lockFile);
  if (first !== 'busy') return first;
  const s = lockState(lockFile);
  if (s.gone) return linkLock(lockFile);
  if (!s.stale) return 'busy';
  // only one process can move the stale file away; the others get ENOENT and stop
  const moved = lockFile + '.stale.' + process.pid;
  try { renameSync(lockFile, moved); } catch { return 'busy'; }
  let m = null;
  try { m = JSON.parse(readFileSync(moved, 'utf8')); } catch {}
  const movedPid = m && typeof m === 'object' ? m.pid ?? null : null;
  if (movedPid !== s.pid) {   // another process replaced the lock in between: put it back
    try { linkSync(moved, lockFile); } catch {}
    try { unlinkSync(moved); } catch {}
    return 'busy';
  }
  try { unlinkSync(moved); } catch {}
  return linkLock(lockFile);
}

/** Removes the ledger lock file, only when it holds the pid of this process. */
export function releaseLedgerLock(lockFile) {
  try { if (JSON.parse(readFileSync(lockFile, 'utf8')).pid === process.pid) unlinkSync(lockFile); } catch {}
}

// ---------- sync ----------
const sameSrc = (a, b) => !!a && !!b && a.logSize === b.logSize && a.logMtimeMs === b.logMtimeMs
  && a.reportSize === b.reportSize && a.reportMtimeMs === b.reportMtimeMs;
const statSrc = (logPath, reportPath) => {
  const ls = statSync(logPath);
  let rs = null;
  try { rs = statSync(reportPath); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  return { logSize: ls.size, logMtimeMs: ls.mtimeMs, reportSize: rs ? rs.size : null, reportMtimeMs: rs ? rs.mtimeMs : null };
};

/**
 * Adds a ledger line for each finished run whose log or report changed since its last line,
 * or whose last line has an older format (`v` below 2). The new line of an older line with the
 * same files counts as `upgraded` (its usage fields come from that line, the log is not read),
 * the others as `added`. A last line of a newer format (`v` above 2) is never replaced.
 * `projects` is `[{ name, autoRunsDir }]`. A run is skipped while `isLive(name, slug)` is true,
 * or while its report says `running` (or has no report or no Outcome line) and its newest file
 * change is less than `staleMs` before `now`. At most `limit` lines, and log reads up to
 * `maxBytes` bytes, per call (the rest counts as deferred). A log that is gone after the folder
 * read counts as changing. A run whose read failed is put in `failed` (`{ src, at, log }`) and
 * tried again when its files change or after 10 minutes. `beforeWrite` runs before
 * each append; its error and an append error go up. With `dryRun`, nothing is written and no lock is taken.
 * Returns `{ busy: true, reason }` when the lock is not free ('busy' or 'no-ps'), else
 * `{ added, upgraded, unchanged, live, changing, deferred, missing, errors: [log paths] }`.
 */
export async function syncLedger({
  projects, file = LEDGER, projectsDir = defaultProjectsDir(), limit = Infinity, maxBytes = Infinity,
  staleMs = DEFAULT_STALE_MS, now = Date.now(), isLive = (name, slug) => pgrepLive(slug), beforeWrite = () => {},
  failed = new Map(), dryRun = false, readFile = readFileSync,
}) {
  const lockFile = file + '.lock';
  if (!dryRun) {
    mkdirSync(path.dirname(file), { recursive: true });
    const got = takeLedgerLock(lockFile);
    if (got !== 'ok') return { busy: true, reason: got };
  }
  try {
    for (const [k, f] of failed) if (now - f.at > FAILED_RETRY_MS) failed.delete(k);
    let text = '';
    // only a missing ledger is empty: a ledger that cannot be read now must not make new lines
    // without the outcome, PR and phases of the lines before them
    try { text = readFileSync(file, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    const ledger = parseLedger(text);
    let needNl = text.length > 0 && !text.endsWith('\n');
    const out = { added: 0, upgraded: 0, unchanged: 0, live: 0, changing: 0, deferred: 0, missing: 0, errors: [] };
    const seenDirs = new Set();
    let made = 0, bytes = 0;
    for (const proj of projects || []) {
      const dir = path.resolve(proj.autoRunsDir);
      if (seenDirs.has(dir)) continue;
      seenDirs.add(dir);
      let names;
      try { names = readdirSync(dir).filter((n) => n.endsWith('.log') && !n.startsWith('_')).sort(); }
      catch { out.missing++; continue; }
      for (const name of names) {
        const slug = name.slice(0, -'.log'.length);
        const key = proj.name + '/' + slug;
        const logPath = path.join(dir, name), reportPath = path.join(dir, slug + '.md');
        let src = null, upErr = null;
        try {
          // a log removed after readdir (a cleanup, a delete) is no run any more, not a read error
          try { src = statSrc(logPath, reportPath); } catch (e) { if (e.code === 'ENOENT') { out.changing++; continue; } throw e; }
          const prev = ledger.get(key) || null;
          // a line of an older format counts as changed; a line of a newer format (a newer checkout wrote it) is never replaced
          const old = !!prev && !((prev.v ?? 0) >= LINE_V);
          if ((prev && !old && (sameSrc(prev.src, src) || prev.v > LINE_V)) || sameSrc(failed.get(key)?.src, src)) { out.unchanged++; continue; }
          // the budget check runs before each log, so a first log larger than maxBytes is still read
          if (made >= limit || bytes >= maxBytes) { out.deferred++; continue; }
          let reportText = null;
          try { reportText = readFile(reportPath, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
          const word = reportText == null ? null : ((String(reportText).match(OUTCOME_RE) || [])[1] || '').toLowerCase() || null;
          const fresh = now - Math.max(src.logMtimeMs, src.reportMtimeMs ?? 0) < staleMs;
          if ((await isLive(proj.name, slug)) || (fresh && (word === null || word === 'running'))) { out.live++; continue; }
          const reuse = prev && prev.src && prev.src.logSize === src.logSize && prev.src.logMtimeMs === src.logMtimeMs;
          let logText = null;
          if (!reuse) {
            // the reads and the parse are synchronous: give the event loop (the server's
            // requests) a turn before each log, so one tick does not hold it for all logs
            await new Promise((r) => setImmediate(r));
            logText = readFile(logPath, 'utf8'); bytes += src.logSize;
          }
          if (!sameSrc(src, statSrc(logPath, reportPath))) { out.changing++; continue; }
          const line = runRecord({ project: proj.name, slug, logText, reportText, src, previous: prev, projectsDir });
          made++;
          if (!dryRun) {
            try { beforeWrite(); } catch (e) { upErr = e; throw e; }
            // a failed append is a ledger error, not a run error: it stops the call (the next
            // call reads the file again, so a half-written line gets its line end first)
            try { appendFileSync(file, (needNl ? '\n' : '') + JSON.stringify(line) + '\n'); }
            catch (e) { upErr = e; throw e; }
            needNl = false;
          }
          ledger.set(key, line);
          failed.delete(key);
          if (old && sameSrc(prev.src, src)) out.upgraded++;
          else out.added++;
        } catch (e) {
          if (upErr && e === upErr) throw e;
          if (src) failed.set(key, { src, at: now, log: logPath });
          out.errors.push(logPath);
        }
      }
    }
    return out;
  } finally {
    if (!dryRun) releaseLedgerLock(lockFile);
  }
}

const expandHome = (p) => (p && p.startsWith('~') ? path.join(os.homedir(), p.slice(1)) : p);

/**
 * Reads the project registry and returns `[{ name, autoRunsDir }]` for the entries with a
 * name and a root whose `<root>/.claude/scripts/auto-pipeline.sh` exists (the auto-pipeline
 * flavor). `autoRunsDir` is `<plansDir or root/.plans>/auto-runs`. A missing registry gives [].
 * A registry that cannot be read or is not JSON throws, so the command does not report a
 * migration of no projects as a success.
 */
export function registryProjects(regFile = path.join(os.homedir(), '.claude', 'pipeline-projects.json')) {
  let text;
  try { text = readFileSync(regFile, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  const reg = JSON.parse(text);
  const list = reg && Array.isArray(reg.projects) ? reg.projects : [];
  return list.filter((p) => p && p.name && p.root).flatMap((p) => {
    const root = expandHome(String(p.root));
    if (!existsSync(path.join(root, '.claude', 'scripts', 'auto-pipeline.sh'))) return [];
    const plansDir = expandHome(p.plansDir) || path.join(root, '.plans');
    return [{ name: p.name, autoRunsDir: path.join(plansDir, 'auto-runs') }];
  });
}

// ---------- the chat usage log: one line per finished chat turn ----------
// The dashboard chats (plan chats, project chats, conductors, leads) write no run log, so their usage comes from
// the result line of each turn that the server reads from the chat stream (chatOnLine() in server.mjs).

/** The path of the chat usage log. */
export const CHAT_LEDGER = path.join(os.homedir(), '.claude', 'pipeline-dashboard', 'insights-chats.jsonl');
/** The chat kinds of the chat usage log: a chat on a plan, a "New plan" chat, an "Ask" project chat, a conductor, a lead. */
export const CHAT_KINDS = ['plan', 'planning', 'project', 'conductor', 'lead'];
const CHAT_TAIL_BYTES = 256 * 1024;

/**
 * Makes one chat usage line from the result line `result` of one chat turn: `{ v: 1, at, key, project, group, kind, slug,
 * session, cost, tokens }`. The cost and the tokens come from `model_usage_since_last_result` (all models of the turn,
 * subagents too), else the tokens come from `usage` and the cost is null. `key` is the result's uuid, else the session,
 * the turn count and the duration (the key of the lead's reply in server.mjs). Gives null for a bad kind, or a result
 * with no usage.
 */
export function chatTurnLine({ at, project = null, group = null, kind, slug, result }) {
  if (!CHAT_KINDS.includes(kind) || !result || typeof result !== 'object') return null;
  const mu = sumModelUsage(result.model_usage_since_last_result);
  const u = result.usage;
  const n = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  const tokens = mu ? mu.tokens : u && typeof u === 'object'
    ? { input: n(u.input_tokens), cacheWrite: n(u.cache_creation_input_tokens), cacheRead: n(u.cache_read_input_tokens), output: n(u.output_tokens) }
    : null;
  if (!tokens) return null;
  const session = typeof result.session_id === 'string' ? result.session_id : null;
  const key = result.uuid ? String(result.uuid) : session + ':' + result.num_turns + ':' + result.duration_ms;
  return { v: 1, at: new Date(at).toISOString(), key, project, group, kind, slug, session,
    cost: mu && mu.hasCost ? Math.round(mu.cost * 10000) / 10000 : null, tokens };
}

// the keys of the last lines of a chat usage log: its last CHAT_TAIL_BYTES bytes (a replayed result is always recent)
const tailKeys = (file) => {
  const keys = new Set();
  let text = '';
  try {
    const st = statSync(file);
    text = readFileSync(file, 'utf8');
    if (st.size > CHAT_TAIL_BYTES) text = text.slice(-CHAT_TAIL_BYTES);
  } catch { return keys; }
  for (const raw of text.split('\n')) { try { const o = JSON.parse(raw); if (o && o.key) keys.add(o.key); } catch {} }
  return keys;
};

// file -> the Set of keys that this process wrote or read
const chatSeen = new Map();
/**
 * Appends `line` (of chatTurnLine()) to the chat usage log `file`, once per key: the chat relay sends the last result
 * again after a restart, so a key that the log already holds is not written again. Gives true when it wrote the line.
 */
export function appendChatTurn(line, file = CHAT_LEDGER) {
  if (!line) return false;
  let seen = chatSeen.get(file);
  if (!seen) { seen = tailKeys(file); chatSeen.set(file, seen); }
  if (seen.has(line.key)) return false;
  mkdirSync(path.dirname(file), { recursive: true });
  appendFileSync(file, JSON.stringify(line) + '\n');
  seen.add(line.key);
  return true;
}

// the local 'YYYY-MM-DD' of a time
const localDay = (t) => {
  const d = new Date(t);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};

/**
 * Reads the chat usage log and gives one entry per local day and chat: `{ launched, project, group, kind, slug, turns,
 * cost, tokens }` (and `backfill: true` when a line of it came from the backfill, which has no cost), newest first. A line
 * counts its `turns`, else 1. `launched` is the time of the first turn of that day, so the Insights page puts the entry
 * in the bars of its day. The cost is null when no turn of the entry has a cost. Lines that are not valid are skipped;
 * a missing file gives [].
 */
export function insightsChats(file = CHAT_LEDGER) {
  let text = '';
  try { text = readFileSync(file, 'utf8'); } catch { return []; }
  const by = new Map();
  for (const raw of text.split('\n')) {
    let o;
    try { o = JSON.parse(raw); } catch { continue; }
    const t = o && Date.parse(o.at);
    if (!o || o.v !== 1 || !CHAT_KINDS.includes(o.kind) || Number.isNaN(t) || !o.tokens) continue;
    const k = [localDay(t), o.project, o.group, o.kind, o.slug].join('\u0000');
    let e = by.get(k);
    if (!e) {
      e = { launched: o.at, project: o.project ?? null, group: o.group ?? null, kind: o.kind, slug: o.slug ?? null, turns: 0, cost: null,
        tokens: { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 } };
      by.set(k, e);
    }
    if (Date.parse(e.launched) > t) e.launched = o.at;
    e.turns += Number.isInteger(o.turns) && o.turns > 0 ? o.turns : 1;
    if (o.backfill) e.backfill = true;
    if (typeof o.cost === 'number') e.cost = Math.round(((e.cost ?? 0) + o.cost) * 10000) / 10000;
    for (const f of Object.keys(e.tokens)) e.tokens[f] += Number(o.tokens[f]) || 0;
  }
  return [...by.values()].sort((a, b) => Date.parse(b.launched) - Date.parse(a.launched));
}

// ---------- the chat backfill: the chat turns before the chat usage log, from the session transcripts ----------

/** Gives the transcript folder of a working folder `cwd` (the folder name rule of claude, transcriptDirFor() in server.mjs). */
export const transcriptDir = (projectsDir, cwd) => path.join(projectsDir, String(cwd).replace(/[^a-zA-Z0-9]/g, '-'));

// a user line that the owner or the dashboard typed (a prompt), not a tool result and not a meta line
const isPrompt = (o) => o.type === 'user' && !o.isMeta && !o.isSidechain && (typeof o.message?.content === 'string'
  || (Array.isArray(o.message?.content) && o.message.content.some((b) => b && b.type === 'text')));
// the JSON lines of a file; a missing file gives []
const readLines = (file) => {
  const out = [];
  let text;
  try { text = readFileSync(file, 'utf8'); } catch { return out; }
  for (const raw of text.split('\n')) { if (!raw.startsWith('{')) continue; try { out.push(JSON.parse(raw)); } catch {} }
  return out;
};
const msgTokens = (u) => {
  const n = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  return { input: n(u.input_tokens), cacheWrite: n(u.cache_creation_input_tokens), cacheRead: n(u.cache_read_input_tokens), output: n(u.output_tokens) };
};

/**
 * Reads the assistant messages of one session: its main transcript `<dir>/<session>.jsonl` and its subagent transcripts
 * `<dir>/<session>/subagents/agent-*.jsonl`. Gives `{ messages: [{ id, at, tokens }], prompts: [ms] }`: one message per
 * message id (the tokens of its last line, as claude writes one line per content block; the time of its first line), and
 * the times of the prompts of the main transcript, oldest first. A message id in `seen` is skipped (a fork or a copy
 * repeats the messages of its base session); the ids of this session are added to `seen`.
 */
export function sessionMessages(dir, session, seen = new Set()) {
  const prompts = [], by = new Map();
  const files = [path.join(dir, session + '.jsonl')];
  try { for (const n of readdirSync(path.join(dir, session, 'subagents')).sort()) if (/^agent-.*\.jsonl$/.test(n)) files.push(path.join(dir, session, 'subagents', n)); } catch {}
  files.forEach((f, i) => {
    for (const o of readLines(f)) {
      const t = Date.parse(o.timestamp);
      if (Number.isNaN(t)) continue;
      if (i === 0 && isPrompt(o)) prompts.push(t);
      if (o.type !== 'assistant' || !o.message?.usage || typeof o.message.id !== 'string' || seen.has(o.message.id)) continue;
      const prev = by.get(o.message.id);
      by.set(o.message.id, { id: o.message.id, at: prev ? prev.at : t, tokens: msgTokens(o.message.usage) });
    }
  });
  for (const id of by.keys()) seen.add(id);
  return { messages: [...by.values()], prompts: prompts.sort((a, b) => a - b) };
}

/**
 * Gives the chats that the backfill can read exactly: `[{ project, group, kind, slug, dir, sessions }]`. A conductor of
 * each group of the registry (`sessions: null`: every transcript of its folder, which holds only conductor sessions), and
 * each project chat (`chat-*` in `<central>/state/<project>/ask`, kind 'planning' for a "New plan" chat, else 'project')
 * with the sessions that its record names (`own`, `current`, `copies`). Plan chats and lead chats are left out: a plan chat
 * shares the sessions of its pipeline run, and a lead chat's record does not keep its older sessions.
 * A missing registry gives []; a registry that is not JSON throws.
 */
export function backfillSources({ regFile = path.join(os.homedir(), '.claude', 'pipeline-projects.json'),
  central = path.dirname(CHAT_LEDGER), projectsDir = defaultProjectsDir() } = {}) {
  let text;
  try { text = readFileSync(regFile, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  const reg = JSON.parse(text);
  const list = (reg && Array.isArray(reg.projects) ? reg.projects : []).filter((p) => p && p.name && p.root);
  const out = [];
  for (const g of [...new Set(list.map((p) => p.group).filter(Boolean))].sort())
    out.push({ project: null, group: g, kind: 'conductor', slug: 'conductor', dir: transcriptDir(projectsDir, path.join(central, 'groups', g)), sessions: null });
  for (const p of list) {
    const askDir = path.join(central, 'state', p.name, 'ask');
    let names = [];
    try { names = readdirSync(askDir).filter((n) => /^chat-\d{8}-\d{6}\.json$/.test(n)).sort(); } catch {}
    for (const n of names) {
      let a;
      try { a = JSON.parse(readFileSync(path.join(askDir, n), 'utf8')); } catch { continue; }
      if (!a || (a.chat !== 'ask' && a.chat !== 'plan')) continue;
      const sessions = [...new Set([...(a.own || []), a.current?.id, a.current?.base, ...(a.copies || [])].filter((s) => typeof s === 'string' && s))];
      if (!sessions.length) continue;
      out.push({ project: p.name, group: p.group || null, kind: a.chat === 'plan' ? 'planning' : 'project', slug: n.slice(0, -5),
        dir: transcriptDir(projectsDir, expandHome(String(p.root))), sessions });
    }
  }
  return out;
}

/**
 * Adds the chat turns from before the chat usage log to the log `file`, from the session transcripts of `sources`
 * (backfillSources()). Only the tokens: a transcript has no cost per message, so the lines have `cost: null`. One line per
 * session and local day, with `backfill: true` and the key `bf:<session>:<day>`; a key that the log has is not written
 * again, so a second call adds nothing. A message counts when it is before the cut of its session: for a session that
 * the log already has, the last prompt before its first line (the relay sends the last turn again at a restart, and that
 * turn is in the log); else the first line of the log (`now` when the log is empty). A session that two sources name
 * counts once. Gives `{ lines, sessions, tokens }`: the lines written (with `dryRun`: the lines it would write).
 */
export function backfillChats({ sources, file = CHAT_LEDGER, now = Date.now(), dryRun = false }) {
  const all = readLines(file), keys = new Set(all.map((o) => o && o.key).filter(Boolean));
  const first = new Map();
  let start = now;
  for (const o of all) {
    if (!o || o.v !== 1 || o.backfill) continue;
    const t = Date.parse(o.at);
    if (Number.isNaN(t)) continue;
    start = Math.min(start, t);
    if (o.session && !(first.get(o.session) <= t)) first.set(o.session, t);
  }
  const seen = new Set(), done = new Set(), out = { lines: 0, sessions: 0, tokens: 0 };
  for (const src of sources) {
    let sessions = src.sessions;
    if (!sessions) { try { sessions = readdirSync(src.dir).filter((n) => n.endsWith('.jsonl')).map((n) => n.slice(0, -6)).sort(); } catch { sessions = []; } }
    for (const session of sessions) {
      if (done.has(session)) continue;
      done.add(session);
      const { messages, prompts } = sessionMessages(src.dir, session, seen);
      const f = first.get(session);
      const cut = f === undefined ? start : (prompts.filter((t) => t <= f).at(-1) ?? f);
      const days = new Map();
      const turnsOn = (day) => prompts.filter((t) => t < cut && localDay(t) === day).length;
      for (const m of messages) {
        if (m.at >= cut) continue;
        const day = localDay(m.at);
        const d = days.get(day) || { at: m.at, tokens: { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 } };
        d.at = Math.min(d.at, m.at);
        for (const k of Object.keys(d.tokens)) d.tokens[k] += m.tokens[k];
        days.set(day, d);
      }
      let wrote = false;
      for (const [day, d] of days) {
        const line = { v: 1, at: new Date(d.at).toISOString(), key: 'bf:' + session + ':' + day, project: src.project, group: src.group,
          kind: src.kind, slug: src.slug, session, turns: Math.max(1, turnsOn(day)), cost: null, tokens: d.tokens, backfill: true };
        if (keys.has(line.key)) continue;
        if (!dryRun) { mkdirSync(path.dirname(file), { recursive: true }); appendFileSync(file, JSON.stringify(line) + '\n'); }
        keys.add(line.key);
        wrote = true;
        out.lines++;
        out.tokens += d.tokens.input + d.tokens.cacheWrite + d.tokens.cacheRead + d.tokens.output;
      }
      if (wrote) out.sessions++;
    }
  }
  return out;
}

// ---------- command ----------
const USAGE = 'usage: node apps/dashboard/insights.mjs --migrate [--dry-run] | --backfill-chats [--dry-run]';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const main = async (argv) => {
  let migrate = false, backfill = false, dryRun = false;
  for (const a of argv) {
    if (a === '--migrate') migrate = true;
    else if (a === '--backfill-chats') backfill = true;
    else if (a === '--dry-run') dryRun = true;
    else { console.error(`insights: unknown option ${a}\n${USAGE}`); return 1; }
  }
  if (migrate === backfill) { console.error(USAGE); return 1; }
  if (backfill) {
    const r = backfillChats({ sources: backfillSources(), dryRun });
    console.log(`${dryRun ? 'would add' : 'added'}: ${r.lines} lines (${r.sessions} sessions, ${r.tokens} tokens)`);
    console.log(`chat log: ${CHAT_LEDGER}${dryRun ? ' (dry run: nothing written)' : ''}`);
    return 0;
  }
  const projects = registryProjects();
  const deadline = Date.now() + 60000;
  let r;
  for (;;) {
    r = await syncLedger({ projects, dryRun });
    if (!r.busy) break;
    if (r.reason !== 'busy') { console.error('Cannot take the ledger lock: ps gave no command line'); return 1; }
    if (Date.now() >= deadline) { console.error('The dashboard is writing the ledger. Try again later.'); return 1; }
    await sleep(2000);
  }
  console.log(`${dryRun ? 'would add' : 'added'}: ${r.added}`);
  console.log(`${dryRun ? 'would upgrade' : 'upgraded'}: ${r.upgraded}`);
  for (const k of ['unchanged', 'live', 'changing', 'deferred', 'missing']) console.log(`${k}: ${r[k]}`);
  console.log(`errors: ${r.errors.length}`);
  for (const p of r.errors) console.log(`error: cannot read ${p}`);
  console.log(`ledger: ${LEDGER}${dryRun ? ' (dry run: nothing written)' : ''}`);
  return r.errors.length ? 1 : 0;
};

// realpath on both sides: node runs a main module that is reached through a symlink by its real path
const isMain = () => {
  try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
};
if (process.argv[1] && isMain())
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => { console.error('insights: ' + (e.message || e)); process.exitCode = 1; });
