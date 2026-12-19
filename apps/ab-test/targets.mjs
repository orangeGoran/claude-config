// targets.mjs — the local targets file of the A/B test harness: other repos (with real paths) that the harness runs on.
// The file lives at <harness root>/targets.json, outside the repo. Guide: docs/ab-test.md, section "Targets".

import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { TEST_PATH, GIT_OPTS, defaultRun, wholeNumber } from './sandbox.mjs';

/** Gives the path of the targets file of the harness root `root`. */
export function targetsFile(root) {
  return path.join(root, 'targets.json');
}

/** An env name that looks like a secret: the targets file must not pass it to B, the setup or the judge. */
export const SECRET_NAME = /TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL|API_?KEY|ACCESS_?KEY|PRIVATE|(^|_)(AUTH|KEY)(_|$)/i;

/** The env names that the harness sets itself: a target cannot set or copy them. Names that start with `CHECK_SLOT_` are refused too. */
export const RESERVED_NAMES = ['HOME', 'PATH', 'AB_RUN', 'USER', 'LOGNAME', 'SHELL', 'TMPDIR', 'npm_config_store_dir'];

const KEY = /^[a-z][a-z0-9-]{0,30}$/;
const REFUSED_KEYS = ['report', 'judge'];
const SLUG = /^[0-9]{8}-[0-9]{6}-[a-z0-9-]+$/;
const SUITES = ['one', 'e2e', 'full'];
const FORMATS = ['jest-json', 'tap'];

/**
 * The judge rule of phase 1: each hidden `.test.mjs` or `.selftest.mjs` file (RUNNABLE_TEST of judge.mjs) runs as one
 * node --test file with TAP output; the other hidden files (helpers, fixtures) are support files.
 */
export const DEFAULT_JUDGE = [{ match: '\\.(test|selftest)\\.mjs$', suite: 'one', args: ['--test-reporter=tap'], format: 'tap' }];

/** The highest `setupMinutes`: a longer setTimeout delay (above 2^31 - 1 ms) fires at once. */
export const MAX_SETUP_MINUTES = Math.floor((2 ** 31 - 1) / 60000);

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isAbs = (v) => typeof v === 'string' && v !== '' && path.isAbsolute(v);
const isStrings = (v, nonEmpty) => Array.isArray(v) && (!nonEmpty || v.length > 0) && v.every((s) => typeof s === 'string' && s !== '');
const compiles = (v) => { try { new RegExp(v); return true; } catch { return false; } };

/** Gives the reason why `name` cannot be an env name of a target, or null when it can. */
const badEnvName = (name) => {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) return 'not an env name';
  if (SECRET_NAME.test(name)) return 'looks like a secret';
  if (RESERVED_NAMES.includes(name) || name.startsWith('CHECK_SLOT_')) return 'is set by the harness';
  return null;
};

