// Pure helpers of the parent plan tree (server.mjs, listPlans()).
// No imports and no side effects: the server gives the data in, the tests check the result.
// Guide: docs/plans-dashboard.md, "Parent plans in the sidebar".

const PARENT_RE = /^\s*[-*]\s*\*\*Parent\*\*:\s*(.+?)\s*$/;
const FILE_RE = /^`?(?:\.plans\/(?:done\/)?)?([\w.-]+)\.md\b/;
const FENCE_RE = /^\s*(```|~~~)/;

/**
 * Gives the fence state after one line of a header reader. `fence` is '' outside a fence, else the mark
 * that opened it (``` or ~~~). A ``` or ~~~ line (also indented) opens a fence, and only a line with the
 * same mark closes it. Returns undefined when the line is no fence line, so the caller reads it.
 */
function fenceAfter(line, fence) {
  const f = line.match(FENCE_RE);
  if (!f) return undefined;
  if (!fence) return f[1];
  return fence === f[1] ? '' : fence;
}

/**
 * Reads the `- **Parent**: .plans/<slug>.md` line of a plan header and gives the parent slug.
 * The header is the text before the first line that starts with `## `. Lines inside ``` or ~~~ fences do not count.
 * Only the first such line counts. Backticks, a `.plans/` or `.plans/done/` path and text after the
 * file name (for example ` (phase 3)`) are accepted. Returns null when there is no line or no file name.
 */
export function planParent(content) {
  let fence = '';
  for (const line of String(content || '').split('\n')) {
    const next = fenceAfter(line, fence);
    if (next !== undefined) { fence = next; continue; }
    if (fence) continue;
    if (line.startsWith('## ')) break;
    const m = line.match(PARENT_RE);
    if (!m) continue;
    const f = m[1].match(FILE_RE);
    return f ? f[1] : null;
  }
  return null;
}

/**
 * Tells if a plan is a parent plan: its header has a line that starts with `> **Master plan.**`.
 * The header is the text before the first line that starts with `## `. Lines inside ``` or ~~~ fences
 * (also indented fences) do not count, so a child plan that quotes the marker in its body or in a code block
 * is not a parent. Input that is not a string gives false. dash push, dash launch and the watcher's start
 * check use it as a gate (#75).
 * It is narrower than `isParentPlan()` of insights.mjs on purpose: that rule also takes a title that only
 * says "parent plan", and would let a child plan skip the validation log.
 */
export function hasMasterMarker(content) {
  if (typeof content !== 'string') return false;
  let fence = '';
  for (const line of content.split('\n')) {
    const next = fenceAfter(line, fence);
    if (next !== undefined) { fence = next; continue; }
    if (fence) continue;
    if (line.startsWith('## ')) break;
    if (MASTER_RE.test(line)) return true;
  }
  return false;
}

// no g flag: test() keeps no lastIndex, so hasMasterMarker() can test one line after another
const MASTER_RE = /^> \*\*Master plan\.\*\*/m;
const ITEM_RE = /^\s*(?:[-*+]|\d+[.)])\s+(.*)$/;
const TODO_RE = /\bnot (?:written|planned) yet\b/i;
const PLAN_PATH_RE = /\.plans\/(?:done\/)?\d{8}-\d{6}-[\w-]+\.md/;

/**
 * Counts the child plans of a parent plan that do not exist as files yet.
 * Only a parent plan counts (a line that starts with `> **Master plan.**`); any other plan gives 0.
 * One list item (`-`, `*`, `+` or `1.`) that says "not written yet" or "not planned yet" and names no
 * `.plans/<YYYYMMDD-HHMMSS>-<slug>.md` path is one unwritten child. Headings, plain paragraphs,
 * items that start with `~~` (struck out) and lines inside ``` fences do not count.
 */
export function planTodo(content) {
  const text = String(content || '');
  if (!MASTER_RE.test(text)) return 0;
  let fence = false, n = 0;
  for (const line of text.split('\n')) {
    if (/^\s*```/.test(line)) { fence = !fence; continue; }
    if (fence) continue;
    const m = line.match(ITEM_RE);
    if (!m || m[1].startsWith('~~')) continue;
    if (TODO_RE.test(line) && !PLAN_PATH_RE.test(line)) n++;
  }
  return n;
}

/**
 * Sets `kids = { done, total }` on each row that is the parent of at least one other row of `rows`,
 * or that has unwritten child plans (`todo` > 0, from planTodo()).
 * Each row is `{ slug, parent, archived, todo }`. A child counts in `total`, and in `done` when it is archived
 * (its file is in .plans/done/). Only direct children count. A row that names itself, or a parent slug
 * with no row, is skipped. The `todo` of a row adds to its own `total` (never to `done`) and is kept as
 * `kids.todo`. Returns `rows`.
 */
export function kidCounts(rows) {
  const bySlug = new Map(rows.map((r) => [r.slug, r]));
  for (const r of rows) {
    if (r.todo > 0) {
      r.kids ||= { done: 0, total: 0 };
      r.kids.total += r.todo;
      r.kids.todo = r.todo;
    }
    if (!r.parent || r.parent === r.slug) continue;
    const p = bySlug.get(r.parent);
    if (!p) continue;
    p.kids ||= { done: 0, total: 0 };
    p.kids.total++;
    if (r.archived) p.kids.done++;
  }
  return rows;
}
