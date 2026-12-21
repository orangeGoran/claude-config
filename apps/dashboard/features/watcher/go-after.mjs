// The stacked start of a go plan with a parent (`dash launch <project> <slug> --after <parent-slug>`), and of a plan
// whose last open `Waits for:` line names a plan of its own repo (stackPick()).
// afterVerdict(), stackPick() and launcherStacks() are pure; stackLaunchOf() reads the launcher file; goAfterCheck() asks gh and git.
// Guide: docs/plans-dashboard.md, "The conductor" (Start a plan after another plan).
import { readFileSync, statSync } from 'node:fs';

/** Tells if the launcher text `text` has the option `--stack-on=auto/<slug>` (stacked plans, child 1). */
export function launcherStacks(text) {
  return /^\s*--stack-on=\*\)/m.test(String(text ?? ''));
}

const stackCache = new Map(); // launcher path -> { key: '<mtimeMs>:<size>', stacks }

/** Tells if the launcher file `script` has `--stack-on`. The answer is kept until the file changes. A missing file gives false. */
export function stackLaunchOf(script) {
  if (!script) return false;
  let key;
  // the size too: two writes in the same millisecond keep the time
  try { const st = statSync(script); key = st.mtimeMs + ':' + st.size; } catch { return false; }
  const hit = stackCache.get(script);
  if (hit && hit.key === key) return hit.stacks;
  let stacks = false;
  try { stacks = launcherStacks(readFileSync(script, 'utf8')); } catch {}
  stackCache.set(script, { key, stacks });
  return stacks;
}

/**
 * Decides how a go plan with the parent `after` starts. `pr` is the parent PR as GitHub gives it now
 * (`{ number, merged_at, state, base, head, headRepo, baseRepo }`), or null when the parent branch has no PR.
 * `base` is the plan's own base. `parentLive` tells if the parent's run still works. `stacks` tells if the launcher has
 * `--stack-on`. `planOnParent` tells if origin/auto/<after> has the plan file with the same blob as origin/<base>
 * (null when it was not read). `project` names the project in the hint.
 * Gives `{ start: 'plain' }` (the parent PR merged into the base), `{ start: 'stack', branch, number }`, or `{ wait }`
 * with the reason for the plan row and the go list.
 * Example: an open PR #400 of auto/a to main, a finished run, a launcher with --stack-on and the plan on auto/a
 * → `{ start: 'stack', branch: 'auto/a', number: 400 }`.
 */
export function afterVerdict({ after, pr, base, parentLive, stacks, planOnParent, project }) {
  const branch = 'auto/' + after;
  if (!pr) return { wait: 'waits for the PR of ' + branch };
  const n = '#' + pr.number;
  const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();
  if (pr.head !== branch || !same(pr.headRepo, pr.baseRepo)) return { wait: 'the PR ' + n + ' of ' + branch + ' is not a branch of this repo' };
  if (pr.merged_at) {
    return pr.base === base ? { start: 'plain' }
      : { wait: 'the parent PR ' + n + ' merged into ' + pr.base + ', not into ' + base + ': launch the plan again with no --after' };
  }
  if (pr.state !== 'open') return { wait: 'the parent PR ' + n + ' was closed with no merge: launch the plan again with no --after' };
  // an old stacked parent whose PR goes to auto/<x> (opened before D15): the watcher's stack step moves it to the base after that merge
  if (pr.base !== base) return { wait: 'the parent PR ' + n + ' goes to ' + pr.base + ', not to ' + base + ': starts after that changes' };
  if (parentLive) return { wait: 'the run of ' + after + ' still works: starts on ' + n + ' when it ends' };
  if (!stacks) return { wait: 'the launcher has no --stack-on (run /bootstrap-project --upgrade): starts after ' + n + ' merges' };
  if (planOnParent === false) return { wait: 'the plan is not on ' + branch + ': run dash merge-parent ' + project + ' ' + after };
  if (planOnParent !== true) return { wait: 'cannot read the plan on ' + branch };
  return { start: 'stack', branch, number: pr.number };
}

