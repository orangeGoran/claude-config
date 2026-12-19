// engines.mjs — the engine helpers of experiment 2: the isolated Codex home and its arguments, the Codex usage readers,
// the read-only and fork arguments of a Claude stage, and the checks of a structured answer. Guide: docs/ab-test.md,
// "Experiment 2".

import { lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, symlinkSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { activeMinutes } from './metrics.mjs';
import { AGENTS_TEXT } from './side-a.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** The paths of the 8 answer schemas of experiment 2 (apps/ab-test/schemas/). */
export const SCHEMAS = Object.freeze({
  findings: path.join(HERE, 'schemas', 'findings.json'),
  recheck: path.join(HERE, 'schemas', 'recheck.json'),
  requirements: path.join(HERE, 'schemas', 'requirements.json'),
  judge2: path.join(HERE, 'schemas', 'judge2.json'),
  confirm: path.join(HERE, 'schemas', 'confirm.json'),
  acceptance: path.join(HERE, 'schemas', 'acceptance.json'),
  triage: path.join(HERE, 'schemas', 'triage.json'),
  wording: path.join(HERE, 'schemas', 'wording.json'),
});

const finite = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * Reads `model` and `model_reasoning_effort` of `<home>/.codex/config.toml` (one regular expression per key, no TOML
 * package). Gives `{ model, effort }`; a missing file or key gives null for that value.
 */
export function codexDefaults(home = os.homedir()) {
  let text = '';
  try { text = readFileSync(path.join(home, '.codex', 'config.toml'), 'utf8'); } catch { /* no config: both null */ }
  const model = text.match(/^model\s*=\s*"([^"]+)"/m)?.[1] ?? null;
  const effort = text.match(/^model_reasoning_effort\s*=\s*"([^"]+)"/m)?.[1] ?? null;
  return { model, effort };
}

const authOf = (realHome) => path.join(realHome, '.codex', 'auth.json');

/**
 * Makes the fresh Codex home `<dir>/codex-home/`. It holds only the symlink `auth.json` → `<realHome>/.codex/auth.json`
 * (the login). The harness never writes the real file. Gives the home path.
 */
export function makeCodexHome(dir, realHome = os.homedir()) {
  const home = path.join(dir, 'codex-home');
  mkdirSync(home, { recursive: true });
  symlinkSync(authOf(realHome), path.join(home, 'auth.json'));
  return home;
}

/** Gives true when `<codexHome>/auth.json` is still a symlink to `<realHome>/.codex/auth.json`. */
export function authLinkOk(codexHome, realHome = os.homedir()) {
  const link = path.join(codexHome, 'auth.json');
  try {
    if (!lstatSync(link).isSymbolicLink()) return false;
    return path.resolve(codexHome, readlinkSync(link)) === authOf(realHome);
  } catch { return false; }
}

/** Gives true for the status of a stage whose login link changed (`failed: codex login changed in <run>`): it stops the chain. */
export const loginChanged = (status) => String(status).startsWith('failed: codex login changed');

/** The line that tells the owner what to do after a changed login link. */
export const LOGIN_HINT = 'check the Codex login: run codex login status';

const modelArgs = ({ model, effort }) => [
  ...(model ? ['-m', model] : []),
  ...(effort ? ['-c', `model_reasoning_effort=${effort}`] : []),
  '-c', 'project_doc_max_bytes=0',
];
const poolArgs = (poolDir) => (poolDir ? ['-c', `sandbox_workspace_write.writable_roots=${JSON.stringify([poolDir])}`] : []);

/**
 * Gives the codex arguments of one stage. The prompt goes on stdin (`-`).
 * - `impl`: `exec -s workspace-write -C <tree> --json`, the model, the effort, no AGENTS.md, the pool folder as a writable root.
 * - `fix`: `exec resume <resume> -`, with the sandbox through `-c sandbox_mode="workspace-write"` (resume has no `-s`),
 *   `approval_policy="never"`, the pool folder, `--json`, the model, the effort and no AGENTS.md.
 * - `review`: only the extra `args` of runCodex() (it adds `exec -s read-only` itself): `--json`, the model, the effort, no AGENTS.md.
 */
