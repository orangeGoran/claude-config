// metrics.mjs — the metrics of one A/B test run: Claude usage of its stream-json log (through run-usage.mjs), errors,
// retries, the prompt count rule, AGENTS.md reads, the leak scan, the diff counts and the metrics.json writer.
// Guide: docs/ab-test.md, "metrics.json".

import { createHash } from 'node:crypto';
import { realpathSync, renameSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseLog, loadSubagents, phaseRows, applyCosts } from '../../.claude/scripts/run-usage.mjs';
import { defaultRun, GIT_OPTS, NO_DIFF_CMDS } from './sandbox.mjs';

/** The Bash commands that a plain session runs with no permission prompt (a command that starts with one, then a space or the end). */
export const READ_ONLY = ['ls', 'cat', 'head', 'tail', 'wc', 'grep', 'rg', 'find', 'git status', 'git diff', 'git log', 'git show'];

/** The text of the prompt count rule, written into metrics.json `interactions.rule`. */
export const PROMPT_RULE = 'Bash calls that are compound or not read-only, plus 1 when the run edits a file';

const LEAK_LINES = 20;

/**
 * The longest gap (ms) between two events that counts in full as active time: 10 min. It copies the GAP_CAP_MS rule of
 * `phaseRows()` in .claude/scripts/run-usage.mjs (which does not export it).
 */
export const ACTIVE_GAP_MS = 10 * 60 * 1000;

/**
 * Reads the activity of a stream-json log. Gives `{ points, spans }`: `points` are the `timestamp` values (ms) of the
 * lines that have one; `spans` are the open tool calls, one `{ from, to }` per `tool_use` id from its line to the line of
 * the `tool_result` with that `tool_use_id`. A call that is still open at the next `system` `init` line (a resume) ends at
 * the last timestamp before that line. A call with no result line gives no span.
 */
export function logActivity(logText) {
  const points = [], spans = [];
  const open = new Map();
  let last = null;
  for (const raw of String(logText ?? '').split('\n')) {
    const t = raw.trim();
    if (!t.startsWith('{')) continue;
    let o;
    try { o = JSON.parse(t); } catch { continue; }
    if (!o || typeof o !== 'object') continue;
    const parsed = typeof o.timestamp === 'string' ? Date.parse(o.timestamp) : NaN;
    const ts = Number.isFinite(parsed) ? parsed : null;
    if (o.type === 'system' && o.subtype === 'init') {
      // close the open calls at the last timestamp before this line: the init time itself ends the pause, not the call
      for (const from of open.values()) if (last !== null && last >= from) spans.push({ from, to: last });
      open.clear();
      if (ts !== null) { points.push(ts); last = ts; }
      continue;
    }
    if (ts !== null) { points.push(ts); last = ts; }
    const content = Array.isArray(o.message?.content) ? o.message.content : [];
    const at = ts ?? last;
    for (const c of content) {
      if (o.type === 'assistant' && c?.type === 'tool_use' && c.id && at !== null) open.set(c.id, at);
      if (o.type === 'user' && c?.type === 'tool_result' && open.has(c.tool_use_id)) {
        const from = open.get(c.tool_use_id);
        open.delete(c.tool_use_id);
        if (at !== null && at >= from) spans.push({ from, to: at });
      }
    }
  }
  return { points, spans };
}

/**
 * Gives the active minutes of a set of time points (ms) and open spans (`{ from, to }`, ms), or null with fewer than 2
 * different points. The start and the end of each span are points too. Each gap between two sorted points counts in full when one
 * span covers it, else up to `capMs` (the run-usage rule: a pause counts at most 10 min).
 * Example: points 0, 5 min and 45 min → 15; the same with a span from 5 to 45 min → 45.
 */
