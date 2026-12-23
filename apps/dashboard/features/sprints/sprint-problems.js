/**
 * Gives the repos of `repos` (`s.sync` of a sprint) whose last merge of the base branch had a conflict or stopped. It counts
 * only while the repo is still behind and no merge runs: a later merge by hand makes it old news.
 */
export function sprintSyncProblems(repos) {
  return (Array.isArray(repos) ? repos : []).filter((r) => r.behind !== 0 && !r.running && (r.result === 'conflicts' || r.result === 'stopped'));
}
/**
 * Gives the errors of the sprint `s` (an item of GET /api/ledger `sprints`) for its pill: `[{ short, full }]`, plain texts
 * (the caller escapes them). They are the errors of its file, the conflicts and stops of the base merge, a held, failed or
 * closed merge-back repo, and the errors of its issue, its label and its PO review requests.
 * Example: a conflict in acme-api gives `[{ short: 'merge conflict', full: 'acme-api: merge conflict in package.json' }]`.
 */
export function sprintProblems(s) {
  const out = [];
  const add = (short, full) => out.push({ short, full });
  for (const e of s.errors || []) add('sprint file error', String(e));
  for (const r of sprintSyncProblems(s.sync)) {
    if (r.result === 'conflicts') add('merge conflict', r.project + ': merge conflict in ' + (r.files || []).join(', '));
    else add('merge stopped', r.project + ': the merge stopped: ' + (r.reason || 'no reason saved'));
  }
  for (const r of (s.mergeBack && s.mergeBack.repos) || []) {
    if (r.result === 'closed') add('merge-back PR closed', r.project + ': merge-back PR #' + r.number + ' was closed with no merge');
    else if (r.result === 'held' || r.result === 'failed') add('merge-back ' + r.result, r.project + ': merge-back ' + r.result + ': ' + (r.cause || 'no reason'));
  }
  if (s.issue && s.issue.error) add('issue error', 'issue: ' + s.issue.error);
  if (s.label && s.label.error) add('label error', 'label: ' + s.label.error);
  for (const r of s.reviews || []) if (r && r.error) add('PO review error', 'PO review: ' + (r.pull ? '#' + String(r.pull).split('#').pop() + ' ' : '') + r.error);
  return out;
}
