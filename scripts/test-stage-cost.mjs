#!/usr/bin/env node
// Measures the cost of the Test stage of finished pipeline runs, one table per run, then a totals table:
//
//   node scripts/test-stage-cost.mjs --run <slug>:<pr> [--run …] [--repo <dir>] [--runs-dir <dir>]
//     [--projects-dir <dir>] [--codex-dir <dir>] [--ref <ref>] [--cut <path> …] [--json]
//
// Run it in the main checkout after the runs merged: the run files are gitignored, so a pipeline worktree has none.
// It reads, for each run: the run report, the run log and the Codex test result of <runs-dir> (default
// <repo>/.plans/auto-runs: <slug>.md, <slug>.log, <slug>-codex-test.txt), the Claude transcripts of the log's sessions
// (<projects-dir>/*/<session id>.jsonl, default ~/.claude/projects), the Codex rollouts of the run
// (<codex-dir>/YYYY/MM/DD/*.jsonl, default ~/.codex/sessions) and git (the merge commit "Merge pull request #<pr> " on
// --ref, default origin/main). It starts no model, runs no test and changes nothing: the scope tree is a throwaway
// `git clone --shared` in a temp folder, removed at the end.
// It prints per run: the Claude Test sessions (tokens, cost estimate), the Codex Test rollouts (tokens, calls), the
// waits of both (a tool call that only waits, and the input tokens of the next model turn), the fallback reasons, the
// scoped unit test files of the PR for the variants of the import graph (today, no-name-key, no-folders,
// no-test-walk, cut, combined) with "PR tests picked by the code change", and the sort lines of the Codex test result.
// A part that cannot be measured prints "n/a: <reason>"; a total names how many runs it sums.
// --json prints { runs, totals } instead of the tables. The output holds slugs, repo paths and counts only.
// It exits 0 when every run printed, 1 when a run had no report, 2 on a bad argument.
// It uses only Node built-ins and the template scripts suite-mark.mjs and run-usage.mjs.

import { execFileSync } from 'node:child_process';
import { closeSync, existsSync, mkdtempSync, openSync, readFileSync, readSync, readdirSync, realpathSync, rmSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { changeOf, e2ePathsOf, unitTestFilesOf, testsOf, isUnitTestPath } from '../skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs';
import { parseLog, loadSessionUsage, applySessionUsage, loadSubagents, phaseRows, applyCosts } from '../skills/bootstrap-project/templates/core/dot-claude/scripts/run-usage.mjs';

const USAGE = 'usage: node scripts/test-stage-cost.mjs --run <slug>:<pr> [--run <slug>:<pr> …] [--repo <dir>] [--runs-dir <dir>] [--projects-dir <dir>] [--codex-dir <dir>] [--ref <ref>] [--cut <path> …] [--json]   (slug: YYYYMMDD-HHMMSS-<name>, pr: a whole number; each slug once)';
const SLUG_RE = /^[0-9]{8}-[0-9]{6}-[a-z0-9-]+$/;
const LAUNCHED_RE = /^- \*\*Launched\*\*:[ \t]*(.+)$/m;
const WORKTREE_RE = /^- \*\*Worktree\*\*:[ \t]*`([^`\n]+)`/m;
// the next two come from apps/dashboard/features/insights/run-stats.mjs (PROMPT_RE, AGENTS_TEXT): keep them the same
const PROMPT_RE = /Use the ([\w.-]+) skill from this repository/;
const AGENTS_TEXT = '# AGENTS.md instructions for ';
const TEST_STEP = 'pipeline-test';
const DAY_MS = 24 * 60 * 60 * 1000;
const SLACK_MS = 60 * 1000;
// an absolute path: a "/" at the start or after a space, a quote, "(" or "=", up to the next space, quote or ")"
const ABS_PATH_RE = /(^|[\s'"`(=])\/[^\s'"`)]+/g;
const CODEX_CALLS = new Set(['function_call', 'custom_tool_call', 'local_shell_call']);
const CODEX_WAIT_TEXTS = ['check-slot.mjs wait', 'sleep ', 'tail ', 'ps -p', 'kill -0'];
const CLAUDE_WAIT_TEXT = 'check-slot.mjs wait';
const TEST_ROWS = new Set(['preflight', 'test']);
const GIT_QUIET = ['-c', 'core.hooksPath=/dev/null'];

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const firstLineOf = (e) => String(e?.stderr?.toString?.() || e?.message || e).trim().split('\n')[0];
const run = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });

