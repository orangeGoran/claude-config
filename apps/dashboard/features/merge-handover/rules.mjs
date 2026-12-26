// The pure rules of "Finish and merge" (docs/plans-dashboard.md, "Finish and merge"): what the dashboard does next with a
// PR that the owner handed over. No file, network or clock access and no feature import.

/** The dashboard sends at most this many /merge-parent requests per PR. */
export const CONFLICT_TRIES = 3;
/** The time (ms) that a chat request, the PR update after a merge, or a ticked decision sheet gets before its result counts. */
export const SETTLE_MS = 2 * 60000;

/** The check that a version or a changelog entry makes red. */
const CHANGELOG_CHECK = /changelog/i;
/** The files that a changelog fix may change; the version files only in their version lines. */
const CHANGELOG_FILE = /^changelog\.d\//, VERSION_FILE = /^(?:package|package-lock)\.json$/;

export const keyOf = (project, number) => project + '#' + number;
const wait = (why) => ({ do: 'wait', why });
const owner = (why) => ({ do: 'wait', why, owner: true });
const back = (why) => ({ do: 'return', why });

/**
 * Gives the next step of the handed-over PR `e` as `{ do, why, owner }`:
 * - `wait`: nothing to do now; `owner: true` when only the owner can unblock it.
 * - `merge-parent`: ask the plan's chat to merge the target branch in. `changelog`: ask it to repair the version and the entry.
 * - `answer`: tick the open questions of the decision sheet: the hand-over is the owner's yes to the recommended answers.
 * - `merge`: the queue says ready; the caller reads the PR again before the merge.
 * - `return`: the PR goes back to the owner with `why`.
 * `x` is its row of mergeQueues() (null: no row now), `before` the numbers of the earlier PRs of its queue, `entries` all
 * handed-over PRs by keyOf(), `settling` tells if a PR of the same queue merged less than SETTLE_MS ago, `now` is a time (ms).
 * Example: a row with the status `conflict` and no request yet gives `merge-parent`; the same commit with a conflict
 * after that request gives `return`.
 */
export function nextStep(e, x, { before = [], entries = {}, settling = false, now }) {
  if (!x) return wait('its state is not known yet');
  const active = (project, number) => { const o = entries[keyOf(project, number)]; return !!o && o.state === 'on' && !o.owner; };
  const asked = e.askedAt && now - e.askedAt < SETTLE_MS;
  switch (x.status) {
    case 'fork': case 'closed': return back(x.why);
    case 'answer':
      if (!x.sheet) return owner(x.why);
      return e.sheetAt && now - e.sheetAt < SETTLE_MS ? wait('its decision sheet is answered, its check runs') : { do: 'answer', why: 'the decision sheet gets the recommended answers' };
    case 'after':
      if (!x.after) return wait(x.why);
      if (active(x.after.project, x.after.number)) return wait('waits for #' + x.after.number + ' to merge');
      return owner('#' + x.after.number + ' must merge first, and ' + (entries[keyOf(x.after.project, x.after.number)] ? 'it needs you' : 'you did not hand it over'));
    case 'conflict':
      if (settling) return wait('the PR update after the last merge comes first');
      if (asked) return wait('its chat merges the target branch in');
      if (e.askedHead && e.askedHead === x.head && e.asked === 'merge-parent') return back('its chat did not solve the conflict: open the plan');
      if ((e.tries || 0) >= CONFLICT_TRIES) return back('it got a conflict again after ' + CONFLICT_TRIES + ' merges of the target branch');
      return { do: 'merge-parent', why: 'its chat solves the conflict' };
    case 'failed': {
      if (settling) return wait('the PR update after the last merge comes first');
      // an earlier PR that merges first brings a PR update, and that can make the check green
      const first = before.find((n) => active(e.project, n));
      if (first) return wait('red checks: checked again after #' + first + ' merged');
      if (asked) return wait('its chat repairs the changelog');
      const red = x.red || [];
      if (red.length && red.every((n) => CHANGELOG_CHECK.test(n)) && !e.changelogAsked) return { do: 'changelog', why: 'its chat repairs the version and the changelog entry' };
      return back('red checks need you: ' + (red.join(', ') || x.why));
    }
    case 'ready': return settling ? wait('the PR update after the last merge comes first') : { do: 'merge', why: 'ready' };
    default: return wait(x.why || x.label || x.status);
  }
}

