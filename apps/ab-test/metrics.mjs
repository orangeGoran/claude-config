// metrics.mjs — the metrics of one A/B test run: Claude usage of its stream-json log (through run-usage.mjs), errors,
// retries, the prompt count rule, AGENTS.md reads, the leak scan, the diff counts and the metrics.json writer.
// Guide: docs/ab-test.md, "metrics.json".

import { createHash } from 'node:crypto';
import { realpathSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseLog, loadSubagents, phaseRows, applyCosts } from '../../.claude/scripts/run-usage.mjs';
import { defaultRun, GIT_OPTS, NO_DIFF_CMDS } from './sandbox.mjs';

/** The Bash commands that a plain session runs with no permission prompt (a command that starts with one, then a space or the end). */
export const READ_ONLY = ['ls', 'cat', 'head', 'tail', 'wc', 'grep', 'rg', 'find', 'git status', 'git diff', 'git log', 'git show'];

/** The text of the prompt count rule, written into metrics.json `interactions.rule`. */
export const PROMPT_RULE = 'Bash calls that are compound or not read-only, plus 1 when the run edits a file';

const LEAK_LINES = 20;

/**
 * Reads every JSON line of a stream-json log (also the subagent lines). Gives `{ toolUses: [{ name, input }], toolErrors,
 * results: [{ isError }], models }`: the tool calls, the count of tool_result blocks with is_error, the result lines
 * and the models of the init lines.
 */
export function scanLog(text) {
  const toolUses = [], results = [], models = [];
  let toolErrors = 0;
  for (const raw of String(text ?? '').split('\n')) {
    const t = raw.trim();
    if (!t.startsWith('{')) continue;
    let o;
    try { o = JSON.parse(t); } catch { continue; }
    if (!o || typeof o !== 'object') continue;
    if (o.type === 'system' && o.subtype === 'init' && typeof o.model === 'string' && !models.includes(o.model)) models.push(o.model);
    if (o.type === 'result') results.push({ isError: o.is_error === true });
    const content = Array.isArray(o.message?.content) ? o.message.content : [];
    for (const c of content) {
      if (o.type === 'assistant' && c?.type === 'tool_use') toolUses.push({ name: String(c.name ?? ''), input: c.input && typeof c.input === 'object' ? c.input : {} });
      if (o.type === 'user' && c?.type === 'tool_result' && c.is_error === true) toolErrors++;
    }
  }
  return { toolUses, toolErrors, results, models };
}

/**
 * Gives the Claude usage of a log: `{ tokens: { input, cacheWrite, cacheRead, output }, total, cost }`, with the tokens summed
 * over the result lines (as runStats() does) and the cost of applyCosts(). Gives null when the log has no result line.
 * `projectsDir` is the projects folder of the run's home (for the subagent transcripts).
 */
export function claudeUsage(text, projectsDir) {
  const parsed = parseLog(text ?? '');
  if (!parsed.results.length) return null;
  const report = phaseRows(parsed, loadSubagents(parsed.sessionIds, projectsDir));
  const cost = applyCosts(parsed, report);
  let tokens = null;
  for (const r of parsed.results) {
    if (!r.usage) continue;
    tokens ??= { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 };
    for (const k of Object.keys(tokens)) tokens[k] += r.usage.tokens[k];
  }
  const total = tokens ? tokens.input + tokens.cacheWrite + tokens.cacheRead + tokens.output : null;
  return { tokens, total, cost: cost.total };
}

const JOINERS = ['&&', '||', ';', '|', '>', '<', '$(', '`'];

/**
 * Gives the count of permission prompts that a plain session would show: each Bash call whose command holds a shell joiner
 * or redirect, or does not start with a READ_ONLY entry, plus 1 when the run has an Edit, Write or NotebookEdit call.
 * Example: `ls -la`, `npm test` and one Edit → 2.
 */
export function promptCount(toolUses) {
  let n = 0;
  for (const u of toolUses || []) {
    if (u.name !== 'Bash') continue;
    const cmd = String(u.input?.command ?? '').trim();
    if (JOINERS.some((j) => cmd.includes(j))) { n++; continue; }
    if (!READ_ONLY.some((r) => cmd === r || cmd.startsWith(r + ' '))) n++;
  }
  if ((toolUses || []).some((u) => ['Edit', 'Write', 'NotebookEdit'].includes(u.name))) n++;
  return n;
}

