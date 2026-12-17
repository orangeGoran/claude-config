#!/usr/bin/env node
// ab.mjs — the A/B test harness: our pipeline against a plain Claude session on merged tickets. Hand-run only.
//
//   node apps/ab-test/ab.mjs prepare --ticket <n> --pr <n> [--repo <path>] [--dir <path>]
//   node apps/ab-test/ab.mjs run-b --ticket <n> [--n <k>] [--model <id>] [--max-minutes <m>] [--repo <path>] [--dir <path>]
//   node apps/ab-test/ab.mjs status [--ticket <n>] [--dir <path>]
//   node apps/ab-test/ab.mjs cleanup --ticket <n> [--dir <path>]
//
// Exit codes: 0 done, 1 the run failed or hit the time cap, 2 bad arguments or a refused prepare or cleanup (also
// "sandbox busy"), 3 a quota stop, 130, 143 or 129 a stop by SIGINT, SIGTERM or SIGHUP. Guide: docs/ab-test.md.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { harnessRoot, prepare, cleanup, wholeNumber, readLock, alive } from './sandbox.mjs';
import { runB, defaultModel } from './side-b.mjs';
import { quotaCheck } from './quota.mjs';
import { startSampler } from './sampler.mjs';

const SELF = fileURLToPath(import.meta.url);
const REPO = path.resolve(path.dirname(SELF), '..', '..');

/** The usage text of the command. */
export const USAGE = `usage: node apps/ab-test/ab.mjs <command> [options]
  prepare --ticket <n> --pr <n> [--repo <path>]   build the sandbox of a merged ticket
  run-b --ticket <n> [--n <k>] [--model <id>] [--max-minutes <m>] [--repo <path>]   run side B (a plain claude -p)
  status [--ticket <n>]                           one line per run
  cleanup --ticket <n>                            remove the sandbox of a ticket
  --dir <path> sets the harness root (default: AB_TEST_DIR, else ~/.cache/claude-ab-test)`;

/** The highest --max-minutes: a longer setTimeout delay (above 2^31 - 1 ms) fires at once. */
export const MAX_MINUTES = Math.floor((2 ** 31 - 1) / 60000);

const OPTIONS = {
  prepare: ['ticket', 'pr', 'repo', 'dir'],
  'run-b': ['ticket', 'n', 'model', 'max-minutes', 'repo', 'dir'],
  status: ['ticket', 'dir'],
  cleanup: ['ticket', 'dir'],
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

/** Gives the status lines of the sandboxes below `root` (only ticket `ticket` when given): one line per run. */
export function statusLines(root, ticket = null) {
  if (!existsSync(root)) return [];
  const lines = [];
  const tickets = readdirSync(root).filter((d) => /^\d+$/.test(d) && (!ticket || Number(d) === ticket)).sort((a, b) => a - b);
  for (const t of tickets) {
    const dir = path.join(root, t);
    if (!existsSync(path.join(dir, 'ticket.json'))) continue;
    const runsDir = path.join(dir, 'runs');
    const runs = existsSync(runsDir) ? readdirSync(runsDir).filter((r) => /^[ab]-\d+$/.test(r)) : [];
    if (!runs.length) { lines.push(`${t}  no runs`); continue; }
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
      lines.push(`${t}  ${side} ${n}  ${m.status}  wall ${fmt(m.wallMin)} min  tokens ${fmtTok(m.claude?.total)}  cost ${fmt(m.claude?.cost, 2)}`
        + `  prompts ${m.interactions?.count ?? 'n/a'}  cpu ${fmt(m.load?.cpuSec)} s  files ${m.diff?.files ?? 'n/a'}  ${m.leak?.suspect ? 'leak suspected' : 'no leak'}`);
    }
  }
  return lines;
}

/**
 * Runs one command of the harness. `env` goes to the quota check and to side B; `deps` lets tests pass a fake `sampler`,
 * `quota`, `claude` path, `commitResult`, `writeMetrics` and `quotaEveryMs`. Gives the exit code.
 */
export async function main(argv, { log = console.log, error = console.error, env = process.env, deps = {} } = {}) {
  const bad = (msg) => { error(`${msg}\n${USAGE}`); return 2; };
  const p = parseArgs(argv);
  if (p.error) return bad(p.error);
  const { cmd, opts } = p;
  const root = opts.dir ? path.resolve(opts.dir) : harnessRoot(env);
  const ticket = opts.ticket === undefined ? null : wholeNumber(opts.ticket);
  if (opts.ticket !== undefined && !ticket) return bad('--ticket must be a positive whole number');
  if (cmd !== 'status' && !ticket) return bad('--ticket is required');

  if (cmd === 'status') {
    const lines = statusLines(root, ticket);
    log(lines.length ? lines.join('\n') : 'no sandboxes');
    return 0;
  }
  if (cmd === 'cleanup') {
    try { cleanup({ root, ticket }); } catch (e) { error(e.message); return 2; }
    log(`removed the sandbox of ticket ${ticket}`);
    return 0;
  }
  const repo = path.resolve(opts.repo ?? REPO);
  if (cmd === 'prepare') {
    const pr = wholeNumber(opts.pr);
    if (!pr) return bad('--pr must be a positive whole number');
    try {
      const out = prepare({ repo, ticket, pr, root, run: deps.run });
      log(`sandbox ready: ${out.dir} (base ${out.ticket.base.slice(0, 8)}, ${out.ticket.hidden.length} hidden test files)`);
      return 0;
    } catch (e) { error(e.message); return 2; }
  }
  // run-b
  const n = opts.n === undefined ? null : wholeNumber(opts.n);
  if (opts.n !== undefined && !n) return bad('--n must be a positive whole number');
  const maxMinutes = opts['max-minutes'] === undefined ? 180 : Number(opts['max-minutes']);
  if (!(maxMinutes > 0 && maxMinutes <= MAX_MINUTES)) return bad(`--max-minutes must be a number above 0 and at most ${MAX_MINUTES}`);
  const dir = path.join(root, String(ticket));
  if (!existsSync(path.join(dir, 'ticket.json'))) return bad(`no sandbox for ticket ${ticket}: run prepare first`);
  // the deny list and the leak scan cover the checkout that prepare read, unless --repo names another one
  let saved = null;
  try { saved = JSON.parse(readFileSync(path.join(dir, 'ticket.json'), 'utf8'))?.repo; } catch { /* runB reports a bad ticket.json */ }
  const runRepo = opts.repo === undefined && typeof saved === 'string' && saved ? saved : repo;
  let r;
  try {
    r = await runB({
      dir, n, model: opts.model ?? defaultModel(), env, repo: runRepo, maxMinutes,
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