export function codexArgs({ mode, model = null, effort = null, tree = null, resume = null, poolDir = null }) {
  if (mode === 'impl') {
    return ['exec', '-s', 'workspace-write', '-C', tree, '--json', ...modelArgs({ model, effort }), ...poolArgs(poolDir), '-'];
  }
  if (mode === 'fix') {
    if (!resume) throw new Error('codexArgs: fix needs the thread id to resume');
    return ['exec', 'resume', resume, '-c', 'sandbox_mode="workspace-write"', '-c', 'approval_policy="never"', ...poolArgs(poolDir),
      '--json', ...modelArgs({ model, effort }), '-'];
  }
  if (mode === 'review') return ['--json', ...modelArgs({ model, effort })];
  throw new Error(`codexArgs: unknown mode ${mode}`);
}

/** Gives the parsed JSON lines of a text (bad lines are skipped). */
const jsonLinesOf = (text) => {
  const out = [];
  for (const raw of String(text ?? '').split('\n')) {
    const t = raw.trim();
    if (!t.startsWith('{')) continue;
    try { out.push(JSON.parse(t)); } catch { /* a half-written line */ }
  }
  return out;
};

/** Gives every `.jsonl` file below `dir` (recursive), sorted. */
const jsonlFiles = (dir) => {
  const out = [];
  let names;
  try { names = readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const d of names) {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) out.push(...jsonlFiles(p));
    else if (d.isFile() && d.name.endsWith('.jsonl')) out.push(p);
  }
  return out.sort();
};

const tsOf = (o) => { const t = Date.parse(o?.timestamp); return Number.isNaN(t) ? null : t; };
const totalOf = (o) => {
  const isCount = o?.payload?.type === 'token_count' || o?.type === 'token_count';
  const u = (o?.payload?.info ?? o?.info)?.total_token_usage;
  return isCount && u && finite(u.total_tokens) ? u.total_tokens : null;
};

/**
 * Gives the Codex usage of one session from the rollouts below `<codexHome>/sessions` (the side A rule of the cumulative
 * `total_token_usage.total_tokens`). Per file: the last total of a line at or after `startMs`, minus the last total
 * before `startMs` (0 when none), so a forked home does not count its copied history. Gives `{ total, activeMin }`:
 * `total` is null when no line at or after the start has a total; `activeMin` is activeMinutes() of the line times at or
 * after the start, with the session as one open span (null with fewer than 2 times).
 */
export function codexRolloutUsage({ codexHome, startMs }) {
  let total = null;
  const points = [];
  for (const file of jsonlFiles(path.join(codexHome, 'sessions'))) {
    let before = 0, after = null;
    for (const o of jsonLinesOf(readFileSync(file, 'utf8'))) {
      const ts = tsOf(o);
      const t = totalOf(o);
      if (ts !== null && ts >= startMs) {
        points.push(ts);
        if (t !== null) after = t;
      } else if (t !== null) before = t;
    }
    if (after !== null) total = (total ?? 0) + Math.max(0, after - before);
  }
  const spans = points.length ? [{ from: Math.min(...points), to: Math.max(...points) }] : [];
  return { total, activeMin: activeMinutes({ points, spans }) };
}

/**
 * Reads the `--json` event stream of a Codex session. Gives `{ threadId, total }`: the `thread_id` of the
 * `thread.started` event, and the `input_tokens` + `output_tokens` of the last `turn.completed` usage (the fallback
 * total when no rollout has a `token_count`); null when missing.
 */
export function codexUsage(jsonlText) {
  let threadId = null, total = null;
  for (const o of jsonLinesOf(jsonlText)) {
    if (o.type === 'thread.started' && typeof o.thread_id === 'string') threadId ??= o.thread_id;
    if (o.type === 'turn.completed' && o.usage && (finite(o.usage.input_tokens) || finite(o.usage.output_tokens))) {
      total = (finite(o.usage.input_tokens) ? o.usage.input_tokens : 0) + (finite(o.usage.output_tokens) ? o.usage.output_tokens : 0);
    }
  }
  return { threadId, total };
}

/** Gives one `{ name: 'Bash', input: { command } }` per `item.completed` command item of a Codex event stream (for leakScan()). */
export function codexToolUses(jsonlText) {
  const out = [];
  for (const o of jsonLinesOf(jsonlText)) {
    const it = o.item;
    if (o.type === 'item.completed' && it?.type === 'command_execution' && typeof it.command === 'string') {
      out.push({ name: 'Bash', input: { command: it.command } });
    }
  }
  return out;
}

