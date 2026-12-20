#!/usr/bin/env node
// test-line-guard.mjs — the Bash hook (PreToolUse, matcher Bash) of every Claude session of the
// project. render.mjs puts it in .claude/settings.json, so chats and pipeline runs both get it.
//
//   node "$CLAUDE_PROJECT_DIR/.claude/scripts/test-line-guard.mjs"
//
// It reads the hook input (JSON) on stdin: tool_name, tool_input.command and cwd. It blocks a
// command that starts a test runner outside the machine-wide test line (check-slot.mjs), and
// names the line command that replaces it:
// - the project test commands (stack.commands.test, testScoped, testE2e of .claude/bootstrap.json,
//   each cut at its first <mark> word), also after a wrapper (env, timeout, npx, pnpm exec, …);
// - the known test runners (node --test, npm test, vitest, jest, pytest, go test, …).
// These pass: a real call of <root>/.claude/scripts/check-slot.mjs; a fixed self-test row of the
// core scripts (node --test .claude/scripts/<name>.selftest.mjs, <name> in CORE_SELFTESTS); a
// project row that is not a test row (lint, format, type check, build); words that are arguments
// of another command (git commit -m "npm test", grep "node --test"); the body of a heredoc that
// no shell runs. The text of bash -c, eval, $(…) and backticks is checked too.
// A project with no test row (test, testScoped and testE2e all empty) has no line command: then
// every command passes.
// It also blocks a hand-made wait for a background run: a shell loop (until, while, for) with a
// sleep that names a .output file. It names the wait command (check-slot.mjs wait) instead.
//
// Exit 0 = the command runs, 2 = blocked (the text on stderr). CHECK_SLOT_GUARD=0 in the env of
// the Claude process turns the hook off. It fails open: bad input, an unreadable bootstrap.json or
// an error exits 0.
//
// The same in every repo that has this script (template: claude-config skills/bootstrap-project).
import { readFileSync, realpathSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// explicit imports: a repo whose ESLint config has no Node globals still lints this file
import process from 'node:process';
import console from 'node:console';
import { readStdin } from './big-file-guard.mjs';
import { suiteCommand } from './check-slot.mjs';

/** The core scripts that ship a self-test: their fixed rows `node --test .claude/scripts/<name>.selftest.mjs` pass. */
export const CORE_SELFTESTS = ['big-file-guard', 'check-slot', 'codex-step', 'compact-hooks', 'lane-check',
  'review-patch', 'run-report', 'run-usage', 'ship', 'suite-mark', 'test-line-guard'];

/** The wrappers that the hook skips before it reads the command word. */
export const WRAPPERS = ['env', 'command', 'time', 'nice', 'timeout', 'nohup', 'exec', 'stdbuf', 'npx', 'bunx', 'pnpm exec', 'pnpm dlx', 'yarn exec', 'npm exec'];

// the package manager options before the script word: with a value (npm -w web test), or a flag
const PM_VALUE_OPTS = { npm: ['--prefix', '-C', '-w', '--workspace'],pnpm: ['--filter', '-F', '-C', '--dir'], yarn: ['--cwd'] };
const PM_FLAGS = {
  npm: ['-s', '--silent', '-q', '--quiet', '-ws', '--workspaces', '--if-present', '--include-workspace-root'],
  pnpm: ['-r', '--recursive', '-s', '--silent', '-w', '--workspace-root', '--parallel'],
  yarn: ['-s', '--silent'],
};

const T = { startsWith: 'test' };
/**
 * The known test runners, each a word list: a string matches one word exactly, { startsWith } a word
 * that starts with that text. node is special: it needs --test before its first non-option word.
 */
export const RUNNERS = [
  ['node', '--test'], ['npm', 'test'], ['npm', 't'], ['npm', 'run', T], ['npm', 'run-script', T],
  ['pnpm', 'test'], ['pnpm', 't'], ['pnpm', 'run', T], ['yarn', 'test'], ['yarn', 'run', T],
  ['bun', 'test'], ['bun', 'run', T], ['vitest', 'run'], ['vitest'], ['jest'], ['mocha'], ['ava'],
  ['playwright', 'test'], ['cypress', 'run'], ['pytest'], ['python', '-m', 'pytest'], ['python3', '-m', 'pytest'],
  ['go', 'test'], ['cargo', 'test'], ['deno', 'test'], ['phpunit'], ['rspec'], ['dotnet', 'test'],
].sort((a, b) => b.length - a.length);

const LEAD = ['if', 'then', 'else', 'elif', 'do', 'while', 'until', '!'];
const ROWS = ['one', 'full', 'e2e'];
const NON_TEST = ['lint', 'lintCheck', 'format', 'typecheck', 'build'];
const LINE = 'node .claude/scripts/check-slot.mjs';
const MAX_SEGMENT = 120;
const SAFE_PATH = /^[A-Za-z0-9._/@+-]+$/;
const ASSIGN = /^[A-Za-z_][A-Za-z0-9_]*=/;
const MARK = /<[^<>\s]*>/;
// the node options whose value is the next word (node --import tsx --test)
const NODE_VALUE_OPTS = ['-r', '--require', '--import', '--loader', '--experimental-loader', '-C', '--conditions', '--env-file', '--input-type',
  '--test-reporter', '--test-reporter-destination', '--test-name-pattern', '--test-skip-pattern', '--test-concurrency', '--test-timeout',
  '--test-shard', '--test-isolation', '--test-coverage-include', '--test-coverage-exclude', '--watch-path'];
// the package managers whose test, t, run <script> and run-script <script> words run a manifest script
const SCRIPT_PMS = ['npm', 'pnpm', 'yarn'];
const REDIRECT = /^\d*(?:>>|>&|>\||<<<|<<-|<<|<&|<>|>|<|&>>|&>)(\d+-?|-)?$/;
const SHELL_LINE = /(?:^|[\s|;&(`])(?:bash|sh|zsh|dash|ksh|eval|source|\.)(?=[\s;|&)`]|$)/;
const HEREDOC = /(?<!<)<<(?!<)(-?)[ \t]*(?:'([^'\n]*)'|"([^"\n]*)"|\\?([A-Za-z_][\w.-]*))/g;
// a quoted string that closes on its line and is not a heredoc word (<<'EOF', <<-"EOF")
const QUOTED = /(?<!<<-?[ \t]*)(?:'[^'\n]*'|"(?:[^"\\\n]|\\.)*")/g;

const base = (w) => (w.includes('/') ? w.slice(w.lastIndexOf('/') + 1) : w);
const real = (p) => { try { return realpathSync(p); } catch { return path.resolve(p); } };

/** Drops the body of each heredoc, unless its line has a shell word (the rule of workflow-guard.sh). */
function dropHeredocs(text) {
  const lines = text.split('\n'), kept = [];
  for (let i = 0; i < lines.length;) {
    const line = lines[i++];
    kept.push(line);
    // a << inside a quoted string on the line (git commit -m "a << b") is no heredoc
    const ops = [...line.replace(QUOTED, (m) => ' '.repeat(m.length)).matchAll(HEREDOC)];
    if (!ops.length) continue;
    const runs = SHELL_LINE.test(line);
    for (const op of ops) {
      const end = op[2] ?? op[3] ?? op[4];
      while (i < lines.length) {
        const body = lines[i++];
        if ((op[1] ? body.replace(/^\t+/, '') : body) === end) break;
        if (runs) kept.push(body);
      }
    }
  }
  return kept.join('\n');
}

/** Returns the index of the ) that closes the ( before start, or the text length. Quotes are skipped. */
function closeParen(text, start) {
  let depth = 1;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (c === '\\') { i++; continue; }
    if (c === "'") { const j = text.indexOf("'", i + 1); i = j < 0 ? text.length : j; continue; }
    if (c === '"') {
      for (i++; i < text.length && text[i] !== '"'; i++) if (text[i] === '\\') i++;
      continue;
    }
    if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return i;
  }
  return text.length;
}

