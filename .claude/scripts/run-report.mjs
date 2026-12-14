#!/usr/bin/env node
// run-report.mjs — write the Timeline and `## Finish` lines of a run report in one call, and rebuild
// the PR body of the finish step from the live body, the new decision sheet and the report.
//
//   node .claude/scripts/run-report.mjs timeline --report <r> --line <text> [--line <text> …]
//   node .claude/scripts/run-report.mjs edit --report <r> --prefix <text> [--hash work|head] (--path <p> … | --changed --known <text>)
//   node .claude/scripts/run-report.mjs finish --report <r> [--line <text> …] [--question <q<n>> --text <item text> …]
//                                               [--bar <key>=<value> …] [--fixed-hash <sha>] [--timeline <text> …]
//   node .claude/scripts/run-report.mjs map --report <r> --line '- <path> (<n> lines): <name> <from>-<to>, …' [--line …]
//   node .claude/scripts/run-report.mjs pr-body --report <r> --pr <n> --sheet <sheet .md> --base <ref> --out <file>
//                                               [--live <file>] [--row '<check>::<result>' …]
//   node .claude/scripts/run-report.mjs sheet --from <out>.tmp --out <out> [--report <r>]
//
// timeline — appends one line "- HH:MM:SS — <text>" per --line at the end of the ## Timeline section
//            (local time, the same time for all lines of one call).
// edit     — appends one Timeline line "<prefix> <path> <hash>" per path. --hash work (default): the
//            git hash-object value of the working file; --hash head: the blob of HEAD:<path>; a path
//            that does not exist there: "new". --changed takes the changed paths of git status (both
//            names of a rename), minus the paths that a Timeline line "<known> <id> <path> <hash>"
//            names, minus the files that never ship (.env*, .claude/settings.local.json, .plans/…).
// finish   — sets lines of the ## Finish section (made right after ## Timeline when it is missing):
//            --line '- <key>: <rest>' replaces the line of that exact key or appends it (never a
//            q<n> line; a "fixed (<sha>)" line keeps its hash); --question/--text appends
//            "- q<n>: <text> | open" once; --bar <key>=<value> replaces the part after the last " | ";
//            --fixed-hash adds " (<sha>)" to each line that ends with ": fixed"; --timeline appends
//            Timeline lines in the same write.
// map      — sets lines of the ## File map section (made right after ## Timeline when it is missing):
//            each --line '- <path> (<n> lines): <ranges>' replaces the line of the same path or is
//            appended. A leading ./ of the path is removed; a line is cut to 1,000 characters. The
//            Read hook (big-file-guard.mjs) gives the line of a file back with each refusal.
// pr-body  — writes the new PR body to --out (never runs gh pr edit). The live body comes from
//            --live, else from gh pr view. Exit 1 "fallback: <reason>" when the live body cannot be
//            read safely; nothing is written then.
// sheet    — checks the decision sheet in <out>.tmp (one start marker, one end marker after it, and
//            the ## Needs you and ## Decided by policy headings between them), then renames it to
//            <out> in one step, so a compaction never leaves a half or an empty sheet. With --report it
//            adds the Timeline line "decision sheet: written — <out file name>". --out is any .md path
//            whose folder exists, not a symlink, and not a run report; an existing <out> must be empty
//            or a decision sheet, so the rename never replaces another file. A failed check (exit 2) keeps
//            <out> as it was and keeps <out>.tmp for the next try. A failed Timeline write after the
//            rename gives exit 2 with "renamed …, but the Timeline line failed": the sheet is in place.
//
// --report must be an existing regular .md file (not a symlink) in a folder whose real path ends in
// /.plans/auto-runs, with a ## Timeline heading. It is required for every command except sheet, where
// it is optional. For pr-body, --out must be <report dir>/<report name>-pr-body.md.
// No argument may hold a | character, a ', a backtick or $. Exit 0 = done, 1 = fallback (pr-body
// only), 2 = a bad call or an error (the report is not changed). Each write goes to a temp file in
// the same folder, then a rename. Only one writer at a time: the rename stops a half-written file, it
// does not merge two writers.
//
// The same in every repo that has this script (template: claude-config skills/bootstrap-project).
import { readFileSync, writeFileSync, renameSync, rmSync, lstatSync, realpathSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// explicit imports: a repo whose ESLint config has no Node globals still lints this file
import process from 'node:process';
import console from 'node:console';

const USAGE = [
  'usage:',
  '  node .claude/scripts/run-report.mjs timeline --report <r> --line <text> [--line <text> …]',
  '  node .claude/scripts/run-report.mjs edit --report <r> --prefix <text> [--hash work|head] (--path <p> … | --changed --known <text>)',
  '  node .claude/scripts/run-report.mjs finish --report <r> [--line <text> …] [--question <q<n>> --text <item text> …] [--bar <key>=<value> …] [--fixed-hash <sha>] [--timeline <text> …]',
  "  node .claude/scripts/run-report.mjs map --report <r> --line '- <path> (<n> lines): <name> <from>-<to>, …' [--line …]",
  '  node .claude/scripts/run-report.mjs pr-body --report <r> --pr <n> --sheet <sheet .md> --base <ref> --out <file> [--live <file>] [--row <check>::<result> …]',
  '  node .claude/scripts/run-report.mjs sheet --from <out>.tmp --out <out> [--report <r>]',
  'No argument may hold a | character, a quote, a backtick or $.',
].join('\n');

// the options of each command: name → 'one' (a value), 'list' (repeated values) or 'flag' (no value)
const OPTIONS = {
  timeline: { report: 'one', line: 'list' },
  edit: { report: 'one', prefix: 'one', hash: 'one', path: 'list', changed: 'flag', known: 'one' },
  finish: { report: 'one', line: 'list', question: 'list', text: 'list', bar: 'list', 'fixed-hash': 'one', timeline: 'list' },
  map: { report: 'one', line: 'list' },
  'pr-body': { report: 'one', pr: 'one', sheet: 'one', base: 'one', out: 'one', live: 'one', row: 'list' },
  sheet: { report: 'one', from: 'one', out: 'one' },
};
const BAD_CHARS = /[|'`$]/;

export const MARK_START = '<!-- decision-sheet:start v1 -->';
export const MARK_START_2 = '<!-- decision-sheet:start v1 part=2 -->';
export const MARK_END = '<!-- decision-sheet:end -->';
export const DEFECTS_START = '<!-- defects-other-repos:start -->';
export const DEFECTS_END = '<!-- defects-other-repos:end -->';

/** A bad call or an error: exit 2 with the message. */
class CallError extends Error {}

/** Runs git with the arguments in the folder cwd, with no shell. Returns the output as a Buffer. */
export function git(args, cwd) {
  return execFileSync('git', args, { cwd, maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'buffer' });
}

/** Returns the text with each line end replaced by a space. */
export const oneLineText = (s) => String(s).replace(/\r\n|\r|\n/g, ' ');

/** Returns HH:MM:SS of the date in local time. */
export function clock(now) {
  const p = (n) => String(n).padStart(2, '0');
  return `${p(now.getHours())}:${p(now.getMinutes())}:${p(now.getSeconds())}`;
}

const isHeading2 = (l) => /^## /.test(l);

/** Returns the index of the first line that is the heading `## <name>`, or -1. */
function headingAt(lines, name) {
  return lines.findIndex((l) => l.replace(/\s+$/, '') === `## ${name}`);
}

/** Returns the index after the section that starts at line start: the next `## ` heading or the line count. */
function sectionEnd(lines, start) {
  for (let i = start + 1; i < lines.length; i++) if (isHeading2(lines[i])) return i;
  return lines.length;
}

/** Returns the index of the last non-empty line of the section (the heading itself when the section is empty). */
function lastFilled(lines, start, end) {
  let last = start;
  for (let i = start + 1; i < end; i++) if (lines[i].trim()) last = i;
  return last;
}

/**
 * Appends lines at the end of the section that starts at line start (after its last non-empty line).
 * An empty section gets a blank line after the heading and one before the next heading.
 */
function appendToSection(lines, start, add) {
  if (!add.length) return;
  const end = sectionEnd(lines, start);
  const last = lastFilled(lines, start, end);
  if (last === start) lines.splice(start + 1, end - start - 1, '', ...add, '');
  else lines.splice(last + 1, 0, ...add);
}

/**
 * Returns the report text with one Timeline line "- HH:MM:SS — <line>" per line, after the last
 * non-empty line of the ## Timeline section. Throws when the report has no ## Timeline heading.
 */
export function addTimeline(text, add, now) {
  const lines = text.split('\n');
  const at = headingAt(lines, 'Timeline');
  if (at < 0) throw new CallError('the report has no ## Timeline heading');
  const t = clock(now);
  appendToSection(lines, at, add.map((l) => `- ${t} — ${oneLineText(l)}`));
  return lines.join('\n');
}

/**
 * Returns the key of a `- <key>: <rest>` line, or null. An older-defect id `older-<file>:<line>`
 * is one key with its line number, so two older defects of one file do not share a key.
 */
export function lineKey(line) {
  const m = /^- (older-[^:]+:\d+|[^:]+):/.exec(line);
  return m ? m[1] : null;
}

/**
 * Returns {text, set}: the report with the ## Finish lines set (see the header), and the count of
 * lines that changed. The section is made right after the Timeline section when it is missing.
 * Throws for a --line with no key and for a --bar whose line does not exist.
 */
export function setFinishLines(text, { lines: add = [], questions = [], bars = [], fixedHash = null } = {}) {
  const lines = text.split('\n');
  let at = headingAt(lines, 'Finish');
  if (at < 0 && bars.length) throw new CallError(`--bar: no "- ${bars[0].key}: <text> | <value>" line under ## Finish`);
  // nothing to add (only --fixed-hash or --timeline): no empty ## Finish heading
  if (at < 0 && !add.length && !questions.length) return { text, set: 0 };
  if (at < 0) {
    const tl = headingAt(lines, 'Timeline');
    if (tl < 0) throw new CallError('the report has no ## Timeline heading');
    const last = lastFilled(lines, tl, sectionEnd(lines, tl));
    lines.splice(last + 1, 0, '', '## Finish');
    at = last + 2;
  }
  let set = 0;
  const find = (key) => {
    const end = sectionEnd(lines, at);
    for (let i = at + 1; i < end; i++) if (lines[i].startsWith(`- ${key}:`)) return i;
    return -1;
  };
  for (const raw of add) {
    const line = oneLineText(raw).replace(/\s+$/, '');
    const key = lineKey(line);
    if (!key) throw new CallError(`--line is not a "- <key>: <text>" line: ${line}`);
    // a PO question line changes only through --question and --bar
    if (/^q\d+$/.test(key)) continue;
    const i = find(key);
    if (i < 0) { appendToSection(lines, at, [line]); set++; continue; }
    let next = line;
    const kept = /: fixed (\([0-9a-f]+\))$/.exec(lines[i]);
    if (kept && line.endsWith(': fixed')) next = `${line} ${kept[1]}`;
    if (lines[i] !== next) { lines[i] = next; set++; }
  }
  for (const { q, text: itemText } of questions) {
    if (find(q) >= 0) continue;
    appendToSection(lines, at, [`- ${q}: ${oneLineText(itemText).trim()} | open`]);
    set++;
  }
  for (const { key, value } of bars) {
    const i = find(key);
    const cut = i < 0 ? -1 : lines[i].lastIndexOf(' | ');
    if (cut < 0) throw new CallError(`--bar: no "- ${key}: <text> | <value>" line under ## Finish`);
    const next = `${lines[i].slice(0, cut)} | ${oneLineText(value)}`;
    if (lines[i] !== next) { lines[i] = next; set++; }
  }
  if (fixedHash) {
    const end = sectionEnd(lines, at);
    for (let i = at + 1; i < end; i++) {
      const l = lines[i].replace(/\s+$/, '');
      const key = lineKey(l);
      if (key && l === `- ${key}: fixed`) { lines[i] = `${l} (${fixedHash})`; set++; }
    }
  }
  return { text: lines.join('\n'), set };
}

/** The longest File map line; a longer one is cut. */
const MAP_LINE_CHARS = 1000;

/**
 * Returns {text, set}: the report with the ## File map lines set, and the count of lines that
 * changed. Each line must be "- <path> (<n> lines): <ranges>" (the path is everything before the
 * last " (<n> lines): ", so a path with spaces works); a leading ./ of the path is removed and the
 * line is cut to 1,000 characters. A line whose path has a line in the section replaces it, else it
 * is appended. The section is made right after the Timeline section when it is missing. Throws a
 * CallError for a line in another format, a path that starts with / or ~ (not from the repo root),
 * a path too long to keep the "(<n> lines): " part in 1,000 characters, and a report with no
 * ## Timeline heading.
 */
export function setMapLines(text, add) {
  const parsed = add.map((raw) => {
    const l = oneLineText(raw).replace(/\s+$/, '');
    const m = /^- (.+) \((\d+) lines\): \S.*$/.exec(l);
    if (!m) throw new CallError(`--line is not a "- <path> (<n> lines): <ranges>" line: ${l}`);
    const p = m[1].replace(/^\.\//, '');
    // the Read hook looks the line up by the path from the repo root: an absolute path never matches
    if (/^[/~]/.test(p)) throw new CallError(`--line path is not from the repo root: ${p}`);
    // the cut keeps "- <path> (<n> lines): " and one range character, so the line can still be found
    if (`- ${p} (${m[2]} lines): `.length >= MAP_LINE_CHARS) throw new CallError(`--line path is too long: ${p}`);
    let line = `- ${p}${l.slice(2 + m[1].length)}`.slice(0, MAP_LINE_CHARS);
    // a cut between the two halves of a surrogate pair leaves half a character: drop it
    if (/[\uD800-\uDBFF]$/.test(line)) line = line.slice(0, -1);
    return { p, line };
  });
  const lines = text.split('\n');
  let at = headingAt(lines, 'File map');
  if (at < 0) {
    const tl = headingAt(lines, 'Timeline');
    if (tl < 0) throw new CallError('the report has no ## Timeline heading');
    const last = lastFilled(lines, tl, sectionEnd(lines, tl));
    lines.splice(last + 1, 0, '', '## File map');
    at = last + 2;
  }
  let set = 0;
  for (const { p, line } of parsed) {
    const end = sectionEnd(lines, at);
    let i = -1, lastMap = -1;
    for (let k = at + 1; k < end; k++) {
      const m = /^- (.+) \((\d+) lines\): /.exec(lines[k]);
      if (!m) continue;
      lastMap = k;
      if (i < 0 && m[1] === p) i = k;
    }
    // a new path goes after the last map line, not after a launcher Timeline line appended below it
    if (i < 0 && lastMap >= 0) { lines.splice(lastMap + 1, 0, line); set++; continue; }
    if (i < 0) { appendToSection(lines, at, [line]); set++; continue; }
    if (lines[i] !== line) { lines[i] = line; set++; }
  }
  return { text: lines.join('\n'), set };
}

/** Returns true for a file that never ships: .env* at any depth, .claude/settings.local.json, a path under .plans/. */
export function neverShips(p) {
  return /(^|\/)\.env[^/]*$/.test(p) || p === '.claude/settings.local.json' || p.startsWith('.plans/');
}

/**
 * Returns the paths that the Timeline edit lines "<known> <id> <path> <hash>" name. The lines
 * "<known> open <id>" and "<known> closed <id>" are not edit lines.
 */
export function knownPaths(reportText, known) {
  const out = new Set();
  for (const line of reportText.split('\n')) {
    const m = /^- [^—]*? — (.*)$/.exec(line);
    if (!m || !m[1].startsWith(`${known} `)) continue;
    const words = m[1].slice(known.length + 1).split(' ');
    if (words.length < 3 || words[0] === 'open' || words[0] === 'closed') continue;
    out.add(words.slice(1, -1).join(' '));
  }
  return out;
}

/** Returns the changed paths of git status (both names of a rename, untracked files too), sorted. */
export function statusPaths(root) {
  const parts = git(['status', '--porcelain=v1', '-z', '--untracked-files=all'], root).toString('utf8').split('\0');
  const out = new Set();
  for (let i = 0; i < parts.length; i++) {
    const e = parts[i];
    if (e.length < 4) continue;
    out.add(e.slice(3));
    // a rename or a copy: the next field is the old name
    if (/[RC]/.test(e.slice(0, 2)) && parts[i + 1]) out.add(parts[++i]);
  }
  return [...out].sort();
}

/**
 * Returns the hash of the path: the working file (work) or the HEAD blob (head), or "new" when it does
 * not exist there. Any other error (git fails, the file cannot be read) is thrown, so the report does not change.
 */
export function hashOf(root, p, mode) {
  if (mode === 'head') {
    try {
      return git(['rev-parse', '--verify', '-q', `HEAD:${p}`], root).toString('utf8').trim();
    } catch (e) {
      // --verify -q: exit 1 with no message means that HEAD has no such path
      if (e && e.status === 1 && !String(e.stderr || '').trim()) return 'new';
      throw e;
    }
  }
  let st;
  try {
    st = lstatSync(path.join(root, p));
  } catch (e) {
    if (e && (e.code === 'ENOENT' || e.code === 'ENOTDIR')) return 'new';
    throw e;
  }
  if (st.isDirectory()) return 'new';
  return git(['hash-object', '--', p], root).toString('utf8').trim();
}

/** Returns the key of a checkbox line: its text cut before " Rule: ", " action: ", " fixed in <commit hash>" or " answered: ", trimmed. Null for any other line. */
export function boxKey(line) {
  const b = parseBox(line);
  return b ? b.key : null;
}

// the notes of a follow-up turn: "fixed in <short sha>" (a commit hash, not a word) and "answered: <text>"
const NOTE_RES = [/ fixed in [0-9a-f]{7,40}(?![0-9A-Za-z])/, / answered: /];

/** Parses a checkbox line "- [ ] <n>. <text>". Returns {checked, n, text, key, note} or null. */
export function parseBox(line) {
  const m = /^- \[([ xX])\] (\d+)\. (.*)$/.exec(line);
  if (!m) return null;
  const text = m[3];
  let noteAt = -1;
  for (const re of NOTE_RES) {
    const i = text.search(re);
    if (i >= 0 && (noteAt < 0 || i < noteAt)) noteAt = i;
  }
  let cut = noteAt < 0 ? text.length : noteAt;
  for (const w of [' Rule: ', ' action: ']) {
    const i = text.indexOf(w);
    if (i >= 0 && i < cut) cut = i;
  }
  return { checked: m[1] !== ' ', n: m[2], text, key: text.slice(0, cut).trim(), note: noteAt < 0 ? '' : text.slice(noteAt) };
}

const boxLine = (b, checked, text) => `- [${checked ? 'x' : ' '}] ${b.n}. ${text}`;

/**
 * Splits a decision sheet. Returns {part1, part2} (arrays of lines: part 1 from `## Needs you` up to
 * `## Decided by policy`, part 2 from there up to the sheet's end marker, trailing blank lines cut),
 * or {fallback}.
 */
export function splitSheet(sheetText) {
  const lines = sheetText.split('\n');
  const n = headingAt(lines, 'Needs you');
  if (n < 0) return { fallback: 'the sheet has no ## Needs you heading' };
  const d = lines.findIndex((l, i) => i > n && l.replace(/\s+$/, '') === '## Decided by policy');
  if (d < 0) return { fallback: 'the sheet has no ## Decided by policy heading' };
  let e = lines.findIndex((l, i) => i > d && l.trim() === MARK_END);
  if (e < 0) e = lines.length;
  const trim = (xs) => { const out = [...xs]; while (out.length && !out[out.length - 1].trim()) out.pop(); return out; };
  return { part1: trim(lines.slice(n, d)), part2: trim(lines.slice(d, e)) };
}

/** Finds the four sheet markers of a body. Returns {s1, e1, s2, e2} (line indexes) or {fallback}. */
export function findMarkers(lines) {
  const at = (m) => lines.reduce((acc, l, i) => (l.trim() === m ? [...acc, i] : acc), []);
  const s1 = at(MARK_START), s2 = at(MARK_START_2), e = at(MARK_END);
  if (!s1.length || !s2.length || e.length < 2) return { fallback: 'the live body has no decision-sheet markers' };
  if (s1.length > 1 || s2.length > 1 || e.length > 2) return { fallback: 'a decision-sheet marker appears more than once in the live body' };
  if (!(s1[0] < e[0] && e[0] < s2[0] && s2[0] < e[1])) return { fallback: 'the decision-sheet markers of the live body are out of order' };
  return { s1: s1[0], e1: e[0], s2: s2[0], e2: e[1] };
}

/** Returns the boxes of the lines with their part, or {fallback} when two have the same key. */
function boxesOf(parts, who) {
  const map = new Map();
  for (const [part, lines] of parts) {
    for (const l of lines) {
      const b = parseBox(l);
      if (!b) continue;
      if (map.has(b.key)) return { fallback: `two ${who} boxes have the same key: ${b.key}` };
      map.set(b.key, { ...b, part });
    }
  }
  return { map };
}

/** True when a box is in the state that needs no owner: a Needs you box unticked, a policy box ticked, no note. */
const isDefault = (b) => !b.note && (b.part === 1 ? !b.checked : b.checked);

/**
 * Applies the live ticks to the new sheet parts. Returns {part1, part2, kept, dropped} or {fallback}.
 * A new box whose key a live box has takes the live tick state and the live note (a box that moved
 * to the other part keeps its new state when the live box was in its default state). A live box
 * with no match is dropped when it is in its default state, else the result is a fallback.
 */
export function mergeTicks(newParts, liveParts) {
  const live = boxesOf([[1, liveParts[0]], [2, liveParts[1]]], 'live');
  if (live.fallback) return live;
  const fresh = boxesOf([[1, newParts[0]], [2, newParts[1]]], 'new-sheet');
  if (fresh.fallback) return fresh;
  let kept = 0;
  const used = new Set();
  const apply = (lines, part) => lines.map((l) => {
    const b = parseBox(l);
    if (!b) return l;
    const lb = live.map.get(b.key);
    if (!lb) return l;
    used.add(b.key);
    kept++;
    const checked = lb.part !== part && isDefault(lb) ? b.checked : lb.checked;
    const text = lb.note && !b.text.endsWith(lb.note) ? `${b.text}${lb.note}` : b.text;
    return boxLine(b, checked, text);
  });
  const part1 = apply(newParts[0], 1);
  const part2 = apply(newParts[1], 2);
  let dropped = 0;
  for (const [key, b] of live.map) {
    if (used.has(key)) continue;
    if (!isDefault(b)) return { fallback: `a live box with an owner decision has no match in the new sheet: ${b.n}. ${key}` };
    dropped++;
  }
  return { part1, part2, kept, dropped };
}

/** Returns {at, items} of the numbered list after "Your path to merge:" (items: line indexes), or null. */
function pathList(lines) {
  const at = lines.findIndex((l) => l.trim() === 'Your path to merge:');
  if (at < 0) return null;
  const items = [];
  for (let i = at + 1; i < lines.length && /^\d+\. /.test(lines[i]); i++) items.push(i);
  return items.length ? { at, items } : null;
}

const itemText = (l) => l.replace(/^\d+\. /, '');
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * Builds part 1 again: the live last path step, the Status line and the path when the counts of
 * unticked boxes changed, and one "Unticked by you" line per unticked policy box.
 */
function rebuildPart1(part1, part2, sheetParts, livePart1) {
  const lines = part1.filter((l) => !l.startsWith('Unticked by you: '));
  const unticked = (xs) => xs.map(parseBox).filter((b) => b && !b.checked);
  const q = unticked(part1).length, u = unticked(part2).length;
  const q0 = unticked(sheetParts[0]).length, u0 = unticked(sheetParts[1]).length;
  const livePath = pathList(livePart1);
  const lastStep = livePath ? itemText(livePart1[livePath.items[livePath.items.length - 1]]) : null;
  const path1 = pathList(lines);
  if (path1 && lastStep !== null) {
    const i = path1.items[path1.items.length - 1];
    lines[i] = `${/^\d+\. /.exec(lines[i])[0]}${lastStep}`;
  }
  const statusAt = lines.findIndex((l) => l.startsWith('Status:'));
  if (q !== q0 || u !== u0) {
    if (statusAt >= 0) {
      const own = lines[statusAt];
      if (q > 0) lines[statusAt] = `Status: 🔴 ${plural(q, 'question')}, then merge${q > 5 ? ' (split suggested)' : ''}`;
      else if (u > 0) lines[statusAt] = `Status: 🔴 ${u} line(s) that you unticked, then merge`;
      else lines[statusAt] = /^Status: (🟢|🟡)/.test(own) ? own : 'Status: 🟢 nothing to answer, ready to merge';
    }
    const p = pathList(lines);
    if (p) {
      const old = p.items.map((i) => itemText(lines[i]));
      const steps = [];
      if (q > 0) steps.push(`Answer the ${plural(q, 'question')} below. A tick keeps option A (the recommended one).`);
      if (u > 0) steps.push('Say why in the plan chat (💬) for each line that you unticked (in Checks and details).');
      if (steps.length) steps.push('The "Decision Sheet" check turns green by itself after your last tick.');
      else {
        const optional = old.slice(0, -1).find((s) => s.startsWith('Optional:'));
        if (optional) steps.push(optional);
      }
      steps.push(old[old.length - 1]);
      lines.splice(p.items[0], p.items.length, ...steps.map((s, k) => `${k + 1}. ${s}`));
    }
  }
  const st = lines.findIndex((l) => l.startsWith('Status:'));
  if (st >= 0) {
    const notes = unticked(part2).map((b) => `Unticked by you: ${b.n}. ${b.text.split(' Rule:')[0].trim()} (in Checks and details)`);
    lines.splice(st + 1, 0, ...notes);
  }
  return lines;
}

/**
 * Returns the report's D<n> lines in the PR body form:
 * "- D<n> <[kind] ><target> — <one line> — ticket: <value without (item: …)>".
 */
export function defectLines(reportText) {
  const lines = reportText.split('\n');
  const at = headingAt(lines, 'Defects in other repos');
  if (at < 0) return [];
  const out = [];
  for (let i = at + 1; i < sectionEnd(lines, at); i++) {
    const m = /^- (D\d+)\.? +(?:(\[[\w-]+\]) +)?(.*)$/.exec(lines[i]);
    if (!m) continue;
    const parts = m[3].split(' — ');
    const target = parts[0];
    const srcAt = parts.findIndex((p, k) => k > 0 && /^(source|evidence|ticket): /.test(p));
    const one = parts.slice(1, srcAt < 0 ? parts.length : srcAt).join(' — ');
    const tAt = m[3].lastIndexOf(' — ticket: ');
    const ticket = tAt < 0 ? 'open' : m[3].slice(tAt + ' — ticket: '.length).replace(/ \(item: .*\)$/, '');
    out.push(`- ${m[1]} ${m[2] ? `${m[2]} ` : ''}${target} — ${one} — ticket: ${ticket}`);
  }
  return out;
}

/** Returns the lines of the Finish section of the report. */
function finishLines(reportText) {
  const lines = reportText.split('\n');
  const at = headingAt(lines, 'Finish');
  return at < 0 ? [] : lines.slice(at + 1, sectionEnd(lines, at));
}

const isNone = (l) => /^(- )?None\.?$/.test(l.trim());

/** Adds lines to a body section (after its last "- " line, or right after the heading), once each; drops its None line first. */
function addToBodySection(lines, heading, add, stop = () => false) {
  const at = headingAt(lines, heading);
  if (at < 0 || !add.length) return 0;
  const end = () => { let i = at + 1; while (i < lines.length && !isHeading2(lines[i]) && !stop(lines[i])) i++; return i; };
  const fresh = add.filter((a) => !lines.slice(at + 1, end()).includes(a));
  if (!fresh.length) return 0;
  for (let i = at + 1; i < end(); i++) if (isNone(lines[i])) { lines.splice(i, 1); i--; }
  let last = at;
  for (let i = at + 1; i < end(); i++) if (lines[i].startsWith('- ')) last = i;
  lines.splice(last + 1, 0, ...fresh);
  return fresh.length;
}

/** The first two lines of the `## After merge` box (a GitHub alert); each step under them is a `> - ` line. */
export const AFTER_MERGE_BOX = ['> [!IMPORTANT]', '> Do these steps by hand after you merge:'];

/**
 * Adds steps (`- <text>` lines) to `## After merge`, once each. A section with only `None` or ticket lines
 * gets the box first; a section of the old shape (plain `- ` steps, no box) keeps plain lines. Returns the
 * count of added steps.
 */
function addAfterMerge(lines, add, stop = () => false) {
  const at = headingAt(lines, 'After merge');
  if (at < 0 || !add.length) return 0;
  const end = () => { let i = at + 1; while (i < lines.length && !isHeading2(lines[i]) && !stop(lines[i])) i++; return i; };
  const body = () => lines.slice(at + 1, end());
  const hasBox = body().some((l) => l.trim() === AFTER_MERGE_BOX[0]);
  const plain = !hasBox && body().some((l) => l.startsWith('- '));
  if (plain) return addToBodySection(lines, 'After merge', add, stop);
  const fresh = add.map((a) => `> ${a}`).filter((a) => !body().includes(a));
  if (!fresh.length) return 0;
  for (let i = at + 1; i < end(); i++) if (isNone(lines[i])) { lines.splice(i, 1); i--; }
  if (!hasBox) {
    // a blank line after the box: else Markdown reads a ticket line under it as a part of the box
    const next = lines[at + 1] ?? '';
    lines.splice(at + 1, 0, ...AFTER_MERGE_BOX, ...fresh, ...(next.trim() && !isHeading2(next) ? [''] : []));
    return fresh.length;
  }
  let last = at + 1;
  for (let i = at + 1; i < end(); i++) if (lines[i].startsWith('>')) last = i;
  lines.splice(last + 1, 0, ...fresh);
  return fresh.length;
}

/** Splits a table row into its cells (without the outer pipes). */
const cellsOf = (row) => row.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
const nameOf = (cell) => cell.replace(/`/g, '').trim();

/** Returns {start, end} of the table rows (not the header and the separator) under ### Verification, or null. */
function verificationRows(lines) {
  const at = lines.findIndex((l) => l.replace(/\s+$/, '') === '### Verification');
  if (at < 0) return null;
  let i = at + 1;
  while (i < lines.length && !lines[i].trim()) i++;
  const top = i;
  while (i < lines.length && lines[i].trim().startsWith('|')) i++;
  if (i - top < 2) return null;
  return { start: top + 2, end: i };
}

/** Sets the result cells of the Verification table from the rows ("<check>::<result>"). Throws when two rows match. */
function applyRows(lines, rows) {
  for (const { check, result } of rows) {
    const t = verificationRows(lines);
    if (!t) throw new CallError('--row: the live body has no ### Verification table');
    // an exact name wins over a prefix: "npm test" is the full row, not also "npm test -- src/a.test.ts"
    const exact = [], hits = [];
    for (let i = t.start; i < t.end; i++) {
      const name = nameOf(cellsOf(lines[i])[0]);
      if (name === check) exact.push(i);
      if (name.startsWith(check)) hits.push(i);
    }
    if (exact.length === 1) hits.splice(0, hits.length, exact[0]);
    if (hits.length > 1) throw new CallError(`--row: ${hits.length} Verification rows match ${check}`);
    if (hits.length === 1) lines[hits[0]] = `| ${cellsOf(lines[hits[0]])[0]} | ${result} |`;
    else lines.splice(t.end, 0, `| ${check} | ${result} |`);
  }
}

/**
 * Returns the Checks line from the Verification rows and the part 2 "Checked by machines" lines,
 * by the counting rule of skill-5-ship Step 5. A row whose result starts with `batched`
 * (the Test (full) row of a pipeline run) is not counted. No counted check gives `Checks: none counted`.
 */
export function checksLine(lines, part2) {
  const rank = { passed: 0, skipped: 1, failed: 2 };
  const state = new Map();
  const put = (name, s) => { if (name && (!state.has(name) || rank[s] > rank[state.get(name)])) state.set(name, s); };
  const t = verificationRows(lines);
  if (t) {
    for (let i = t.start; i < t.end; i++) {
      const cells = cellsOf(lines[i]);
      const result = cells.slice(1).join(' | ').trim();
      // a batched row ("batched — main (…)") is no check of the PR: the plans dashboard
      // runs that suite after the merge, so the row is not counted at all
      if (/^\W*batched\b/i.test(result)) continue;
      // "not available yet" anywhere is skipped; "skipped" only as the leading word, so
      // "pass: 312 passed, 2 skipped" is a passed check, not a skipped one
      const s = /^\W*fail/i.test(result) ? 'failed'
        : /not available yet/i.test(result) || /^\W*skipped/i.test(result) || result.endsWith('(suite-mark covers)') ? 'skipped' : 'passed';
      put(nameOf(cells[0]), s);
    }
  }
  const cm = headingAt(part2, 'Checked by machines');
  if (cm >= 0) {
    for (const l of part2.slice(cm + 1)) {
      const m = /^(🔴|⏭️?|✅)\s*(.*)$/u.exec(l.trim());
      if (!m) continue;
      if (m[1].startsWith('⏭') && /^Browser test: none/.test(m[2])) continue;
      const s = m[1] === '🔴' ? 'failed' : m[1].startsWith('⏭') ? 'skipped' : 'passed';
      put(m[2].split(/[:(]/)[0].trim(), s);
    }
  }
  const of = (s) => [...state].filter(([, v]) => v === s).map(([k]) => k);
  const failed = of('failed'), skipped = of('skipped'), passed = of('passed');
  // no counted check at all (for example only a batched row): "all passed" would claim a check that did not run
  if (!state.size) return 'Checks: none counted';
  if (!failed.length && !skipped.length) return 'Checks: all passed';
  if (!failed.length) return `Checks: ${passed.length} passed, ${skipped.length} skipped: ${skipped.join(', ')}`;
  if (!skipped.length) return `Checks: ${failed.length} failed: ${failed.join(', ')}`;
  return `Checks: ${failed.length} failed: ${failed.join(', ')}; ${skipped.length} skipped: ${skipped.join(', ')}`;
}

/**
 * Rebuilds the finish PR body. Returns {body, stats} or {fallback: '<reason>'}.
 * live: the live body; sheet: the new decision sheet; report: the run report; commits: the
 * "<hash> <subject>" lines; rows: [{check, result}].
 */
export function rebuildBody(live, sheet, report, commits, rows = []) {
  // a body edited on the GitHub web page has CRLF line ends; the line rules below read LF lines
  const lines = live.replace(/\r\n?/g, '\n').split('\n');
  if (lines.some((l) => l.replace(/\s+$/, '') === '## Screens')) return { fallback: 'the live body has an old ## Screens section' };
  const mk = findMarkers(lines);
  if (mk.fallback) return mk;
  const sp = splitSheet(sheet.replace(/\r\n?/g, '\n'));
  if (sp.fallback) return sp;
  const livePart1 = lines.slice(mk.s1 + 1, mk.e1);
  const livePart2 = lines.slice(mk.s2 + 1, mk.e2);
  const merged = mergeTicks([sp.part1, sp.part2], [livePart1, livePart2]);
  if (merged.fallback) return merged;
  const part1 = rebuildPart1(merged.part1, merged.part2, [sp.part1, sp.part2], livePart1);
  const part2 = merged.part2;
  // part 2 first: the indexes of part 1 stay valid
  lines.splice(mk.s2 + 1, mk.e2 - mk.s2 - 1, ...part2);
  lines.splice(mk.s1 + 1, mk.e1 - mk.s1 - 1, ...part1);

  // defects block
  const defects = defectLines(report);
  if (defects.length) {
    // one start and one end, in this order, or none: else a later run would replace the text between a stray pair
    const dStarts = lines.filter((l) => l.trim() === DEFECTS_START).length;
    const dEnds = lines.filter((l) => l.trim() === DEFECTS_END).length;
    const ds = lines.findIndex((l) => l.trim() === DEFECTS_START);
    const de = lines.findIndex((l, i) => i > ds && l.trim() === DEFECTS_END);
    if (dStarts > 1 || dEnds > 1 || dStarts !== dEnds || (ds >= 0 && de < 0)) return { fallback: 'the defects block markers of the live body are broken' };
    const block = ['## Defects in other repos', ...defects];
    if (ds >= 0 && de >= 0) lines.splice(ds + 1, de - ds - 1, ...block);
    else {
      while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
      lines.push('', DEFECTS_START, ...block, DEFECTS_END, '');
    }
  }

  // changes
  const ch = lines.findIndex((l) => l.replace(/\s+$/, '') === '### Changes');
  if (ch >= 0) {
    let j = ch + 1;
    while (j < lines.length) {
      const next = lines[j + 1] ?? '';
      if (!lines[j].trim() && (next.startsWith('### ') || next.startsWith('<!--'))) break;
      if (lines[j].startsWith('### ') || lines[j].startsWith('<!--') || lines[j].startsWith('</details>')) break;
      j++;
    }
    lines.splice(ch + 1, j - ch - 1, ...commits);
  }

  // findings
  const finish = finishLines(report);
  let fixedCount = 0;
  const fixed = new Map();
  for (const l of finish) {
    const m = /^- (F\d+): fixed \(([0-9a-f]+)\)\s*$/.exec(l);
    if (m) fixed.set(m[1], m[2]);
  }
  const fa = headingAt(lines, 'Findings');
  if (fa >= 0) {
    for (let i = fa + 1; i < sectionEnd(lines, fa); i++) {
      const m = /^- (F\d+) open: (.*)$/.exec(lines[i]);
      if (!m || !fixed.has(m[1])) continue;
      const why = m[2].lastIndexOf('. Why: ');
      lines[i] = `- ${m[1]} fixed in ${fixed.get(m[1])}: ${why < 0 ? m[2] : m[2].slice(0, why)}`;
      fixedCount++;
    }
  }
  const findingsAdd = [];
  for (const l of finish) {
    const m = /^- (q\d+): (.*) \| in the PR body \(no ticket\)\s*$/.exec(l);
    if (m) findingsAdd.push(`- ${m[1]} open: ${m[2]}. Why: PO question, no ticket`);
  }
  const afterAdd = [];
  for (const l of part1.concat(part2)) {
    const b = parseBox(l);
    if (!b) continue;
    const k = b.key.replace(/\.$/, '');
    if (b.text.includes('action: done (in the PR body, no backend route)')) findingsAdd.push(`- Open: ${k}. Why: in the PR body, no backend route`);
    if (/^release coupling:/i.test(b.text)) afterAdd.push(`- ${k}`);
  }
  const stopAt = (l) => l.startsWith('Checks:') || l.trim() === '<details>' || l.trim().startsWith('<!--');
  addToBodySection(lines, 'Findings', findingsAdd, stopAt);
  addAfterMerge(lines, afterAdd, stopAt);

  // verification rows and the Checks line
  applyRows(lines, rows);
  const checks = checksLine(lines, part2);
  const ci = lines.findIndex((l) => l.startsWith('Checks:'));
  if (ci >= 0) lines[ci] = checks;

  return { body: lines.join('\n'), stats: { parts: 2, kept: merged.kept, dropped: merged.dropped, defects: defects.length, commits: commits.length, fixed: fixedCount, checks } };
}

/** Parses the command line. Returns {cmd, opts} or throws a CallError. */
export function parseArgs(argv) {
  const [cmd, ...rest] = argv;
  const spec = OPTIONS[cmd];
  if (!spec) throw new CallError(`unknown command: ${cmd ?? '(none)'}`);
  const opts = { pairs: [] };
  for (const [k, kind] of Object.entries(spec)) if (kind === 'list') opts[k] = [];
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    const name = a.startsWith('--') ? a.slice(2) : null;
    const kind = name && spec[name];
    if (!kind) throw new CallError(`unknown option: ${a}`);
    if (kind === 'flag') { opts[name] = true; continue; }
    // an option always takes the next argument as its value, also when it starts with "-"
    const v = rest[++i];
    if (v === undefined || v === '') throw new CallError(`${a} needs a value`);
    if (BAD_CHARS.test(v)) throw new CallError(`${a}: the value holds a | character, a quote, a backtick or $`);
    if (kind === 'list') opts[name].push(v);
    else if (opts[name] !== undefined) throw new CallError(`${a} is given twice`);
    else opts[name] = v;
    if (name === 'question') opts.pairs.push({ q: v });
    if (name === 'text') {
      const last = opts.pairs[opts.pairs.length - 1];
      if (!last || last.text !== undefined) throw new CallError('--text must come right after its --question');
      last.text = v;
    }
  }
  if (!opts.report && cmd !== 'sheet') throw new CallError('--report is missing');
  if (cmd === 'sheet') {
    for (const k of ['from', 'out']) if (!opts[k]) throw new CallError(`sheet needs --${k}`);
    if (opts.from !== `${opts.out}.tmp`) throw new CallError('--from must be <--out>.tmp');
  }
  if (cmd === 'timeline' && !opts.line.length) throw new CallError('timeline needs one --line or more');
  if (cmd === 'map' && !opts.line.length) throw new CallError('map needs one --line or more');
  if (cmd === 'edit') {
    if (!opts.prefix) throw new CallError('edit needs --prefix');
    if (opts.hash !== undefined && !['work', 'head'].includes(opts.hash)) throw new CallError('--hash is work or head');
    if (opts.changed ? opts.path.length || !opts.known : !opts.path.length || opts.known !== undefined) {
      throw new CallError('edit needs --path <p> … or --changed --known <text>');
    }
  }
  if (cmd === 'finish') {
    if (opts.pairs.some((p) => !/^q\d+$/.test(p.q) || p.text === undefined)) throw new CallError('--question takes q<n> and needs a --text right after it');
    opts.bars = opts.bar.map((b) => {
      const at = b.indexOf('=');
      if (at <= 0 || at === b.length - 1) throw new CallError(`--bar is <key>=<value>: ${b}`);
      return { key: b.slice(0, at), value: b.slice(at + 1) };
    });
    if (opts['fixed-hash'] !== undefined && !/^[0-9a-f]{4,64}$/.test(opts['fixed-hash'])) throw new CallError('--fixed-hash is a commit hash');
    if (!opts.line.length && !opts.pairs.length && !opts.bar.length && !opts['fixed-hash'] && !opts.timeline.length) throw new CallError('finish needs one change or more');
  }
  if (cmd === 'pr-body') {
    for (const k of ['pr', 'sheet', 'base', 'out']) if (!opts[k]) throw new CallError(`pr-body needs --${k}`);
    if (!/^\d+$/.test(opts.pr)) throw new CallError('--pr is a number');
    // git log reads a value that starts with "-" as an option (for example --output=<file>, a write)
    if (opts.base.startsWith('-')) throw new CallError('--base is a ref, not an option');
    opts.rows = opts.row.map((r) => {
      const at = r.indexOf('::');
      if (at <= 0 || at === r.length - 2) throw new CallError(`--row is <check>::<result>: ${r}`);
      return { check: r.slice(0, at), result: r.slice(at + 2) };
    });
  }
  return { cmd, opts };
}

/**
 * Returns the real paths of the .plans/auto-runs folders that this repo owns: the one of the current
 * checkout (git rev-parse --show-toplevel) and the one of its main checkout (the folder that holds
 * the common git folder; a worktree run writes its report there). A folder that does not exist is left out.
 */
export function repoRunDirs(cwd) {
  const out = (args) => git(args, cwd).toString('utf8').trim();
  let roots;
  try {
    roots = [out(['rev-parse', '--show-toplevel']), path.dirname(path.resolve(cwd, out(['rev-parse', '--git-common-dir'])))];
  } catch {
    throw new CallError('the current folder is not in a git repo');
  }
  const dirs = [];
  for (const root of roots) {
    try { dirs.push(realpathSync(path.join(root, '.plans', 'auto-runs'))); } catch { /* no such folder */ }
  }
  return dirs;
}

/**
 * Checks the --report path. Returns the real file path to write. Throws a CallError when it is not
 * an existing regular .md file in a folder whose real path ends in /.plans/auto-runs, when that
 * folder is not the .plans/auto-runs folder of this repo (the current checkout or its main
 * checkout), or when it has no ## Timeline heading.
 */
export function checkReport(cwd, report) {
  const abs = path.resolve(cwd, report);
  let st;
  try { st = lstatSync(abs); } catch { throw new CallError(`--report does not exist: ${report}`); }
  if (st.isSymbolicLink() || !st.isFile()) throw new CallError(`--report is not a regular file: ${report}`);
  if (!abs.endsWith('.md')) throw new CallError(`--report is not a .md file: ${report}`);
  const dir = realpathSync(path.dirname(abs));
  if (!dir.endsWith(`${path.sep}.plans${path.sep}auto-runs`)) throw new CallError(`--report is not in a .plans/auto-runs folder: ${report}`);
  if (!repoRunDirs(cwd).includes(dir)) throw new CallError(`--report is not in the .plans/auto-runs folder of this repo: ${report}`);
  const file = path.join(dir, path.basename(abs));
  if (headingAt(readFileSync(file, 'utf8').split('\n'), 'Timeline') < 0) throw new CallError('the report has no ## Timeline heading');
  return file;
}

/** Checks the --out path: <report dir>/<report name without .md>-pr-body.md, not a symlink. Returns the real path. */
export function checkOut(cwd, out, reportFile) {
  const abs = path.resolve(cwd, out);
  let dir;
  try { dir = realpathSync(path.dirname(abs)); } catch { throw new CallError(`--out folder does not exist: ${out}`); }
  const want = `${path.basename(reportFile, '.md')}-pr-body.md`;
  if (dir !== path.dirname(reportFile) || path.basename(abs) !== want) throw new CallError(`--out must be <report dir>/${want}`);
  const file = path.join(dir, want);
  try {
    if (lstatSync(file).isSymbolicLink()) throw new CallError(`--out is a symlink: ${out}`);
  } catch (e) {
    if (e instanceof CallError) throw e;
  }
  return file;
}

/** Throws a CallError when the path exists and is a symlink; any other error is ignored. */
function refuseSymlink(file, what) {
  let st;
  try { st = lstatSync(file); } catch { return; }
  if (st.isSymbolicLink()) throw new CallError(`${what} is a symlink: ${file}`);
}

/**
 * Checks the --out path of the sheet command. Returns the <out> path in its real folder. Throws a
 * CallError when it does not end in .md, its folder does not exist, <out> or <out>.tmp is a symlink,
 * or <out> is a run report: the --report file (reportFile, a real path, when given) or a
 * .plans/auto-runs/<name>.md file of this repo (repoRunDirs) that has a ## Timeline heading, or an
 * existing <out> that is not empty and not a whole decision sheet (checkSheet), so the rename never
 * replaces another file. There is no folder limit: /decision-sheet accepts any --out path. Nothing
 * changes before the check.
 */
export function checkSheetOut(cwd, out, reportFile = null) {
  const abs = path.resolve(cwd, out);
  if (!abs.endsWith('.md')) throw new CallError(`--out is not a .md file: ${out}`);
  let dir;
  try { dir = realpathSync(path.dirname(abs)); } catch { throw new CallError(`--out folder does not exist: ${out}`); }
  const file = path.join(dir, path.basename(abs));
  refuseSymlink(file, '--out');
  refuseSymlink(`${file}.tmp`, '--from');
  if (reportFile && file === reportFile) throw new CallError('--out is a run report');
  let runDirs = [];
  try { runDirs = repoRunDirs(cwd); } catch { /* not in a git repo: no run report of this repo */ }
  let old = null;
  try { old = readFileSync(file, 'utf8'); } catch { /* no such file */ }
  if (runDirs.includes(dir) && old !== null && headingAt(old.split('\n'), 'Timeline') >= 0) throw new CallError('--out is a run report');
  // the rename replaces only a new file, an empty file or an earlier sheet, never another file
  if (old !== null && old.trim() !== '' && checkSheet(old) !== null) throw new CallError(`--out exists and is not a decision sheet: ${out}`);
  return file;
}

/**
 * Checks a decision sheet text. Returns null when it is whole, else the first reason: it needs
 * exactly one start marker line, exactly one end marker line after it, and the lines ## Needs you
 * and ## Decided by policy between them.
 */
export function checkSheet(text) {
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n').map((l) => l.trim());
  const at = (m) => lines.reduce((acc, l, i) => (l === m ? [...acc, i] : acc), []);
  const s = at(MARK_START), e = at(MARK_END);
  if (s.length !== 1) return s.length ? 'the sheet has more than one start marker' : 'the sheet has no start marker';
  if (e.length !== 1) return e.length ? 'the sheet has more than one end marker' : 'the sheet has no end marker';
  if (e[0] < s[0]) return 'the end marker comes before the start marker';
  const inside = lines.slice(s[0] + 1, e[0]);
  for (const h of ['## Needs you', '## Decided by policy']) if (!inside.includes(h)) return `the sheet has no ${h} heading`;
  // pr-body (splitSheet) reads part 1 from ## Needs you up to ## Decided by policy
  if (inside.indexOf('## Decided by policy') < inside.indexOf('## Needs you')) return 'the ## Decided by policy heading comes before the ## Needs you heading';
  return null;
}

/**
 * Writes text through a temp file in the same folder and a rename, so no reader sees half a file.
 * The temp file is made new (flag "wx"): an existing file or symlink of that name is an error, so a
 * write never goes through a link to another file.
 */
export function writeAtomic(file, text) {
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  try {
    writeFileSync(tmp, text, { flag: 'wx' });
  } catch (e) {
    if (e && e.code === 'EEXIST') throw new Error(`temp file exists, not written: ${tmp}`);
    throw e;
  }
  try {
    renameSync(tmp, file);
  } finally {
    rmSync(tmp, { force: true });
  }
}

/** Returns a message with no character that a Timeline call refuses (| ' ` $). */
const safe = (s) => String(s).replace(/[|'`$]/g, '');

/**
 * Runs the sheet command (see the header). Returns the exit code: 0 when the sheet is in place, 2
 * when the rename is done but the Timeline line failed. Throws a CallError for a failed check; then
 * <out> and <out>.tmp are not changed.
 */
function sheetCommand(opts, cwd, now) {
  let file = null, text = null;
  if (opts.report) {
    file = checkReport(cwd, opts.report);
    text = readFileSync(file, 'utf8');
  }
  const out = checkSheetOut(cwd, opts.out, file);
  const tmp = `${out}.tmp`;
  let sheet;
  try { sheet = readFileSync(tmp, 'utf8'); } catch { throw new CallError(`the temp file does not exist: ${opts.from}`); }
  const reason = checkSheet(sheet);
  if (reason) throw new CallError(`the sheet is not complete: ${reason}; ${opts.out} is not changed`);
  renameSync(tmp, out);
  if (file) {
    try {
      writeAtomic(file, addTimeline(text, [`decision sheet: written — ${path.basename(out)}`], now));
    } catch (e) {
      console.error(`run-report ${safe(`sheet: renamed ${out}, but the Timeline line failed (${String(e && e.message ? e.message : e).split('\n')[0]}): write it with run-report.mjs timeline`)}`);
      return 2;
    }
  }
  console.log(`sheet: written ${out}`);
  return 0;
}

/** Runs one command. Writes its messages and returns the exit code (0, 1 or 2). */
export function main(argv, cwd = process.cwd(), now = new Date()) {
  let a;
  try {
    a = parseArgs(argv);
  } catch (e) {
    console.error(`run-report: ${e.message}`);
    console.error(USAGE);
    return 2;
  }
  const { cmd, opts } = a;
  try {
    if (cmd === 'sheet') return sheetCommand(opts, cwd, now);
    const file = checkReport(cwd, opts.report);
    const text = readFileSync(file, 'utf8');
    if (cmd === 'timeline') {
      writeAtomic(file, addTimeline(text, opts.line, now));
      console.log(`timeline: ${opts.line.length} lines`);
      return 0;
    }
    if (cmd === 'edit') {
      const realCwd = realpathSync(cwd);
      const root = git(['rev-parse', '--show-toplevel'], realCwd).toString('utf8').trim();
      let paths;
      if (opts.changed) {
        const known = knownPaths(text, opts.known);
        paths = statusPaths(root).filter((p) => !known.has(p) && !neverShips(p));
      } else {
        paths = opts.path.map((p) => path.relative(root, path.resolve(realCwd, p)).split(path.sep).join('/'));
      }
      const add = paths.map((p) => `${opts.prefix} ${p} ${hashOf(root, p, opts.hash ?? 'work')}`);
      if (add.length) writeAtomic(file, addTimeline(text, add, now));
      console.log(`edit: ${add.length} lines`);
      return 0;
    }
    if (cmd === 'finish') {
      const r = setFinishLines(text, { lines: opts.line, questions: opts.pairs, bars: opts.bars, fixedHash: opts['fixed-hash'] ?? null });
      const out = opts.timeline.length ? addTimeline(r.text, opts.timeline, now) : r.text;
      if (out !== text) writeAtomic(file, out);
      console.log(`finish: ${r.set} lines set, ${opts.timeline.length} timeline lines`);
      return 0;
    }
    if (cmd === 'map') {
      const r = setMapLines(text, opts.line);
      if (r.text !== text) writeAtomic(file, r.text);
      console.log(`map: ${r.set} lines set`);
      return 0;
    }
    // pr-body
    const outFile = checkOut(cwd, opts.out, file);
    const sheet = readFileSync(path.resolve(cwd, opts.sheet), 'utf8');
    let live;
    if (opts.live) live = readFileSync(path.resolve(cwd, opts.live), 'utf8');
    else {
      try {
        live = execFileSync('gh', ['pr', 'view', opts.pr, '--json', 'body', '--jq', '.body'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      } catch (e) {
        throw new CallError(`gh pr view ${opts.pr} failed: ${String(e.stderr || e.message).trim().split('\n')[0]}`);
      }
      if (!live.trim()) throw new CallError(`gh pr view ${opts.pr} gave an empty body`);
    }
    const commits = git(['log', '--format=%h%x20%s', `${opts.base}..HEAD`], realpathSync(cwd)).toString('utf8').split('\n').filter(Boolean);
    const r = rebuildBody(live, sheet, text, commits, opts.rows);
    if (r.fallback) { console.log(`fallback: ${safe(r.fallback)}`); return 1; }
    writeAtomic(outFile, r.body);
    const s = r.stats;
    console.log(`written: ${outFile} (${s.parts} sheet parts, ${s.kept} ticks kept, ${s.dropped} boxes dropped, ${s.defects} defects, ${s.commits} commits, ${s.fixed} findings fixed, checks: ${s.checks})`);
    return 0;
  } catch (e) {
    const msg = e instanceof CallError ? e.message : String(e.stderr || '').trim() || e.message;
    console.error(`run-report ${cmd}: ${safe(msg).split('\n')[0]}`);
    return 2;
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
