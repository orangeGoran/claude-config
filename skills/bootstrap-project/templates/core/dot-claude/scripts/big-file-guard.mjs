#!/usr/bin/env node
// big-file-guard.mjs — the Read hook (PreToolUse, matcher Read) of a pipeline run. auto-pipeline.sh
// puts it in the run settings of a run with a slug, so only pipeline sessions get it.
//
//   node .claude/scripts/big-file-guard.mjs --report <report .md> --slug <slug> --project <name>
//
// It reads the hook input (JSON) on stdin: session_id, cwd, tool_name and tool_input (file_path,
// offset, limit). For a Read of a file over 800 lines:
// - no offset and no limit → refused (reason no-range);
// - a range over 200 lines (the lines that Read would return: min(limit or 2000, lines - (offset or 1) + 1))
//   → refused (reason range-over-200);
// - else allowed (reason range).
// A refusal writes the rule to stderr (run grep -n first, then read at most 150 lines per call), with
// the line of the file from the ## File map section of the report when it has one, and exits 2.
// Each read of such a file (refused or allowed) appends one JSON line to the big-file read log
// (~/.claude/pipeline-dashboard/big-file-reads.jsonl; BIG_FILE_LOG replaces the path).
//
// Exit 0 = the read runs, 2 = the read is refused. It fails open: an error before the decision exits
// 0. A log that it cannot write is ignored: the decision stands. Binary files (.png .jpg .jpeg .gif
// .webp .pdf .ipynb), folders, missing files and files over 20 MB are not checked.
//
// The same in every repo that has this script (template: claude-config skills/bootstrap-project).
import { readFileSync, readSync, appendFileSync, mkdirSync, statSync, realpathSync } from 'node:fs';
import { isatty } from 'node:tty';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { Buffer } from 'node:buffer';
// explicit imports: a repo whose ESLint config has no Node globals still lints this file
import process from 'node:process';
import console from 'node:console';
import { checkReport } from './run-report.mjs';

/** A file over this line count is big. */
export const BIG_LINES = 800;
/** The largest range (in lines) that a Read of a big file may return. */
export const MAX_RANGE = 200;
/** The range (in lines) that the refusal advises. */
export const ADVISED = 150;
/** The line count that Read returns when the call has no limit. */
export const READ_DEFAULT = 2000;
/** A file over this size (bytes) is not checked: counting it can hit the hook timeout. */
export const MAX_BYTES = 20 * 1024 * 1024;
/** The largest log line (bytes, UTF-8, with its line end). */
export const LOG_LINE_BYTES = 2000;
/** The file extensions that are not checked (Read handles them with other parameters). */
export const SKIP_EXT = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.pdf', '.ipynb'];
/** Returns the path of the big-file read log: BIG_FILE_LOG of env, else ~/.claude/pipeline-dashboard/big-file-reads.jsonl. */
export const LOG_FILE = (env = process.env) => env.BIG_FILE_LOG || path.join(os.homedir(), '.claude', 'pipeline-dashboard', 'big-file-reads.jsonl');

const MAP_RE = /^- (.+) \((\d+) lines\): \S.*$/;

/** Returns the line count of a buffer: the newline count, plus 1 when the buffer is not empty and does not end with a newline. */
export function countLines(buf) {
  let n = 0;
  for (let i = 0; i < buf.length; i++) if (buf[i] === 10) n++;
  if (buf.length && buf[buf.length - 1] !== 10) n++;
  return n;
}

/** Returns a positive finite number rounded up, or null (a string, 0, a negative value, NaN, no value). */
export function num(v) {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.ceil(v) : null;
}

/**
 * Returns null when the file is not big (lines <= BIG_LINES), else {decision, reason}: deny/no-range
 * when the call has no valid offset and no valid limit; deny/range-over-200 when the lines that Read
 * would return are over MAX_RANGE; else allow/range.
 */
