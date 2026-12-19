#!/usr/bin/env node
// ab.mjs — the A/B test harness: our pipeline against a plain Claude session on merged tickets. Hand-run only.
//
//   node apps/ab-test/ab.mjs prepare --ticket <n> --pr <n> [--repo <path>] [--dir <path>]
//   node apps/ab-test/ab.mjs prepare --target <key> --pr <n> [--dir <path>]
//   node apps/ab-test/ab.mjs run-b --ticket <n> [--target <key>] [--plan <repo path>] [--n <k>] [--model <id>] [--max-minutes <m>] [--repo <path>] [--dir <path>]
//   node apps/ab-test/ab.mjs side-a --ticket <n> --slug <slug> [--target <key>] [--repo <path>] [--dir <path>]
//   node apps/ab-test/ab.mjs judge --ticket <n> [--target <key>] [--n <k>] [--repo <path>] [--dir <path>]
//   node apps/ab-test/ab.mjs report --round <1|2> [--notes <file>] [--dir <path>]
//   node apps/ab-test/ab.mjs report --targets <k1,k2> [--notes <file>] [--dir <path>]
//   node apps/ab-test/ab.mjs variants --ticket <n> [--target <key>] [--only <C1,C2>] [--codex-model <id>] [--codex-effort <e>] [--repo <path>] [--dir <path>]
//   node apps/ab-test/ab.mjs judge2 --ticket <n> [--variants <A,B,C1>] [--repo <path>] [--dir <path>]
//   node apps/ab-test/ab.mjs judge3 --ticket <n> [--target <key>] [--variants <A,B,C1>] [--model <id>] [--codex-model <id>] [--codex-effort <e>] [--repo <path>] [--dir <path>]
//   node apps/ab-test/ab.mjs report --exp 2 [--notes <file>] [--dir <path>]
//   node apps/ab-test/ab.mjs report --exp 2 --targets <k1,k2> [--notes <file>] [--dir <path>]
//   node apps/ab-test/ab.mjs status [--ticket <n>] [--target <key>] [--dir <path>]
//   node apps/ab-test/ab.mjs rescan --ticket <n> [--target <key>] [--n <k>] [--repo <path>] [--dir <path>]   (the B runs, then the experiment 2 and judge v3 stages and the judge v3 kept.json leak flags)
//   node apps/ab-test/ab.mjs cleanup --ticket <n> [--target <key>] [--dir <path>]
//   node apps/ab-test/ab.mjs targets --check 1 [--dir <path>]
//
// A target is a key of <harness root>/targets.json (another repo, guide docs/ab-test.md, "Targets"); its sandboxes are
// <harness root>/<key>/<pr>/ and the ticket number is the PR number.
//
// Exit codes: 0 done, 1 the run or the review failed or hit the time cap, 2 bad arguments or a refused command (also
// "sandbox busy"), 3 a quota stop, 130, 143 or 129 a stop by SIGINT, SIGTERM or SIGHUP. Guide: docs/ab-test.md.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { harnessRoot, prepare, cleanup, wholeNumber, readLock, alive, targetDir } from './sandbox.mjs';
import { runB, defaultModel, envOf, rescanRun } from './side-b.mjs';
import { quotaCheck } from './quota.mjs';
import { readPlan } from './metrics.mjs';
import { startSampler } from './sampler.mjs';
import { writeSideA } from './side-a.mjs';
import { judge } from './judge.mjs';
import { writeReport, writeTargetsReport } from './report.mjs';
import { writeExp2Report, writeTargetsExp2Report } from './report2.mjs';
import { runVariants, FIX_VARIANTS } from './variants.mjs';
import { judge2, JUDGE2_VARIANTS } from './judge2.mjs';
import { judge3 } from './judge3.mjs';
import { codexDefaults } from './engines.mjs';
import { listStages, refreshV3Leak, rescanStage } from './rescan.mjs';
import { readTargets, targetOf, checkTargets } from './targets.mjs';

