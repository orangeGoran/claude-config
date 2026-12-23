/**
 * Gives the "Next" item (the shape of sprintNext() of ./sprints.js) of an ended sprint `s` whose merge-back is not done
 * (status `merging`, `s.mergeBack` of GET /api/ledger): the sprint stays in the list until each repo is merged. The first
 * repo that is not done says who acts: an open PR waits for the owner's merge; a closed PR waits for its reopen; a held or
 * failed repo names the cause; a repo with no PR yet gets one from the conductor or from the button. `esc` and `escA`
 * escape the texts.
 * Example: acme-api merged #31, acme-web open #58 → "Merge PR #58 of acme-web into main. …".
 */
export function sprintMergingNext(s, esc, escA) {
  const name = String(s.name || ''), repos = (s.mergeBack && s.mergeBack.repos) || [];
  const pr = (r) => '<a href="' + escA(r.url || '#') + '" target="_blank" rel="noopener">PR #' + esc(String(r.number)) + '</a>';
  const ended = 'The sprint ended. It stays here until sprint/' + esc(name) + ' is merged back in every repo.';
  const steps = repos.length ? '<div class="dim">' + repos.map((r) => esc(r.project) + ': ' + esc(r.result === 'waits for' ? 'waits for ' + r.cause : r.result) +
    (r.number != null ? ' ' + pr(r) : '')).join(' · ') + '</div>' : '';
  const go = (label) => '<button class="mini primary" data-sprint-back="' + escA(name) + '">' + label + '</button>';
  const item = (who, cls, text, btns = '') => ({ i: -1, who, cls, text: text + ' ' + ended, btns, note: steps });
  const r = repos.find((x) => !['merged', 'skipped', 'nothing to merge'].includes(x.result));
  if (!r) return item('checking', 'run', 'The dashboard checks the merge-back.');
  const into = esc(r.project) + ' into ' + esc(r.base);
  if (r.result === 'open' || r.result === 'opened') return item('you', 'warn', 'Merge ' + pr(r) + ' of ' + into + '.');
  if (r.result === 'closed') return item('you', 'bad', pr(r) + ' of ' + into + ' was closed with no merge. Reopen and merge it, or delete the branch on GitHub when you do not want the work.');
  if (r.result === 'held' || r.result === 'failed') return item('you', 'bad', esc(r.project) + ' ' + r.result + ': ' + esc(r.cause || 'no reason') + '.', go('Try the merge-back again'));
  return item('conductor', 'run', 'No merge-back PR of ' + into + ' yet: the conductor opens it, or you open it here.', go('Open the merge-back PR'));
}