export function decide({ lines, offset, limit }) {
  if (!(lines > BIG_LINES)) return null;
  const o = num(offset), l = num(limit);
  if (o === null && l === null) return { decision: 'deny', reason: 'no-range' };
  const range = Math.min(l ?? READ_DEFAULT, lines - (o ?? 1) + 1);
  if (range > MAX_RANGE) return { decision: 'deny', reason: 'range-over-200' };
  return { decision: 'allow', reason: 'range' };
}

/**
 * Returns the top folder of the git checkout of dir, or dir when git fails. The session can stand
 * in a subfolder; the log file path and the map line are relative to the top folder.
 */
export function topLevel(dir) {
  try {
    const out = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return out || dir;
  } catch { return dir; }
}

const real = (p) => { try { return realpathSync(p); } catch { return p; } };

/**
 * Returns the log key of a file: the path relative to top with / separators when the file is inside
 * top, else the absolute path with the home folder as ~. Both paths go through realpath first (a
 * realpath error keeps the path), so a path through a symlink gives the same key.
 */
export function relFile(file, top) {
  const f = real(file);
  const t = real(top);
  const rel = path.relative(t, f);
  // a folder named "..x" inside top is inside; only ".." itself or "../…" is outside
  if (rel && rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel)) return rel.split(path.sep).join('/');
  for (const home of new Set([os.homedir(), real(os.homedir())])) {
    if (home && (f === home || f.startsWith(home + path.sep))) return `~${f.slice(home.length)}`.split(path.sep).join('/');
  }
  return f.split(path.sep).join('/');
}

const bound = (v, max) => (typeof v === 'string' ? v.slice(0, max) : null);

/**
 * Returns the JSON text of one big-file read log line (no line end), or null when the line does not
 * fit in LOG_LINE_BYTES bytes with its line end. project and slug are cut to 200 characters, session
 * to 100 (not a string → null); then file is cut from its start ("…" in front) until the line fits.
 */
export function logLine({ ts = new Date().toISOString(), project = null, slug = null, session = null, file, lines, decision, reason, offset = null, limit = null }) {
  const obj = {
    v: 1, ts, project: bound(project, 200), slug: bound(slug, 200), session: bound(session, 100),
    file: String(file ?? ''), lines, decision, reason, offset: num(offset), limit: num(limit),
  };
  const fits = () => Buffer.byteLength(`${JSON.stringify(obj)}\n`) <= LOG_LINE_BYTES;
  if (fits()) return JSON.stringify(obj);
  const full = obj.file;
  // one cut per character at most: the loop always ends
  for (let k = 1; k <= full.length; k++) {
    obj.file = k === full.length ? '' : `…${full.slice(k)}`;
    if (fits()) return JSON.stringify(obj);
  }
  return null;
}

/**
 * Returns the first line of the ## File map section of the report text whose path is rel and that
 * has the map line format "- <path> (<n> lines): <ranges>", or null.
 */
export function mapLine(reportText, rel) {
  const lines = String(reportText).split('\n');
  const at = lines.findIndex((l) => l.replace(/\s+$/, '') === '## File map');
  if (at < 0) return null;
  for (let i = at + 1; i < lines.length && !/^## /.test(lines[i]); i++) {
    const l = lines[i].replace(/\s+$/, '');
    if (!l.startsWith(`- ${rel} (`)) continue;
    const m = MAP_RE.exec(l);
    if (m && m[1] === rel) return l;
  }
  return null;
}

/** Returns the refusal text for the model, with the map line at the end when there is one. */
export function message({ rel, lines, reason, map = null }) {
  const why = reason === 'no-range' ? 'Do not read it whole.' : `A range of more than ${MAX_RANGE} lines is too big.`;
  const text = `Big-file rule: ${rel} has ${lines} lines. ${why} Run grep -n with a function or section name first, then Read it with offset and limit, at most ${ADVISED} lines per call. Read the next range in a second call when you need more.`;
  return map ? `${text}\nFile map (run report): ${map}` : text;
}