const SELF = fileURLToPath(import.meta.url);
const REPO = path.resolve(path.dirname(SELF), '..', '..');
const SLUG_RE = /^\d{8}-\d{6}-[a-z0-9-]+$/;

/** The usage text of the command. */
export const USAGE = `usage: node apps/ab-test/ab.mjs <command> [options]
  prepare --ticket <n> --pr <n> [--repo <path>]   build the sandbox of a merged ticket
  prepare --target <key> --pr <n>                 build the sandbox of a merged PR of a target (ticket = PR number)
  run-b --ticket <n> [--plan <repo path>] [--n <k>] [--model <id>] [--max-minutes <m>] [--repo <path>]   run side B (a plain claude -p)
  side-a --ticket <n> --slug <slug> [--repo <path>]   measure side A: the real pipeline run of the ticket
  judge --ticket <n> [--n <k>] [--repo <path>]    hidden tests of B run b-<k> and a blind review of A and B
  report --round <1|2> [--notes <file>]           write the HTML page of a round
  report --targets <k1,k2> [--notes <file>]       write the HTML page of the targets, with a cross-repo summary
  variants --ticket <n> [--only <C1,C2>] [--codex-model <id>] [--codex-effort <e>] [--repo <path>]   run experiment 2: Codex impl, reviews, fixes, rechecks
  judge2 --ticket <n> [--variants <A,B,C1>] [--repo <path>]   judge v2: requirements, blind judge, confirm step, hidden new and existing tests (a call with no --variants keeps the variants judged before)
  judge3 --ticket <n> [--variants <A,B,C1>] [--model <id>] [--codex-model <id>] [--codex-effort <e>] [--repo <path>]   judge v3: hidden acceptance tests from the plan, triage, scores
  report --exp 2 [--notes <file>]                 write the HTML page of experiment 2
  report --exp 2 --targets <k1,k2> [--notes <file>]   write the HTML page of experiment 2 on the targets: tokens, minutes and judge v3 rates
  status [--ticket <n>]                           one line per run
  rescan --ticket <n> [--n <k>] [--repo <path>]   measure the B runs and the experiment 2 stages (also the judge v3 writer, triage and wording stages) again from their logs: B runs active minutes and the leak scan, stages the leak scan only, then the leak flags of judge/v3/kept.json and quality3 (--n: B run b-<k> only)
  cleanup --ticket <n>                            remove the sandbox of a ticket
  targets --check 1                               check the targets file: roots, probes, judge rules, tickets
  --target <key> (run-b, side-a, judge, variants, judge3, status, rescan, cleanup) uses the sandbox of a target of <root>/targets.json
  --dir <path> sets the harness root (default: AB_TEST_DIR, else ~/.cache/claude-ab-test)`;

/** The highest --max-minutes: a longer setTimeout delay (above 2^31 - 1 ms) fires at once. */
export const MAX_MINUTES = Math.floor((2 ** 31 - 1) / 60000);

const OPTIONS = {
  prepare: ['ticket', 'pr', 'repo', 'dir', 'target'],
  'run-b': ['ticket', 'n', 'model', 'max-minutes', 'plan', 'repo', 'dir', 'target'],
  'side-a': ['ticket', 'slug', 'repo', 'dir', 'target'],
  judge: ['ticket', 'n', 'repo', 'dir', 'target'],
  report: ['round', 'notes', 'dir', 'targets', 'exp'],
  variants: ['ticket', 'only', 'repo', 'dir', 'codex-model', 'codex-effort', 'target'],
  judge2: ['ticket', 'variants', 'repo', 'dir'],
  judge3: ['ticket', 'variants', 'repo', 'dir', 'model', 'codex-model', 'codex-effort', 'target'],
  status: ['ticket', 'dir', 'target'],
  rescan: ['ticket', 'n', 'repo', 'dir', 'target'],
  cleanup: ['ticket', 'dir', 'target'],
  targets: ['check', 'dir'],
};

