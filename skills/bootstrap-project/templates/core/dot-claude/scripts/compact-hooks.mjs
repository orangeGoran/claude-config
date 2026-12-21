#!/usr/bin/env node
// compact-hooks.mjs — the two compaction hooks and the report guard of a pipeline run. auto-pipeline.sh
// puts them in the run settings, so only pipeline sessions get them.
//
//   node .claude/scripts/compact-hooks.mjs pre --report <report .md>    (PreCompact, matcher auto)
//   node .claude/scripts/compact-hooks.mjs post --report <report .md>   (SessionStart, matcher compact)
//   node .claude/scripts/compact-hooks.mjs guard --report <report .md>  (PreToolUse, matcher Edit|MultiEdit|Write)
//
// All read the hook input (JSON) on stdin: session_id, agent_id, cwd, tool_name and tool_input.
// A compaction inside a subagent (the hook input has agent_id) gets no output and no Timeline line:
// the hooks are for the main session only.
// pre  — prints the summary instructions (they start with the marker line [pipeline-compact-v1]):
//        keep the /skill-auto-pipeline call, the phase, the plan, the Step lines, the changed files,
//        the decisions, the open test failures and the paths. Appends the Timeline line
//        "compaction inside a step: session <id> (last step: <line or none>)".
// post — prints one JSON object {"hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":…}}
//        with the plan, the report, the status, the newest Timeline lines, the Step lines (the newest
//        line per step number) and the handoff file, and the rule to continue the phase. In the
//        Implement phase (no "## Implementation" and no "handoff: written; " line in the report) with an
//        open plan step, it also prints the plan section index, the plan header and the text of the next
//        open plan step, so the session does not read the whole plan again. Appends the
//        Timeline line "compaction inside a step: context restored".
//        With AUTO_PIPELINE_RUN_ENDED=1 (the end-of-run /compact of auto-pipeline.sh) it adds only
//        the paths and "This run has ended", and writes no Timeline line.
// guard — refuses an Edit, MultiEdit or Write of the run report that removes a Timeline line (a line
//        "- [date ]HH:MM:SS — …" anywhere in the file): it prints the PreToolUse deny JSON with the
//        reason. Any other call (another file, another tool, a call that removes no Timeline line)
//        gets no output. It is wired for every run with a slug, also with the compaction window off.
//        It fails open: an error lets the edit through, so the hook never blocks a session by its own fault.
//
// A Timeline line is appended at the end of the report (the launcher's ">>" pattern), never a
// rewrite. Each output is at most 10,000 characters. All three commands always exit 0: a hook must never
// block a compaction or a tool call by its own fault. In pre and post, an error gives a short fallback
// text and no Timeline line; in guard, an error gives no output.
//
// The same in every repo that has this script (template: claude-config skills/bootstrap-project).
import { readFileSync, appendFileSync, existsSync, realpathSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
// explicit imports: a repo whose ESLint config has no Node globals still lints this file
import process from 'node:process';
import console from 'node:console';
import { checkReport, clock } from './run-report.mjs';

export const MARKER = '[pipeline-compact-v1]';
export const MAX_CHARS = 10000;
export const HANDOFF_CHARS = 6000;
export const MAX_STEPS = 60;
export const MAX_FILES = 40;
const GROUP = 5;

const USAGE = [
  'usage:',
  '  node .claude/scripts/compact-hooks.mjs pre --report <report .md>',
  '  node .claude/scripts/compact-hooks.mjs post --report <report .md>',
  '  node .claude/scripts/compact-hooks.mjs guard --report <report .md>',
].join('\n');
const COMMANDS = ['pre', 'post', 'guard'];

const TIMELINE_RE = /^- (?:[0-9]{4}-[0-9]{2}-[0-9]{2} )?[0-9]{2}:[0-9]{2}:[0-9]{2} — (.*)$/;
// a Step line names one step ("Step 3: done — …") or a range ("Step 1-5: done — …", also with an en dash)
const STEP_RE = /^Step ([0-9]+)(?:[-–]([0-9]+))?: (done|skipped) — /;
/** The widest step range that one Step line can name; a wider range counts only its first step. */
const MAX_RANGE = 60;

const RULE_START = 'This session was compacted inside a phase. The uncommitted work is in the worktree. '
  + 'Continue the phase that the status and the Timeline lines show: read git status, the skill of that phase '
  + '(and `.claude/skills/skill-auto-pipeline/SKILL.md` with the file that its **Where you are** table names, when that section exists) ';
const RULE_END = 'Step lines apply only to the Implement phase: a done step is finished, a skipped step waits for the owner; '
  + 'continue at the first plan step whose newest Step line is not `done`, and skip a step whose newest line is `skipped` unless the owner or the policy answered it. '
  + 'The report wins over this summary.';
export const CONTINUE_RULE = `${RULE_START}and the plan again before you continue. ${RULE_END}`;
/** The rule of the post hook when it prints the plan parts (Implement phase, an open plan step). */
export const PLAN_RULE = `${RULE_START}before you continue. `
  + 'Do not read the whole plan again: the line ranges of the plan sections, the plan header and the next open plan step are below. '
  + 'Read the `## Hard rules` range now with Read (offset and limit) when the list names it, and read another range only when this step needs it. '
  + 'After this step, read each next step of the plan (in its steps section) before you do it. '
  + 'When the **Where you are** table shows that the Implement phase did not start yet (preflight), finish that part first: the step below is the next plan step, not the current task. '
  + RULE_END;
export const ENDED_RULE = "This run has ended: do not continue it. Answer the owner's follow-ups from the report.";

/** Returns the text cut to max characters, with a note at the end when it was cut. */
export function cut(text, max = MAX_CHARS) {
  if (text.length <= max) return text;
  const note = '\n… (cut: read the report for the rest)';
  if (max <= note.length) return text.slice(0, Math.max(0, max));
  return text.slice(0, max - note.length) + note;
}

/**
 * Reads the facts of a report text. Returns {plan, status, inSection, after, steps, stepsLeft, lastStep}.
 * status: the text after "## Status:" (for example "RUNNING"), or null.
 * Timeline lines are the lines of the whole file that match "- [date ]HH:MM:SS — ". inSection: the
 * texts of the last 5 inside the ## Timeline section; after: the last 5 after that section; both
 * leave out the Step lines, which only the Step part shows (so a hook prints each Step line once). steps:
 * the newest "Step <n>: done|skipped — " (or "Step <n>-<m>: …") text per step number, each text once, sorted by number, at most 60;
 * stepsLeft: the count left out; lastStep: the last Step text in file order, or null.
 * handled: every step number that has a done or skipped Step line, sorted, with no cap (a range line
 * counts for each number in it, with the same MAX_RANGE rule as steps). implementing: true when the
 * report has no "## Implementation" line and no "handoff: written; " line (either line means that
 * the Implement phase is over).
 */
export function readReport(text) {
  const lines = text.split('\n');
  let plan = null, status = null, at = -1, end = lines.length, implementing = true;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^## Implementation\s*$/.test(l) || l.includes('handoff: written; ')) implementing = false;
    if (plan === null) { const m = /^- \*\*Plan\*\*: *(.*)$/.exec(l); if (m) plan = m[1].trim(); }
    if (status === null && /^## Status:/.test(l)) status = l.replace(/^## Status:\s*/, '').replace(/\s+$/, '');
    if (at < 0 && l.replace(/\s+$/, '') === '## Timeline') at = i;
    else if (at >= 0 && end === lines.length && /^## /.test(l)) end = i;
  }
  const inSection = [], after = [], byStep = new Map();
  let lastStep = null;
  for (let i = 0; i < lines.length; i++) {
    const m = TIMELINE_RE.exec(lines[i]);
    if (!m) continue;
    const t = m[1];
    const s = STEP_RE.exec(t);
    if (s) {
      const from = Number(s[1]);
      const to = s[2] !== undefined && Number(s[2]) >= from && Number(s[2]) - from < MAX_RANGE ? Number(s[2]) : from;
      for (let n = from; n <= to; n++) byStep.set(n, t);
      lastStep = t;
      continue;
    }
    if (at >= 0 && i > at && i < end) inSection.push(t);
    else if (at >= 0 && i >= end) after.push(t);
  }
  // a range line covers several step numbers: it is listed once, at its first step
  const all = [...new Set([...byStep.entries()].sort((a, b) => a[0] - b[0]).map(([, t]) => t))];
  return {
    plan, status,
    inSection: inSection.slice(-GROUP), after: after.slice(-GROUP),
    steps: all.slice(0, MAX_STEPS), stepsLeft: Math.max(0, all.length - MAX_STEPS), lastStep,
    handled: [...byStep.keys()].sort((a, b) => a - b), implementing,
  };
}

/**
 * Returns the heading of the steps section of a plan: rules.planSections.steps of
 * <root>/.claude/bootstrap.json when it is a text that is not empty, else 'Steps' (the default of
 * render.mjs). A missing file, bad JSON or another error gives 'Steps': the hook never fails.
 */
export function stepsHeading(root) {
  try {
    const v = JSON.parse(readFileSync(path.join(root, '.claude/bootstrap.json'), 'utf8'))?.rules?.planSections?.steps;
    return typeof v === 'string' && v.trim() ? v : 'Steps';
  } catch { return 'Steps'; }
}

// a backtick fence has no backtick after it (CommonMark), so "```npm test``` passes" is inline code, not a fence
const FENCE_OPEN_RE = /^\s*(`{3,}(?=[^`]*$)|~{3,})/;
const OWNER_MARK = '(owner, by hand';
// a code span: a run of backticks, then text, then a run of the same length (CommonMark), so ``x`` is one span
const CODE_SPAN_RE = /(?<!`)(`+)(?!`).*?(?<!`)\1(?!`)/g;

/**
 * Splits a plan text into its parts. Returns {header, index, steps}. Lines inside a fenced code block
 * (``` or ~~~, any indent; the block ends only at a line with the same fence character, at least as
 * many, and nothing else) are never headings or step items. header: the lines before the first
 * "## " line. index: one {title, from, to} per "## " line (1-based line numbers; to is the line
 * before the next "## " line, or the last line). steps: one {number, from, to, text, ownerMark} per
 * line that starts with "<number>. " inside the section whose title is heading; the first line of a
 * number wins, a later line with the same number stays in the text of the item above it. ownerMark:
 * the first line holds "(owner, by hand" outside a backtick span. No such section gives steps: [].
 */