/** Parses the command line. Gives { runs: [{ slug, pr }], repo, runsDir, projectsDir, codexDir, ref, cuts, json } (null for an unset folder) or { usage }. */
export function parseArgs(argv) {
  const out = { runs: [], repo: null, runsDir: null, projectsDir: null, codexDir: null, ref: 'origin/main', cuts: [], json: false };
  const bad = { usage: USAGE };
  const dirs = { '--repo': 'repo', '--runs-dir': 'runsDir', '--projects-dir': 'projectsDir', '--codex-dir': 'codexDir' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => {
      const v = argv[++i];
      return typeof v === 'string' && v !== '' && !v.startsWith('--') ? v : null;
    };
    if (a === '--json') out.json = true;
    else if (a === '--run') {
      const v = value();
      const m = v && /^([^:]+):([0-9]+)$/.exec(v);
      if (!m || !SLUG_RE.test(m[1])) return bad;
      if (out.runs.some((r) => r.slug === m[1])) return bad;
      out.runs.push({ slug: m[1], pr: Number(m[2]) });
    } else if (Object.hasOwn(dirs, a)) {
      const v = value();
      if (!v) return bad;
      out[dirs[a]] = v;
    } else if (a === '--ref') {
      const v = value();
      if (!v) return bad;
      out.ref = v;
    } else if (a === '--cut') {
      const v = value();
      if (!v) return bad;
      out.cuts.push(v);
    } else return bad;
  }
  return out.runs.length ? out : bad;
}

// a "YYYY-MM-DD HH:MM:SS" text as ms (local time), or null
const localMs = (text) => {
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(text)) return null;
  const t = new Date(text.replace(' ', 'T')).getTime();
  return Number.isNaN(t) ? null : t;
};

/**
 * Reads the facts of a run report. Gives { worktree, launchedMs, codexTestStartMs, fallbacks, scopedLine }: the
 * `- **Worktree**:` path, the `- **Launched**:` time (local), the time of the Timeline line `codex test: started` (a
 * line with only HH:MM:SS takes the Launched day), the reason of each `test engine: codex → claude (<reason>)` line,
 * and the count of the first `test step: scope full exit 0 — scoped: <n> test files` line. A missing value is null.
 */
export function reportFacts(reportText) {
  const text = String(reportText ?? '');
  const worktree = ((text.match(WORKTREE_RE) || [])[1] || '').trim() || null;
  const launchedMs = localMs(((text.match(LAUNCHED_RE) || [])[1] || '').trim());
  let codexTestStartMs = null;
  const start = /^- (?:(\d{4}-\d{2}-\d{2}) )?(\d{2}:\d{2}:\d{2}) — codex test: started/m.exec(text);
  if (start) {
    if (start[1]) codexTestStartMs = localMs(`${start[1]} ${start[2]}`);
    else if (launchedMs !== null) {
      const d = new Date(launchedMs);
      const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      codexTestStartMs = localMs(`${day} ${start[2]}`);
      // the line came after midnight
      if (codexTestStartMs !== null && codexTestStartMs < launchedMs) codexTestStartMs += DAY_MS;
    }
  }
  const fallbacks = [...text.matchAll(/test engine: codex → claude \((.*)\)\s*$/gm)].map((m) => m[1]);
  const scoped = /test step: scope full exit 0 — scoped: (\d+) test files/.exec(text);
  return { worktree, launchedMs, codexTestStartMs, fallbacks, scopedLine: scoped ? Number(scoped[1]) : null };
}

const jsonLines = (text) => {
  const out = [];
  for (const raw of String(text ?? '').split('\n')) {
    const t = raw.trim();
    if (!t.startsWith('{')) continue;
    try { out.push(JSON.parse(t)); } catch { /* a broken line counts nothing */ }
  }
  return out;
};

/**
 * Counts the tool calls, the waits and the tokens of one Codex rollout (JSONL). A call is a line with payload.type
 * function_call, custom_tool_call or local_shell_call; a wait is a call of the tool write_stdin, or a call (not of
 * apply_patch) whose arguments (arguments, input or action) hold "check-slot.mjs wait", "sleep ", "tail ", "ps -p"
 * or "kill -0". The
 * tokens are the last token_count total_token_usage. The cost of waits is the rise of input_tokens at the next
 * token_count with a rise (a model turn): several waits before it share it once. A wait with no later model turn
 * counts in waitsUnmeasured. A rollout with no token_count gives null tokens ("not measured", never 0).
 * Gives { calls, waits, waitInput, waitsUnmeasured, input, cached, output }.
 */
