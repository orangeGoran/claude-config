// suggest.mjs — the empty "find yourself" values of bootstrap.json that the repo can answer.
//
// render.mjs uses it for --gaps, --take, --decline, --line-free and the "gaps" field of --json.
// It reads the repo (package.json, the lockfile, the runner config files) and the test line of
// the machine (through the template check-slot.mjs). It does no work at import time.
// Shapes: references/contracts.md ("pipeline.suggestDeclined", the render.mjs modes).
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as sleepMs } from 'node:timers/promises';
import {
  lineTickets, liveOldSlots, poolDirOf, DEFAULT_STALE_MS, remoteOf,
} from '../templates/core/dot-claude/scripts/check-slot.mjs';

// a dotted answers path (render.mjs has the same helper; no import: render.mjs imports this file)
const getPath = (o, key) => key.split('.').reduce((x, k) => (x && typeof x === 'object' ? x[k] : undefined), o);
const words = (s) => String(s).trim().split(/\s+/).filter(Boolean);
// the marks of check-slot.mjs and the plans (<workers>, <file>, …) are not shell characters
const unmarked = (s) => String(s).replace(/<[a-z-]+>/g, '');
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The shard count that a new `pipeline.shards.full` gets. No file minimum (owner decision 3C):
 * the proof of the upgrade keeps the value only when the parts are faster.
 */
export const SHARD_DEFAULT = 4;

/**
 * The test runners that a suggestion knows, one entry each:
 * `name`; `match(ws)` gives the count of runner words at the start of `ws` (0: not this runner);
 * `workers` and `shard` (the flags with the marks of check-slot.mjs); `limits` (flags that limit the
 * workers already; a flag whose value is the mark `<workers>` is the managed mark, not a limit);
 * `configFiles` (root config file names), `configWords` (words in them that limit the workers);
 * `packageKey` (a package.json key that holds the config); `noPrefix` (runs with no package manager).
 */
export const RUNNERS = [
  {
    name: 'jest',
    match: (ws) => (ws[0] === 'jest' ? 1 : 0),
    workers: '--maxWorkers=<workers>',
    shard: '--shard=<shard>/<shards>',
    limits: ['--maxWorkers', '-w', '--runInBand', '-i'],
    configFiles: /^jest\.config\.[a-z]+$/,
    configWords: ['maxWorkers', 'runInBand'],
    packageKey: 'jest',
  },
  {
    name: 'vitest',
    match: (ws) => (ws[0] !== 'vitest' ? 0 : ws[1] === 'run' ? 2 : 1),
    workers: '--maxWorkers=<workers>',
    shard: '--shard=<shard>/<shards>',
    limits: ['--maxWorkers', '--pool', '--poolOptions', '--no-file-parallelism'],
    configFiles: /^(vitest|vite)\.config\.[a-z]+$/,
    configWords: ['maxWorkers', 'fileParallelism', 'singleThread', 'singleFork', 'maxThreads', 'maxForks', 'poolOptions'],
  },
  {
    name: 'node --test',
    // `node [<node options>] --test`: the runner words run up to and with --test; a word before --test that is
    // not an option is a script path (`node run.mjs --test` gives --test to the script, not to node)
    match: (ws) => {
      const i = ws[0] === 'node' ? ws.indexOf('--test') : -1;
      return i > 0 && ws.slice(1, i).every((w) => w.startsWith('-')) ? i + 1 : 0;
    },
    // Node 20.10 or later
    workers: '--test-concurrency=<workers>',
    shard: '--test-shard=<shard>/<shards>',
    limits: ['--test-concurrency'],
    configFiles: null,
    configWords: [],
    noPrefix: true,
  },
  {
    name: 'playwright test',
    match: (ws) => (ws[0] === 'playwright' && ws[1] === 'test' ? 2 : 0),
    workers: '--workers=<workers>',
    shard: '--shard=<shard>/<shards>',
    limits: ['--workers', '-j'],
    configFiles: /^playwright\.config\.[a-z]+$/,
    configWords: ['workers'],
  },
];