/** Checks one target `t` of the key `key` and gives it with the defaults filled. Throws `targets.json: <key>.<field>: <why>`. */
function checkTarget(key, t) {
  const bad = (field, why) => { throw new Error(`targets.json: ${key}.${field}: ${why}`); };
  if (!KEY.test(key) || REFUSED_KEYS.includes(key)) throw new Error(`targets.json: ${key}: the key must match ${KEY.source} and must not be ${REFUSED_KEYS.join(' or ')}`);
  if (!isObject(t)) throw new Error(`targets.json: ${key}: must be an object`);
  if (!isAbs(t.root)) bad('root', 'must be an absolute path');
  for (const f of ['node', 'store']) if (t[f] != null && !isAbs(t[f])) bad(f, 'must be an absolute path or null');
  const out = {
    key,
    root: t.root,
    node: t.node ?? null,
    store: t.store ?? null,
    setup: t.setup ?? [],
    setupMinutes: t.setupMinutes ?? 15,
    testPattern: t.testPattern ?? TEST_PATH.source,
    judge: t.judge ?? DEFAULT_JUDGE,
    env: t.env ?? {},
    envKeys: t.envKeys ?? [],
    deny: t.deny ?? [],
    probe: t.probe ?? [['node', '-v']],
    tickets: t.tickets ?? [],
  };
  for (const f of ['setup', 'probe']) {
    if (!Array.isArray(out[f])) bad(f, 'must be a list of commands');
    out[f].forEach((c, i) => { if (!isStrings(c, true)) bad(`${f}[${i}]`, 'must be a non-empty list of strings'); });
  }
  if (typeof out.setupMinutes !== 'number' || !Number.isFinite(out.setupMinutes) || out.setupMinutes <= 0 || out.setupMinutes > MAX_SETUP_MINUTES) bad('setupMinutes', `must be a number above 0 and at most ${MAX_SETUP_MINUTES}`);
  if (typeof out.testPattern !== 'string' || !compiles(out.testPattern)) bad('testPattern', 'must be a regular expression text');
  if (!Array.isArray(out.judge)) bad('judge', 'must be a list of rules');
  out.judge = out.judge.map((r, i) => {
    if (!isObject(r)) bad(`judge[${i}]`, 'must be an object');
    if (typeof r.match !== 'string' || !compiles(r.match)) bad(`judge[${i}].match`, 'must be a regular expression text');
    if (!SUITES.includes(r.suite)) bad(`judge[${i}].suite`, `must be one of ${SUITES.join(', ')}`);
    if (!FORMATS.includes(r.format)) bad(`judge[${i}].format`, `must be one of ${FORMATS.join(', ')}`);
    const args = r.args ?? [];
    if (!isStrings(args, false)) bad(`judge[${i}].args`, 'must be a list of strings');
    return { match: r.match, suite: r.suite, args, format: r.format };
  });
  if (!isObject(out.env)) bad('env', 'must be an object of names and values');
  for (const [name, value] of Object.entries(out.env)) {
    const why = badEnvName(name);
    if (why) bad(`env.${name}`, why);
    if (typeof value !== 'string') bad(`env.${name}`, 'must be a string');
  }
  if (!isStrings(out.envKeys, false)) bad('envKeys', 'must be a list of names');
  for (const name of out.envKeys) { const why = badEnvName(name); if (why) bad(`envKeys.${name}`, why); }
  if (!Array.isArray(out.deny)) bad('deny', 'must be a list of absolute paths');
  out.deny.forEach((p, i) => { if (!isAbs(p)) bad(`deny[${i}]`, 'must be an absolute path'); });
  if (!Array.isArray(out.tickets)) bad('tickets', 'must be a list');
  out.tickets = out.tickets.map((x, i) => {
    if (!isObject(x)) bad(`tickets[${i}]`, 'must be an object');
    const pr = wholeNumber(x.pr);
    if (!pr || typeof x.pr !== 'number') bad(`tickets[${i}].pr`, 'must be a positive whole number');
    if (typeof x.slug !== 'string' || !SLUG.test(x.slug)) bad(`tickets[${i}].slug`, `must match ${SLUG.source}`);
    return { pr, slug: x.slug };
  });
  if (t.acceptance !== undefined) out.acceptance = checkAcceptance(t.acceptance, bad);
  out.checks = checkChecks(t.checks ?? [], bad);
  const rules = t.rules ?? [];
  if (!isStrings(rules, false) || rules.some((r) => !r.trim() || r.length > MAX_RULE)) bad('rules', `must be a list of texts of 1 to ${MAX_RULE} characters`);
  out.rules = [...rules];
  return out;
}

/** The longest label of a script check and the longest hard rule text of a target. */
export const MAX_LABEL = 40;
export const MAX_RULE = 500;

/**
 * Checks the optional `checks` field of a target (the script checks of each result): a list of `{ label, command, paths?,
 * needs? }`. `label`: 1 to MAX_LABEL characters, unique in the list. `command`: a non-empty list of strings. `paths`: a list
 * of regular expression texts; the check runs only when a changed file of the result matches one. `needs`: a command (a
 * non-empty list of strings) that must pass before the check runs, else the check is `not run`. `bad(field, why)` throws.
 * Gives the list with `paths` and `needs` filled (`[]`, null).
 * Example: `{ label: 'migrations', command: ['pnpm', 'migration:check'], paths: ['\\.entity\\.ts$'], needs: ['node', 'db-up.mjs'] }`.
 */
function checkChecks(checks, bad) {
  if (!Array.isArray(checks)) bad('checks', 'must be a list of checks');
  const labels = new Set();
  return checks.map((c, i) => {
    if (!isObject(c)) bad(`checks[${i}]`, 'must be an object');
    if (typeof c.label !== 'string' || !c.label.trim() || c.label.length > MAX_LABEL) bad(`checks[${i}].label`, `must be a text of 1 to ${MAX_LABEL} characters`);
    if (labels.has(c.label)) bad(`checks[${i}].label`, `${c.label} is used twice`);
    labels.add(c.label);
    if (!isStrings(c.command, true)) bad(`checks[${i}].command`, 'must be a non-empty list of strings');
    const paths = c.paths ?? [];
    if (!Array.isArray(paths) || paths.some((p) => typeof p !== 'string' || !p || !compiles(p))) bad(`checks[${i}].paths`, 'must be a list of regular expression texts');
    const needs = c.needs ?? null;
    if (needs !== null && !isStrings(needs, true)) bad(`checks[${i}].needs`, 'must be a non-empty list of strings or null');
    return { label: c.label, command: [...c.command], paths: [...paths], needs: needs && [...needs] };
  });
}

/** The longest framework text and suffix of the `acceptance` field of a target. */
export const MAX_FRAMEWORK = 300;
export const MAX_SUFFIX = 20;

/**
 * Checks the optional `acceptance` field of a target (judge v3 on a target): `{ framework: <text, 1 to MAX_FRAMEWORK
 * characters>, suffixes: [<text that starts with ".", at most MAX_SUFFIX characters, no "/">, at least one] }`. `bad(field,
 * why)` throws. Gives `{ framework, suffixes }`.
 * Example: `{ framework: 'Jest 30 with ts-jest', suffixes: ['.spec.ts', '.e2e-spec.ts'] }`.
 */