export function codexWaits(rolloutText) {
  let calls = 0, waits = 0, pending = 0, waitInput = 0, waitsUnmeasured = 0;
  let last = null, prevInput = 0;
  for (const o of jsonLines(rolloutText)) {
    const p = o?.payload;
    if (!p || typeof p !== 'object') continue;
    if (CODEX_CALLS.has(p.type)) {
      calls++;
      const args = [p.arguments, p.input, p.action].map((x) => (x === undefined ? '' : typeof x === 'string' ? x : JSON.stringify(x))).join(' ');
      // an apply_patch call only writes files: its patch text ("detail ", "sleep " in a test) is no wait
      const isWait = p.name === 'write_stdin' || (p.name !== 'apply_patch' && CODEX_WAIT_TEXTS.some((w) => args.includes(w)));
      if (isWait) { waits++; pending++; }
      continue;
    }
    const u = p.type === 'token_count' ? p.info?.total_token_usage : null;
    if (!u || typeof u !== 'object') continue;
    const input = num(u.input_tokens);
    const rise = input - prevInput;
    if (pending && rise > 0) { waitInput += rise; pending = 0; }
    prevInput = input;
    last = u;
  }
  waitsUnmeasured += pending;
  if (!last) return { calls, waits, waitInput: null, waitsUnmeasured: waits, input: null, cached: null, output: null };
  return { calls, waits, waitInput, waitsUnmeasured, input: num(last.input_tokens), cached: num(last.cached_input_tokens), output: num(last.output_tokens) };
}

/**
 * Counts the waits of the Claude sessions sessionIds in a stream-json run log: a Bash call whose command holds
 * "check-slot.mjs wait". The cost of waits is input + cache read + cache write of the next assistant message of the
 * same session (another message id): several waits before it share it once. A wait with no later assistant message
 * counts in waitsUnmeasured. rows (optional, a Set of run-usage row names, or a Map of session id → such a Set): only
 * a wait in one of these rows counts (a later row of the same session, for example verify after a resume, is not
 * Test work).
 * Gives { waits, waitTokens, waitsUnmeasured }.
 */
export function claudeWaits(logText, sessionIds, rows = null) {
  const rowsOf = (sid) => (rows instanceof Map ? rows.get(sid) ?? new Set() : rows);
  const want = new Set(sessionIds);
  const pending = new Map(); // sid -> { n, msgId }
  let waits = 0, waitTokens = 0, waitsUnmeasured = 0;
  const parsed = parseLog(logText);
  // phaseRows() sets ev.row (the row name) on each main-session line event
  if (rows) phaseRows(parsed);
  for (const ev of parsed.events) {
    if (ev.kind !== 'line' || ev.type !== 'assistant' || !want.has(ev.sid)) continue;
    const p = pending.get(ev.sid);
    if (p && ev.usage && ev.msgId !== p.msgId) {
      waitTokens += ev.usage.input + ev.usage.cacheRead + ev.usage.cacheWrite;
      pending.delete(ev.sid);
    }
    for (const tu of ev.toolUses || []) {
      if (tu.name !== 'Bash' || !String(tu.input?.command ?? '').includes(CLAUDE_WAIT_TEXT)) continue;
      if (rows && !rowsOf(ev.sid).has(ev.row)) continue;
      waits++;
      const q = pending.get(ev.sid) ?? { n: 0, msgId: ev.msgId };
      q.n++;
      q.msgId = ev.msgId;
      pending.set(ev.sid, q);
    }
  }
  for (const q of pending.values()) waitsUnmeasured += q.n;
  return { waits, waitTokens, waitsUnmeasured };
}

/**
 * Counts the sort lines under `## Test runs` of a Codex test result. A `- failed: <file> — in the change` line counts
 * in inDiff when the file is in diffFiles, else in scopedOnly; any other reason counts in other. baseFailures counts
 * the `- base failure:` lines and flaky the `- flaky:` lines. diffFiles null → inDiff and scopedOnly are null.
 * Gives { failed, inDiff, scopedOnly, other, baseFailures, flaky, files }.
 */