const LOCKFILES = [['pnpm-lock.yaml', 'pnpm exec'], ['package-lock.json', 'npm exec --'], ['yarn.lock', 'yarn']];
const PREFIXES = [['pnpm', 'exec'], ['npm', 'exec', '--']];
const PMS = ['pnpm', 'npm', 'yarn'];
const WRAPPERS = ['tsx', 'ts-node', 'sh', 'bash', 'npx', 'cross-env'];

/** The reason texts of runnerCall() and withFlags(), one place for the code and the tests. */
export const REASONS = {
  prePost: 'the package script has a pre<name> or post<name> step',
  several: 'the script runs several commands',
  shell: 'the script holds a shell character',
  each: 'the script runs the test script of each package',
  wrapper: 'the script calls another script or its own wrapper',
  noRule: 'no rule for this runner (jest, vitest, node --test, playwright test)',
  limits: 'the project limits its workers itself',
  noScript: 'the package script is missing',
  noLockfile: 'no lockfile: the package manager is not known',
  npmOptions: 'the npm command has its own options (npm keeps an option before --, for example --workspace)',
};

/**
 * Reads the facts of the repo that the suggestions need: `{ repo, scripts, jestKey, configs, exec, factsError }`.
 * `scripts` and `jestKey` come from package.json (a file that is not valid JSON gives `scripts: {}` and
 * `factsError: "package.json cannot be read"`); `exec` is the run prefix of the lockfile (`pnpm exec`,
 * `npm exec --`, `yarn`, or null); `configs` maps each root config file of a runner to its text.
 * It reads no tracked-file list and calls no git. It never throws.
 */
export function repoFacts(repo) {
  const facts = { repo, scripts: {}, jestKey: null, configs: {}, exec: null, factsError: null };
  try {
    const file = path.join(repo, 'package.json');
    if (existsSync(file)) {
      try {
        const pkg = JSON.parse(readFileSync(file, 'utf8'));
        if (pkg?.scripts && typeof pkg.scripts === 'object' && !Array.isArray(pkg.scripts)) facts.scripts = pkg.scripts;
        if (pkg?.jest !== undefined) facts.jestKey = pkg.jest;
      } catch {
        facts.factsError = 'package.json cannot be read';
      }
    }
    for (const [lock, exec] of LOCKFILES) if (existsSync(path.join(repo, lock))) { facts.exec = exec; break; }
    let names = [];
    try { names = readdirSync(repo); } catch { names = []; }
    for (const n of names) {
      if (!RUNNERS.some((r) => r.configFiles?.test(n))) continue;
      try { facts.configs[n] = readFileSync(path.join(repo, n), 'utf8'); } catch { /* a folder or a file that is gone */ }
    }
  } catch {
    // never throws: the facts stay as far as they were read
  }
  return facts;
}

// the value of a flag token: `--flag=value` or the next token
const flagValue = (ws, i, flag) => (ws[i].startsWith(flag + '=') ? ws[i].slice(flag.length + 1) : ws[i + 1]);
const isFlag = (tok, flag) => tok === flag || tok.startsWith(flag + '=') || tok.startsWith(flag + '.');

// a limit flag of the runner with a fixed value (a value that is the <workers> mark is managed)
function limitsInWords(runner, ws) {
  for (let i = 0; i < ws.length; i++) {
    const flag = runner.limits.find((f) => isFlag(ws[i], f));
    if (!flag) continue;
    if (flagValue(ws, i, flag) === '<workers>' && !ws[i].startsWith(flag + '.')) continue;
    return true;
  }
  return false;
}

// the config file that `--config <file>`, `--config=<file>` or `-c <file>` names, as text, or null
function namedConfig(ws, repo) {
  for (let i = 0; i < ws.length; i++) {
    let f = null;
    if (ws[i] === '--config' || ws[i] === '-c') f = ws[i + 1];
    else if (ws[i].startsWith('--config=')) f = ws[i].slice('--config='.length);
    if (!f || !repo) continue;
    try { return readFileSync(path.resolve(repo, f), 'utf8'); } catch { return null; }
  }
  return null;
}

