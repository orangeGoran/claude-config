// Pure helpers of the board read: a column of a group's GitHub Projects board (server.mjs, section "board").
// No imports and no side effects: the server runs gh and gives the data in, the tests check the result.
// Guide: docs/plans-dashboard.md, "Sprints" ("From a GitHub Projects board column").

/** The most open issues of one column that a read gives. The read asks gh for one more, to know if the column has more. */
export const BOARD_ITEMS_MAX = 200;
/** The longest title of a board ticket: board titles are outside text, cut to one line. */
const TITLE_MAX = 200;
// the `repository` of a gh project item: `<owner>/<repo>` (the owner can have `_`, as in a managed user login)
const REPO_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,38}\/[A-Za-z0-9._-]{1,100}$/;
// the characters that a title line cannot hold: control characters (line ends, tabs, the ESC of a terminal colour)
// the Unicode line and paragraph separators, and the bidi controls that can show the line in another order
const TITLE_BREAK_RE = /[\p{Cc}\p{Zl}\p{Zp}‪-‮⁦-⁩]+/gu;

/**
 * Gives the gh arguments of a board read. `board` is `<owner>/<number>` (validBoard() in conductor.mjs).
 * With a `column`: the open items of that column of the `Status` field, at most BOARD_ITEMS_MAX + 1
 * (`project item-list … --query 'status:"<column>" is:open'`). With no column: the fields of the board, at most 100
 * (`project field-list`; the gh default of 30 fields can hide `Status`).
 * Example: `boardArgs('example/1', 'Ready')` → `['project', 'item-list', '1', '--owner', 'example', …]`.
 */
export function boardArgs(board, column) {
  const [owner, number] = String(board).split('/');
  if (column == null) return ['project', 'field-list', number, '--owner', owner, '--format', 'json', '--limit', '100'];
  return ['project', 'item-list', number, '--owner', owner, '--format', 'json', '--limit', String(BOARD_ITEMS_MAX + 1),
    '--query', 'status:"' + column + '" is:open'];
}

/**
 * Gives the columns of a board from the parsed `gh project field-list` answer `json` (`{ fields: [{ name, options }] }`):
 * the `options[].name` of the field named `Status`, in board order. A board with no `Status` field gives
 * `{ error: 'the board has no Status field' }`.
 */
export function boardColumns(json) {
  const fields = json && Array.isArray(json.fields) ? json.fields : [];
  const f = fields.find((x) => x && x.name === 'Status' && Array.isArray(x.options));
  if (!f) return { error: 'the board has no Status field' };
  return f.options.map((o) => (o && typeof o.name === 'string' ? o.name : '')).filter(Boolean);
}

/**
 * Gives the tickets of one column from the parsed `gh project item-list` answer `json` (`{ items }`):
 * `{ items, skipped, full }`. Only the first BOARD_ITEMS_MAX gh items count; `full` is true when gh gave more.
 * An item that is not an issue (a draft issue, a pull request) or has no good repo and number is counted in `skipped`.
 * Each ticket is `{ ref, title, project, priority, size, alsoIn }`: `ref` is `<owner>/<repo>#<n>` in lower case;
 * `title` is one line of at most 200 characters (each run of control characters becomes one space); `project` is the
 * name of the first of `projects` (`[{ name, repo }]`, repo in lower case, registry order) with that repo, else null;
 * `priority` and `size` are the item's `priority` and `size` strings (one line, as the title), else null; `alsoIn` is `overlapsOf(ref)`
 * (`[{ name, status, maybe }]`). The order is the gh order.
 */
export function boardItems(json, projects, overlapsOf) {
  const list = json && Array.isArray(json.items) ? json.items : [];
  const items = [];
  let skipped = 0;
  for (const it of list.slice(0, BOARD_ITEMS_MAX)) {
    const c = it && it.content;
    if (!c || c.type !== 'Issue' || typeof c.repository !== 'string' || !REPO_RE.test(c.repository)
      || !Number.isInteger(c.number) || c.number < 1) { skipped++; continue; }
    const repo = c.repository.toLowerCase();
    const ref = repo + '#' + c.number;
    const p = (projects || []).find((x) => x && x.repo === repo);
    const also = typeof overlapsOf === 'function' ? overlapsOf(ref) : [];
    items.push({
      ref,
      title: String(c.title ?? it.title ?? '').replace(TITLE_BREAK_RE, ' ').slice(0, TITLE_MAX),
      project: p ? p.name : null,
      // the field values are outside text too: one line, as the title
      priority: typeof it.priority === 'string' ? it.priority.replace(TITLE_BREAK_RE, ' ').slice(0, TITLE_MAX) : null,
      size: typeof it.size === 'string' ? it.size.replace(TITLE_BREAK_RE, ' ').slice(0, TITLE_MAX) : null,
      alsoIn: Array.isArray(also) ? also : [],
    });
  }
  return { items, skipped, full: list.length > BOARD_ITEMS_MAX };
}

/**
 * Gives the `dash board` line of one ticket of boardItems(): the ref, the title, `[<priority> · <size>]` when it has
 * one, `@<project>` or `— not a repo of this group`, and `also in sprint <name> (<status>)` (`may also be in …` for a
 * sprint that names only the bare `#<n>`). Example:
 * `  example/acme-api#41 Language support [P1 · M] @acme-api — also in sprint a (active)`.
 */
export function boardLine(item) {
  const t = item || {};
  const tags = [t.priority, t.size].filter((x) => typeof x === 'string' && x);
  const also = Array.isArray(t.alsoIn) ? t.alsoIn : [];
  const list = (xs) => xs.map((s) => 'sprint ' + s.name + ' (' + s.status + ')').join(', ');
  const sure = also.filter((s) => !s.maybe), may = also.filter((s) => s.maybe);
  const notes = [];
  if (!t.project) notes.push('not a repo of this group');
  if (sure.length) notes.push('also in ' + list(sure));
  if (may.length) notes.push('may also be in ' + list(may));
  return '  ' + t.ref + (t.title ? ' ' + t.title : '') + (tags.length ? ' [' + tags.join(' · ') + ']' : '')
    + (t.project ? ' @' + t.project : '') + (notes.length ? ' — ' + notes.join('; ') : '');
}