/** Returns the index of the next backtick that is not escaped, or the text length. */
function closeTick(text, start) {
  for (let i = start; i < text.length; i++) {
    if (text[i] === '\\') { i++; continue; }
    if (text[i] === '`') return i;
  }
  return text.length;
}

/**
 * Splits a command text into segments of shell words (quotes removed, values kept). It splits on
 * &&, ||, ;, |, &, newline, (, ), and a { or } at a word start, outside quotes. A redirection
 * operator is a word of its own (2>&1, >, &>). Returns { segs, nested }: segs = word lists;
 * nested = [{ at, text }], the text of each $(…) and backtick part, at = the index of its segment.
 */
function lex(text) {
  const segs = [], nested = [];
  let words = [], cur = null, i = 0;
  const n = text.length;
  const endWord = () => { if (cur !== null) { words.push(cur); cur = null; } };
  const endSeg = () => { endWord(); if (words.length) segs.push(words); words = []; };
  const sub = (from, to, mark) => { nested.push({ at: segs.length, text: text.slice(from, to) }); cur = (cur ?? '') + mark; };
  while (i < n) {
    const c = text[i];
    if (c === "'") {
      const j = text.indexOf("'", i + 1);
      const end = j < 0 ? n : j;
      cur = (cur ?? '') + text.slice(i + 1, end);
      i = end + 1;
    } else if (c === '"') {
      cur = cur ?? '';
      for (i++; i < n && text[i] !== '"';) {
        const d = text[i];
        if (d === '\\' && i + 1 < n && '"\\$`\n'.includes(text[i + 1])) {
          if (text[i + 1] !== '\n') cur += text[i + 1];
          i += 2;
        } else if (d === '$' && text[i + 1] === '(') {
          const end = closeParen(text, i + 2);
          sub(i + 2, end, '$(…)');
          i = end + 1;
        } else if (d === '`') {
          const end = closeTick(text, i + 1);
          sub(i + 1, end, '`…`');
          i = end + 1;
        } else { cur += d; i++; }
      }
      i++;
    } else if (c === '\\') {
      if (text[i + 1] !== '\n') cur = (cur ?? '') + (text[i + 1] ?? '');
      i += 2;
    } else if (c === '$' && text[i + 1] === '(') {
      const end = closeParen(text, i + 2);
      sub(i + 2, end, '$(…)');
      i = end + 1;
    } else if (c === '`') {
      const end = closeTick(text, i + 1);
      sub(i + 1, end, '`…`');
      i = end + 1;
    } else if (c === '#' && cur === null) {
      const j = text.indexOf('\n', i);
      i = j < 0 ? n : j;
    } else if (c === ' ' || c === '\t') {
      endWord(); i++;
    } else if (c === '\n' || c === ';' || c === '(' || c === ')') {
      endSeg(); i++;
    } else if ((c === '{' || c === '}') && cur === null) {
      endSeg(); i++;
    } else if (c === '&') {
      if (text[i + 1] === '>') {
        endWord();
        const op = text[i + 2] === '>' ? '&>>' : '&>';
        words.push(op);
        i += op.length;
      } else { endSeg(); i += text[i + 1] === '&' ? 2 : 1; }
    } else if (c === '|') {
      endSeg(); i += text[i + 1] === '|' || text[i + 1] === '&' ? 2 : 1;
    } else if (c === '>' || c === '<') {
      let fd = '';
      if (cur !== null && /^\d+$/.test(cur)) { fd = cur; cur = null; } else endWord();
      const op = /^(?:>>|>&|>\||<<<|<<-|<<|<&|<>|>|<)/.exec(text.slice(i))[0];
      i += op.length;
      let tail = '';
      if (op.endsWith('&')) { tail = (/^(?:\d+-?|-)/.exec(text.slice(i)) || [''])[0]; i += tail.length; }
      words.push(fd + op + tail);
    } else {
      cur = (cur ?? '') + c; i++;
    }
  }
  endSeg();
  return { segs, nested };
}