export function planParts(text, heading) {
  const lines = String(text).split('\n');
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  const heads = [], items = [];
  let fence = null;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (fence) {
      const t = l.trim();
      if (t.length >= fence.length && [...t].every((c) => c === fence[0])) fence = null;
      continue;
    }
    const f = FENCE_OPEN_RE.exec(l);
    if (f) { fence = f[1]; continue; }
    if (l.startsWith('## ')) heads.push(i);
    else { const m = /^([0-9]+)\. /.exec(l); if (m) items.push({ i, number: Number(m[1]) }); }
  }
  const index = heads.map((h, k) => ({ title: lines[h].slice(3).trim(), from: h + 1, to: k + 1 < heads.length ? heads[k + 1] : lines.length }));
  const header = lines.slice(0, heads.length ? heads[0] : lines.length).join('\n').replace(/\s+$/, '');
  const sec = index.find((s) => s.title === String(heading).trim());
  const steps = [];
  if (sec) {
    const seen = new Set();
    const starts = items.filter((x) => x.i + 1 > sec.from && x.i + 1 <= sec.to && !seen.has(x.number) && seen.add(x.number));
    starts.forEach((x, k) => {
      const from = x.i + 1;
      const to = k + 1 < starts.length ? starts[k + 1].i : sec.to;
      steps.push({
        number: x.number, from, to,
        text: lines.slice(from - 1, to).join('\n').replace(/\s+$/, ''),
        ownerMark: lines[x.i].replace(CODE_SPAN_RE, '').includes(OWNER_MARK),
      });
    });
  }
  return { header, index, steps };
}

