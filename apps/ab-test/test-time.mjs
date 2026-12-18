// test-time.mjs — the test time split of side A of the A/B test: for each test line call of a past pipeline run
// (.claude/scripts/check-slot.mjs full, one or e2e), the wait in the line and the time that the tests ran, from the
// Claude transcripts, the background output files and the Codex rollouts. Guide: docs/ab-test.md, "Side A".

import { defaultRun, GIT_OPTS } from './sandbox.mjs';

/** A test line call in a command: `.claude/scripts/check-slot.mjs full`, `one` or `e2e` (not `wait`). */
const CALL_RE = /\.claude\/scripts\/check-slot\.mjs\s+(full|one|e2e)(?![\w-])/;
const OUT_RE = /Output is being written to: (\S+?\.output)\b/;
const AFTER_RE = /\[check-slot\] started after (\d+)s/;
const IN_LINE_RE = /\[check-slot\] in line: /;
const START_RE = /\[check-slot\] (?:(?:full|one|e2e): 1 ticket, |part \d+\/\d+ started)/;
const REMOTE_RE = /\[check-slot\] part \d+\/\d+ sent to worker /;
const MULTI_RE = /\[check-slot\] part \d+\/(\d+) started/g;
const DONE_RE = /\[check-slot\] done: exit \d+/;
const SCOPE_RE = /scoped: (\d+) test files \((\d+) changed files/g;

/** Gives the text of a tool_result block: its string, or its text parts joined. */
const resultText = (c) => {
  if (typeof c?.content === 'string') return c.content;
  if (Array.isArray(c?.content)) return c.content.filter((p) => p?.type === 'text').map((p) => String(p.text ?? '')).join('\n');
  return '';
};
const tsOf = (o) => { const t = Date.parse(o?.timestamp); return Number.isNaN(t) ? null : t; };
const contentOf = (o) => (Array.isArray(o?.message?.content) ? o.message.content : []);

/**
 * Splits the time of one test line call from its output `text`, its start and its end (ms). The queue wait is the
 * `started after <s>s` number; it is 0 only when the start line comes with no `in line` line before it. Else (and with
 * no end) the call is unsplit: its whole time is `unsplitSec`, never run time. A call with no known start or end has
 * `noEnd` true: its time is not known, so its `unsplitSec` 0 is not a real 0.
 * Gives `{ suite, startMs, endMs, queueSec, runSec, unsplitSec, remote, multiPart, split, noEnd }`.
 */
export function splitCall({ suite, text, startMs, endMs }) {
  const t = String(text ?? '');
  const total = Number.isFinite(startMs) && Number.isFinite(endMs) ? Math.max(0, (endMs - startMs) / 1000) : null;
  let queueSec = null;
  const after = t.match(AFTER_RE);
  if (after) queueSec = Number(after[1]);
  else {
    const start = t.search(START_RE);
    const inLine = t.search(IN_LINE_RE);
    if (start >= 0 && (inLine < 0 || inLine > start)) queueSec = 0;
  }
  const split = queueSec !== null && total !== null;
  const multiPart = [...t.matchAll(MULTI_RE)].some((m) => Number(m[1]) > 1);
  return {
    suite, startMs, endMs: Number.isFinite(endMs) ? endMs : null,
    queueSec: split ? queueSec : 0, runSec: split ? Math.max(0, total - queueSec) : 0, unsplitSec: split ? 0 : (total ?? 0),
    remote: REMOTE_RE.test(t), multiPart, split, noEnd: total === null,
  };
}

/**
 * Finds the test line calls of one Claude transcript (`lines`: its parsed JSON lines, a main session or a subagent
 * file) and splits their time. A background call takes its text from its output file (`tasksText(file)` gives
 * `{ text, mtimeMs }`, or null when the file is gone) and ends at the file's change time; with no file, the text is the
 * tool results of the Bash calls whose command names the file and of the Read calls of the file, and the end is the
 * first of them that holds `done: exit`. A foreground call ends at its own tool result. Gives splitCall() items.
 */
export function checkSlotCalls({ lines, tasksText = () => null }) {
  const uses = [], results = new Map();
  for (const o of lines || []) {
    const ts = tsOf(o);
    for (const c of contentOf(o)) {
      if (o.type === 'assistant' && c?.type === 'tool_use') uses.push({ id: c.id, name: c.name, input: c.input || {}, ts });
      if (o.type === 'user' && c?.type === 'tool_result') results.set(c.tool_use_id, { text: resultText(c), ts });
    }
  }
  const out = [];
  for (const u of uses) {
    if (u.name !== 'Bash') continue;
    const m = String(u.input.command ?? '').match(CALL_RE);
    if (!m) continue;
    const own = results.get(u.id);
    const file = own?.text.match(OUT_RE)?.[1] ?? null;
    if (!file) { out.push(splitCall({ suite: m[1], text: own?.text ?? '', startMs: u.ts, endMs: own?.ts ?? null })); continue; }
    const saved = tasksText(file);
    if (saved) { out.push(splitCall({ suite: m[1], text: saved.text, startMs: u.ts, endMs: saved.mtimeMs })); continue; }
    const later = uses.filter((x) => x.ts !== null && u.ts !== null && x.ts >= u.ts && x !== u
      && ((x.name === 'Bash' && String(x.input.command ?? '').includes(file)) || (x.name === 'Read' && x.input.file_path === file)))
      .map((x) => results.get(x.id)).filter(Boolean).sort((a, b) => a.ts - b.ts);
    const done = later.find((r) => DONE_RE.test(r.text));
    out.push(splitCall({ suite: m[1], text: later.map((r) => r.text).join('\n'), startMs: u.ts, endMs: done?.ts ?? null }));
  }
  return out;
}

/** Gives the tool result texts of one Claude transcript (`lines`: its parsed JSON lines). */
export function toolResultTexts(lines) {
  const out = [];
  for (const o of lines || []) for (const c of contentOf(o)) if (o.type === 'user' && c?.type === 'tool_result') out.push(resultText(c));
  return out;
}

/**
 * Finds the test line calls of one Codex rollout (its text) in the `CommandExecution` items of its `item_completed`
 * events, and splits their time: the end is the line timestamp, the start is the end minus `duration`
 * (`secs + nanos / 1e9`), the text is `aggregated_output`. A missing or bad `duration` makes the call unsplit.
 */
export function codexTestCalls(rolloutText) {
  const out = [];
  for (const raw of String(rolloutText ?? '').split('\n')) {
    if (!raw.includes('CommandExecution')) continue;
    let o;
    try { o = JSON.parse(raw); } catch { continue; }
    const item = o?.payload?.item;
    if (o?.payload?.type !== 'item_completed' || item?.type !== 'CommandExecution') continue;
    const cmd = Array.isArray(item.command) ? item.command.join(' ') : String(item.command ?? '');
    const m = cmd.match(CALL_RE);
    if (!m) continue;
    const endMs = tsOf(o);
    const d = item.duration;
    const sec = d && typeof d === 'object' && Number.isFinite(d.secs) && Number.isFinite(d.nanos ?? 0) ? d.secs + (d.nanos ?? 0) / 1e9 : null;
    if (sec === null || endMs === null) {
      out.push({ ...splitCall({ suite: m[1], text: '', startMs: null, endMs: null }), endMs });
      continue;
    }
    out.push(splitCall({ suite: m[1], text: item.aggregated_output, startMs: endMs - sec * 1000, endMs }));
  }
  return out;
}

/** Gives `{ k, n }` for each `scoped: <k> test files (<n> changed files` line in the texts. */
export function scopeLines(texts) {
  const out = [];
  for (const t of texts || []) for (const m of String(t ?? '').matchAll(SCOPE_RE)) out.push({ k: Number(m[1]), n: Number(m[2]) });
  return out;
}

/** Turns a test glob of the test script into a regular expression: `*` matches one path part. */
const globRe = (g) => new RegExp('^' + g.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]+') + '$');

/**
 * Counts the unit test files of the commit `merge` in `repo`: the files of `git ls-tree -r --name-only <merge>` that match
 * a test glob of the `test` script of its `package.json` (the arguments that end with `.test.mjs`). Gives
 * `{ count, note }`; `count` is null with a note when there is no `package.json` or no glob.
 * With `pattern` (a RegExp, the test pattern of a target), it counts the files that match it and skips the `package.json` rule.
 */
export function unitFileCount({ repo, merge, run = defaultRun, pattern = null }) {
  if (pattern) {
    const ls = run('git', [...GIT_OPTS, '-C', repo, 'ls-tree', '-r', '--name-only', merge]);
    if (!ls || ls.status !== 0) return { count: null, note: 'unit files: git ls-tree failed' };
    return { count: String(ls.stdout).split('\n').filter((f) => f && pattern.test(f)).length, note: null };
  }
  const pkg = run('git', [...GIT_OPTS, '-C', repo, 'show', `${merge}:package.json`]);
  if (!pkg || pkg.status !== 0) return { count: null, note: 'unit files: no package.json in the merge commit' };
  let script = '';
  try { script = String(JSON.parse(pkg.stdout)?.scripts?.test ?? ''); } catch { return { count: null, note: 'unit files: package.json is not JSON' }; }
  const globs = script.split(/\s+/).filter((a) => a.endsWith('.test.mjs'));
  if (!globs.length) return { count: null, note: 'unit files: no test glob in the test script' };
  const ls = run('git', [...GIT_OPTS, '-C', repo, 'ls-tree', '-r', '--name-only', merge]);
  if (!ls || ls.status !== 0) return { count: null, note: 'unit files: git ls-tree failed' };
  const res = globs.map(globRe);
  const count = String(ls.stdout).split('\n').filter((f) => f && res.some((r) => r.test(f))).length;
  return { count, note: null };
}

/**
 * Sums the calls to the `tests` shape of metrics.json: `{ calls, queueSec, runSec, unsplitSec, unsplit, noEnd, remote,
 * multiPart, fullRuns, scope, unitFiles }`. `calls` and `codexCalls` are splitCall() items. `noEnd` counts the unsplit
 * calls whose time is not known (not in `unsplitSec`).
 */
export function testTime({ calls = [], codexCalls = [], scope = [], unitFiles = null }) {
  const all = [...calls, ...codexCalls];
  const sum = (k) => Math.round(all.reduce((a, c) => a + (c[k] || 0), 0) * 10) / 10;
  return {
    calls: all.length, queueSec: sum('queueSec'), runSec: sum('runSec'), unsplitSec: sum('unsplitSec'),
    unsplit: all.filter((c) => !c.split).length, noEnd: all.filter((c) => c.noEnd).length, remote: all.filter((c) => c.remote).length,
    multiPart: all.filter((c) => c.multiPart).length, fullRuns: all.filter((c) => c.suite === 'full').length,
    scope, unitFiles,
  };
}