/** Returns the index of the first word that is not a VAR=value word or a shell keyword. */
function lead(words) {
  let k = 0;
  while (k < words.length && (ASSIGN.test(words[k]) || LEAD.includes(words[k]))) k++;
  return k;
}

/** Returns the text that bash|sh|zsh -c "<text>" or eval "<text>" runs, or null. */
function shellText(words) {
  const w = words.slice(lead(words));
  const cmd = base(w[0] ?? '');
  if (cmd === 'eval') return w.length > 1 ? w.slice(1).join(' ') : null;
  if (!['bash', 'sh', 'zsh'].includes(cmd)) return null;
  let c = false, k = 1;
  for (; k < w.length && /^[-+]/.test(w[k]); k++) {
    if (/^-[A-Za-z]*c[A-Za-z]*$/.test(w[k])) c = true;
    // bash -o pipefail -c "…": the value of -o and +o is the next word
    if (['-o', '+o', '-O', '+O'].includes(w[k])) k++;
  }
  return c && k < w.length ? w[k] : null;
}

/**
 * Returns the command segments of a Bash command, each { words, afterCd }: words = the shell word
 * values (quotes removed), afterCd = a cd or pushd came before the segment. Heredoc bodies are
 * dropped unless their line has a shell word. The text of bash|sh|zsh -c "…", eval "…", $(…) and
 * backticks (also inside double quotes) gives more segments (one level).
 */