export function sortLines(resultText, diffFiles) {
  const diff = diffFiles ? new Set(diffFiles) : null;
  const out = { failed: 0, inDiff: diff ? 0 : null, scopedOnly: diff ? 0 : null, other: 0, baseFailures: 0, flaky: 0, files: [] };
  let inRuns = false;
  for (const raw of String(resultText ?? '').split('\n')) {
    const line = raw.replace(/\r$/, '');
    if (/^## /.test(line)) { inRuns = line.trim() === '## Test runs'; continue; }
    if (!inRuns) continue;
    if (line.startsWith('- base failure:')) { out.baseFailures++; continue; }
    if (line.startsWith('- flaky:')) { out.flaky++; continue; }
    const m = /^- failed: (.+?) — (.*)$/.exec(line);
    if (!m) continue;
    out.failed++;
    out.files.push(m[1]);
    if (m[2].startsWith('in the change')) {
      if (diff) { if (diff.has(m[1])) out.inDiff++; else out.scopedOnly++; }
    } else out.other++;
  }
  return out;
}

const projectFolders = (projectsDir) => (existsSync(projectsDir) ? readdirSync(projectsDir).filter((d) => {
  try { return statSync(path.join(projectsDir, d)).isDirectory(); } catch { return false; }
}) : []);

/**
 * Measures the Claude Test sessions of one run log with the run-usage chain (parseLog, loadSessionUsage,
 * applySessionUsage, loadSubagents, phaseRows, applyCosts). A Test session is a session with a row named test; its
 * Test work is its test row, and its preflight row when test is the first phase of the session. Gives { sessions,
 * sessionIds, testRows (session id → the Set of its Test row names), tokens, cost, sessionsUnmeasured, note }
 * (cost: the run-usage estimate by token weight, null when a row has none; note: "partial: <k> of <n> sessions
 * without a transcript" or null), or { reason } when the log has no result line.
 */
export function claudeTestCost(logFile, projectsDir) {
  const text = readFileSync(logFile, 'utf8');
  const parsed = parseLog(text);
  if (!parsed.results.length) return { reason: 'no result line' };
  const usage = loadSessionUsage(parsed.sessionIds, projectsDir);
  applySessionUsage(parsed, usage.usage);
  const report = phaseRows(parsed, loadSubagents(parsed.sessionIds, projectsDir));
  applyCosts(parsed, report);
  const testSessions = report.sessions.filter((s) => s.rows.some((r) => r.name === 'test'));
  // the preflight row is Test work only when test is the first phase of the session; in a session that also ran
  // implement (fresh sessions off), the preflight row is the start of the run
  const testRows = new Map(testSessions.map((s) => {
    const first = s.rows.find((r) => r.name !== 'preflight');
    return [s.id, first?.name === 'test' ? TEST_ROWS : new Set(['test'])];
  }));
  let tokens = 0, cost = 0;
  for (const s of testSessions) {
    const rows = testRows.get(s.id);
    for (const r of s.rows) {
      if (!rows.has(r.name)) continue;
      tokens += r.tokens.input + r.tokens.cacheWrite + r.tokens.cacheRead + r.tokens.output;
      cost = cost === null || r.cost === null || r.cost === undefined ? null : cost + r.cost;
    }
  }
  const folders = projectFolders(projectsDir);
  const sessionIds = testSessions.map((s) => s.id);
  const sessionsUnmeasured = sessionIds.filter((sid) => !folders.some((d) => existsSync(path.join(projectsDir, d, `${sid}.jsonl`)))).length;
  const note = sessionsUnmeasured ? `partial: ${sessionsUnmeasured} of ${sessionIds.length} sessions without a transcript` : null;
  return { sessions: sessionIds.length, sessionIds, testRows, tokens, cost: testSessions.length ? cost : null, sessionsUnmeasured, note };
}

// the first line of a file, read in parts (as firstLine() of run-stats.mjs); null when it is longer than
// FIRST_LINE_MAX or the file cannot be read
const PART = 64 * 1024;
const FIRST_LINE_MAX = 1024 * 1024;
const headLine = (file) => {
  let fd;
  try { fd = openSync(file, 'r'); } catch { return null; }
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
  } catch { return null; } finally { closeSync(fd); }
};

// the rollout files of each local day from `from` - 1 day to `to` + 1 day: codexDir/YYYY/MM/DD/*.jsonl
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
 * Finds the Codex Test rollouts of one run, with the rules of codexRunUsage() in run-stats.mjs: the first line is a
 * session_meta line with originator codex_exec, a cwd that is the worktree (or its real path) or below it, and a
 * start time from `from` - 1 minute to `to` + 1 minute. Only a rollout whose first user message after line 1 (not the
 * AGENTS.md message) names the pipeline-test skill counts. Gives the file paths, sorted; [] when none.
 */
export function codexTestRollouts({ codexDir, worktree, from, to }) {
  if (!worktree || !Number.isFinite(from) || !Number.isFinite(to) || !existsSync(codexDir)) return [];
  const roots = [String(worktree).replace(/\/+$/, '')];
  try { const real = realpathSync(roots[0]); if (real !== roots[0]) roots.push(real); } catch { /* the worktree is gone: its path only */ }
  const inRoot = (cwd) => typeof cwd === 'string' && roots.some((r) => cwd === r || cwd.startsWith(r + '/'));
  const out = [];
  for (const file of dayFiles(codexDir, from, to)) {
    const head = headLine(file);
    let meta;
    try { meta = JSON.parse(head); } catch { continue; }
    const p = meta?.payload;
    if (meta?.type !== 'session_meta' || p?.originator !== 'codex_exec' || !inRoot(p.cwd)) continue;
    const start = Date.parse(p.timestamp);
    if (Number.isNaN(start) || start < from - SLACK_MS || start > to + SLACK_MS) continue;
    const lines = readFileSync(file, 'utf8').split('\n');
    let step = null;
    for (let i = 1; i < lines.length && step === null; i++) {
      const raw = lines[i];
      if (!(raw.includes('"role":"user"') || raw.includes('"user_message"')) || raw.includes(AGENTS_TEXT)) continue;
      const m = raw.match(PROMPT_RE);
      if (m) step = m[1];
    }
    if (step === TEST_STEP) out.push(file);
  }
  return out.sort();
}