/** Returns the step with the smallest number that is not in handled, or null. A step with ownerMark counts too. */
export function openStep(handled, steps) {
  const done = new Set(handled || []);
  let best = null;
  for (const s of steps || []) if (!done.has(s.number) && (!best || s.number < best.number)) best = s;
  return best;
}

/** The JSON-character budgets of the plan index and the plan header in planLines. */
export const PLAN_BUDGET = { index: 900, header: 600, minStep: 600 };
/** The line after the step text of a step with ownerMark. */
export const OWNER_NOTE = 'This step names owner work (owner, by hand). Do its automatic part with the normal loop of /skill-2-implement (code, unit test, scoped run), and write the owner part under Open items. '
  + 'Then write its Step line: done only after the scoped run of the automatic part passed, or skipped — owner, by hand when the whole step is the owner\'s.';

/** Returns the JSON length of lines joined with line ends. */
const jsonLines = (xs) => jsonLength(xs.join('\n'));

/**
 * Returns the index lines: the Hard rules entry first (or "The plan has no ## Hard rules section."),
 * then the other entries while they fit in budget JSON characters, then a "left out" line.
 */
function indexLines(index, budget) {
  const entry = (s) => `   ${s.title}: ${s.from}-${s.to}`;
  const hard = index.find((s) => s.title === 'Hard rules');
  const out = ['Plan sections (title: lines):', hard ? entry(hard) : 'The plan has no ## Hard rules section.'];
  const rest = index.filter((s) => s !== hard);
  const noteOf = (n) => `   ${n} sections left out: find the other ## headings with Grep`;
  for (let k = 0; k < rest.length; k++) {
    const tail = k + 1 < rest.length ? [noteOf(rest.length - k - 1)] : [];
    if (jsonLines([...out, entry(rest[k]), ...tail]) > budget) {
      out.push(noteOf(rest.length - k));
      return out;
    }
    out.push(entry(rest[k]));
  }
  return out;
}