export function segments(command, { depth = 0, afterCd = false } = {}) {
  const { segs, nested } = lex(dropHeredocs(String(command)));
  const out = [];
  let cd = afterCd;
  const more = (text) => {
    if (depth >= 1) return;
    for (const s of segments(text, { depth: depth + 1, afterCd: cd })) out.push(s);
  };
  for (let k = 0; k <= segs.length; k++) {
    for (const x of nested) if (x.at === k) more(x.text);
    if (k === segs.length) break;
    const words = segs[k];
    out.push({ words, afterCd: cd });
    const t = shellText(words);
    if (t !== null) more(t);
    const first = words[lead(words)];
    if (first === 'cd' || first === 'pushd') cd = true;
  }
  return out;
}

/** Returns the words with each redirection operator and its target dropped. */
function dropRedirects(words) {
  const out = [];
  for (let k = 0; k < words.length; k++) {
    const m = REDIRECT.exec(words[k]);
    if (!m) { out.push(words[k]); continue; }
    if (!m[1]) k++;
  }
  return out;
}

/**
 * Returns the words of a command text cut at its first word that holds a <mark> (<file>, also
 * --workers=<workers> or --shard=<shard>/<shards>), with a "--" before that word dropped, or null
 * when none is left.
 */
function prefixOf(cmd) {
  const w = String(cmd).trim().split(/\s+/);
  const at = w.findIndex((x) => MARK.test(x));
  const p = at < 0 ? w : w.slice(0, at);
  if (at >= 0 && p[p.length - 1] === '--') p.pop();
  return p.length && p[0] ? p : null;
}

/**
 * Returns the rows of the answers: { one, full, e2e } (the command of each test row, null for an
 * empty one), tests (the prefix of each test row, [{ row, words }], longest first, testScoped before
 * test at the same length) and nonTest (the prefixes of lint, lintCheck, format, typecheck, build).
 */
export function rowsOf(answers) {
  const rows = { one: null, full: null, e2e: null, tests: [], nonTest: [] };
  for (const row of ROWS) {
    rows[row] = suiteCommand(answers, row);
    const p = rows[row] && prefixOf(rows[row]);
    if (p) rows.tests.push({ row, words: p });
  }
  rows.tests.sort((a, b) => b.words.length - a.words.length);
  const c = answers?.stack?.commands ?? {};
  for (const k of NON_TEST) {
    const p = typeof c[k] === 'string' && c[k].trim() ? prefixOf(c[k]) : null;
    if (p) rows.nonTest.push(p);
  }
  return rows;
}