/** Parses the stdin text of a hook. Bad JSON gives {}. */
function parseInput(text) {
  try {
    const v = JSON.parse(text || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch { return {}; }
}

/** Appends one line to the log file; an error is ignored (the decision stands). */
function appendLog(file, line) {
  if (line === null) return;
  try {
    mkdirSync(path.dirname(file), { recursive: true });
    appendFileSync(file, `${line}\n`, { flag: 'a' });
  } catch { /* the log is a record; the decision stands */ }
}

/**
 * Runs the hook. Returns {code, stderr}; never throws. argv: [--report <r>] [--slug <s>] [--project <p>].
 * input: the stdin text; env: the environment; cwd: the folder when stdin has no cwd. code 2 = refused.
 */
export function run(argv, { input = '', env = process.env, cwd = process.cwd() } = {}) {
  try {
    const args = { report: null, slug: null, project: null };
    for (let i = 0; i < argv.length; i++) {
      const name = /^--(report|slug|project)$/.exec(argv[i]);
      if (name) args[name[1]] = argv[++i] ?? null;
    }
    const hook = parseInput(input);
    const inp = hook.tool_input && typeof hook.tool_input === 'object' ? hook.tool_input : {};
    if (hook.tool_name !== 'Read' || typeof inp.file_path !== 'string' || !inp.file_path) return { code: 0, stderr: '' };
    const dir = typeof hook.cwd === 'string' && hook.cwd ? hook.cwd : cwd;
    const file = path.resolve(dir, inp.file_path);
    if (SKIP_EXT.includes(path.extname(file).toLowerCase())) return { code: 0, stderr: '' };
    const st = statSync(file);
    if (!st.isFile() || st.size > MAX_BYTES) return { code: 0, stderr: '' };
    const lines = countLines(readFileSync(file));
    const d = decide({ lines, offset: inp.offset, limit: inp.limit });
    if (!d) return { code: 0, stderr: '' };
    const top = topLevel(dir);
    const rel = relFile(file, top);
    appendLog(LOG_FILE(env), logLine({
      project: args.project, slug: args.slug, session: hook.session_id, file: rel, lines,
      decision: d.decision, reason: d.reason, offset: inp.offset, limit: inp.limit,
    }));
    if (d.decision === 'allow') return { code: 0, stderr: '' };
    let map = null;
    try { if (args.report) map = mapLine(readFileSync(checkReport(top, args.report), 'utf8'), rel); } catch { map = null; }
    return { code: 2, stderr: `${message({ rel, lines, reason: d.reason, map })}\n` };
  } catch {
    return { code: 0, stderr: '' };
  }
}

/**
 * Reads stdin to its end when it is not a terminal; an error gives the text read so far.
 * It does not touch process.stdin: that makes fd 0 non-blocking, and a read before the writer
 * wrote then fails with EAGAIN (the hook would see no input and allow a whole read).
 * EAGAIN still comes when the parent made the pipe non-blocking: wait 10 ms and read again, max 5 s.
 */
export function readStdin(fd = 0) {
  const parts = [];
  try {
    if (isatty(fd)) return '';
    const buf = Buffer.alloc(65536);
    const sleeper = new Int32Array(new SharedArrayBuffer(4));
    for (let waited = 0; ;) {
      let n;
      try { n = readSync(fd, buf, 0, buf.length, null); } catch (e) {
        if (e && e.code === 'EAGAIN' && waited < 5000) { Atomics.wait(sleeper, 0, 0, 10); waited += 10; continue; }
        if (e && e.code === 'EOF') break;
        throw e;
      }
      if (n === 0) break;
      parts.push(Buffer.from(buf.subarray(0, n)));
    }
  } catch { /* the text read so far */ }
  return Buffer.concat(parts).toString('utf8');
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  let r;
  try { r = run(process.argv.slice(2), { input: readStdin() }); } catch { r = { code: 0, stderr: '' }; }
  if (r.stderr) console.error(r.stderr.replace(/\n$/, ''));
  process.exitCode = r.code;
}