/**
 * Returns the plan lines of the post hook, at most room JSON characters, or null. Null when the
 * Implement phase is over (facts.implementing false), when there is no plan, no open step, not
 * enough room, or on any error (the hook never fails). The lines: the section index (Hard rules
 * first), the plan header, and the text of the next open plan step (cut to the room that is left).
 * When the room for the step text is under 600, only the short form: the index and one line that
 * names the step, its line range and the line range of the plan header.
 */
export function planLines(root, facts, room) {
  try {
    if (!facts || !facts.implementing || !facts.plan) return null;
    const parts = planParts(readFileSync(path.resolve(root, facts.plan), 'utf8'), stepsHeading(root));
    const step = openStep(facts.handled, parts.steps);
    if (!step) return null;
    const index = indexLines(parts.index, PLAN_BUDGET.index);
    const header = ['Plan header:', jsonPrefix(parts.header, PLAN_BUDGET.header, '\n… (cut: read the top of the plan for the rest)')];
    const label = `Next open plan step (plan lines ${step.from}-${step.to}):`;
    const tail = step.ownerMark ? [OWNER_NOTE] : [];
    // the step text gets the room left after the other lines and the line ends around it
    const stepRoom = room - jsonLines([...index, ...header, label, ...tail]) - jsonLength('\n') * (tail.length ? 2 : 1);
    if (stepRoom >= PLAN_BUDGET.minStep) {
      const body = jsonPrefix(step.text, stepRoom, `\n… (cut: read plan lines ${step.from}-${step.to} for the rest)`);
      return [...index, ...header, label, body, ...tail];
    }
    // the short form prints no plan header, so it names the header lines to read
    const headerTo = parts.index.length ? parts.index[0].from - 1 : 0;
    const short = `Next open plan step: ${step.number} (plan lines ${step.from}-${step.to}): read it with Read.`
      + (headerTo > 0 ? ` The plan header is not printed: read plan lines 1-${headerTo} with Read too.` : '');
    const small = indexLines(parts.index, Math.max(0, room - 200 - jsonLength(`\n${short}`)));
    // the Hard rules line always stays: when the small index has a "left out" line, it is the last
    const out = [...small, short];
    return jsonLines(out) <= room ? out : null;
  } catch { return null; }
}

/** The longest report line (Timeline, Step, git status) that a hook prints; a longer one is cut. */
export const LINE_CHARS = 240;
/** The character budgets of the parts that come from the report, so the fixed text always fits. */
export const BUDGET = { timeline: 2000, steps: 3000, files: 2000 };

/** Returns one line cut to LINE_CHARS characters, with "…" at the end when it was cut. */
export const clip = (s, max = LINE_CHARS) => (s.length <= max ? s : `${s.slice(0, max - 1)}…`);