function checkAcceptance(a, bad) {
  if (!isObject(a)) bad('acceptance', 'must be an object');
  if (typeof a.framework !== 'string' || !a.framework.trim() || a.framework.length > MAX_FRAMEWORK) bad('acceptance.framework', `must be a text of 1 to ${MAX_FRAMEWORK} characters`);
  if (!Array.isArray(a.suffixes) || !a.suffixes.length) bad('acceptance.suffixes', 'must be a non-empty list');
  a.suffixes.forEach((s, i) => {
    if (typeof s !== 'string' || !s.startsWith('.') || s.length < 2 || s.length > MAX_SUFFIX || s.includes('/')) {
      bad(`acceptance.suffixes[${i}]`, `must start with "." and have at most ${MAX_SUFFIX} characters and no "/"`);
    }
  });
  return { framework: a.framework, suffixes: [...a.suffixes] };
}

/**
 * Reads and checks the targets file of the harness root `root` and fills the defaults of each target.
 * Gives `{ targets, file, missing }`; a missing file gives `{ targets: {}, file, missing: true }`.
 * A bad file throws `targets.json: <key>.<field>: <why>`.
 * Example: `{ "targets": { "web": { "root": "/Users/ana/Workspace/shop-web" } } }` → `targets.web.setupMinutes` 15.
 */
export function readTargets(root) {
  const file = targetsFile(root);
  if (!existsSync(file)) return { targets: {}, file, missing: true };
  let data;
  try { data = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { throw new Error(`targets.json: not valid JSON: ${e.message}`); }
  if (!isObject(data) || !isObject(data.targets)) throw new Error('targets.json: targets: must be an object of targets');
  const targets = {};
  for (const [key, t] of Object.entries(data.targets)) targets[key] = checkTarget(key, t);
  return { targets, file, missing: false };
}

/** Gives the filled target `key` of the targets file of `root`, or throws `no target <key> in <file>` (or the error of a bad file). */
export function targetOf(root, key) {
  const { targets, file } = readTargets(root);
  if (!Object.hasOwn(targets, key)) throw new Error(`no target ${key} in ${file}`);
  return targets[key];
}

const firstLine = (text) => String(text ?? '').trim().split('\n')[0] ?? '';

/**
 * Checks each target of the targets file of `root` before a run: the root folder, `origin/HEAD` of its repo, each probe
 * command (run in the root with the env of `envFor({ env, home, mark: 'probe', target })`, a new temp HOME), the judge rule
 * count, the ticket count, the script check count and the hard rule count. `run` is the command runner. Gives `{ ok, lines }`; `ok` is false for a missing file, a bad
 * file, a file with no targets or any failed item.
 */
export function checkTargets({ root, env = process.env, run = defaultRun, envFor }) {
  const lines = [];
  let data;
  try { data = readTargets(root); } catch (e) { return { ok: false, lines: [e.message] }; }
  if (data.missing) return { ok: false, lines: [`no targets file: ${data.file}`] };
  const keys = Object.keys(data.targets);
  if (!keys.length) return { ok: false, lines: [`no targets in ${data.file}`] };
  let ok = true;
  const fail = (line) => { ok = false; lines.push(`${line}  FAILED`); };
  for (const key of keys) {
    const t = data.targets[key];
    let isDir = false;
    try { isDir = statSync(t.root).isDirectory(); } catch { /* missing */ }
    if (!isDir) { fail(`${key}: root ${t.root} not found`); continue; }
    lines.push(`${key}: root ${t.root} found`);
    const head = run('git', [...GIT_OPTS, '-C', t.root, 'rev-parse', '--verify', '-q', 'origin/HEAD']);
    if (!head || head.error || head.status !== 0) fail(`${key}: origin/HEAD not readable`);
    else lines.push(`${key}: origin/HEAD ${firstLine(head.stdout).slice(0, 8)}`);
    const home = mkdtempSync(path.join(os.tmpdir(), 'ab-probe-'));
    try {
      const probeEnv = envFor({ env, home, mark: 'probe', target: t });
      for (const [cmd, ...args] of t.probe) {
        const r = run(cmd, args, { cwd: t.root, env: probeEnv });
        const label = [cmd, ...args].join(' ');
        if (!r || r.error || r.status !== 0) fail(`${key}: ${label} → ${r?.error ? (r.error.code || r.error.message) : firstLine(r?.stderr) || `exit ${r?.status}`}`);
        else lines.push(`${key}: ${label} → ${firstLine(r.stdout)}`);
      }
    } finally { rmSync(home, { recursive: true, force: true }); }
    const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
    lines.push(`${key}: ${count(t.judge.length, 'judge rule')}, ${count(t.tickets.length, 'ticket')}, ${count(t.checks.length, 'check')}, ${count(t.rules.length, 'hard rule')}`);
  }
  return { ok, lines };
}
