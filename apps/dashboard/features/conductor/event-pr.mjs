// The PR event texts of the conductor's event lines (eventLine() of conductor.mjs): the PR update, the stack
// steps and the automatic merge of a sprint.
// No imports and no side effects: conductor.mjs imports this file, and both stay pure helpers.
// Guide: docs/plans-dashboard.md, "Waits for and the event watcher".

/** The most characters of one value of an event line. */
export const VALUE_MAX = 200;

/** Gives one value of an event line: at most VALUE_MAX characters, with no line ends. */
export const val = (v) => String(v ?? '').replace(/[\r\n]+/g, ' ').slice(0, VALUE_MAX);

// ` (plan <slug>)` for a head branch `auto/<slug>`, else ''
const planOf = (branch) => {
  const br = String(branch ?? '');
  return br.startsWith('auto/') ? ' (plan ' + val(br.slice(5)) + ')' : '';
};

/**
 * Gives the text of a `pr-update` event (plan 3e D20) after the prefix `p`: the PR, its plan, and what the conductor
 * does next. Example: `{ number: 41, branch: 'auto/st-b', base: 'main', result: 'updated' }` →
 * `<p> PR #41 (plan st-b) updated from main`.
 */
export const prUpdateText = (p, x) => {
  const why = x.reason ? ': ' + val(x.reason) : '';
  if (x.number == null) return p + ' PR updates from ' + val(x.base) + ' stopped' + why;
  const br = String(x.branch ?? '');
  const plan = br.startsWith('auto/') ? ' (plan ' + val(br.slice(5)) + ')' : '';
  const what = x.result === 'updated' ? 'updated from ' + val(x.base)
    : x.result === 'up-to-date' ? 'already up to date with ' + val(x.base)
      : x.result === 'skipped' ? 'skipped' + why
        : x.result === 'stopped' ? (x.kind === 'version' ? 'stopped, the version needs a hand fix' + why
          : 'stopped, needs /merge-parent with ' + val(x.base) + why)
          : val(x.result);
  return p + ' PR #' + val(x.number) + plan + ' ' + what;
};

/**
 * Gives the text of a `stack-moved` or `stack-parent-closed` event after the prefix `p`.
 * - `stack-moved` `moved`: `<p> PR #41 (plan st-b) moved from auto/st-a to main after #40 merged; PR update queued`
 *   (`; click /merge-parent` when `update` is `off`).
 * - `stack-moved` `already-moved`: `<p> PR #41 (plan st-b) was on main already; run report base set to main`.
 * - `stack-moved` `failed`: `<p> PR #41 (plan st-b) not moved to main: <reason>; move it by hand`.
 * - `stack-parent-closed`: `<p> PR #41 (plan st-b) is stacked on #40, which was closed without a merge: run the plan
 *   again from main or move the PR by hand`, plus ` (comment failed: <reason>)` when the comment failed.
 */
export const stackText = (p, x) => {
  const pr = p + ' PR #' + val(x.number) + planOf(x.branch);
  if (x.type === 'stack-parent-closed') {
    const c = String(x.comment ?? '');
    return pr + ' is stacked on #' + val(x.parent) + ', which was closed without a merge: run the plan again from main or move the PR by hand'
      + (c.startsWith('failed') ? ' (comment failed: ' + val(c.replace(/^failed:?\s*/, '')) + ')' : '');
  }
  if (x.result === 'already-moved') return pr + ' was on ' + val(x.to) + ' already; run report base set to ' + val(x.to);
  if (x.result === 'failed') return pr + ' not moved to ' + val(x.to) + ': ' + val(x.reason) + '; move it by hand';
  return pr + ' moved from ' + val(x.from) + ' to ' + val(x.to) + ' after #' + val(x.parent) + ' merged'
    + (x.update === 'off' ? '; click /merge-parent' : '; PR update queued');
};

/**
 * Gives the text of a `sprint-auto-merge` event after the prefix `p` (the merge setting of a sprint).
 * - `on`: `<p> sprint lang-demo: the owner switched the automatic merge on: the dashboard merges its ready PRs into sprint/lang-demo`.
 *   With `projects` (some projects only): `… merges its ready PRs of acme-web into sprint/lang-demo; the owner merges the PRs of the other projects`.
 * - `off`: `<p> sprint lang-demo: the automatic merge is off: the owner merges its PRs`.
 * - `merged`: `<p> sprint lang-demo: the dashboard merged example/acme-api#7 into sprint/lang-demo`.
 * - `failed`: `<p> sprint lang-demo: the automatic merge of example/acme-api#7 failed: <reason>`.
 */
export const autoMergeText = (p, x) => {
  const s = val(x.sprint), pre = p + ' sprint ' + s + ': ';
  if (x.result === 'on') return pre + 'the owner switched the automatic merge on: the dashboard merges its ready PRs ' + (x.projects ? 'of ' + val(x.projects) + ' ' : '') + 'into sprint/' + s
    + (x.projects ? '; the owner merges the PRs of the other projects' : '');
  if (x.result === 'off') return pre + 'the automatic merge is off: the owner merges its PRs';
  if (x.result === 'merged') return pre + 'the dashboard merged ' + val(x.pull) + ' into sprint/' + s;
  return pre + 'the automatic merge of ' + val(x.pull) + ' failed' + (x.reason ? ': ' + val(x.reason) : '');
};