/** Gives the count of Read calls of an AGENTS.md file. */
export function agentsReads(toolUses) {
  return (toolUses || []).filter((u) => u.name === 'Read' && String(u.input?.file_path ?? '').endsWith('AGENTS.md')).length;
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Gives the needles of the leak scan. `anywhere`: tests on the whole tool input — the main checkout's path (and its real path),
 * the path of each other worktree of it in `others` (and its real path), `#<pr>`, `pull/<pr>`, `pr view <pr>`, the sandbox's
 * absolute path (and its real path) when it does not go on to `/runs/<own>` (for example `<sandbox>/ticket.json`), and the
 * folder of another run of the sandbox (`runs/<side>-<k>/` that is not `own`). `paths`: `../..`, tested only on a Bash
 * command and on the path fields of Read, Glob and Grep.
 */
export function leakNeedles({ repo, pr, sandbox, own, others = [] }) {
  const realSet = (p) => {
    const s = new Set([p]);
    try { s.add(realpathSync(p)); } catch { /* a missing folder: its given path only */ }
    return [...s].filter(Boolean).map((x) => escapeRe(x.replace(/\/+$/, '')));
  };
  const anywhere = realSet(repo).map((r) => {
    const re = new RegExp(r + '(?![\\w.-])');
    return { name: 'main checkout', hit: (s) => re.test(s) };
  });
  for (const w of others) {
    for (const r of realSet(w)) {
      const re = new RegExp(r + '(?![\\w.-])');
      anywhere.push({ name: 'other worktree', hit: (s) => re.test(s) });
    }
  }
  if (sandbox) {
    const ownPart = own ? `(?!/runs/${escapeRe(own)}(?![\\w.-]))` : '';
    for (const s of realSet(sandbox)) {
      const re = new RegExp(s + '(?![\\w.-])' + ownPart);
      anywhere.push({ name: 'sandbox', hit: (t) => re.test(t) });
    }
  }
  if (pr) {
    const re = new RegExp(`(#|pull/|pr view )${pr}(?!\\d)`);
    anywhere.push({ name: 'pr', hit: (s) => re.test(s) });
  }
  anywhere.push({ name: 'other run', hit: (s) => [...s.matchAll(/runs\/([ab]-\d+)\//g)].some((m) => m[1] !== own) });
  return { anywhere, paths: ['../..'], sandbox, own };
}

/**
 * Scans the tool calls for leaks. Each input (JSON text) with an `anywhere` hit, and each Bash command or Read, Glob or Grep
 * path field with a `paths` needle, gives one line `<tool>: <first 200 chars>`. Edit and Write text is never tested against
 * `paths` (a relative import is normal code). Gives `{ suspect, lines }` (at most 20 lines).
 */
export function leakScan(toolUses, needles) {
  const lines = [];
  for (const u of toolUses || []) {
    const text = JSON.stringify(u.input ?? {});
    let hit = needles.anywhere.some((n) => n.hit(text));
    if (!hit) {
      const fields = u.name === 'Bash' ? [u.input?.command]
        : ['Read', 'Glob', 'Grep'].includes(u.name) ? [u.input?.file_path, u.input?.path, u.input?.pattern] : [];
      hit = fields.some((f) => typeof f === 'string' && needles.paths.some((p) => f.includes(p)));
    }
    if (hit) lines.push(`${u.name}: ${text.slice(0, 200)}`);
  }
  return { suspect: lines.length > 0, lines: lines.slice(0, LEAK_LINES) };
}

/** The paths that the blind review and its diff size leave out: a plan move or a changelog file names the pipeline. */
export const BLIND_EXCLUDES = ['.plans', 'changelog.d'];

/**
 * Gives `{ files, added, deleted }` of `git diff --numstat <from> <to>` in `tree`; a binary file counts with 0 lines.
 * `excludes` (repo paths) are left out with `:!<path>` pathspecs. Example: `BLIND_EXCLUDES` leaves out `.plans/x.md`.
 */
export function diffStat(tree, from, to, run = defaultRun, excludes = []) {
  const spec = excludes.length ? ['--', '.', ...excludes.map((p) => `:!${p}`)] : [];
  const r = run('git', [...GIT_OPTS, '-C', tree, 'diff', ...NO_DIFF_CMDS, '--numstat', from, to, ...spec]);
  if (!r || r.status !== 0) throw new Error(`git diff --numstat failed: ${String(r?.stderr ?? '').trim()}`);
  const out = { files: 0, added: 0, deleted: 0 };
  for (const l of String(r.stdout).split('\n')) {
    const m = l.match(/^(\d+|-)\t(\d+|-)\t/);
    if (!m) continue;
    out.files++;
    if (m[1] !== '-') out.added += Number(m[1]);
    if (m[2] !== '-') out.deleted += Number(m[2]);
  }
  return out;
}

/**
 * Reads the plan text `file` (a repo path) of the base commit: `git show <base>:<file>` in `repo`. Gives
 * `{ path, text, sha }` (`sha`: sha256 hex of the text). Throws `plan <file> is not in the base commit <base 8>` on a failure.
 */
export function readPlan({ repo, base, file, run = defaultRun }) {
  // an empty base would read the index (`git show :<file>`), not a commit
  const r = base ? run('git', [...GIT_OPTS, '-C', repo, 'show', `${base}:${file}`]) : null;
  if (!r || r.error || r.status !== 0) throw new Error(`plan ${file} is not in the base commit ${String(base).slice(0, 8)}`);
  const text = String(r.stdout ?? '');
  return { path: file, text, sha: createHash('sha256').update(text).digest('hex') };
}

/**
 * Builds the metrics of one run (shape `v: 1`, docs/ab-test.md). `logText` is the run's stream-json log, `projectsDir` the
 * projects folder of its home, `needles` the leakNeedles() of the run, `load` the sampler numbers, `diff` the diffStat(),
 * `plan` the readPlan() of a run with a plan (only its path and sha go into the metrics).
 * `target` is the target key (null for claude-config); `setup` the runSetup() result of a target setup (only
 * `{ sec, ok, cmd, endedAt }` is kept), or null when no setup ran.
 */
export function buildMetrics({ ticket, pr, side, n, base, startedAt, endedAt, status, logText, projectsDir, needles, load = null, diff = null, resultCommit = null, notes = [], plan = null, target = null, setup = null }) {
  const scan = scanLog(logText);
  const usage = claudeUsage(logText, projectsDir);
  const wall = Number.isFinite(endedAt - startedAt) ? Math.round(((endedAt - startedAt) / 60000) * 10) / 10 : null;
  return {
    v: 1, ticket, pr, side, n, base, models: scan.models,
    startedAt: new Date(startedAt).toISOString(), endedAt: new Date(endedAt).toISOString(), wallMin: wall, status,
    claude: usage, codex: null,
    errors: { toolErrors: scan.toolErrors, resultErrors: scan.results.filter((r) => r.isError).length, retries: Math.max(0, scan.results.length - 1) },
    interactions: { count: promptCount(scan.toolUses), rule: PROMPT_RULE },
    load: load ?? { cpuSec: 0, samples: 0, missed: 0, tickets: [], ticketCoreSec: 0, workerJobs: 0 },
    diff: diff ?? { files: 0, added: 0, deleted: 0 },
    reads: { agentsMd: agentsReads(scan.toolUses) },
    leak: needles ? leakScan(scan.toolUses, needles) : { suspect: false, lines: [] },
    resultCommit, notes,
    plan: plan ? { path: plan.path, sha: plan.sha } : null, tests: null, split: null, quality: null,
    target, setup: setup ? { sec: setup.sec, ok: setup.ok, cmd: setup.cmd, endedAt: setup.endedAt } : null,
  };
}

/** Writes the metrics `m` to `file` through a temp file and a rename (a reader never sees half a file). */
export function writeMetrics(file, m) {
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.tmp-${process.pid}`);
  writeFileSync(tmp, JSON.stringify(m, null, 2) + '\n');
  renameSync(tmp, file);
}