const startsWithWords = (words, p) => p.length <= words.length && p.every((x, i) => words[i] === x);

/**
 * Reads the options of a node command (words[0] is node). Returns { test, end, at }: test = --test
 * is an option; end = the index after --test (0 without it); at = the index of the first word that
 * is not an option or an option value (NODE_VALUE_OPTS take the next word).
 */
function nodeOptions(words) {
  let k = 1, end = 0;
  for (; k < words.length && words[k].startsWith('-'); k++) {
    if (words[k] === '--test' && !end) end = k + 1;
    else if (NODE_VALUE_OPTS.includes(words[k])) k++;
  }
  return { test: end > 0, end, at: k };
}

/** Returns the length of the runner match at words[0], or 0. */
function matchRunner(runner, words) {
  if (runner[0] === 'node') {
    if (base(words[0] ?? '') !== 'node') return 0;
    return nodeOptions(words).end;
  }
  if (runner.length > words.length) return 0;
  for (let k = 0; k < runner.length; k++) {
    const w = k === 0 ? base(words[k]) : words[k];
    const r = runner[k];
    if (typeof r === 'string' ? w !== r : !w.startsWith(r.startsWith)) return 0;
  }
  return runner.length;
}

/**
 * Returns "<pm> <script>" for the manifest script that npm, pnpm or yarn words run (test and t give
 * the script test; run <script> and run-script <script> give <script>), or null.
 */
function pmScript(words) {
  const pm = base(words[0] ?? '');
  if (!SCRIPT_PMS.includes(pm)) return null;
  if (words[1] === 'test' || (words[1] === 't' && pm !== 'yarn')) return `${pm} test`;
  if ((words[1] === 'run' || words[1] === 'run-script') && words[2]) return `${pm} ${words[2]}`;
  return null;
}

/**
 * Returns the row that runs the same tests (one, then full, then e2e), or null. For a manifest script
 * (npm, pnpm, yarn) only a row that runs the same script counts (npm run test and npm test are one
 * script; npm run test:e2e and npm run test:unit are two). Else the row whose command holds the
 * runner words.
 */
function rowOfRunner(runner, rows, words) {
  const script = pmScript(words);
  for (const row of ROWS) {
    if (!rows[row]) continue;
    const w = rows[row].trim().split(/\s+/);
    for (let k = 0; k < w.length; k++) {
      if (script ? pmScript(w.slice(k)) === script : matchRunner(runner, w.slice(k))) return row;
    }
  }
  return null;
}

/**
 * Skips the wrappers (WRAPPERS, with their options) and the package manager options before the
 * script word (PM_VALUE_OPTS with their value, PM_FLAGS, yarn workspace <name>). Returns
 * { words, texts }: the words from the command word on, and the texts of env -S "<text>"
 * (checked as more segments).
 */
