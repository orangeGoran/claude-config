// Pure helpers of the sprint label (docs/plans-dashboard.md, "The sprint label"). No side effects:
// features/sprints/label-sync.mjs does the GitHub calls through ctx.gh().
import { groupRepos } from './sprint-issue.mjs';
import { repoOf } from '../../core/groups.mjs';

/** The color of a sprint label on GitHub (6 hex digits, no `#`). */
export const LABEL_COLOR = '1d76db';

/** Gives the GitHub label of the sprint `name`. Example: `lang-demo` gives `sprint:lang-demo`. */
export function labelName(name) {
  return 'sprint:' + name;
}

/** Gives the description of the label of the sprint `name`. */
export function labelText(name) {
  return 'Shipyard sprint ' + name;
}

const lower = (s) => String(s || '').toLowerCase();

/**
 * Gives the issue of each ticket of the parsed sprint `sprint`, once each: `[{ key, repo, number }]`, `key` is
 * `owner/repo#n` in lower case. `projects` are the group's registry projects (registry order). An `owner/repo#n` ticket
 * gives that repo; a bare `#n` gives the repo of its first `@project`, else the first GitHub repo of the group (the
 * same rule as the ticket links of the sprint issue). A ticket with no repo is left out.
 * Example: `#41 Language @acme-web` in a group with `example/acme-web` gives `{ key: 'example/acme-web#41', … }`.
 */
export function labelTargets(sprint, projects) {
  const repos = groupRepos(projects);
  const out = [], seen = new Set();
  for (const t of (sprint && sprint.tickets) || []) {
    let repo = t.repo || null;
    if (!repo && (t.projects || []).length) repo = repoOf(((projects || []).find((p) => p && p.name === t.projects[0]) || {}).issuesUrl);
    if (!repo && repos.length) repo = repos[0].repo;
    if (!repo) continue;
    const key = lower(repo) + '#' + t.number;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ key, repo, number: t.number });
  }
  return out;
}

/**
 * Gives the GitHub work that is still open for one sprint: `{ create, add, remove }`. `record` is the saved record
 * `{ repos: [<repo lower case>], tickets: [<key>] }` (or null), `repos` the groupRepos() of the group, `targets` the
 * labelTargets() of the sprint. `create`: the group repos whose label is not made yet; `add`: the targets that do not
 * have the label yet; `remove`: the keys of the record that are no longer a target (a ticket taken out of the sprint).
 * Example: no record, one repo and two tickets gives one create, two adds and no remove.
 */
export function labelWork(record, repos, targets) {
  const made = new Set(((record && record.repos) || []).map(lower));
  const has = new Set((record && record.tickets) || []);
  const want = new Set(targets.map((t) => t.key));
  return {
    create: repos.filter((r) => !made.has(lower(r.repo))),
    add: targets.filter((t) => !has.has(t.key)),
    remove: [...has].filter((k) => !want.has(k)),
  };
}

/** Reads a record key `owner/repo#n` back to `{ repo, number }`, or null. */
export function keyRef(key) {
  const m = String(key || '').match(/^([\w.-]+\/[\w.-]+)#(\d{1,7})$/);
  return m ? { repo: m[1], number: +m[2] } : null;
}
