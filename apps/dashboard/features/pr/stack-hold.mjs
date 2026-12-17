// The Merge guard of a stacked PR: the Merge button refuses a stacked PR while its parent PR is not merged, and
// after that merge until the PR has the parent's merge commit. All functions here are pure; stackHold() in
// routes.mjs asks gh. Guide: docs/plans-dashboard.md, the stack-on paragraph.

/** The jq filter of the parent PR read: the stackHoldText() `parent` fields. */
export const STACK_PR_JQ = '{merged_at, state, merge_commit_sha}';

/** The jq filter of the compare read of the parent's merge commit with the reviewed head: the baseMergeText() `compare` field. */
export const STACK_COMPARE_JQ = '{status}';

/** The jq filter of the fresh read of the PR to merge: its head, its base, both repos and its body. */
export const STACK_HEAD_JQ = '{headRefName: .head.ref, baseRefName: .base.ref, headRepo: .head.repo.full_name, baseRepo: .base.repo.full_name, body: (.body // "")}';

const NUMBER = (s) => {
  const n = Number(s);
  return Number.isInteger(n) && n >= 1 && n <= 9999999 ? n : null;
};

/**
 * Gives the parent PR number of the first `- **Stacked on**: #<n>` line of the run report text `text`, or null.
 * The value must stand on the line itself ([ \t] only); backticks are allowed.
 * Example: "- **Stacked on**: #400" gives 400.
 */
export function stackedOnOf(text) {
  const m = /^- \*\*Stacked on\*\*:[ \t]*`?#(\d{1,7})`?[ \t]*\r?$/m.exec(String(text ?? ''));
  return m ? NUMBER(m[1]) : null;
}

/**
 * Gives the value of the first `- **Final base**:` line of the run report text `text`, or null.
 * Example: "- **Final base**: `sprint/demo`" gives "sprint/demo".
 */
export function finalBaseOf(text) {
  const m = /^- \*\*Final base\*\*:[ \t]*`?([^`\s]+)`?[ \t]*\r?$/m.exec(String(text ?? ''));
  return m ? m[1] : null;
}

/**
 * Gives the parent PR number of the first Stacked on paragraph of the PR body `body`, or null.
 * The paragraph must start a line, so a quote of it inside other text (a finding, a code span) does not count.
 * Example: "Stacked on `auto/20261217-a` (#400): merge #400 first." gives 400.
 */
export function bodyStackedOn(body) {
  const m = /^Stacked on `auto\/[^`\s]+` \(#(\d{1,7})\)/m.exec(String(body ?? ''));
  return m ? NUMBER(m[1]) : null;
}

/**
 * Gives the refusal text for a stacked PR whose parent is PR #`number`, or null when the parent merged (the caller
 * then checks that the PR has the parent's merge commit, baseMergeText()). `parent` is the parsed parent answer
 * (`{ merged_at, state }`) or null when the read failed. `finalBase` is the run's final base or null.
 * Example: (400, { merged_at: null, state: 'open' }) gives "Merge PR #400 first: …".
 */
export function stackHoldText(number, parent, finalBase) {
  const cannot = 'Cannot read the parent PR #' + number + ': try the merge again.';
  if (!parent || typeof parent !== 'object') return cannot;
  if (typeof parent.merged_at === 'string' && parent.merged_at) return null;
  const state = String(parent.state || '').toLowerCase();
  if (state === 'open') return 'Merge PR #' + number + ' first: this PR is stacked on it, and its diff holds the change of #' + number + '.';
  if (state === 'closed')
    return 'PR #' + number + ' was closed with no merge, and this PR holds its code: run the plan again from ' + (finalBase || 'its base') + '.';
  return cannot;
}

/**
 * Gives the refusal text when the PR does not have the merge commit of its merged parent PR #`number`, or null when
 * it has it. `compare` is the parsed answer of the GitHub compare of the parent's merge commit with the reviewed
 * head, or null when the read failed. Reason: a merge before the base with the parent's squash commit is in this PR
 * can bring back the parent's old code.
 * Example: (400, { status: 'ahead' }) gives null; (400, { status: 'behind' }) gives "PR #400 merged, but …".
 */
export function baseMergeText(number, compare) {
  if (!compare || typeof compare !== 'object') return 'Cannot check that this PR has the merge of PR #' + number + ': try the merge again.';
  if (compare.status === 'ahead' || compare.status === 'identical') return null;
  return 'PR #' + number + ' merged, but this PR does not have that merge yet: wait for the PR update, or click /merge-parent.';
}