function skipWrappers(input) {
  let w = input.slice();
  const texts = [];
  for (let changed = true; changed && w.length;) {
    changed = false;
    const cmd = base(w[0]);
    if (PM_VALUE_OPTS[cmd] && w.length > 1) {
      const opt = PM_VALUE_OPTS[cmd];
      const k = w[1];
      if (opt.includes(k)) { w = [w[0], ...w.slice(3)]; changed = true; continue; }
      if (opt.some((o) => o.startsWith('--') && k.startsWith(`${o}=`)) || PM_FLAGS[cmd].includes(k)) { w = [w[0], ...w.slice(2)]; changed = true; continue; }
      if (cmd === 'yarn' && k === 'workspace') { w = [w[0], ...w.slice(3)]; changed = true; continue; }
      // a flag after run (npm run -s test, npm run --silent test)
      if ((k === 'run' || k === 'run-script') && w.length > 2 && PM_FLAGS[cmd].includes(w[2])) { w = [w[0], k, ...w.slice(3)]; changed = true; continue; }
    }
    if (cmd === 'nohup') { w = w.slice(1); changed = true; continue; }
    if (cmd === 'exec' || cmd === 'stdbuf') {
      let k = 1;
      while (k < w.length && w[k].startsWith('-')) k += ['-a', '-i', '-o', '-e'].includes(w[k]) ? 2 : 1;
      w = w.slice(k); changed = true; continue;
    }
    if (cmd === 'env') {
      let k = 1;
      for (; k < w.length; k++) {
        const x = w[k];
        if (['-u', '--unset', '-C', '--chdir'].includes(x)) k++;
        else if (x === '-S' || x === '--split-string') { if (k + 1 < w.length) texts.push(w[k + 1]); k++; } else if (x.startsWith('-') || ASSIGN.test(x)) continue;
        else break;
      }
      w = w.slice(k); changed = true;
    } else if (cmd === 'command' || cmd === 'time' || cmd === 'bunx') {
      let k = 1;
      for (; k < w.length && w[k].startsWith('-'); k++) {
        // command -v vitest and command -V vitest only look the name up: nothing runs
        if (cmd === 'command' && /^-[A-Za-z]*[vV]/.test(w[k])) return { words: [], texts };
      }
      w = w.slice(k); changed = true;
    } else if (cmd === 'nice') {
      let k = 1;
      while (k < w.length && w[k].startsWith('-')) k += w[k] === '-n' ? 2 : 1;
      w = w.slice(k); changed = true;
    } else if (cmd === 'timeout') {
      let k = 1;
      while (k < w.length && w[k].startsWith('-')) k += ['-s', '-k', '--signal', '--kill-after'].includes(w[k]) ? 2 : 1;
      w = w.slice(k + 1); changed = true;
    } else if (cmd === 'npx') {
      let k = 1;
      while (k < w.length && (w[k] === '-y' || w[k] === '--yes')) k++;
      w = w.slice(k); changed = true;
    } else if (['pnpm', 'yarn', 'npm'].includes(cmd) && (w[1] === 'exec' || (cmd === 'pnpm' && w[1] === 'dlx'))) {
      w = w.slice(w[2] === '--' ? 3 : 2); changed = true;
    }
  }
  return { words: w, texts };
}

/** True when cwd is the repo root (both through realpath). */
const atRoot = (cwd, root) => real(cwd) === real(root);

/** True when the word is a call path of the core script <name> that passes from cwd. */
function corePath(word, file, { root, cwd, afterCd }) {
  if (word === path.join(root, '.claude', 'scripts', file) || word === path.join(real(root), '.claude', 'scripts', file)) return true;
  return (word === `.claude/scripts/${file}` || word === `./.claude/scripts/${file}`) && !afterCd && atRoot(cwd, root);
}

/**
 * Returns the safe file list of the words after a matched prefix, or null: every word that does not
 * start with - must be a path that exists (from cwd), lies inside the root and matches SAFE_PATH as
 * the path from the root; no such word may come after an option with no = (-- is no option); no cd
 * before; at least one.
 */
function safeFiles(rest, { root, cwd, afterCd }) {
  if (afterCd) return null;
  const files = [];
  let optionValue = false;
  const top = real(root);
  for (const w of rest) {
    // "--" ends the options (npm test -- <file>): it takes no value
    if (w === '--') continue;
    if (w.startsWith('-')) { if (!w.includes('=')) optionValue = true; continue; }
    if (optionValue) return null;
    const abs = path.resolve(cwd, w);
    if (!existsSync(abs)) return null;
    const rel = path.relative(top, real(abs));
    if (!rel || rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) return null;
    const shown = rel.split(path.sep).join('/');
    if (!SAFE_PATH.test(shown)) return null;
    files.push(shown);
  }
  return files.length ? files : null;
}