/** Parses `argv` into `{ cmd, opts }`, or `{ error }` for an unknown command, an unknown option or a missing value. */
export function parseArgs(argv) {
  const [cmd, ...rest] = argv;
  if (!OPTIONS[cmd]) return { error: cmd ? `unknown command: ${cmd}` : 'no command' };
  const opts = {};
  for (let i = 0; i < rest.length; i += 2) {
    const m = String(rest[i]).match(/^--([a-z-]+)$/);
    if (!m || !OPTIONS[cmd].includes(m[1])) return { error: `unknown option: ${rest[i]}` };
    if (rest[i + 1] === undefined || String(rest[i + 1]).startsWith('--')) return { error: `no value for --${m[1]}` };
    opts[m[1]] = rest[i + 1];
  }
  return { cmd, opts };
}

const fmt = (v, d = 1) => (typeof v === 'number' && Number.isFinite(v) ? String(Math.round(v * 10 ** d) / 10 ** d) : 'n/a');
const fmtTok = (n) => (typeof n === 'number' ? (n >= 1e6 ? fmt(n / 1e6) + 'M' : n >= 1e3 ? fmt(n / 1e3) + 'k' : String(n)) : 'n/a');
const leakText = (leak) => (leak == null ? 'n/a' : leak.suspect ? 'leak suspected' : 'no leak');
/** The minutes text of a metrics file: `active <m> min (wall <w>)`, or `wall <w> min` for an old file with no `activeMin`. */
const minutesText = (m) => ('activeMin' in m ? `active ${fmt(m.activeMin)} min (wall ${fmt(m.wallMin)})` : `wall ${fmt(m.wallMin)} min`);

/**
 * Gives the status lines of the sandboxes below `root` (only ticket `ticket` when given): one line per run. Without `key`,
 * the claude-config lines come first, then the lines of each target of `<root>/targets.json` (`<root>/<key>/<n>/`) with the
 * key in front (`web 1220  b 1  done …`); with `key`, only the lines of that target. A bad targets file gives the line
 * `targets.json: <error>` and the claude-config lines.
 */
export function statusLines(root, ticket = null, key = null) {
  if (!existsSync(root)) return [];
  if (key) return ticketLines(path.join(root, key), ticket, `${key} `);
  const lines = ticketLines(root, ticket, '');
  let keys = [];
  try { keys = Object.keys(readTargets(root).targets); } catch (e) { lines.push(e.message.startsWith('targets.json') ? e.message : `targets.json: ${e.message}`); }
  for (const k of keys) lines.push(...ticketLines(path.join(root, k), ticket, `${k} `));
  return lines;
}

