// run-change.mjs — the size of the change of one run (lines added and removed, files), read from the run's PR.
// The 📊 Usage pane shows it next to the cost, so a big cost can be compared with a big or a small change.

/** Gives the PR number of the run report text `reportText` (its `- **Link**:` line names `/pull/<n>`), or null. */
export function prNumberOf(reportText) {
  const m = /^- \*\*Link\*\*:.*\/pull\/(\d+)/m.exec(String(reportText || ''));
  return m ? Number(m[1]) : null;
}

/**
 * Reads the size of PR `number` of project `proj` through the GitHub REST API (`gh api`, not GraphQL: GitHub can
 * refuse GraphQL for the account). Gives `{ pr, additions, deletions, files }` or `{ pr, error }`.
 * `gh(proj, args)` gives `{ ok, out }` or `{ ok: false, output }` (the gh helper of the server).
 */
export async function readPrChange(gh, proj, number) {
  const r = await gh(proj, ['api', 'repos/{owner}/{repo}/pulls/' + number]);
  if (!r.ok) return { pr: number, error: 'cannot read PR #' + number };
  try {
    const d = JSON.parse(r.out);
    const n = (v) => (Number.isFinite(v) ? v : null);
    return { pr: number, additions: n(d.additions), deletions: n(d.deletions), files: n(d.changed_files) };
  } catch { return { pr: number, error: 'cannot read PR #' + number }; }
}

/**
 * Gives the change of the run whose report text is `reportText`, from `cache` (key → { at, value, loading }) when the
 * value is younger than `maxAgeMs`; two calls during a read share one read. Gives null when the report names no PR.
 * A failed read is not kept, so the next call tries again.
 */
export function cachedRunChange(cache, key, { gh, proj, reportText, now = Date.now(), maxAgeMs = 300000 }) {
  const number = prNumberOf(reportText);
  if (!number) return Promise.resolve(null);
  const c = cache.get(key);
  if (c && c.pr === number && (c.loading || now - c.at < maxAgeMs)) return c.loading || Promise.resolve(c.value);
  const e = { pr: number, at: 0, value: null, loading: null };
  cache.set(key, e);
  e.loading = readPrChange(gh, proj, number).catch(() => ({ pr: number, error: 'cannot read PR #' + number })).then((v) => {
    e.loading = null;
    if (v.error) { if (cache.get(key) === e) cache.delete(key); } else { e.at = Date.now(); e.value = v; }
    return v;
  });
  return e.loading;
}
