// Pure helpers of the parent plan tree (server.mjs, listPlans()).
// No imports and no side effects: the server gives the data in, the tests check the result.
// Guide: docs/plans-dashboard.md, "Parent plans in the sidebar".

const PARENT_RE = /^\s*[-*]\s*\*\*Parent\*\*:\s*(.+?)\s*$/;
const FILE_RE = /^`?(?:\.plans\/(?:done\/)?)?([\w.-]+)\.md\b/;

/**
 * Reads the `- **Parent**: .plans/<slug>.md` line of a plan header and gives the parent slug.
 * The header is the text before the first line that starts with `## `. Lines inside ``` fences do not count.
 * Only the first such line counts. Backticks, a `.plans/` or `.plans/done/` path and text after the
 * file name (for example ` (phase 3)`) are accepted. Returns null when there is no line or no file name.
 */
export function planParent(content) {
  let fence = false;
  for (const line of String(content || '').split('\n')) {
    if (/^\s*```/.test(line)) { fence = !fence; continue; }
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
 * Sets `kids = { done, total }` on each row that is the parent of at least one other row of `rows`.
 * Each row is `{ slug, parent, archived }`. A child counts in `total`, and in `done` when it is archived
 * (its file is in .plans/done/). Only direct children count. A row that names itself, or a parent slug
 * with no row, is skipped. Returns `rows`.
 */
export function kidCounts(rows) {
  const bySlug = new Map(rows.map((r) => [r.slug, r]));
  for (const r of rows) {
    if (!r.parent || r.parent === r.slug) continue;
    const p = bySlug.get(r.parent);
    if (!p) continue;
    p.kids ||= { done: 0, total: 0 };
    p.kids.total++;
    if (r.archived) p.kids.done++;
  }
  return rows;
}