/**
 * Returns the lines (each cut by clip) that fit in budget characters, in order. When lines are
 * left out (extra counts lines that the caller left out before), the last line is
 * "<n> <note>", for example "3 Step lines left out: read the Timeline of the report".
 */
export function fit(lines, budget, note, extra = 0) {
  const out = [];
  let used = 0;
  for (let i = 0; i < lines.length; i++) {
    const l = clip(lines[i]);
    if (used + l.length + 1 > budget - 80) {
      out.push(`${lines.length - i + extra} ${note}`);
      return out;
    }
    out.push(l);
    used += l.length + 1;
  }
  if (extra) out.push(`${extra} ${note}`);
  return out;
}

/** Returns the lines of the Step part: the Step texts, the "left out" note, or "Step lines: none". */
export function stepLines(facts) {
  if (!facts.steps.length) return ['Step lines: none'];
  return fit(facts.steps, BUDGET.steps, 'Step lines left out: read the Timeline of the report', facts.stepsLeft);
}

/**
 * Returns one group of Timeline lines that fits in half the timeline budget, or "none". It keeps
 * the newest lines: the "left out" note comes first and names the older lines.
 */
export function timelineLines(xs) {
  if (!xs.length) return ['none'];
  const kept = fit([...xs].reverse(), BUDGET.timeline / 2, 'older Timeline lines left out: read the report').reverse();
  return kept;
}

/**
 * Returns the lines of `git status --short --untracked-files=all` in cwd (at most 40, then "… and <n> more"),
 * or one line with the error. Each new file has its own line (not only its new folder), so the summary
 * keeps its exact path. It takes no index.lock (--no-optional-locks): a background job of the
 * session can run git at the same time.
 */
export function changedFiles(cwd) {
  try {
    const out = execFileSync('git', ['--no-optional-locks', 'status', '--short', '--untracked-files=all'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 16 * 1024 * 1024 });
    const lines = out.split('\n').filter((l) => l.trim());
    if (!lines.length) return ['(no changed files)'];
    if (lines.length <= MAX_FILES) return lines;
    return [...lines.slice(0, MAX_FILES), `… and ${lines.length - MAX_FILES} more`];
  } catch (e) {
    return [`(git status failed: ${String(e.message || e).split('\n')[0]})`];
  }
}

/**
 * Returns the top folder of the git checkout of dir, or dir when git fails. The session can stand
 * in a subfolder; the Plan line and git status are relative to the top folder.
 */
export function topLevel(dir) {
  try {
    const out = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return out || dir;
  } catch { return dir; }
}

/** Returns the handoff file path of a report: <report without .md>-handoff.md. */
export const handoffOf = (report) => `${report.replace(/\.md$/, '')}-handoff.md`;

/**
 * Returns the plan path to read now, relative to dir: the Plan line of the report, or its
 * .plans/done/ path when the Document phase moved the plan there (the Plan line keeps the old
 * path). A missing plan in both places, or no Plan line, keeps the value.
 */
export function planNow(dir, plan) {
  if (!plan) return plan;
  try {
    if (existsSync(path.resolve(dir, plan))) return plan;
    const done = path.join(path.dirname(plan), 'done', path.basename(plan));
    if (existsSync(path.resolve(dir, done))) return done;
  } catch { /* keep the Plan line */ }
  return plan;
}

/**
 * Appends one Timeline line "- HH:MM:SS — <text>" at the end of the file. A file that does not end
 * with a line end gets one first. An error is ignored: the hook never fails.
 */
export function appendTimeline(file, text, now = new Date()) {
  try {
    const old = readFileSync(file, 'utf8');
    const lead = old.length && !old.endsWith('\n') ? '\n' : '';
    appendFileSync(file, `${lead}- ${clock(now)} — ${text}\n`);
  } catch { /* the hook never fails */ }
}

const indent = (xs) => xs.map((x) => `   ${x}`);