/**
 * Checks one segment ({ words, afterCd }) against the rows (rowsOf()). Returns null when the segment
 * runs no test outside the line, else { row, files }: row = the row that runs the same tests
 * ('one' | 'full' | 'e2e'), null when no row runs it; files = the safe file list, or null.
 */
export function findTestRun(seg, rows, { root, cwd }) {
  const ctx = { root, cwd, afterCd: Boolean(seg.afterCd) };
  const all = dropRedirects(seg.words);
  const w = all.slice(lead(all));
  if (!w.length) return null;
  const { words: inner, texts } = skipWrappers(w);
  // a wrapped shell (env bash -c "…", nohup sh -c "…"): segments() saw only the wrapper word
  if (inner.length < w.length) {
    const t = shellText(inner);
    if (t !== null) texts.push(t);
  }
  // pass: a real call of the line script
  if (inner.length && base(inner[0]) === 'node') {
    const { test, at } = nodeOptions(inner);
    if (!test && at < inner.length && corePath(inner[at], 'check-slot.mjs', ctx)) return null;
  }
  // pass: a fixed self-test row of the core scripts
  if (w.length === 3 && w[0] === 'node' && w[1] === '--test') {
    const m = /(?:^|\/)\.claude\/scripts\/([^/]+)\.selftest\.mjs$/.exec(w[2]);
    if (m && CORE_SELFTESTS.includes(m[1]) && corePath(w[2], `${m[1]}.selftest.mjs`, ctx)) return null;
  }
  const testHit = (words) => rows.tests.find((t) => startsWithWords(words, t.words));
  // pass: a project row that is not a test row, unless a longer test prefix matches
  const direct = testHit(w);
  const nonTest = rows.nonTest.filter((p) => startsWithWords(w, p)).sort((a, b) => b.length - a.length)[0];
  if (nonTest && !(direct && direct.words.length > nonTest.length)) return null;
  if (direct) return { row: direct.row, files: safeFiles(w.slice(direct.words.length), ctx) };
  if (inner.length) {
    const cmdWords = [base(inner[0]), ...inner.slice(1)];
    const wrapped = testHit(cmdWords);
    if (wrapped) return { row: wrapped.row, files: safeFiles(inner.slice(wrapped.words.length), ctx) };
    for (const runner of RUNNERS) {
      const len = matchRunner(runner, inner);
      if (len) return { row: rowOfRunner(runner, rows, inner), files: safeFiles(inner.slice(len), ctx) };
    }
    // pnpm vitest, yarn jest: pnpm and yarn run a package binary by its name
    if (['pnpm', 'yarn'].includes(base(inner[0])) && inner.length > 1) {
      const bin = inner.slice(1);
      for (const runner of RUNNERS) {
        if (['node', 'bun', ...SCRIPT_PMS].includes(runner[0])) continue;
        const len = matchRunner(runner, bin);
        if (len) return { row: rowOfRunner(runner, rows, bin), files: safeFiles(bin.slice(len), ctx) };
      }
    }
  }
  for (const t of texts) {
    for (const s of segments(t, { afterCd: ctx.afterCd })) {
      const hit = findTestRun(s, rows, { root, cwd });
      if (hit) return hit;
    }
  }
  return null;
}