/**
 * Finds the commits of a merged PR: the commit of ref whose subject starts with "Merge pull request #<pr> ".
 * Gives { merge, head, base } (head: its second parent; base: the merge base of its two parents) or { reason }.
 */
export function prCommits(root, ref, pr) {
  let text;
  try { text = run(['log', '--format=%H %P%x09%s', ref], root); } catch (e) { return { reason: firstLineOf(e) }; }
  const prefix = `Merge pull request #${pr} `;
  for (const line of text.split('\n')) {
    const tab = line.indexOf('\t');
    if (tab < 0 || !line.slice(tab + 1).startsWith(prefix)) continue;
    const [merge, ...parents] = line.slice(0, tab).trim().split(' ');
    if (parents.length !== 2) return { reason: `merge commit of PR #${pr} has ${parents.length} parents` };
    try {
      const base = run(['merge-base', parents[0], parents[1]], root).trim();
      return { merge, head: parents[1], base };
    } catch (e) { return { reason: firstLineOf(e) }; }
  }
  return { reason: `no merge commit of PR #${pr} on ${ref}` };
}

/**
 * Picks the scoped unit tests of the change from base to head for each variant of the import graph: before (the old
 * rule: folder links and path-text links at every step), today (the default of testsOf()), no-name-key, no-folders, no-test-walk, cut (only with cuts) and combined (no-folders, no-test-walk and cut). It
 * checks head out in a throwaway `git clone --shared` in a new temp folder (no hook runs; nothing is written in root)
 * and removes the folder at the end, also on an error. Gives { change, variants: [{ name, picked, of, prTests,
 * prTestsPicked }] } or { reason } ("unknown submodule: …"). prTests: the unit test files of the change that exist
 * in head; prTestsPicked: those that the tests of the other paths of the change pick. tmpParent (default the OS temp
 * folder) is the folder that gets the temp folder.
 */
export function scopeVariants(root, base, head, cuts = [], tmpParent = os.tmpdir()) {
  const tmp = mkdtempSync(path.join(tmpParent, 'test-stage-cost-'));
  let failed = null;
  try {
    run([...GIT_QUIET, 'clone', '--quiet', '--template=', '--shared', '--no-checkout', root, tmp], root);
    run(['-C', tmp, ...GIT_QUIET, 'checkout', '--quiet', '--detach', head], root);
    const { change, unknown } = changeOf(tmp, base, null);
    if (unknown.length) return { reason: `unknown submodule: ${unknown.join(', ')}` };
    const e2e = e2ePathsOf(tmp);
    const unit = unitTestFilesOf(tmp);
    const isTest = (p) => isUnitTestPath(p, e2e, unit);
    const prTests = change.filter((p) => isTest(p) && existsSync(path.join(tmp, p)));
    const codePaths = change.filter((p) => !isTest(p));
    const list = [['before', { folders: true, textLinks: 'all' }], ['today', {}], ['no-name-key', { nameKey: false }], ['no-folders', { folders: false }], ['no-test-walk', { testWalk: false }]];
    if (cuts.length) list.push(['cut', { cut: cuts }]);
    list.push(['combined', { folders: false, testWalk: false, cut: cuts }]);
    const variants = [];
    for (const [name, opts] of list) {
      const { byPath, testFiles } = testsOf(tmp, change, e2e, unit, opts);
      const picked = new Set();
      const byCode = new Set();
      for (const p of change) {
        for (const t of byPath.get(p) ?? []) {
          picked.add(t);
          if (codePaths.includes(p)) byCode.add(t);
        }
      }
      variants.push({ name, picked: picked.size, of: testFiles.length, prTests: prTests.length, prTestsPicked: prTests.filter((t) => byCode.has(t)).length });
    }
    return { change: change.length, variants };
  } catch (e) {
    failed = e;
    throw e;
  } finally {
    // in its own try, so a failed removal never hides the first error
    try { rmSync(tmp, { recursive: true, force: true }); } catch (e) { if (!failed) throw e; }
  }
}

const readOrNull = (file) => { try { return readFileSync(file, 'utf8'); } catch { return null; } };