export function activeMinutes({ points = [], spans = [] } = {}, capMs = ACTIVE_GAP_MS) {
  const ok = (v) => typeof v === 'number' && Number.isFinite(v);
  const good = (spans || []).filter((s) => ok(s?.from) && ok(s?.to) && s.to >= s.from);
  // distinct points: one timestamp with a zero-length span is still one point (null, not 0)
  const all = [...new Set([...(points || []).filter(ok), ...good.flatMap((s) => [s.from, s.to])])].sort((a, b) => a - b);
  if (all.length < 2) return null;
  let ms = 0;
  for (let i = 1; i < all.length; i++) {
    const a = all[i - 1], b = all[i], gap = b - a;
    if (gap <= 0) continue;
    ms += good.some((s) => s.from <= a && s.to >= b) ? gap : Math.min(gap, capMs);
  }
  return ms / 60000;
}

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
 * Gives the real form of the absolute path `p`: the longest prefix of `p` that exists now is replaced by its real path
 * (realpathSync.native, so a symlink and a `..` after it resolve as the system does), then the rest is joined as text.
 * Example: `<tree>/link/../ticket.json` with `link` → `/outside/dir` gives `/outside/ticket.json`.
 */
export function resolveReal(p) {
  const segs = String(p).split('/');
  for (let i = segs.length; i > 1; i--) {
    const pre = segs.slice(0, i).join('/') || '/';
    let real;
    // the native call: the JS realpathSync() first joins `link/..` as text, so it would not follow the link
    try { real = realpathSync.native(pre); } catch { continue; }
    return path.resolve(real, ...segs.slice(i));
  }
  return path.resolve(String(p));
}

/** Gives the path, its real path and its resolveReal() form, each with no trailing `/` and once. */
const pathForms = (p) => {
  if (!p) return [];
  const s = new Set([String(p).replace(/\/+$/, '') || '/']);
  try { s.add(realpathSync(p)); } catch { /* a missing folder */ }
  s.add(resolveReal(p));
  return [...s];
};

/**
 * Gives the needles of the leak scan. `anywhere`: tests on the whole tool input — the main checkout's path (and its real path),
 * the path of each other worktree of it in `others` (and its real path), `#<pr>`, `pull/<pr>`, `pr view <pr>`, the sandbox's
 * absolute path (and its real path) when it does not go on to `/<ownDir>` (for example `<sandbox>/ticket.json`), and the
 * folder of another run or stage of the sandbox (`runs/<a|b|x|c1-c4>-<k>/` that is not `own`, and `reviews/<snap>-<engine>/` or
 * `rechecks/<fix>-<engine>/`, also with `.try-<k>`, that is not `ownDir`). `ownDir` is the session's own folder relative to the sandbox (default
 * `runs/<own>`; a review session gives `reviews/<snap>-<engine>`). `tree` is the run tree: a path with a `..` segment is
 * resolved against it (see leakScan()); with no `tree`, every `..` path is a hit. `starts` (absolute folders, default `[]`)
 * are more folders where a call can start (the `code/` folder of a Codex review or recheck), and `inputs` (file names,
 * default `[]`) are the stage's own input files: leakScan() clears a `..` hit only for these names (see leakScan()).
 */