/** Returns the summary instructions of the PreCompact hook. */
export function preText({ facts, report, cwd }) {
  const lines = [
    `Keep this marker line in the summary: ${MARKER}`,
    'This is a headless /skill-auto-pipeline run. It compacts inside a phase and then continues that phase. Write the summary so that the next turn continues without doing finished work again. Keep, with exact values:',
    '1. The /skill-auto-pipeline call with all its options, and the current phase (from the status and the last Timeline lines):',
    ...indent([`Status: ${clip(facts.status || '(unknown)')}`, ...timelineLines([...facts.inSection, ...facts.after])]),
    `2. The plan path: ${clip(facts.plan || '(no Plan line in the report)', 600)}.`,
    '3. In the Implement phase: the current plan step number and title, and these Step lines (the newest line per step number; done = finished, skipped = waits for the owner):',
    ...indent(stepLines(facts)),
    '4. The files changed (git status --short --untracked-files=all):',
    ...indent(fit(changedFiles(cwd), BUDGET.files, 'more lines left out: run git status --short --untracked-files=all')),
    '5. Every decision taken in this session, and its reason.',
    '6. Every open test failure: the test name, the file and the error line.',
    `7. The paths of the report (${report}) and of the handoff file (${handoffOf(report)}).`,
    '8. The background jobs that still run, and the commands that were refused.',
  ];
  return cut(lines.join('\n'));
}

/**
 * Returns the text that the SessionStart hook adds after the compaction. root: the top folder of the
 * checkout; with it, in the Implement phase with an open plan step, the text starts with PLAN_RULE
 * and holds the plan lines (planLines) after the Step lines. Else the text starts with CONTINUE_RULE.
 */
export function postText({ facts, report, ended, root }) {
  const handoff = handoffOf(report);
  if (ended) {
    return cut([ENDED_RULE, `Plan: ${facts?.plan || '(unknown)'}`, `Report: ${report}`, `Handoff file: ${handoff}`].join('\n'));
  }
  let handoffText = null;
  try { if (existsSync(handoff)) handoffText = readFileSync(handoff, 'utf8').slice(0, HANDOFF_CHARS); } catch { /* no handoff text */ }
  const headOf = (rule, plan) => headText({ facts, report, handoff, handoffText, rule, plan });
  // the plan lines get the room that the head with PLAN_RULE leaves, less 400 for a short handoff start
  const plan = root ? planLines(root, facts, MAX_CHARS - ENVELOPE - jsonLength(headOf(PLAN_RULE, [])) - 400) : null;
  const head = plan ? headOf(PLAN_RULE, plan) : headOf(CONTINUE_RULE, []);
  if (handoffText === null) return cut(head);
  // the handoff text gets the space that is left in the JSON of postJson (its escapes counted),
  // so the facts and the plan lines above are never cut; the line end between them is 2 characters in JSON (\n)
  const room = MAX_CHARS - jsonLength(head) - ENVELOPE - jsonLength('\n');
  return `${head}\n${jsonPrefix(handoffText, room)}`;
}

/** Returns the head of the post text: the rule, the facts, the Step lines, the plan lines and the handoff line. */
function headText({ facts, report, handoff, handoffText, rule, plan }) {
  const lines = [
    rule,
    '',
    `Plan: ${clip(facts.plan || '(no Plan line in the report)', 600)}`,
    `Report: ${report}`,
    `Status: ${clip(facts.status || '(no Status line in the report)')}`,
    'The last Timeline lines inside ## Timeline (Step lines are below):',
    ...indent(timelineLines(facts.inSection)),
    'The last Timeline lines after the ## Timeline section:',
    ...indent(timelineLines(facts.after)),
    'Step lines (the newest line per step number):',
    ...indent(stepLines(facts)),
    ...plan,
    handoffText === null ? `Handoff file: ${handoff} (does not exist)` : `Handoff file: ${handoff} (its first ${HANDOFF_CHARS} characters, or less when the space is used up):`,
  ];
  return lines.join('\n');
}

/** The characters of the postJson object around its text (the keys, the quotes and the braces). */
const ENVELOPE = JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: '' } }).length;

/** Returns the length of a text inside a JSON string, with its escapes, without the two quotes. */
const jsonLength = (s) => JSON.stringify(s).length - 2;

/**
 * Returns the longest start of the text whose JSON length (with escapes) is at most room
 * characters. When it cuts, the result ends with the note (default: the handoff note) that names
 * the cut. No room for the note gives ''.
 */