/** Measures one run. Gives the run record of the JSON output (no absolute path in it). */
function measureRun({ slug, pr }, o) {
  const reportText = readOrNull(path.join(o.runsDir, `${slug}.md`));
  const logFile = path.join(o.runsDir, `${slug}.log`);
  const logText = readOrNull(logFile);
  const resultText = readOrNull(path.join(o.runsDir, `${slug}-codex-test.txt`));
  const rec = { slug, pr, report: reportText !== null };
  const facts = reportFacts(reportText);
  rec.fallbacks = reportText === null ? { reason: 'no report' } : facts.fallbacks;
  rec.reportScoped = facts.scopedLine;

  // Claude
  if (logText === null) { rec.claude = { reason: 'no run log' }; rec.claudeWaits = { reason: 'no run log' }; }
  else {
    try {
      const c = claudeTestCost(logFile, o.projectsDir);
      rec.claude = c.reason ? c : { sessions: c.sessions, tokens: c.tokens, cost: c.cost, sessionsUnmeasured: c.sessionsUnmeasured, note: c.note };
      rec.claudeWaits = c.reason ? { reason: c.reason } : claudeWaits(logText, c.sessionIds, c.testRows);
    } catch (e) { rec.claude = { reason: firstLineOf(e) }; rec.claudeWaits = { reason: firstLineOf(e) }; }
  }

  // Codex
  if (logText === null) rec.codex = { reason: 'no run log' };
  else if (!facts.worktree) rec.codex = { reason: 'no Worktree line in the report' };
  else {
    const firstTs = parseLog(logText).events.find((e) => typeof e.ts === 'number')?.ts ?? null;
    const starts = [facts.launchedMs, firstTs].filter((t) => t !== null);
    const from = starts.length ? Math.min(...starts) : null;
    if (from === null) rec.codex = { reason: 'no run start time' };
    else {
      const files = codexTestRollouts({ codexDir: o.codexDir, worktree: facts.worktree, from, to: statSync(logFile).mtimeMs });
      if (!files.length) rec.codex = { reason: 'no Codex test rollout' };
      else {
        const sum = { rollouts: files.length, rolloutsUnmeasured: 0, calls: 0, waits: 0, waitInput: 0, waitsUnmeasured: 0, input: 0, cached: 0, output: 0, note: null };
        for (const f of files) {
          const w = codexWaits(readFileSync(f, 'utf8'));
          sum.calls += w.calls; sum.waits += w.waits; sum.waitsUnmeasured += w.waitsUnmeasured;
          if (w.input === null) { sum.rolloutsUnmeasured++; continue; }
          sum.waitInput += w.waitInput; sum.input += w.input; sum.cached += w.cached; sum.output += w.output;
        }
        if (sum.rolloutsUnmeasured === files.length) Object.assign(sum, { waitInput: null, input: null, cached: null, output: null });
        if (sum.rolloutsUnmeasured) sum.note = `partial: ${sum.rolloutsUnmeasured} of ${files.length} rollouts not measured`;
        rec.codex = sum;
      }
    }
  }

  // scope and sort
  const commits = prCommits(o.repo, o.ref, pr);
  let diffFiles = null;
  if (commits.reason) rec.scope = { reason: commits.reason };
  else {
    try { diffFiles = run(['diff', '--name-only', '-z', commits.base, commits.head], o.repo).split('\0').filter((s) => s !== ''); } catch { diffFiles = null; }
    try { rec.scope = scopeVariants(o.repo, commits.base, commits.head, o.cuts); } catch (e) { rec.scope = { reason: firstLineOf(e) }; }
  }
  if (resultText === null) rec.sort = { reason: 'no Codex test result' };
  else {
    // a failed file named by its worktree path counts as its repo path
    const wtPrefix = facts.worktree ? facts.worktree.replace(/\/+$/, '') + '/' : null;
    const s = sortLines(wtPrefix ? resultText.split(wtPrefix).join('') : resultText, diffFiles);
    if (diffFiles === null) s.note = 'no commits: in the diff and only scoped tests are n/a';
    rec.sort = s;
  }
  return scrubRecord(rec, [[facts.worktree, '<worktree>'], [o.repo, '<repo>'], [o.runsDir, '<runs-dir>'], [o.projectsDir, '<projects-dir>'], [o.codexDir, '<codex-dir>'], [os.homedir(), '<home>']], facts.worktree);
}

/**
 * Keeps absolute paths out of a run record: a sort file below the worktree becomes repo-relative, each known folder
 * in a sort file, a reason or a fallback text becomes its name in <> (the longest folder first), and each other
 * absolute path becomes <path>. Gives rec.
 */