/** Gives true when a user message of a rollout below `<codexHome>/sessions` starts with the AGENTS.md text (AGENTS_TEXT). */
export function codexLoadedAgents(codexHome) {
  for (const file of jsonlFiles(path.join(codexHome, 'sessions'))) {
    for (const o of jsonLinesOf(readFileSync(file, 'utf8'))) {
      const p = o?.payload;
      let text = null;
      if (o?.type === 'response_item' && p?.type === 'message' && p.role === 'user' && Array.isArray(p.content)) {
        text = p.content.filter((c) => c?.type === 'input_text').map((c) => String(c.text ?? '')).join('\n');
      } else if (o?.type === 'event_msg' && p?.type === 'user_message') text = String(p.message ?? '');
      if (text !== null && text.trimStart().startsWith(AGENTS_TEXT)) return true;
    }
  }
  return false;
}

/** Splits an argument list into groups: each group starts with a flag (`-x` or `--x`) and holds the values after it. */
const groupsOf = (args) => {
  const out = [];
  for (const a of args) {
    if (String(a).startsWith('-') || !out.length) out.push([a]);
    else out[out.length - 1].push(a);
  }
  return out;
};

/**
 * Gives the claude arguments of a stage from `base` (the claudeArgs() list of side B).
 * - `readonly` (review, recheck, confirm): `--permission-mode default --permission-prompts none` in place of
 *   `acceptEdits`, the allowed tools `Read Glob Grep`, and `Edit Write NotebookEdit Bash` added to the deny list (a deny
 *   wins), so the session cannot change a file.
 * - `fix`: the base flags plus `--resume <resume> --fork-session`, and the `denyMore` rules in the deny list.
 * With `schemaText`, it adds `--json-schema <schemaText>`.
 */
export function claudeStageArgs({ base, mode, schemaText = null, resume = null, denyMore = [] }) {
  if (mode !== 'readonly' && mode !== 'fix') throw new Error(`claudeStageArgs: unknown mode ${mode}`);
  if (mode === 'fix' && !resume) throw new Error('claudeStageArgs: fix needs the session id to resume');
  const out = [];
  for (const g of groupsOf(base)) {
    const [flag, ...vals] = g;
    if (mode === 'readonly' && flag === '--permission-mode') out.push('--permission-mode', 'default', '--permission-prompts', 'none');
    else if (mode === 'readonly' && flag === '--allowedTools') out.push('--allowedTools', 'Read', 'Glob', 'Grep');
    else if (flag === '--disallowedTools') {
      out.push(flag, ...vals, ...(mode === 'readonly' ? ['Edit', 'Write', 'NotebookEdit', 'Bash'] : []), ...denyMore);
    } else out.push(...g);
  }
  if (mode === 'fix') out.push('--resume', resume, '--fork-session');
  if (schemaText) out.push('--json-schema', schemaText);
  return out;
}

/** Gives the first JSON object of a text (from the first `{` that parses), or null. */
const firstJson = (text) => {
  const s = String(text ?? '');
  for (let i = s.indexOf('{'); i >= 0; i = s.indexOf('{', i + 1)) {
    for (let j = s.lastIndexOf('}'); j > i; j = s.lastIndexOf('}', j - 1)) {
      try { const v = JSON.parse(s.slice(i, j + 1)); if (v && typeof v === 'object' && !Array.isArray(v)) return v; } catch { /* try a shorter part */ }
    }
  }
  return null;
};

/**
 * Gives the structured answer of a Claude stream-json log: from the last `result` line, its `structured_output`, else the
 * first JSON object in its `result` text. Null when the log has no result line or no answer.
 */
export function structuredAnswer(logText) {
  const results = jsonLinesOf(logText).filter((o) => o.type === 'result');
  const last = results[results.length - 1];
  if (!last) return null;
  if (last.structured_output && typeof last.structured_output === 'object') return last.structured_output;
  return typeof last.result === 'string' ? firstJson(last.result) : null;
}

const schemaCache = new Map();
const schemaOf = (name) => {
  if (!SCHEMAS[name]) throw new Error(`checkShape: unknown schema ${name}`);
  if (!schemaCache.has(name)) schemaCache.set(name, JSON.parse(readFileSync(SCHEMAS[name], 'utf8')));
  return schemaCache.get(name);
};