export function jsonPrefix(text, room, note = '\n… (cut: read the handoff file for the rest)') {
  if (jsonLength(text) <= room) return text;
  const max = room - jsonLength(note);
  if (max <= 0) return '';
  let used = 0, i = 0;
  for (; i < text.length; i++) {
    const c = jsonLength(text[i]);
    if (used + c > max) break;
    used += c;
  }
  return text.slice(0, i) + note;
}

/**
 * Returns the stdout of the post hook: the JSON object with the text as additionalContext. The
 * whole JSON (with its escapes) is at most MAX_CHARS characters: the text is cut until it fits.
 */
export function postJson(text) {
  let t = text;
  let json = JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: t } });
  while (json.length > MAX_CHARS && t.length) {
    t = cut(t, Math.max(0, t.length - (json.length - MAX_CHARS) - 1));
    json = JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: t } });
  }
  return json;
}

/** Returns the fallback text when the report cannot be read. */
export function fallbackText(cmd, report, reason) {
  const why = `The report could not be read: ${reason}.`;
  if (cmd === 'pre') {
    return cut([`Keep this marker line in the summary: ${MARKER}`, why,
      'Keep the /skill-auto-pipeline call with all its options, the current phase, the plan path, the current plan step, the files changed, every decision and its reason, every open test failure, and the report path'
      + (report ? ` (${report})` : '') + '.'].join('\n'));
  }
  return cut(`This session was compacted. ${why} Read the report${report ? ` (${report})` : ''}, git status, the plan and the skill of the current phase (and \`.claude/skills/skill-auto-pipeline/SKILL.md\` with the file that its **Where you are** table names, when that section exists) again before you continue.`);
}

/** Returns the full lines of the text that are Timeline lines ("- [date ]HH:MM:SS — …"), in file order. */
export function timelineOf(text) {
  return String(text).split('\n').filter((l) => TIMELINE_RE.test(l));
}

/**
 * Returns the text after one string replacement, or null when from is not in the text. all: replace
 * every match. It uses indexOf and slice (split and join for all), never String.prototype.replace,
 * so a "$&" or "$1" in to stays as it is.
 */
function replaceText(text, from, to, all) {
  if (typeof from !== 'string' || typeof to !== 'string' || from === '') return null;
  const at = text.indexOf(from);
  if (at < 0) return null;
  if (all) return text.split(from).join(to);
  return text.slice(0, at) + to + text.slice(at + from.length);
}

/**
 * Returns the Timeline lines that a tool call removes from oldText, or null when the call cannot be
 * applied. toolName: Write (toolInput.content is the new text), Edit (old_string → new_string, the
 * first match, or every match with replace_all: true) or MultiEdit (the edits array, in order, the
 * same rule per edit). A missing string, an old_string that is not in the text, or another tool gives
 * null. The lines are counted as a multiset: a moved line is kept, and a line that the new text has
 * fewer times is returned once for each missing copy. No line removed gives [].
 */
export function guardEdit(oldText, toolName, toolInput) {
  if (typeof oldText !== 'string' || !toolInput || typeof toolInput !== 'object') return null;
  let newText;
  if (toolName === 'Write') {
    if (typeof toolInput.content !== 'string') return null;
    newText = toolInput.content;
  } else if (toolName === 'Edit') {
    newText = replaceText(oldText, toolInput.old_string, toolInput.new_string, toolInput.replace_all === true);
  } else if (toolName === 'MultiEdit') {
    if (!Array.isArray(toolInput.edits)) return null;
    newText = oldText;
    for (const e of toolInput.edits) {
      if (!e || typeof e !== 'object') return null;
      newText = replaceText(newText, e.old_string, e.new_string, e.replace_all === true);
      if (newText === null) return null;
    }
  } else return null;
  if (newText === null) return null;
  const left = new Map();
  for (const l of timelineOf(newText)) left.set(l, (left.get(l) || 0) + 1);
  const removed = [];
  for (const l of timelineOf(oldText)) {
    const n = left.get(l) || 0;
    if (n > 0) left.set(l, n - 1);
    else removed.push(l);
  }
  return removed;
}

/**
 * Runs the guard command for one parsed hook input. Returns the stdout: the PreToolUse deny JSON when
 * the call is an edit of the report that removes a Timeline line, else ''. Every error gives ''
 * (fail open: the edit goes through).
 */