/** Returns the block text for a hit (findTestRun()) in the segment words, with only the rows that exist. */
export function message(hit, words, rows) {
  let seg = words.join(' ');
  if (seg.length > MAX_SEGMENT) seg = `${seg.slice(0, MAX_SEGMENT - 1)}…`;
  if (hit.row === null) {
    const list = [rows.one && `${LINE} one <file>`, rows.full && `${LINE} full`, rows.e2e && `${LINE} e2e`].filter(Boolean).join(', ');
    return `Test line: "${seg}" runs a test runner that no test row of this project runs, and every test run goes through the machine-wide test line. The project's test rows are: ${list}. They run other tests, not this command. Ask the owner to add a row for this runner (AGENTS.md, Commands).`;
  }
  const parts = [];
  if (hit.row === 'e2e') parts.push(`Run the "Test (end to end)" row: ${LINE} e2e.`);
  else {
    if (rows.one) {
      parts.push(hit.files
        ? `Run the "Test (one file)" row with the same files: ${LINE} one ${hit.files.join(' ')}.`
        : `Run the "Test (one file)" row with your test files: ${LINE} one <file> ….`);
    }
    if (rows.full) parts.push(rows.one ? `For the whole suite: ${LINE} full.` : `Run the "Test (full)" row: ${LINE} full.`);
  }
  return `Test line: "${seg}" runs tests outside the machine-wide test line. ${parts.join(' ')} Start it in the background (Bash run_in_background: true, timeout: 7200000): it can wait in the line first. Then wait with ${LINE} wait <its output file>. (AGENTS.md, Commands)`;
}

/** Returns true when the command is a shell loop (until, while, for) with a sleep that names a .output file: a hand-made wait for a background run. */
export function isPollLoop(command) {
  const text = String(command);
  return /(?:^|[\s;&|(])(?:until|while|for)\s/.test(text) && /(?:^|[\s;&|(])sleep\s/.test(text) && /\.output\b/.test(text);
}

/** The block text for a hand-made wait loop. */
export const POLL_MESSAGE = `Test line: do not wait for a background run with a sleep loop: a test run has no "# pass" line, so such a loop runs to its timeout. Run ${LINE} wait <its output file>: it returns when the run ends, with its exit code and the last 40 lines; exit 124 = still running, run the same wait again. (AGENTS.md, Commands)`;

/** Parses the stdin text of a hook. Bad JSON gives {}. */
function parseInput(text) {
  try {
    const v = JSON.parse(text || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch { return {}; }
}

/** Returns the repo root: CLAUDE_PROJECT_DIR of env, else the git top folder of cwd, else cwd. */
function rootOf(env, cwd) {
  if (env.CLAUDE_PROJECT_DIR) return env.CLAUDE_PROJECT_DIR;
  try {
    const out = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return out || cwd;
  } catch { return cwd; }
}

/**
 * Runs the hook. Returns { code, stderr }; never throws. input: the stdin text; env: the
 * environment; cwd: the folder when stdin has no cwd. code 2 = blocked.
 */
export function run(argv, { input = '', env = process.env, cwd = process.cwd() } = {}) {
  try {
    if (env.CHECK_SLOT_GUARD === '0') return { code: 0, stderr: '' };
    const hook = parseInput(input);
    const command = hook.tool_input && typeof hook.tool_input === 'object' ? hook.tool_input.command : null;
    if (hook.tool_name !== 'Bash' || typeof command !== 'string' || !command.trim()) return { code: 0, stderr: '' };
    if (isPollLoop(command)) return { code: 2, stderr: `${POLL_MESSAGE}\n` };
    const dir = typeof hook.cwd === 'string' && hook.cwd ? hook.cwd : cwd;
    const root = rootOf(env, dir);
    const rows = rowsOf(JSON.parse(readFileSync(path.join(root, '.claude', 'bootstrap.json'), 'utf8')));
    if (!rows.one && !rows.full && !rows.e2e) return { code: 0, stderr: '' };
    for (const seg of segments(command)) {
      const hit = findTestRun(seg, rows, { root, cwd: dir });
      if (hit) return { code: 2, stderr: `${message(hit, seg.words, rows)}\n` };
    }
    return { code: 0, stderr: '' };
  } catch {
    return { code: 0, stderr: '' };
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  let r;
  try { r = run(process.argv.slice(2), { input: readStdin() }); } catch { r = { code: 0, stderr: '' }; }
  if (r.stderr) console.error(r.stderr.replace(/\n$/, ''));
  process.exitCode = r.code;
}