const typeOk = (v, t) => (t === 'null' ? v === null
  : t === 'integer' ? Number.isInteger(v)
    : t === 'number' ? finite(v)
      : t === 'array' ? Array.isArray(v)
        : t === 'object' ? v !== null && typeof v === 'object' && !Array.isArray(v)
          : typeof v === t);

// checks `v` against the schema part `s` (a local `$ref`, type, enum, required, properties, additionalProperties false, items)
function walk(v, s, at, errors, root = s) {
  if (typeof s.$ref === 'string' && s.$ref.startsWith('#/')) {
    const target = s.$ref.slice(2).split('/').reduce((o, k) => o?.[k], root);
    if (!target) throw new Error(`checkShape: unknown $ref ${s.$ref}`);
    return walk(v, target, at, errors, root);
  }
  const types = Array.isArray(s.type) ? s.type : s.type ? [s.type] : [];
  if (types.length && !types.some((t) => typeOk(v, t))) { errors.push(`${at}: not ${types.join(' or ')}`); return; }
  if (s.enum && !s.enum.includes(v)) { errors.push(`${at}: ${JSON.stringify(v)} is not one of ${s.enum.join(', ')}`); return; }
  if (typeOk(v, 'object') && s.properties) {
    for (const k of s.required ?? []) if (!(k in v)) errors.push(`${at}.${k}: missing`);
    for (const k of Object.keys(v)) {
      if (s.properties[k]) walk(v[k], s.properties[k], `${at}.${k}`, errors, root);
      else if (s.additionalProperties === false) errors.push(`${at}.${k}: unknown key`);
    }
  }
  if (Array.isArray(v) && s.items) v.forEach((x, i) => walk(x, s.items, `${at}[${i}]`, errors, root));
}

/**
 * Checks an answer against one of the 8 schemas of SCHEMAS (`schemaName`): the types, the required keys, the enum values
 * and no unknown key. Gives the list of errors (empty: the shape is right).
 */
export function checkShape(answer, schemaName) {
  const errors = [];
  walk(answer, schemaOf(schemaName), '$', errors);
  return errors;
}

/**
 * Checks that an answer covers its ids (the rule "Answers must cover their ids exactly once").
 * `kind`: `judge` (the `requirements[].id` against the requirement ids), `recheck` (the `items[].id` against the merged
 * finding ids), `confirm`, `triage` or `wording` (the `items[].index` against the defect or failure indexes), or `acceptance` (the ids
 * of all `files[].covers` lists and of `untestable[].id` against the requirement ids; a repeat is fine there, so
 * `repeated` stays empty). Gives `{ missing, repeated, unknown }`.
 */
export function checkCoverage(answer, kind, ids) {
  const indexes = () => (answer?.items ?? []).map((r) => r?.index);
  const listOf = { judge: () => (answer?.requirements ?? []).map((r) => r?.id), recheck: () => (answer?.items ?? []).map((r) => r?.id),
    confirm: indexes, triage: indexes, wording: indexes,
    acceptance: () => [...(answer?.files ?? []).flatMap((f) => (Array.isArray(f?.covers) ? f.covers : [])),
      ...(answer?.untestable ?? []).map((u) => u?.id)] }[kind];
  if (!listOf) throw new Error(`checkCoverage: unknown kind ${kind}`);
  const repeatOk = kind === 'acceptance';
  const got = listOf();
  const want = new Set(ids);
  const seen = new Set(), repeated = [], unknown = [];
  for (const id of got) {
    if (!want.has(id)) { if (!unknown.includes(id)) unknown.push(id); continue; }
    if (seen.has(id)) { if (!repeatOk && !repeated.includes(id)) repeated.push(id); continue; }
    seen.add(id);
  }
  return { missing: [...want].filter((id) => !seen.has(id)), repeated, unknown };
}

/** Gives true when a checkCoverage() result has no missing, repeated or unknown id. */
export const coverageOk = (c) => !c.missing.length && !c.repeated.length && !c.unknown.length;

/** Gives the id text of a checkCoverage() result for the status `failed: bad answer (<ids>)`. */
export const coverageText = (c) => [
  ...c.missing.map((id) => `missing ${id}`), ...c.repeated.map((id) => `repeated ${id}`), ...c.unknown.map((id) => `unknown ${id}`),
].join(', ');