/** The text that asks a plan's chat to repair a red changelog check, and nothing else. */
export const changelogText = (checks) => 'The check ' + checks.join(', ') + ' of this PR is red. Repair only the version and the changelog entry: read the log of the check, '
  + 'change only files in changelog.d/ and the version lines, commit and push to this branch. Change no other file. '
  + 'When the check needs another change, change nothing and tell me the reason.';

/** Tells if each changed line of a patch text is a version line. */
const versionOnly = (patch) => {
  const lines = String(patch || '').split('\n').filter((l) => /^[+-]/.test(l));
  return lines.length > 0 && lines.every((l) => /^[+-]\s*"version":\s*"[^"]*",?\s*$/.test(l));
};
/** Tells if the `files` (`[{ filename, patch }]`) of a commit are only a changelog or version repair. */
export const changelogOnly = (files) => Array.isArray(files) && files.length > 0
  && files.every((f) => CHANGELOG_FILE.test(f.filename) || (VERSION_FILE.test(f.filename) && versionOnly(f.patch)));

/**
 * Walks from the commit `to` back to the approved commit `from` over the first parents. `commits` is `[{ sha, parents }]`.
 * Gives `{ merged, own }`: the other parents of the merge commits, and the commits that are no merge. Gives null when the
 * walk does not reach `from` (a rebase, or a commit that is not in the list).
 * Example: from A, a merge M of develop D, then a commit C: `{ merged: [D], own: [C] }`.
 */
export function sinceApproval(commits, from, to) {
  const by = new Map((commits || []).map((c) => [c.sha, c.parents || []]));
  const merged = [], own = [];
  for (let at = to, seen = new Set(); at !== from;) {
    const parents = by.get(at);
    if (!parents || !parents.length || seen.has(at)) return null;
    seen.add(at);
    if (parents.length > 1) merged.push(...parents.slice(1)); else own.push(at);
    at = parents[0];
  }
  return { merged, own };
}

/**
 * Ticks the open questions of the decision sheet in the PR text `body`: the boxes under "## Needs you" between the sheet
 * markers, where a tick means the recommended option. `boxes` is taskLines(body). An open box under "## Decided by policy"
 * stays: the run ticks these lines, so the owner said no to it. Gives `{ body, count }`.
 */
export function answerSheet(body, boxes) {
  const lines = String(body).split('\n'), asks = new Set();
  let sheet = false, needs = false;
  lines.forEach((l, i) => {
    if (l.includes('<!-- decision-sheet:start')) { sheet = true; needs = false; }
    else if (l.includes('<!-- decision-sheet:end')) sheet = false;
    else if (/^## /.test(l)) needs = /^## Needs you\s*$/.test(l);
    if (sheet && needs) asks.add(i);
  });
  const open = boxes.filter((t) => asks.has(t.line) && lines[t.line][t.at + 1] === ' ');
  for (const t of open) lines[t.line] = lines[t.line].slice(0, t.at) + '[x]' + lines[t.line].slice(t.at + 3);
  return { body: lines.join('\n'), count: open.length };
}

/** Gives the lines of the summary for the `entries`: the merged PRs, then each PR that waits for the owner with its reason. */
export function summaryLines(entries) {
  const merged = entries.filter((e) => e.state === 'merged'), rest = entries.filter((e) => e.state !== 'merged');
  return [...(merged.length ? ['Merged: ' + merged.map((e) => e.project + ' #' + e.number).join(', ')] : []),
    ...rest.map((e) => 'Needs you: ' + e.project + ' #' + e.number + ': ' + e.why)];
}
/** Tells if no entry can go on without the owner. */
export const allStill = (entries) => entries.length > 0 && entries.every((e) => e.state !== 'on' || e.owner);