function scrubRecord(rec, folders, worktree) {
  const list = folders.filter(([p]) => typeof p === 'string' && p.length > 1).map(([p, name]) => [p.replace(/\/+$/, ''), name]).sort((a, b) => b[0].length - a[0].length);
  // then any other absolute path (an unknown folder, the temp clone in a git error) becomes <path>
  const scrub = (s) => list.reduce((t, [p, name]) => t.split(p).join(name), String(s)).replace(ABS_PATH_RE, '$1<path>');
  const wt = typeof worktree === 'string' ? worktree.replace(/\/+$/, '') + '/' : null;
  for (const key of ['claude', 'claudeWaits', 'codex', 'scope', 'sort', 'fallbacks']) {
    const part = rec[key];
    if (part && typeof part.reason === 'string') part.reason = scrub(part.reason);
  }
  if (Array.isArray(rec.fallbacks)) rec.fallbacks = rec.fallbacks.map(scrub);
  if (Array.isArray(rec.sort?.files)) rec.sort.files = rec.sort.files.map((f) => (wt && f.startsWith(wt) ? f.slice(wt.length) : scrub(f)));
  return rec;
}

const fmtM = (n) => (n === null || n === undefined ? 'n/a' : n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(Math.round(n)));
const fmtUsd = (c) => (c === null || c === undefined ? 'n/a' : `≈ ${c.toFixed(2)} USD (estimate)`);
const cell = (s) => String(s).replace(/\|/g, '¦');
const na = (part) => `n/a: ${part.reason}`;
const withNote = (text, note) => (note ? `${text} (${note})` : text);

/** The text rows of one run record: [[part, value], …]. */
function runRows(rec) {
  const rows = [];
  const c = rec.claude;
  rows.push(['Claude test', c.reason ? na(c) : withNote(`${fmtM(c.tokens)} tokens, ${fmtUsd(c.cost)}, ${c.sessions} sessions`, c.note)]);
  const x = rec.codex;
  rows.push(['Codex test', x.reason ? na(x) : withNote(`${fmtM(x.input === null ? null : x.input + x.output)} tokens (${fmtM(x.cached)} cached), ${x.calls} calls, ${x.rollouts} rollouts`, x.note)]);
  const w = rec.claudeWaits;
  rows.push(['Claude waits', w.reason ? na(w) : `${w.waits} waits, ${fmtM(w.waitTokens)} tokens after waits` + (w.waitsUnmeasured ? `, ${w.waitsUnmeasured} not measured` : '')]);
  rows.push(['Codex waits', x.reason ? na(x) : `${x.waits} waits (incl. tail), ${fmtM(x.waitInput)} input tokens after waits` + (x.waitsUnmeasured ? `, ${x.waitsUnmeasured} not measured` : '')]);
  const f = rec.fallbacks;
  rows.push(['fallback', f.reason ? na(f) : f.length ? f.join('; ') : 'none']);
  const reportScoped = `report scoped: ${rec.reportScoped ?? 'n/a'}`;
  if (rec.scope.reason) rows.push(['scope', `${na(rec.scope)} (${reportScoped})`]);
  else {
    for (const v of rec.scope.variants) {
      rows.push([`scope ${v.name}`, `${v.picked} of ${v.of} unit test files; PR tests picked by the code change: ${v.prTestsPicked} of ${v.prTests} (${reportScoped})`]);
    }
  }
  const s = rec.sort;
  const n = (v) => (v === null ? 'n/a' : v);
  rows.push(['sort lines', s.reason ? na(s) : withNote(`${s.failed} failed files, ${n(s.inDiff)} in the diff, ${n(s.scopedOnly)} only scoped tests, ${s.other} other, ${s.baseFailures} base failures, ${s.flaky} flaky`, s.note)]);
  return rows;
}

/**
 * Sums the measured parts of all run records. Each total names how many runs it sums (runs of of) and how many of
 * them are only partly measured (partial: a test session without a transcript, a rollout or a wait not measured).
 */
export function totalsOf(recs) {
  const n = recs.length;
  const sum = (get, isPartial = () => false) => {
    const used = recs.filter((r) => typeof get(r) === 'number');
    return { value: used.reduce((a, r) => a + get(r), 0), runs: used.length, of: n, partial: used.filter(isPartial).length };
  };
  const ok = (part) => (part && !part.reason ? part : null);
  const claudePartial = (r) => ok(r.claude)?.sessionsUnmeasured > 0;
  const codexPartial = (r) => ok(r.codex)?.rolloutsUnmeasured > 0;
  const totals = {
    claudeTokens: sum((r) => ok(r.claude)?.tokens, claudePartial),
    claudeCost: sum((r) => ok(r.claude)?.cost, claudePartial),
    codexTokens: sum((r) => { const x = ok(r.codex); return x && x.input !== null ? x.input + x.output : null; }, codexPartial),
    codexCached: sum((r) => ok(r.codex)?.cached, codexPartial),
    codexCalls: sum((r) => ok(r.codex)?.calls),
    codexWaits: sum((r) => ok(r.codex)?.waits),
    codexWaitInput: sum((r) => ok(r.codex)?.waitInput, (r) => codexPartial(r) || ok(r.codex)?.waitsUnmeasured > 0),
    claudeWaits: sum((r) => ok(r.claudeWaits)?.waits),
    claudeWaitTokens: sum((r) => ok(r.claudeWaits)?.waitTokens, (r) => claudePartial(r) || ok(r.claudeWaits)?.waitsUnmeasured > 0),
    fallbacks: sum((r) => (Array.isArray(r.fallbacks) ? r.fallbacks.length : null)),
    sortFailed: sum((r) => ok(r.sort)?.failed),
    sortInDiff: sum((r) => ok(r.sort)?.inDiff),
    sortScopedOnly: sum((r) => ok(r.sort)?.scopedOnly),
    sortOther: sum((r) => ok(r.sort)?.other),
    sortBaseFailures: sum((r) => ok(r.sort)?.baseFailures),
    sortFlaky: sum((r) => ok(r.sort)?.flaky),
    scope: {},
  };
  const names = [...new Set(recs.flatMap((r) => ok(r.scope)?.variants?.map((v) => v.name) ?? []))];
  for (const name of names) {
    const v = (r) => ok(r.scope)?.variants?.find((x) => x.name === name);
    totals.scope[name] = { picked: sum((r) => v(r)?.picked), of: sum((r) => v(r)?.of), prTests: sum((r) => v(r)?.prTests), prTestsPicked: sum((r) => v(r)?.prTestsPicked) };
  }
  return totals;
}