/** Gives the status lines of the sandboxes `<base>/<n>/` (only ticket `ticket` when given), each with `prefix` in front. */
function ticketLines(base, ticket, prefix) {
  if (!existsSync(base)) return [];
  const lines = [];
  const tickets = readdirSync(base).filter((d) => /^\d+$/.test(d) && (!ticket || Number(d) === ticket)).sort((a, b) => a - b);
  for (const tn of tickets) {
    const t = `${prefix}${tn}`;
    const dir = path.join(base, tn);
    if (!existsSync(path.join(dir, 'ticket.json'))) continue;
    const runsDir = path.join(dir, 'runs');
    const runs = existsSync(runsDir) ? readdirSync(runsDir).filter((r) => /^(a|b|x|c[1-4])-\d+$/.test(r)) : [];
    if (!runs.length) { lines.push(`${t}  no runs`); continue; }
    const engines = (m) => `claude ${fmtTok(m.claude?.total)}  codex ${fmtTok(m.codex?.total)}`;
    const lock = readLock(dir);
    for (const r of runs.sort((x, y) => x.localeCompare(y, 'en', { numeric: true }))) {
      const [side, n] = r.split('-');
      let m = null;
      try { m = JSON.parse(readFileSync(path.join(runsDir, r, 'metrics.json'), 'utf8')); } catch { /* no metrics: running or lost */ }
      if (!m) {
        const state = lock?.run === r && alive(lock.pid) ? 'running'
          : existsSync(path.join(runsDir, r, 'metrics-error.txt')) ? 'metrics failed (see metrics-error.txt)' : 'lost';
        lines.push(`${t}  ${side} ${n}  ${state}`);
        continue;
      }
      const leak = leakText(m.leak) + (m.leak != null && m.leakBefore != null && Boolean(m.leakBefore.suspect) !== Boolean(m.leak.suspect)
        ? ` (before: ${leakText(m.leakBefore)})` : '');
      if (side === 'a' || side === 'b') {
        lines.push(`${t}  ${side} ${n}  ${m.status}  ${minutesText(m)}  tokens ${fmtTok(m.claude?.total)}  cost ${fmt(m.claude?.cost, 2)}`
          + `  prompts ${m.interactions?.count ?? 'n/a'}  cpu ${fmt(m.load?.cpuSec)} s  files ${m.diff?.files ?? 'n/a'}  ${leak}`);
      } else {
        lines.push(`${t}  ${side} ${n}  ${m.status}  ${minutesText(m)}  ${engines(m)}  cost ${fmt(m.claude?.cost, 2)}  files ${m.diff?.files ?? 'n/a'}  ${leak}`);
      }
    }
    // the stage folders of experiment 2: reviews/<snapshot>-<engine>/ and rechecks/<fix run>-<engine>/ (also their .try-<k> folders)
    for (const sub of ['reviews', 'rechecks']) {
      const subDir = path.join(dir, sub);
      const folders = existsSync(subDir) ? readdirSync(subDir).sort((x, y) => x.localeCompare(y, 'en', { numeric: true })) : [];
      for (const f of folders) {
        let m = null;
        try { m = JSON.parse(readFileSync(path.join(subDir, f, 'metrics.json'), 'utf8')); } catch { /* no metrics: running or lost */ }
        if (!m) { lines.push(`${t}  ${sub}/${f}  ${lock?.run && alive(lock.pid) ? 'running' : 'no metrics'}`); continue; }
        lines.push(`${t}  ${sub}/${f}  ${m.status}  ${minutesText(m)}  ${engines(m)}  cost ${fmt(m.claude?.cost, 2)}  ${leakText(m.leak)}`);
      }
    }
  }
  return lines;
}

/**
 * Runs one command of the harness. `env` goes to the quota check and to side B; `deps` lets tests pass a fake `sampler`,
 * `quota`, `claude` path, `commitResult`, `writeMetrics` and `quotaEveryMs`, and for side-a the `projectsDir`, `codexDir`
 * and `tasksText` (default: the real folders), for judge the `codex` path, `random`, `runHidden` and `maxMinutes`, for variants, judge2 and judge3 the `claude` and `codex` paths,
 * `realHome` (it holds `.codex/config.toml` and `.codex/auth.json`), `runCodex` and `otherWorktrees`, for report the
 * `tickets` list. Gives the exit code.
 */