export function guardRun(hook, dir, report) {
  try {
    const input = hook.tool_input;
    if (!input || typeof input !== 'object' || typeof input.file_path !== 'string' || !input.file_path) return '';
    let target, own;
    try {
      target = realpathSync(path.resolve(dir, input.file_path));
      own = realpathSync(path.resolve(dir, report));
    } catch { return ''; }
    if (target !== own) return '';
    const file = checkReport(dir, report);
    const removed = guardEdit(readFileSync(file, 'utf8'), hook.tool_name, input);
    if (!removed || !removed.length) return '';
    const n = removed.length;
    const reason = `This edit removes ${n} Timeline line${n === 1 ? '' : 's'} of the run report (for example "${clip(removed[0], 160)}"). `
      + 'Timeline lines are append-only: read the report again, add new lines with node .claude/scripts/run-report.mjs timeline, and change only other sections.';
    return JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } });
  } catch { return ''; }
}

/** Parses the stdin text of a hook. Bad JSON gives {}. */
export function parseInput(text) {
  try {
    const v = JSON.parse(text || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch { return {}; }
}

/**
 * Runs one command. Returns {stdout, stderr}; never throws. argv: [cmd, '--report', <path>].
 * input: the stdin text; env: the environment; cwd: the folder when stdin has no cwd.
 */
export function run(argv, { input = '', env = process.env, cwd = process.cwd(), now = new Date() } = {}) {
  const [cmd, ...rest] = argv;
  let report = null;
  for (let i = 0; i < rest.length; i++) if (rest[i] === '--report') report = rest[++i] ?? null;
  if (!COMMANDS.includes(cmd) || !report) return { stdout: '', stderr: `compact-hooks: ${cmd && COMMANDS.includes(cmd) ? '--report is missing' : `unknown command: ${cmd ?? '(none)'}`}\n${USAGE}\n` };
  const hook = parseInput(input);
  const dir = typeof hook.cwd === 'string' && hook.cwd ? hook.cwd : cwd;
  if (cmd === 'guard') return { stdout: guardRun(hook, dir, report), stderr: '' };
  // a compaction inside a subagent: the hooks are for the main session only
  if (typeof hook.agent_id === 'string' && hook.agent_id) return { stdout: '', stderr: '' };
  const ended = cmd === 'post' && env.AUTO_PIPELINE_RUN_ENDED === '1';
  try {
    let file, facts, root = dir;
    try {
      file = checkReport(dir, report);
      facts = readReport(readFileSync(file, 'utf8'));
      root = topLevel(dir);
      facts.plan = planNow(root, facts.plan);
    } catch (e) {
      const reason = String(e && e.message ? e.message : e).split('\n')[0];
      if (ended) return { stdout: postJson(postText({ facts: null, report, ended: true })), stderr: '' };
      const text = fallbackText(cmd, report, reason);
      return { stdout: cmd === 'post' ? postJson(text) : text, stderr: '' };
    }
    if (cmd === 'pre') {
      const text = preText({ facts, report: file, cwd: root });
      const id = typeof hook.session_id === 'string' && hook.session_id ? hook.session_id : 'unknown';
      appendTimeline(file, `compaction inside a step: session ${id} (last step: ${facts.lastStep || 'none'})`, now);
      return { stdout: text, stderr: '' };
    }
    const text = postText({ facts, report: file, ended, root });
    if (!ended) appendTimeline(file, 'compaction inside a step: context restored', now);
    return { stdout: postJson(text), stderr: '' };
  } catch (e) {
    const text = fallbackText(cmd, report, String(e && e.message ? e.message : e).split('\n')[0]);
    return { stdout: cmd === 'post' ? postJson(text) : text, stderr: '' };
  }
}

/** Reads stdin when it is not a terminal; an error gives an empty text. */
function readStdin() {
  try { return process.stdin.isTTY ? '' : readFileSync(0, 'utf8'); } catch { return ''; }
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  let r;
  try { r = run(process.argv.slice(2), { input: readStdin() }); } catch (e) { r = { stdout: '', stderr: `compact-hooks: ${e && e.message}\n` }; }
  if (r.stdout) console.log(r.stdout);
  if (r.stderr) console.error(r.stderr.replace(/\n$/, ''));
  process.exitCode = 0;
}