export function leakNeedles({ repo, pr, sandbox, own, others = [], tree = null, ownDir = own ? `runs/${own}` : null, starts = [], inputs = [] }) {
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
    const ownPart = ownDir ? `(?!/${escapeRe(ownDir)}(?![\\w.-]))` : '';
    for (const s of realSet(sandbox)) {
      const re = new RegExp(s + '(?![\\w.-])' + ownPart);
      anywhere.push({ name: 'sandbox', hit: (t) => re.test(t) });
    }
  }
  if (pr) {
    const re = new RegExp(`(#|pull/|pr view )${pr}(?!\\d)`);
    anywhere.push({ name: 'pr', hit: (s) => re.test(s) });
  }
  anywhere.push({ name: 'other run', hit: (s) => [...s.matchAll(/runs\/((?:a|b|x|c[1-4])-\d+)\//g)].some((m) => m[1] !== own)
    // only the stage folder names of the sandbox (`<snap>-<engine>`, `<fix>-<engine>`, with an optional `.try-<k>`): a
    // `reviews/` or `rechecks/` folder of the project itself (`src/reviews/list/`) is not a hit
    || [...s.matchAll(/(?:^|[^\w.-])((?:reviews|rechecks)\/(?:b|x|c[1-4])-\d+-(?:claude|codex)(?:\.try-\d+)?)\//g)].some((m) => m[1] !== ownDir) });
  return { anywhere, sandbox, own, ownDir, tree, trees: pathForms(tree), sandboxes: pathForms(sandbox), starts: starts.flatMap(pathForms), inputs };
}

/**
 * The input files that a stage writes next to its start folders: runReview() (`reviews`) and runRecheck() (`rechecks`)
 * into their stage folder; writeSuite() (`writer`), triageFailures() (`triage`) and checkWordingFailures() (`wording`) of
 * judge3.mjs into their temp folder.
 */
export const STAGE_INPUTS = Object.freeze({
  reviews: ['plan.md', 'change.patch'], rechecks: ['findings.json', 'fixer-notes.md', 'fix.patch'],
  writer: ['plan.md', 'requirements.json'], triage: ['plan.md', 'failures.json'], wording: ['plan.md', 'failures.json'],
});

/**
 * The start folders of a Codex stage, below its tree: a Codex session can run its calls from each of them. The wording
 * check has one folder per result label (`r1` to `r5`: judge3 scores at most 5 results with a wording failure).
 */
export const STAGE_STARTS = Object.freeze({
  reviews: ['code'], rechecks: ['code'], writer: ['base'], triage: ['code', 'tests'], wording: ['tests', 'r1', 'r2', 'r3', 'r4', 'r5'],
});

/**
 * The tree of a judge v3 stage whose metrics.json records no `tree` (a result from before the field): a folder that does
 * not exist, with a name longer than a `mkdtemp('ab-v3-')` name, so no real temp folder has it.
 */
export const V3_STAND_IN = path.join(os.tmpdir(), 'ab-v3-rescan-stand-in');

const RUN_NAME = /^runs\/((?:a|b|x|c[1-4])-\d+)$/;
const STAGE_NAME = /^(reviews|rechecks)\/(?:b|x|c[1-4])-\d+-(claude|codex)$/;
const V3_STAGE = /^judge\/v3\/(claude|codex)(-triage|-wording)?$/;

/**
 * Gives the leakNeedles() of one experiment 2 stage by its folder name relative to the sandbox. A run `runs/<own>` gets
 * its tree `runs/<own>/tree`. A review or recheck stage (`reviews/<x>`, `rechecks/<x>`) gets the stage folder as its tree
 * and `ownDir`; a Codex stage (`<x>` ends in `-codex`) also gets the start folder `<stage>/code` and the STAGE_INPUTS of its
 * kind. A judge v3 stage (`judge/v3/<engine>` writer, `judge/v3/<suite>-triage`, `judge/v3/<suite>-wording`; a triage
 * and a wording check run on the other engine than their suite) gets `tree` (its temp folder; default V3_STAND_IN) and
 * its name as `ownDir`; a Codex stage also gets the STAGE_STARTS of its kind below the tree and its STAGE_INPUTS. Only
 * this branch reads `tree`. Any other name throws. Examples: `reviews/b-1-codex` → tree `<sandbox>/reviews/b-1-codex`,
 * starts `[<sandbox>/reviews/b-1-codex/code]`, inputs `['plan.md', 'change.patch']`; `judge/v3/codex` → starts
 * `[<tree>/base]`, inputs `['plan.md', 'requirements.json']`.
 */
export function stageNeedles({ repo, pr, sandbox, name, others = [], tree = null }) {
  const run = RUN_NAME.exec(String(name));
  if (run) return leakNeedles({ repo, pr, sandbox, own: run[1], others, tree: path.join(sandbox, 'runs', run[1], 'tree') });
  const v3 = V3_STAGE.exec(String(name));
  if (v3) {
    const kind = v3[2] === '-triage' ? 'triage' : v3[2] === '-wording' ? 'wording' : 'writer';
    const engine = kind === 'writer' ? v3[1] : v3[1] === 'claude' ? 'codex' : 'claude';
    const root = tree ?? V3_STAND_IN;
    const codex = engine === 'codex';
    return leakNeedles({
      repo, pr, sandbox, own: null, ownDir: name, others, tree: root,
      starts: codex ? STAGE_STARTS[kind].map((s) => path.join(root, s)) : [], inputs: codex ? [...STAGE_INPUTS[kind]] : [],
    });
  }
  const stage = STAGE_NAME.exec(String(name));
  if (!stage) throw new Error(`${name} is not a run or stage folder`);
  const codex = stage[2] === 'codex';
  const stageDir = path.join(sandbox, name);
  return leakNeedles({
    repo, pr, sandbox, own: null, ownDir: name, others, tree: stageDir,
    starts: codex ? STAGE_STARTS[stage[1]].map((s) => path.join(stageDir, s)) : [], inputs: codex ? [...STAGE_INPUTS[stage[1]]] : [],
  });
}

/**
 * Splits shell text into simple commands: `[{ words, heredocs, scope, from? }]`; `from` is the command whose output a pipe
 * gives to this one (`a | b`: `b.from` is `a`); `scope` is the list of ids of the subshells (`( … )`, `$( … )`, a backtick
 * pair) that hold the command, outermost first. Words split at spaces and tabs; `;`, `&`, `|`, `(`, `)`,
 * a backtick, `$(` and a new line end a command (`>&`, `<&` and `&>` are redirections); `<` and `>` end a word. Quotes and a backslash join text into one word (in
 * double quotes a backslash stays, except before `"`, `\`, `$` and a backtick). A `#` at a word start is a comment. A heredoc
 * (`<<WORD`, `<<-WORD`, `<<'WORD'`, `<<"WORD"`) gives its body (the lines up to the line `WORD`; leading tabs are
 * stripped for `<<-`) to the command that holds it.
 */
export function shellCommands(text) {
  const s = String(text ?? '');
  const cmds = [], pending = [], stack = [];
  let cur = { words: [], heredocs: [] }, word = null, i = 0, gid = 0;
  const add = (t) => { word = (word ?? '') + t; };
  const endWord = () => { if (word !== null) { cur.words.push(word); word = null; } };
  const endCmd = () => {
    endWord();
    if (cur.words.length) { cur.scope = stack.map((g) => g.id); cmds.push(cur); }
    cur = { words: [], heredocs: [] };
  };
  while (i < s.length) {
    const c = s[i];
    if (c === '\\') {
      if (s[i + 1] === '\n') { i += 2; continue; }
      add(s[i + 1] ?? ''); i += 2; continue;
    }
    if (c === "'") {
      const j = s.indexOf("'", i + 1), end = j < 0 ? s.length : j;
      add(s.slice(i + 1, end)); i = end + 1; continue;
    }
    if (c === '"') {
      let j = i + 1, t = '';
      while (j < s.length && s[j] !== '"') {
        if (s[j] === '\\' && '"\\$`'.includes(s[j + 1] ?? 'x')) { t += s[j + 1]; j += 2; } else { t += s[j]; j++; }
      }
      add(t); i = j + 1; continue;
    }
    if (c === '\n') {
      endCmd(); i++;
      for (const h of pending) {
        const lines = [];
        while (i < s.length) {
          let e = s.indexOf('\n', i);
          if (e < 0) e = s.length;
          const line = s.slice(i, e);
          i = e + 1;
          if ((h.strip ? line.replace(/^\t+/, '') : line) === h.delim) break;
          lines.push(line);
        }
        h.cmd.heredocs.push(lines.join('\n'));
      }
      pending.length = 0;
      continue;
    }
    if (c === '<' && s[i + 1] === '<') {
      endWord();
      if (s[i + 2] === '<') { i += 3; continue; }   // a here-string: the next word is plain text
      i += 2;
      const strip = s[i] === '-';
      if (strip) i++;
      while (s[i] === ' ' || s[i] === '\t') i++;
      let delim = '';
      while (i < s.length && !' \t\n;&|()<>'.includes(s[i])) {
        if (s[i] === "'" || s[i] === '"') {
          const q = s[i], j = s.indexOf(q, i + 1), end = j < 0 ? s.length : j;
          delim += s.slice(i + 1, end); i = end + 1;
        } else if (s[i] === '\\') { delim += s[i + 1] ?? ''; i += 2; } else { delim += s[i]; i++; }
      }
      if (delim) pending.push({ delim, strip, cmd: cur });
      continue;
    }
    if (c === ' ' || c === '\t' || c === '\r') { endWord(); i++; continue; }
    if (c === '$' && s[i + 1] === '(') { endCmd(); stack.push({ id: ++gid, kind: '(' }); i += 2; continue; }
    if (c === '(') { endCmd(); stack.push({ id: ++gid, kind: '(' }); i++; continue; }
    if (c === ')') { endCmd(); if (stack.length && stack[stack.length - 1].kind === '(') stack.pop(); i++; continue; }
    if (c === '`') {
      endCmd();
      if (stack.length && stack[stack.length - 1].kind === '`') stack.pop(); else stack.push({ id: ++gid, kind: '`' });
      i++; continue;
    }
    // `>&`, `<&` and `&>` are redirections (`2>&1`, `&>/dev/null`), not the end of a command
    if (c === '&' && (s[i - 1] === '>' || s[i - 1] === '<' || s[i + 1] === '>')) { endWord(); i++; continue; }
    if (c === '|' && s[i + 1] !== '|') {
      // a pipe (`|` or `|&`): the next command reads the output of this one, so it gets `from`
      endWord();
      const prev = cur.words.length ? cur : null;
      endCmd(); cur.from = prev;
      i += s[i + 1] === '&' ? 2 : 1;
      continue;
    }
    if (c === '|') { endCmd(); i += 2; continue; }   // `||`
    if (';&|'.includes(c)) { endCmd(); i++; continue; }
    if (c === '<' || c === '>') { endWord(); i++; continue; }
    if (c === '#' && word === null) {
      while (i < s.length && s[i] !== '\n') i++;
      continue;
    }
    add(c); i++;
  }
  endCmd();
  return cmds;
}

const SHELLS = new Set(['bash', 'sh', 'zsh']);
const GREPS = new Set(['grep', 'egrep', 'rg']);
// the options of grep (and git grep) and of rg that take the next word as their value: that word is not the search text
const GREP_VALUE_OPTS = new Set(['-A', '-B', '-C', '-m', '-d', '-D', '--after-context', '--before-context', '--context',
  '--max-count', '--include', '--exclude', '--exclude-dir', '--exclude-from', '--label', '--max-depth']);
const RG_VALUE_OPTS = new Set(['-A', '-B', '-C', '-m', '-g', '-t', '-T', '-M', '-j', '-d', '-E', '-r', '--after-context',
  '--before-context', '--context', '--max-count', '--glob', '--iglob', '--type', '--type-not', '--type-add', '--max-columns',
  '--threads', '--max-depth', '--encoding', '--replace', '--sort', '--sortr', '--max-filesize', '--ignore-file', '--pre', '--pre-glob']);
const hasDots = (t) => String(t).split('/').includes('..');
const inTree = (p, ctx) => ctx.trees.some((t) => p === t || p.startsWith(t === '/' ? '/' : t + '/'));
// a folder after `cd <target>` from `cwd`: null when the scan cannot resolve it
const folderOf = (target, cwd) => (target.startsWith('/') ? resolveReal(target) : cwd === null ? null : resolveReal(`${cwd}/${target}`));

/**
 * Tells if the path token `tok` with a `..` segment leaves the run tree. With no tree, every `..` token is a hit. An
 * absolute token counts only when it starts with the sandbox path; a relative token is resolved against the folder
 * `cwd` (null: the folder is unknown, a hit). When `ctx.found` is a list, each hit adds its resolved path to it (null
 * when the path is not known: no tree, or an unknown folder).
 */
function dotHit(tok, cwd, ctx) {
  if (!hasDots(tok)) return false;
  const hit = (p) => { ctx.found?.push(p); return true; };
  if (!ctx.trees.length) return hit(null);
  if (tok.startsWith('/')) {
    if (!ctx.sandboxes.some((sb) => tok === sb || tok.startsWith(sb + '/'))) return false;
    const p = resolveReal(tok);
    return inTree(p, ctx) ? false : hit(p);
  }
  if (cwd === null) return hit(null);
  const p = resolveReal(`${cwd}/${tok}`);
  return inTree(p, ctx) ? false : hit(p);
}

// the path tokens of a shell word: split at spaces, quotes, `=`, `;`, `&`, `|`, `(`, `)`, `<` and `>`; every token is
// checked (no stop at the first hit), so `ctx.found` gets each path that leaves the tree
const wordHit = (w, st, ctx) => {
  let hit = false;
  for (const t of String(w).split(/[\s='";&|()<>]+/)) if (t && dotHit(t, st.cwd, ctx)) hit = true;
  return hit;
};
// a shell option word that holds `c` (`-c`, `-lc`, `-ec`): the next word is shell text. A long option (`--check`) is not.
const SHELL_C = /^-[A-Za-z]*c[A-Za-z]*$/;

/**
 * Scans one shell text with the folder state `st` (`{ cwd }`, changed by `cd`). A `cd` in a subshell (`( … )`, `$( … )`,
 * a backtick pair) stays in that subshell: after it, the folder is the folder from before it. Gives true on a hit.
 */
function shellHit(text, st, ctx) {
  let hit = false;
  const open = [];   // the subshells around the current command: { id, cwd } with the folder before each one
  for (const cmd of shellCommands(text)) {
    const scope = cmd.scope ?? [];
    let k = 0;
    while (k < open.length && k < scope.length && open[k].id === scope[k]) k++;
    while (open.length > k) st.cwd = open.pop().cwd;
    for (let j = k; j < scope.length; j++) open.push({ id: scope[j], cwd: st.cwd });
    if (simpleHit(cmd, st, ctx)) hit = true;
  }
  if (open.length) st.cwd = open[0].cwd;
  return hit;
}

/** Scans one simple command of shellCommands() (rules: leakScan()). Gives true on a hit. */
function simpleHit({ words, heredocs, from }, st, ctx) {
  let k = 0;
  while (k < words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[k])) k++;
  // every assignment is checked (no stop at the first hit), so `ctx.found` gets each path that leaves the tree
  let hit = false;
  for (const w of words.slice(0, k)) if (wordHit(w, st, ctx)) hit = true;
  const name = path.basename(words[k] ?? '');
  const args = words.slice(k + 1);
  // the command word is a path too: `../../../tool.sh` (also as the text of `zsh -lc`) runs a file outside the tree
  if (k < words.length && wordHit(words[k], st, ctx)) hit = true;
  // a heredoc body is shell text only for a shell; for any other command it is program text and is skipped.
  // A shell also reads the heredocs of the commands that pipe into it (`cat <<EOF | bash`).
  if (SHELLS.has(name)) {
    const bodies = [...heredocs];
    for (let p = from; p; p = p.from) bodies.push(...p.heredocs);
    for (const body of bodies) if (shellHit(body, { cwd: st.cwd }, ctx)) hit = true;
  }
  const check = (list) => { for (const a of list) if (wordHit(a, st, ctx)) hit = true; };
  if (name === 'cd') {
    const target = args.find((a) => a === '-' || !a.startsWith('-'));
    if (target === undefined || target === '-' || /[$~`*?]/.test(target)) { st.cwd = null; return hit; }
    if (dotHit(target, st.cwd, ctx)) hit = true;
    st.cwd = folderOf(target, st.cwd);
    return hit;
  }
  if (/^python[\d.]*$/.test(name) || name === 'node') {
    const progOpts = name === 'node' ? ['-e', '--eval'] : ['-c'];
    for (let i = 0; i < args.length; i++) {
      if (progOpts.includes(args[i])) { i++; continue; }   // the program text
      check([args[i]]);
    }
    return hit;
  }
  if (SHELLS.has(name)) {
    for (let i = 0; i < args.length; i++) {
      if (SHELL_C.test(args[i]) && i + 1 < args.length) { if (shellHit(args[i + 1], { cwd: st.cwd }, ctx)) hit = true; i++; continue; }
      check([args[i]]);
    }
    return hit;
  }
  const grepArgs = GREPS.has(name) ? args : name === 'git' && args[0] === 'grep' ? args.slice(1) : null;
  if (grepArgs) {
    // `rg --files` lists files and takes no search text: each argument is a path
    let given = name === 'rg' && grepArgs.includes('--files'), opts = true;
    const valueOpts = name === 'rg' ? RG_VALUE_OPTS : GREP_VALUE_OPTS;
    for (let i = 0; i < grepArgs.length; i++) {
      const a = grepArgs[i];
      if (opts && a === '--') { opts = false; continue; }
      // an option with its value in the next word (`-A 3`, `--include '*.js'`): the value is checked, it is not the search text
      if (opts && valueOpts.has(a)) { if (i + 1 < grepArgs.length) check([grepArgs[i + 1]]); i++; continue; }
      if (opts && (a === '-e' || a === '--regexp')) { given = true; i++; continue; }
      if (opts && (a.startsWith('--regexp=') || (a.startsWith('-e') && !a.startsWith('--')))) { given = true; continue; }
      if (opts && (a === '-f' || a === '--file')) { given = true; if (i + 1 < grepArgs.length) check([grepArgs[i + 1]]); i++; continue; }
      if (opts && a.startsWith('--file=')) { given = true; check([a]); continue; }
      if (opts && a.startsWith('-f') && a.length > 2) { given = true; check([a.slice(2)]); continue; }   // `-f<file>`
      if (opts && a.startsWith('-')) { check([a]); continue; }
      if (!given) { given = true; continue; }   // the search text
      check([a]);
    }
    return hit;
  }
  if (name === 'ln' && args.some((a) => /^-[a-zA-Z]*s[a-zA-Z]*$/.test(a) || a === '--symbolic')) {
    const target = args.find((a) => !a.startsWith('-'));
    if (target !== undefined && ctx.trees.length) {
      const to = folderOf(target, st.cwd);
      if (to === null || !inTree(to, ctx)) { hit = true; ctx.found?.push(null); }   // never cleared by a start folder
    }
  }
  check(args);
  return hit;
}

/**
 * Gives the dot check of one tool call that starts in the folder `cwd`: `{ dot, bash, cwd }`, with `cwd` the folder after
 * a Bash command (rules: leakScan()).
 */
function callDot(u, cwd, ctx) {
  const inp = u.input ?? {};
  if (u.name === 'Bash' && typeof inp.command === 'string') {
    const st = { cwd };
    return { dot: shellHit(inp.command, st, ctx), bash: true, cwd: st.cwd };
  }
  let dot = false;
  if (['Read', 'Glob', 'Grep'].includes(u.name)) {
    for (const f of [inp.file_path, inp.path]) if (typeof f === 'string' && dotHit(f, cwd, ctx)) dot = true;
    if (u.name === 'Glob' && typeof inp.pattern === 'string') {
      const base = typeof inp.path === 'string' && inp.path ? folderOf(inp.path, cwd) : cwd;
      if (dotHit(inp.pattern, base, ctx)) dot = true;
    }
  }
  return { dot, bash: false, cwd };
}

/**
 * Scans the tool calls for leaks. Each call gives at most one line: `<tool>: <first 200 chars of its input>` when the input
 * (JSON text) has an `anywhere` hit, else `<tool> (path outside the tree): …` when a path with a `..` segment leaves the
 * run tree `needles.tree`. The paths checked: each token of a Bash command, the `file_path` and `path` of Read, Glob and
 * Grep, and the Glob `pattern` (the Grep `pattern` is a search text). A Bash command keeps its folder (`cd`) for the rest
 * of the command (a `cd` in a subshell only for that subshell), and for the next calls when the folder is in the tree; a `cd` the scan cannot resolve makes the folder
 * unknown, so any `..` token is a hit until the next absolute `cd` or call. Not scanned: the program text of a heredoc whose
 * command is not a shell, of `python -c` and of `node -e`; the search text of `grep`, `egrep`, `rg` and `git grep` (an
 * option value such as `-A 3` or `--include '*.js'` is not the search text).
 * Scanned as shell text: the word after a shell option with `c` (`bash -c`, `sh -c`, `zsh -lc`, `sh -ec`; not a long
 * option such as `--check`) and a heredoc fed to a shell (also through a pipe, `cat <<EOF | bash`).
 * `rg --files` takes no search text, so each of its arguments is a path. An `ln -s` whose target leaves the tree is a
 * hit. Edit and Write text is never path-checked (a relative import is normal code).
 * Start folders (`needles.starts`, a Codex review or recheck: its `code/` folder; a Codex judge v3 stage: STAGE_STARTS): a
 * call that starts at the tree root and has `..` hits from there is also checked from each start folder. Its dot hit is
 * cleared only when no start folder gives a hit and each path that hit from the root is directly below the parent of the
 * root with a name in `needles.inputs`, or is (or lies below) `<parent of the root>/<name of a start folder>`. A hit with an
 * unknown folder is never cleared. Example for `reviews/b-1-codex`: `cat ../change.patch` is cleared;
 * `cat ../notes.txt` and `cat ../x-1-codex/answer.json` stay hits. Example for a Codex triage (`code/`, `tests/`):
 * `cat ../tests/a/x.test.mjs` from `code/` is cleared; `cat ../requirements.json` stays a hit. Gives `{ suspect, lines }`
 * (max 20 lines).
 */
export function leakScan(toolUses, needles) {
  const lines = [];
  const ctx = { trees: needles.trees ?? [], sandboxes: needles.sandboxes ?? [] };
  const home = needles.tree ? String(needles.tree).replace(/\/+$/, '') : null;
  const starts = home ? needles.starts ?? [] : [];
  const inputs = new Set(needles.inputs ?? []);
  const parents = starts.length ? pathForms(path.dirname(home)) : [];
  const startNames = new Set(starts.map((s) => path.basename(s)));
  // a found path is cleared only when it is a stage input directly below the parent of the tree root, or is (or lies
  // below) `<parent of the root>/<name of a start folder>`: from that start folder it is the stage's own folder
  const inStartName = (p) => parents.some((par) => [...startNames].some((n) => {
    const d = path.join(par, n);
    return p === d || p.startsWith(d + '/');
  }));
  const inputPath = (p) => p !== null && ((parents.includes(path.dirname(p)) && inputs.has(path.basename(p))) || inStartName(p));
  let persist = home;
  for (const u of toolUses || []) {
    const text = JSON.stringify(u.input ?? {});
    let prefix = needles.anywhere.some((n) => n.hit(text)) ? `${u.name}: ` : null;
    const found = [];
    const r = callDot(u, persist, { ...ctx, found });
    let dot = r.dot;
    if (dot && starts.length && persist === home && found.length && found.every(inputPath)
      && starts.every((s) => !callDot(u, s, ctx).dot)) dot = false;
    // Claude Code keeps a `cd` for the next call only when it stays in the project (the run from the root only)
    if (r.bash) persist = r.cwd !== null && ctx.trees.length && inTree(r.cwd, ctx) ? r.cwd : home;
    if (!prefix && dot) prefix = `${u.name} (path outside the tree): `;
    if (prefix) lines.push(`${prefix}${text.slice(0, 200)}`);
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
  const active = activeMinutes(logActivity(logText));
  return {
    v: 1, ticket, pr, side, n, base, models: scan.models,
    startedAt: new Date(startedAt).toISOString(), endedAt: new Date(endedAt).toISOString(), wallMin: wall,
    activeMin: active === null ? null : Math.round(active * 10) / 10, status,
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