export async function main(argv, { log = console.log, error = console.error, env = process.env, deps = {} } = {}) {
  const bad = (msg) => { error(`${msg}\n${USAGE}`); return 2; };
  const p = parseArgs(argv);
  if (p.error) return bad(p.error);
  const { cmd, opts } = p;
  const root = opts.dir ? path.resolve(opts.dir) : harnessRoot(env);
  const ticket = opts.ticket === undefined ? null : wholeNumber(opts.ticket);
  if (opts.ticket !== undefined && !ticket) return bad('--ticket must be a positive whole number');
  if (cmd === 'targets') {
    if (opts.check !== '1') return bad('--check 1 is required');
    const r = checkTargets({ root, env, run: deps.run, envFor: envOf });
    log(r.lines.join('\n'));
    return r.ok ? 0 : 2;
  }
  // --target: resolved once; a bad targets file or an unknown key is a bad argument
  let target = null;
  if (opts.target !== undefined) {
    try { target = targetOf(root, opts.target); } catch (e) { return bad(e.message); }
  }
  const key = target?.key ?? null;
  if (cmd !== 'status' && cmd !== 'report' && !(cmd === 'prepare' && target) && !ticket) return bad('--ticket is required');

  if (cmd === 'status') {
    const lines = statusLines(root, ticket, key);
    log(lines.length ? lines.join('\n') : 'no sandboxes');
    return 0;
  }
  if (cmd === 'report') {
    // --exp 2 with --targets is the experiment 2 page of the targets; else exactly one of the three
    const given = [opts.round, opts.targets, opts.exp].filter((v) => v !== undefined).length;
    const expTargets = opts.exp !== undefined && opts.targets !== undefined && opts.round === undefined;
    if (given !== 1 && !expTargets) return bad('give one of --round <1|2>, --targets <k1,k2>, --exp 2 and --exp 2 --targets <k1,k2>');
    if (opts.round !== undefined && opts.round !== '1' && opts.round !== '2') return bad('--round must be 1 or 2');
    if (opts.exp !== undefined && opts.exp !== '2') return bad('--exp must be 2');
    const keys = opts.targets === undefined ? null : String(opts.targets).split(',').map((k) => k.trim()).filter(Boolean);
    if (keys) {
      if (!keys.length) return bad('--targets needs at least one key');
      for (const k of keys) { try { targetOf(root, k); } catch (e) { return bad(e.message); } }
    }
    let notes = '';
    if (opts.notes !== undefined) {
      try { notes = readFileSync(path.resolve(opts.notes), 'utf8'); } catch { return bad(`no notes file: ${path.resolve(opts.notes)}`); }
    }
    let file;
    try {
      const tickets = deps.tickets ? { tickets: deps.tickets } : {};
      file = expTargets ? writeTargetsExp2Report({ root, keys, notes })
        : keys ? writeTargetsReport({ root, keys, notes })
        : opts.exp !== undefined ? writeExp2Report({ root, notes, ...tickets })
        : writeReport({ root, round: Number(opts.round), notes, ...(deps.tickets ? { tickets: deps.tickets } : {}) });
    } catch (e) { error(e.message); return 1; }
    log(`report: ${file}`);
    log(`next: node scripts/artifact-copies.mjs --save ${file}`);
    return 0;
  }
  if (cmd === 'cleanup') {
    try { cleanup({ root, ticket, target: key }); } catch (e) { error(e.message); return 2; }
    log(`removed the sandbox of ticket ${ticket}${key ? ` of target ${key}` : ''}`);
    return 0;
  }
  const repo = path.resolve(opts.repo ?? target?.root ?? REPO);
  if (cmd === 'prepare') {
    const pr = wholeNumber(opts.pr);
    if (!pr) return bad('--pr must be a positive whole number');
    try {
      const out = prepare({ repo, ticket, pr, root, run: deps.run, target });
      log(`sandbox ready: ${out.dir} (base ${out.ticket.base.slice(0, 8)}, ${out.ticket.hidden.length} hidden test files)`);
      return 0;
    } catch (e) { error(e.message); return 2; }
  }
  if (cmd === 'side-a') {
    if (opts.slug === undefined) return bad('--slug is required');
    if (!SLUG_RE.test(opts.slug)) return bad(`--slug must look like 20261216-102609-some-name: ${opts.slug}`);
    const dir = targetDir(root, key, ticket);
    let saved;
    try { saved = JSON.parse(readFileSync(path.join(dir, 'ticket.json'), 'utf8')); } catch { return bad(`no sandbox for ticket ${ticket}: run prepare first`); }
    const mainRepo = opts.repo === undefined && typeof saved?.repo === 'string' && saved.repo ? saved.repo : repo;
    const logFile = path.join(mainRepo, '.plans', 'auto-runs', `${opts.slug}.log`);
    if (!existsSync(logFile)) return bad(`no run log: ${logFile}`);
    try {
      const { metrics: m } = writeSideA({
        dir, slug: opts.slug, repo: mainRepo, root,
        deps: { projectsDir: deps.projectsDir, codexDir: deps.codexDir, tasksText: deps.tasksText, run: deps.run },
      });
      log(`a-1: active ${fmt(m.activeMin)} min (wall ${fmt(m.wallMin)}), ${fmtTok(m.claude?.total)} tokens, cost ${fmt(m.claude?.cost, 2)}`);
      return 0;
    } catch (e) { error(e.message); return 2; }
  }
  if (cmd === 'judge') {
    const jn = opts.n === undefined ? null : wholeNumber(opts.n);
    if (opts.n !== undefined && !jn) return bad('--n must be a positive whole number');
    const dir = targetDir(root, key, ticket);
    let saved;
    try { saved = JSON.parse(readFileSync(path.join(dir, 'ticket.json'), 'utf8')); } catch { return bad(`no sandbox for ticket ${ticket}: run prepare first`); }
    const mainRepo = opts.repo === undefined && typeof saved?.repo === 'string' && saved.repo ? saved.repo : repo;
    let r;
    try {
      r = await judge({
        dir, n: jn, repo: mainRepo, root, env, quota: deps.quota ?? quotaCheck, codex: deps.codex ?? 'codex', random: deps.random,
        deps: { run: deps.run, runHidden: deps.runHidden, quotaEveryMs: deps.quotaEveryMs, maxMinutes: deps.maxMinutes },
      });
    } catch (e) { error(e.message); return e.refused ? 2 : 1; }
    if (r.reason) error(`judge: ${r.reason}`);
    const h = r.hidden;
    log(`judge b-${r.n ?? '?'}: ${r.status}${h ? `, hidden ${h.pass} passed, ${h.behaviour} behaviour and ${h.shape} shape failures, ${h.unjudged} unjudged` : ''}${r.better ? `, better: ${r.better}` : ''}`);
    return r.exitCode;
  }
  if (cmd === 'variants' || cmd === 'judge2') {
    const names = cmd === 'variants' ? opts.only : opts.variants;
    const allowed = cmd === 'variants' ? FIX_VARIANTS : JUDGE2_VARIANTS;
    const list = names === undefined ? null : String(names).split(',').map((v) => v.trim()).filter(Boolean);
    if (list && (!list.length || list.some((v) => !allowed.includes(v)))) return bad(`--${cmd === 'variants' ? 'only' : 'variants'} takes a comma list of ${allowed.join(', ')}`);
    const realHome = deps.realHome ?? os.homedir();
    const defaults = codexDefaults(realHome);
    const codexModel = opts['codex-model'] ?? defaults.model;
    if (cmd === 'variants' && !codexModel) return bad('no Codex model: pass --codex-model');
    // judge2 takes no --target, so its key is null
    const dir = targetDir(root, key, ticket);
    let saved;
    try { saved = JSON.parse(readFileSync(path.join(dir, 'ticket.json'), 'utf8')); } catch { return bad(`no sandbox for ticket ${ticket}: run prepare first`); }
    const mainRepo = opts.repo === undefined && typeof saved?.repo === 'string' && saved.repo ? saved.repo : repo;
    const common = {
      dir, repo: mainRepo, env, quota: deps.quota ?? quotaCheck, claude: deps.claude ?? 'claude', codex: deps.codex ?? 'codex', codexModel, realHome, log,
      deps: { run: deps.run, runHidden: deps.runHidden, runCodex: deps.runCodex, otherWorktrees: deps.otherWorktrees, quotaEveryMs: deps.quotaEveryMs },
    };
    let r;
    try {
      r = cmd === 'variants'
        ? await runVariants({ ...common, root, only: list, codexEffort: opts['codex-effort'] ?? defaults.effort })
        : await judge2({ ...common, root, effort: defaults.effort, keep: !list, ...(list ? { variants: list } : {}) });
    } catch (e) { error(e.message); return e.refused ? 2 : 1; }
    return r.exitCode;
  }
  if (cmd === 'judge3') {
    const list = opts.variants === undefined ? null : String(opts.variants).split(',').map((v) => v.trim()).filter(Boolean);
    if (list && (!list.length || list.some((v) => !JUDGE2_VARIANTS.includes(v)))) return bad(`--variants takes a comma list of ${JUDGE2_VARIANTS.join(', ')}`);
    const realHome = deps.realHome ?? os.homedir();
    const defaults = codexDefaults(realHome);
    const codexModel = opts['codex-model'] ?? defaults.model;
    if (!codexModel) return bad('no Codex model: pass --codex-model');
    const dir = targetDir(root, key, ticket);
    let saved;
    try { saved = JSON.parse(readFileSync(path.join(dir, 'ticket.json'), 'utf8')); } catch { return bad(`no sandbox for ticket ${ticket}: run prepare first`); }
    const mainRepo = opts.repo === undefined && typeof saved?.repo === 'string' && saved.repo ? saved.repo : repo;
    let r;
    try {
      r = await judge3({
        dir, repo: mainRepo, env, root, variants: list, model: opts.model ?? defaultModel(), codexModel, codexEffort: opts['codex-effort'] ?? defaults.effort,
        quota: deps.quota ?? quotaCheck, claude: deps.claude ?? 'claude', codex: deps.codex ?? 'codex', realHome, log,
        deps: { run: deps.run, runHidden: deps.runHidden, runCodex: deps.runCodex, otherWorktrees: deps.otherWorktrees, quotaEveryMs: deps.quotaEveryMs },
      });
    } catch (e) { error(e.message); return e.refused ? 2 : 1; }
    return r.exitCode;
  }
  if (cmd === 'rescan') {
    const rn = opts.n === undefined ? null : wholeNumber(opts.n);
    if (opts.n !== undefined && !rn) return bad('--n must be a positive whole number');
    const dir = targetDir(root, key, ticket);
    let saved;
    try { saved = JSON.parse(readFileSync(path.join(dir, 'ticket.json'), 'utf8')); } catch { return bad(`no sandbox for ticket ${ticket}: run prepare first`); }
    const mainRepo = opts.repo === undefined && typeof saved?.repo === 'string' && saved.repo ? saved.repo : repo;
    const runsDir = path.join(dir, 'runs');
    const ns = rn ? [rn] : (existsSync(runsDir) ? readdirSync(runsDir) : [])
      .map((r) => r.match(/^b-(\d+)$/)?.[1]).filter(Boolean).map(Number).sort((a, b) => a - b);
    // the experiment 2 stages: only without --n; a target adds its deny paths to the needles
    const stages = rn ? [] : listStages(dir);
    if (!ns.length && !stages.length) { log('no runs'); return 0; }
    for (const k of ns) {
      let r;
      try { r = rescanRun({ dir, n: k, repo: mainRepo, root, run: deps.run }); } catch (e) {
        // without --n, a run with no log or no metrics is skipped; a busy lock or a bad sandbox stops the command
        if (!rn && e.missing) { log(`b-${k}: skipped (${e.message.replace(/^b-\d+ has /, '')})`); continue; }
        error(e.message);
        return e.refused ? 2 : 1;
      }
      const leak = r.leak?.suspect ? `leak suspected (${r.leak.lines?.length ?? 0} lines)` : 'no leak';
      log(`b-${k}: active ${fmt(r.activeMin)} min, ${leak}`);
    }
    for (const name of stages) {
      let r;
      try { r = rescanStage({ dir, name, repo: mainRepo, extra: target?.deny ?? [], run: deps.run }); } catch (e) {
        // a stage with no metrics, no engine or no log is skipped; a busy lock or a bad sandbox stops the command (the B rule)
        if (e.missing) { log(`${name}: skipped (${e.message.replace(`${name} has `, '')})`); continue; }
        error(e.message);
        return e.refused ? 2 : 1;
      }
      const leak = r.leak?.suspect ? `leak suspected (${r.leak.lines?.length ?? 0} lines)` : 'no leak';
      const before = r.leakBefore != null && Boolean(r.leakBefore.suspect) !== Boolean(r.leak?.suspect) ? ` (before: ${leakText(r.leakBefore)})` : '';
      log(`${name}: ${leak}${before}${r.kept ? ` (kept: ${r.kept})` : ''}`);
    }
    // the leak flags that judge v3 copied into kept.json and quality3: only after a judge v3 stage was rescanned
    if (stages.some((s) => s.startsWith('judge/v3/'))) {
      let r;
      try { r = refreshV3Leak({ dir }); } catch (e) { error(e.message); return e.refused ? 2 : 1; }
      if (r && !r.refreshed) log(`judge/v3/kept.json: not refreshed (${r.reason})`);
      else if (r) {
        const flag = (b) => (b ? 'leak suspected' : 'no leak');
        const parts = ['claude', 'codex'].map((s) => {
          const left = r.kept.find((k) => k.suite === s);
          if (left) return `${s} ${r.suites[s] == null ? 'n/a' : flag(r.suites[s])} (kept: ${left.reason})`;
          const changed = r.before[s] != null && r.before[s] !== r.suites[s];
          return `${s} ${flag(r.suites[s])}${changed ? ` (before: ${flag(r.before[s])})` : ''}`;
        });
        log(`judge/v3/kept.json: ${parts.join(', ')}, quality3 of ${r.results.length} results`);
      }
    }
    return 0;
  }
  // run-b
  const n = opts.n === undefined ? null : wholeNumber(opts.n);
  if (opts.n !== undefined && !n) return bad('--n must be a positive whole number');
  const maxMinutes = opts['max-minutes'] === undefined ? 180 : Number(opts['max-minutes']);
  if (!(maxMinutes > 0 && maxMinutes <= MAX_MINUTES)) return bad(`--max-minutes must be a number above 0 and at most ${MAX_MINUTES}`);
  const dir = targetDir(root, key, ticket);
  if (!existsSync(path.join(dir, 'ticket.json'))) return bad(`no sandbox for ticket ${ticket}: run prepare first`);
  // the deny list and the leak scan cover the checkout that prepare read, unless --repo names another one
  let saved = null;
  try { saved = JSON.parse(readFileSync(path.join(dir, 'ticket.json'), 'utf8')); } catch { /* runB reports a bad ticket.json */ }
  const runRepo = opts.repo === undefined && typeof saved?.repo === 'string' && saved.repo ? saved.repo : repo;
  let plan = null;
  if (opts.plan !== undefined) {
    // the plan text as it was pushed and launched: the base commit, never the .plans/done/ copy
    try { plan = readPlan({ repo: runRepo, base: String(saved?.base ?? ''), file: opts.plan, run: deps.run }); } catch (e) { return bad(e.message); }
  }
  let r;
  try {
    r = await runB({
      dir, n, model: opts.model ?? defaultModel(), env, repo: runRepo, root, maxMinutes, plan,
      claude: deps.claude ?? 'claude', quota: deps.quota ?? quotaCheck, sampler: deps.sampler ?? startSampler,
      quotaEveryMs: deps.quotaEveryMs ?? 300000, deps,
    });
  } catch (e) {
    error(e.message);
    return 2;
  }
  if (r.reason) error(`quota: ${r.reason}`);
  log(`b-${r.n ?? '?'}: ${r.status}${r.runDir ? ` (${r.runDir})` : ''}`);
  return r.exitCode;
}

if (process.argv[1] && path.resolve(process.argv[1]) === SELF) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => { console.error(e?.stack || String(e)); process.exitCode = 1; });
}