/**
 * Finds the `Waits for:` line of a plan that the watcher can start stacked on, as `dash launch --after` does.
 * `conds` is the parseWaitsFor() result, `waits` the checked lines in the same order (`{ met, error }`), `proj` the
 * plan's project and `projects` all projects. A line can stack when it is the only line that is not met, has no error,
 * and is `<project> plan <slug> merged` for the plan's own project (its name, or a short name that only it has).
 * Gives the index of that line, or -1.
 * Example: `api plan 20261220-110919-x merged` (not met) in a plan of api, all other lines met → its index.
 */
export function stackPick(conds, waits, proj, projects) {
  const open = (waits || []).flatMap((w, i) => (w.met ? [] : [i]));
  if (open.length !== 1) return -1;
  const i = open[0], c = (conds || [])[i];
  if (!c || c.kind !== 'plan' || waits[i].error) return -1;
  const own = c.project === proj.name
    || (!!proj.short && c.project === proj.short && !(projects || []).some((p) => p.name === c.project)
      && (projects || []).filter((p) => p.short === proj.short).length === 1);
  return own ? i : -1;
}

/** The jq filter of the parent PR read: the afterVerdict() `pr` fields. */
export const PARENT_PR_JQ = '{number, merged_at, state, base: .base.ref, head: .head.ref, headRepo: .head.repo.full_name, baseRepo: .base.repo.full_name}';

/**
 * Checks the parent `after` of the go plan file `file` (a path from the plans folder) of `proj`, with the plan's base
 * `base`. The PR number comes from the PR list `list` (`prLists[root]`, the newest PR of each branch); its state is read
 * again from GitHub, because a start must not come from a cached list. The plan file on the parent branch is compared
 * with origin/<base> after one fetch of each branch, as the launcher does. `io` holds `gh`, `gitRaw`, `once`,
 * `pipelineLive` and `rel` (gives the plan path from the repo top).
 * Gives the afterVerdict() result.
 */
export async function goAfterCheck(io, proj, after, file, base, list, cache) {
  const branch = 'auto/' + after;
  const verdict = (o) => afterVerdict({ after, base, project: proj.name, ...o });
  if (list?.error) return { wait: 'cannot read the PRs: ' + list.error };
  const row = (list?.allByBranch || {})[branch];
  if (!row) return verdict({ pr: null });
  const r = await io.once(cache, 'parentpr ' + proj.root + ' ' + row.number,
    () => io.gh(proj, ['api', 'repos/{owner}/{repo}/pulls/' + row.number, '--jq', PARENT_PR_JQ]));
  let pr = null;
  try { pr = r.ok ? JSON.parse(r.out) : null; } catch {}
  if (!pr || typeof pr !== 'object') return { wait: 'cannot read the parent PR #' + row.number };
  pr = { ...pr, number: row.number, state: String(pr.state || '').toLowerCase() };
  const first = verdict({ pr, parentLive: false, stacks: true, planOnParent: true });
  if (first.wait || first.start === 'plain') return first;
  const parentLive = await io.pipelineLive(proj, after);
  const stacks = stackLaunchOf(proj.launcherScript);
  let planOnParent = null;
  if (!parentLive && stacks) {
    const fetch = (b) => io.once(cache, 'stackfetch ' + proj.root + ' ' + b,
      () => io.gitRaw(proj.root, ['fetch', '-q', 'origin', '+refs/heads/' + b + ':refs/remotes/origin/' + b]));
    const rel = io.rel(file);
    if ((await fetch(branch)).ok && (await fetch(base)).ok) {
      const a = await io.gitRaw(proj.root, ['rev-parse', '--verify', '--quiet', 'origin/' + branch + ':' + rel]);
      const b = await io.gitRaw(proj.root, ['rev-parse', '--verify', '--quiet', 'origin/' + base + ':' + rel]);
      if (typeof a.code === 'number' && typeof b.code === 'number')
        planOnParent = a.ok && b.ok && !!a.out.trim() && a.out.trim() === b.out.trim();
    }
  }
  return verdict({ pr, parentLive, stacks, planOnParent });
}