function limitsInConfig(runner, ws, facts) {
  if (!runner.configWords.length) return false;
  const texts = Object.entries(facts.configs || {}).filter(([n]) => runner.configFiles?.test(n)).map(([, t]) => t);
  if (runner.packageKey && facts.jestKey !== null && facts.jestKey !== undefined) texts.push(JSON.stringify(facts.jestKey));
  const named = namedConfig(ws, facts.repo);
  if (named !== null) texts.push(named);
  return texts.some((t) => runner.configWords.some((w) => new RegExp(`\\b${escRe(w)}\\b`).test(t)));
}

/**
 * Reads one test command as a runner call. `cmd` `<pm> test`, `<pm> run <name>` or `npm test` (pm: pnpm, npm,
 * yarn) with optional extra arguments (with or without `--`; for npm only after `--`, as npm keeps an option before
 * it) takes the body of that package script and appends the extra arguments; a leading `pnpm exec`, `npm exec --` or `yarn` is taken off and kept as `prefix`.
 * Returns `{ runner, words, rest, prefix }` for one direct call of a known runner, else `{ reason }` (REASONS).
 * Example: `pnpm test -- --ci` with `"test": "jest"` → `{ runner: <jest>, words: ['jest'], rest: ['--ci'], prefix: null }`.
 */
export function runnerCall(cmd, facts) {
  let ws = words(cmd);
  let name = null;
  if (PMS.includes(ws[0]) && (ws[1] === 'test' || (ws[1] === 'run' && ws[2]))) {
    name = ws[1] === 'test' ? 'test' : ws[2];
    let extra = ws.slice(ws[1] === 'test' ? 2 : 3);
    // npm gives the script only the words after --: an option before it is npm's own (--workspace, --silent)
    const end = extra.indexOf('--');
    if (ws[0] === 'npm' && (end < 0 ? extra : extra.slice(0, end)).some((w) => w.startsWith('-'))) return { reason: REASONS.npmOptions };
    if (extra[0] === '--') extra = extra.slice(1);
    if (facts.factsError) return { reason: facts.factsError };
    const body = facts.scripts?.[name];
    if (typeof body !== 'string' || !body.trim()) return { reason: REASONS.noScript };
    if (Object.hasOwn(facts.scripts, `pre${name}`) || Object.hasOwn(facts.scripts, `post${name}`)) return { reason: REASONS.prePost };
    // the body is checked as a text first: a shell operator splits it before the words do
    const text = `${body} ${extra.join(' ')}`.trim();
    const r = textReason(text);
    if (r) return { reason: r };
    ws = words(text);
  } else {
    const r = textReason(String(cmd));
    if (r) return { reason: r };
  }
  // only a package manager call: `node -r <module>` and `jest --filter=<file>` are not "each package"
  if (PMS.includes(ws[0]) && ws.some((w) => ['-r', '--recursive', 'workspaces'].includes(w) || isFlag(w, '--filter'))) return { reason: REASONS.each };
  let prefix = null;
  for (const p of PREFIXES) {
    if (p.every((x, i) => ws[i] === x)) { prefix = p.join(' '); ws = ws.slice(p.length); break; }
  }
  if (!prefix && PMS.includes(ws[0])) {
    // `yarn jest` runs the bin; `yarn <name>`, `pnpm <name>` and `<pm> run …` run another package script
    if (ws[0] === 'yarn' && ws[1] && ws[1] !== 'run' && !Object.hasOwn(facts.scripts || {}, ws[1])) { prefix = 'yarn'; ws = ws.slice(1); }
    else return { reason: REASONS.wrapper };
  }
  const first = ws[0] ?? '';
  const runner = RUNNERS.find((r) => r.match(ws) > 0);
  // `node <script>` (also `node <script> --test`) runs a script of the project
  if ((first === 'node' && !runner) || WRAPPERS.includes(first) || first.includes('/')) return { reason: REASONS.wrapper };
  if (!runner) return { reason: REASONS.noRule };
  const n = runner.match(ws);
  const rest = ws.slice(n);
  // the whole call: a node option before --test (`node --test-concurrency=1 --test`) limits the workers too
  if (limitsInWords(runner, ws) || limitsInConfig(runner, rest, facts)) return { reason: REASONS.limits };
  return { runner, words: ws.slice(0, n), rest, prefix };
}