const runsText = (t) => (t.runs === t.of ? `${t.runs} of ${t.of} runs` : `${t.runs} of ${t.of} runs measured`) + (t.partial ? `, ${t.partial} partial` : '');

/** Formats the run records and the totals as Markdown tables. */
export function formatTables(recs, totals) {
  const out = [];
  for (const rec of recs) {
    out.push(`## Run ${rec.slug} (PR #${rec.pr})`, '', '| part | value |', '| --- | --- |');
    for (const [k, v] of runRows(rec)) out.push(`| ${cell(k)} | ${cell(v)} |`);
    out.push('');
  }
  const t = totals;
  const row = (name, tot, fmt = fmtM) => `| ${name} | ${tot.runs ? fmt(tot.value) : 'n/a'} | ${runsText(tot)} |`;
  out.push('## Totals', '', '| part | total | runs |', '| --- | ---: | --- |',
    row('Claude test tokens', t.claudeTokens), row('Claude test cost', t.claudeCost, fmtUsd),
    row('Codex test tokens', t.codexTokens), row('Codex cached input', t.codexCached), row('Codex calls', t.codexCalls, String),
    row('Codex waits (incl. tail)', t.codexWaits, String), row('Codex input tokens after waits', t.codexWaitInput),
    row('Claude waits', t.claudeWaits, String), row('Claude tokens after waits', t.claudeWaitTokens),
    row('fallbacks', t.fallbacks, String));
  for (const [name, v] of Object.entries(t.scope)) {
    out.push(`| scope ${name} | ${v.picked.value} of ${v.of.value} unit test files; PR tests picked: ${v.prTestsPicked.value} of ${v.prTests.value} | ${runsText(v.picked)} |`);
  }
  out.push(row('sort: failed files', t.sortFailed, String), row('sort: in the diff', t.sortInDiff, String), row('sort: only scoped tests', t.sortScopedOnly, String),
    row('sort: other', t.sortOther, String), row('sort: base failures', t.sortBaseFailures, String), row('sort: flaky', t.sortFlaky, String));
  return out.join('\n') + '\n';
}

/** Runs the command line. Returns the exit code: 0 every run printed, 1 a run had no report, 2 a bad argument. */
export function main(argv, { log = console.log, error = console.error, cwd = process.cwd() } = {}) {
  const o = parseArgs(argv);
  if (o.usage) { error(o.usage); return 2; }
  if (!o.repo) {
    try { o.repo = run(['rev-parse', '--show-toplevel'], cwd).trim(); } catch { error(`test-stage-cost: not in a git repo; give --repo\n${USAGE}`); return 2; }
  } else o.repo = path.resolve(cwd, o.repo);
  if (!o.runsDir) {
    const plansDir = path.join(o.repo, '.plans');
    o.runsDir = path.join(plansDir, 'auto-runs');
  } else o.runsDir = path.resolve(cwd, o.runsDir);
  if (!o.projectsDir) {
    const claudeHome = path.join(os.homedir(), '.claude');
    o.projectsDir = path.join(claudeHome, 'projects');
  }
  if (!o.codexDir) {
    const codexHome = path.join(os.homedir(), '.codex');
    o.codexDir = path.join(codexHome, 'sessions');
  }
  const recs = o.runs.map((r) => measureRun(r, o));
  const totals = totalsOf(recs);
  log(o.json ? JSON.stringify({ runs: recs, totals }, null, 2) : formatTables(recs, totals));
  return recs.every((r) => r.report) ? 0 : 1;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
