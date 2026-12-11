// Pure helpers for the Claude permission rules that the dashboard passes on (chat and launch).
// No imports and no side effects: the server gives the data in, the tests check the result.
// Guide: docs/plans-dashboard.md, "Chat with the agent".

/** The text check of a launcher script that has the `--chat-rules <slug>` subcommand. */
export const CHAT_RULES_RE = /^\s*--chat-rules\)/m;

/**
 * Gives the allow rules of a run for the chat that continues it, or `[]`.
 * `lines` is the output of `auto-pipeline.sh --chat-rules <slug>` split into lines (`[]` on an error).
 * It gives the non-empty lines only when the chat runs in the run worktree (`inWorktree`), the PR of
 * `auto/<slug>` is open (`prOpen`), and the lines hold the exact push rule of that branch (a "to PR" run).
 */
export function chatRules({ slug, inWorktree, prOpen, lines }) {
  const list = (Array.isArray(lines) ? lines : []).map((l) => String(l).trim()).filter(Boolean);
  if (inWorktree !== true || prOpen !== true || !slug) return [];
  if (!list.includes(`Bash(git push -u origin auto/${slug})`)) return [];
  return list;
}

/**
 * Tells if the PR of `auto/<slug>` is open, for a grant of the run rules to a chat. Fails closed:
 * false when there is no PR list, when its last read failed (a failed read keeps the old list), or
 * when it is older than `ttl` ms. `cache` is the server's PR list of the repo: `{ at, error, byBranch }`.
 */
export function prOpenForGrant(cache, slug, now, ttl) {
  if (!cache || cache.error || !(now - cache.at <= ttl)) return false;
  return cache.byBranch?.['auto/' + slug]?.state === 'OPEN';
}

/**
 * Gives the roots of the other projects of the same dashboard group as `proj`: each root without a
 * trailing `/`, sorted, no duplicates. Gives `[]` when `proj` has no group.
 */
export function localRepos(proj, projects) {
  const group = proj?.group;
  if (!group) return [];
  const roots = (projects || [])
    .filter((p) => p && p.group === group && p.name !== proj.name && p.root)
    .map((p) => String(p.root).replace(/\/+$/, ''))
    .filter(Boolean);
  return [...new Set(roots)].sort();
}

/**
 * Gives the permission arguments of a `claude` command line: `--disallowedTools <deny…>` and then
 * `--allowedTools <allow…>`, each list without duplicates, and nothing for an empty list.
 * Both flags take every word after them, so the caller puts the result last.
 */
export function permissionArgs({ allow = [], deny = [] }) {
  const a = [...new Set(allow)], d = [...new Set(deny)];
  return [...(d.length ? ['--disallowedTools', ...d] : []), ...(a.length ? ['--allowedTools', ...a] : [])];
}