// the reasons that a plain text search finds: several commands, then a shell character
function textReason(text) {
  // a quote first: `jest -t 'a|b'` holds a | in a quoted argument, not a second command
  if (/["'`]/.test(text)) return REASONS.shell;
  if (/&&|\|\||;|\|/.test(text)) return REASONS.several;
  if (/[;&|<>`$"'\\\n\r]/.test(unmarked(text))) return REASONS.shell;
  return null;
}

/**
 * Builds the suggested command of a runner call: `<exec> <words> [<workers flag>] [<shard flag>] <rest>`.
 * `exec` is the lockfile prefix, else the prefix the command had, else none for `node --test`; a runner that
 * needs one with no known prefix gives `{ reason }`. A `<workers>` mark that the command has stays as it is
 * (moved to the workers place). Returns `{ cmd }` or `{ reason }`.
 * Example: jest, rest `--ci`, pnpm lockfile, { workers: true, shard: true } → `pnpm exec jest --maxWorkers=<workers> --shard=<shard>/<shards> --ci`.
 */
export function withFlags(call, facts, { workers = true, shard = false } = {}) {
  const r = call.runner;
  let exec = '';
  if (!r.noPrefix) {
    exec = facts.exec || call.prefix || '';
    if (!exec) return { reason: REASONS.noLockfile };
  }
  const rest = [...call.rest];
  const add = [];
  // a mark in the runner words (`node --test-concurrency=<workers> --test`) is there already: no second flag
  const inWords = (m) => call.words.some((w) => w.includes(m));
  const i = rest.findIndex((w) => w.includes('<workers>'));
  if (i >= 0) {
    // the flag and its value as two words: keep both
    const from = rest[i] === '<workers>' && i > 0 ? i - 1 : i;
    add.push(...rest.splice(from, i - from + 1));
  } else if (workers && !inWords('<workers>')) add.push(r.workers);
  if (shard && !rest.some((w) => w.includes('<shard>')) && !inWords('<shard>')) add.push(r.shard);
  return { cmd: [exec, ...call.words, ...add, ...rest].filter(Boolean).join(' ') };
}

const NO_WORKERS = 'no <workers> mark: the runner picks its own workers';
const NO_SHARD = 'no <shard> mark: the suite cannot run in parts';
const hasMark = (c, m) => typeof c === 'string' && c.includes(m);
const isSet = (c) => typeof c === 'string' && c.trim() !== '';

// the facts of one findGaps() call that several fields read (computed once)
function context(p, facts) {
  const sc = p?.stack?.commands || {};
  const declined = new Set(Array.isArray(p?.pipeline?.suggestDeclined) ? p.pipeline.suggestDeclined.filter((x) => typeof x === 'string') : []);
  const call = (c) => (facts.factsError ? { reason: facts.factsError } : runnerCall(c, facts));
  const test = isSet(sc.test) ? call(sc.test) : null;
  const e2e = isSet(sc.testE2e) ? call(sc.testE2e) : null;
  const ctx = { p, facts, sc, declined, test, e2e };
  // the unit shards gap: listed only for a direct runner call with no value yet, and not declined (a declined
  // shard value also keeps the shard flag out of the test command suggestion)
  const shardsMissing = isSet(sc.test) && getPath(p, 'pipeline.shards.full') === undefined && Boolean(test?.runner)
    && !declined.has('pipeline.shards.full');
  ctx.shards = null;
  if (shardsMissing) {
    const needCmd = !hasMark(sc.test, '<shard>');
    let reason = null;
    if (needCmd && declined.has('stack.commands.test')) reason = 'needs a <shard> mark in stack.commands.test, which is declined: add the mark by hand';
    else if (needCmd) reason = withFlags(test, facts, { workers: true, shard: true }).reason || null;
    ctx.shards = { suggested: reason ? null : SHARD_DEFAULT, reason, needs: needCmd ? ['stack.commands.test'] : [] };
  }
  return ctx;
}

// a command gap: the suggestion of the call, or its reason
function commandGap(call, facts, opts) {
  if (call.reason) return { suggested: null, reason: call.reason };
  const out = withFlags(call, facts, opts);
  return out.reason ? { suggested: null, reason: out.reason } : { suggested: out.cmd, reason: null };
}

/**
 * The "find yourself" fields that an empty value can get from the repo, in report order. Each entry:
 * `key` (the answers path), `applies(ctx)` (the field is empty in a way that costs time on every run),
 * `effect(ctx)` (the cost in plain words) and `suggest(ctx)` (`{ suggested, reason, needs? }`).
 * `pipeline.unitPaths` is left out: no pipeline step reads it now (`suite-mark.mjs covers full` is not
 * called), so a value saves nothing; one entry here adds it back when a run reads it again.
 */
export const SUGGEST_FIELDS = [
  {
    key: 'stack.commands.test',
    applies: (c) => isSet(c.sc.test) && (!hasMark(c.sc.test, '<workers>') || (c.shards?.suggested != null && !hasMark(c.sc.test, '<shard>'))),
    effect: (c) => (!hasMark(c.sc.test, '<workers>') ? NO_WORKERS : NO_SHARD),
    suggest: (c) => commandGap(c.test, c.facts, { workers: true, shard: c.shards?.suggested != null }),
  },
  {
    key: 'pipeline.shards.full',
    applies: (c) => c.shards !== null,
    effect: () => 'the unit suite is one ticket that waits for the whole suite budget',
    suggest: (c) => c.shards,
  },
  {
    key: 'stack.commands.testScoped',
    applies: (c) => isSet(c.sc.testScoped) && !hasMark(c.sc.testScoped, '<workers>'),
    effect: () => NO_WORKERS,
    suggest: (c) => commandGap(c.facts.factsError ? { reason: c.facts.factsError } : runnerCall(c.sc.testScoped, c.facts), c.facts, { workers: true }),
  },
  {
    key: 'stack.commands.testE2e',
    applies: (c) => isSet(c.sc.testE2e) && !hasMark(c.sc.testE2e, '<workers>'),
    effect: () => NO_WORKERS,
    suggest: (c) => commandGap(c.e2e, c.facts, { workers: true }),
  },
  {
    key: 'pipeline.shards.e2e',
    applies: (c) => isSet(c.sc.testE2e) && getPath(c.p, 'pipeline.shards.e2e') === undefined && Boolean(c.e2e?.runner),
    effect: () => 'the end-to-end suite is one ticket that waits for the whole suite budget',
    suggest: () => ({ suggested: null, reason: 'set it by hand, only when the suite shares no state (no shared database, tenant setup or fixed ports)' }),
  },
  {
    key: 'pipeline.e2ePaths',
    applies: (c) => isSet(c.sc.testE2e) && !(Array.isArray(c.p?.pipeline?.e2ePaths) && c.p.pipeline.e2ePaths.length),
    effect: () => 'the end-to-end suite runs after every change',
    suggest: () => ({ suggested: null, reason: 'list the files the end-to-end tests reach (checklist row)' }),
  },
];

/**
 * Lists the empty "find yourself" values of the answers `p` for the repo `repo`, in SUGGEST_FIELDS order:
 * `[{ key, now, effect, suggested, reason, needs }]`. `suggested` is a value with `reason` null, or null with
 * a `reason`; `needs` names the keys that a --take must take in the same call. A key in
 * `pipeline.suggestDeclined` is left out; a text there that is not a key is ignored. Writes nothing.
 */
export function findGaps(p, repo) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return [];
  const facts = repoFacts(repo);
  const ctx = context(p, facts);
  const out = [];
  for (const f of SUGGEST_FIELDS) {
    if (ctx.declined.has(f.key) || !f.applies(ctx)) continue;
    const s = f.suggest(ctx);
    const now = getPath(p, f.key);
    out.push({ key: f.key, now: now === undefined ? null : now, effect: f.effect(ctx), suggested: s.suggested ?? null, reason: s.reason ?? null, needs: s.needs || [] });
  }
  return out;
}

/** Gives the core count of the machine: os.availableParallelism(), else the CPU count (as check-slot.mjs). */
function machineCores() {
  return Math.max(1, typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length);
}

/**
 * Judges whether the machine is free for a timed test run: `{ free, tickets, load1, cores, remote, why }`.
 * Free: no ticket in the test line, the test workers are off and, unless `ticketsOnly`, the 1-minute load is
 * under a quarter of the cores. `why` names the cause when not free, else null. The load counts only before a
 * timed run: right after a run the 1-minute load still shows that run. Pure.
 * Example: `{ tickets: 0, load1: 4, cores: 14 }` → not free, why "load 4.0 on 14 cores".
 */
export function lineFree({ tickets, load1, cores, remote = false }, { ticketsOnly = false } = {}) {
  let why = null;
  if (remote) why = 'test workers are on: a part can run on another computer';
  else if (tickets > 0) why = `${tickets} ticket${tickets === 1 ? '' : 's'} in the test line`;
  else if (!ticketsOnly && !(load1 < cores / 4)) why = `load ${Number(load1).toFixed(1)} on ${cores} cores`;
  return { free: why === null, tickets, load1, cores, remote: Boolean(remote), why };
}

/**
 * Reads the test line of the machine now and judges it with lineFree(): the live tickets plus the live old
 * slot files of the pool folder (CHECK_SLOT_DIR of `env`), a `remote.json` of running test workers, the
 * 1-minute load and the core count. A read error gives `free: false` with why "the test line cannot be read".
 */
export function lineState(env = process.env, { ticketsOnly = false } = {}) {
  const load1 = os.loadavg()[0];
  const cores = machineCores();
  try {
    const dir = poolDirOf(env);
    const tickets = lineTickets(dir, DEFAULT_STALE_MS).length + liveOldSlots(dir, DEFAULT_STALE_MS);
    const remote = remoteOf(dir) !== null;
    return lineFree({ tickets, load1, cores, remote }, { ticketsOnly });
  } catch {
    return { free: false, tickets: null, load1, cores, remote: false, why: 'the test line cannot be read' };
  }
}

/**
 * Waits up to `waitS` seconds for a free machine: reads the state with `read(env, { ticketsOnly })`, and while it
 * is not free and fewer than `waitS` seconds passed, sleeps `pollS` seconds (at most up to `waitS`) and reads again
 * (one poll = one read).
 * Returns the last state plus `waitedS` (seconds since the start) and `at` (the time of the last read, ms).
 * `now`, `sleep` and `read` are arguments, so a test runs it with no real wait.
 */
export async function waitFree(env = process.env, {
  waitS = 0, ticketsOnly = false, pollS = 30, now = Date.now, sleep = (s) => sleepMs(s * 1000), read = lineState,
} = {}) {
  const start = now();
  let state = read(env, { ticketsOnly });
  let at = now();
  while (!state.free && (at - start) / 1000 < waitS) {
    // the last sleep stops at waitS: the call never runs longer than its wait
    await sleep(Math.min(pollS, waitS - (at - start) / 1000));
    state = read(env, { ticketsOnly });
    at = now();
  }
  return { ...state, waitedS: Math.round((at - start) / 1000), at };
}
