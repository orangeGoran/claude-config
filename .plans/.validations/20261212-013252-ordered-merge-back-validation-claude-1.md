**Validation round:** 1

## Plan validation: 20261212-013252-ordered-merge-back.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Discrepancy / wrong data] `planMoveProblems()` as specified lists every historic done plan as a "move". Its inputs are `sprintPlans`, `sprintDone`, `basePlans` (only `.plans/` on the base branch) and `mbPlans`. The unit test says a plan in sprint `done` that is "not on base at all → one move". `.plans/done/` on `origin/sprint/<name>` holds every plan that was ever finished on the base branch before the fork, because the sprint branch is made from `origin/<base>` (3d-2 D2). None of those plans is in `.plans/` on the base branch, so each one counts as a move. — evidence: plan lines 36 (D4: "for each file `<f>` in `.plans/done/` on `origin/sprint/<name>`"), 115 (step 2 signature), 134 (unit test "not on base at all → one move"). This repo has about 125 files in `.plans/done/` (`ls .plans/done`). — why it breaks: the PR body ("the plans that leave `.plans/`", D7) and the answer's `plans` / the `plans:` CLI line (step 8) list about 125 plans that do not move. The conductor then passes that wrong list to the owner. — fix: limit the moves to the plans that this merge really changes. Either (1) add `baseDone` (`.plans/done/` on `origin/<base>`) and count a move only when `.plans/<f>` exists on `origin/<base>` or `.plans/done/<f>` is not on `origin/<base>`, or (2) take the candidate list from `git diff --name-only --diff-filter=A <mb> origin/sprint/<name> -- .plans/done/` (`diff` is not in the D8 command list, so add it there). Keep the (a)/(b) checks for the candidates only. Add a unit case: a plan in sprint `done` and in base `done`, not in either `.plans/` → no move, no problem.

### Non-blocking concerns

- [Test that cannot fail] The end-to-end order case uses `api` (backend) and `web`. `api` < `web` by name, so the walk gives the same order when `registry.role` is ignored. — evidence: plan line 150. — suggestion: name the backend repo so that its name sorts after the other repo (for example `zeta-api` and `acme-web`), so the case fails when D2's rank is not used.
- [Internal conflict] Step 3 builds the repo list with `git remote get-url origin` per project and `git -C <root>/<sub> remote get-url origin` before the walk. The route test "A busy root … → failed …, no git call" expects no git call at all, and the fake context throws on `gitIn` / `gitRaw` (`never(k)`, `routes-sprints.test.mjs:45,65`). D8 also lists only fetch, ls-remote, ls-tree, merge-base, rev-list, cat-file and show, not `remote get-url`. — evidence: plan lines 40, 116, 141. — suggestion: say that the origin reads of step 3 run before the lock and are read-only (add `remote get-url` to the D8 list), and change the busy test to "no git call after the origin reads". Or read the submodule URL from `.gitmodules` of `origin/<base>` (`git show`), which also works for a submodule that is not initialized.
- [D3 and step 4 disagree] D3 says `waits for <project>` does "no git work". Step 4 takes the lock, runs `ls-remote`, fetches and reads the PR list for every repo before it checks "an earlier repo stopped". — evidence: plan lines 35, 117. — suggestion: state one order. Recommended: after a stop, each later repo gets `waits for <project>` with no lock and no git or gh call, as D3 says. A merged repo also needs no lock: read the PR list first, and take the lock only for the git checks before a POST.
- [3d-3 is now written] The parent splits 3d-3 into 3d-3a (`.plans/20261212-013038-sprint-branch-merge.md`, `dash sprint-merge`) and 3d-3b. 3d-3a refuses an ended long sprint (409, its line 136). The D4 (b) hold "merge origin/<base> into sprint/<name> first" therefore has no dashboard path after End, and step 7 would name a command that refuses. — evidence: plan lines 26, 36, 117, 120; parent lines 49-51; 3d-3a line 136. — suggestion: name 3d-3a and `dash sprint-merge` in Context. Keep the hold text generic ("merge origin/<base> into sprint/<name> by hand"), or add an open item for 3d-3a so that `sprint-merge` also runs for an ended long sprint whose merge-back is not done.
- [Owner decision open] Q1 is a bullet under `## Questions for the owner`. `ownerQuestions()` counts it, so `dash push` refuses the plan (`dash-push.mjs:117`) and the watcher's Waits-for start does not start it (`watcher.mjs:218`). D5 and step 4 depend on Q1. — evidence: plan line 45. — suggestion: this is the correct gate. Before the push, get the owner's answer and move it under the decisions (for example "D10 — Q1 answered A"). Remove the question bullet.
- [Breaking changes incomplete] `eventLine()` has a second reader: `dash events` prints `last.map(eventLine)` (`apps/dashboard/bin/dash.mjs:33,157`). The plan says "No other reader" and "Readers: the conductor chat only". — evidence: plan lines 66, 107. — suggestion: list `dash events` (the change does no harm there).
- [D5 `.gitmodules` source] D5 reads the upstream branch from `.gitmodules` of `origin/<base>` and the pin from `origin/sprint/<name>`. After the merge, the base branch has the sprint branch's `.gitmodules`. When 3d-3b changes the submodule branch on `sprint/<name>`, the check compares against a branch that the merged base branch does not track. — evidence: plan line 37; `watcher-conditions.mjs:112-118` reads both values from the same commit ("the pin and the branch come from the same commit"). — suggestion: read `.gitmodules` from `origin/sprint/<name>`, or hold when the submodule section of `.gitmodules` differs between the two branches.
- [File size] `watcher-sprints.test.mjs` is 90 lines today. 3d-2 and 3d-3a add server cases to it too, and this plan adds about 11 cases with real git origins and submodules. That can take it over about 800 lines (`apps/dashboard/AGENTS.md:18`). — suggestion: put the merge-back server cases in a new `features/sprints/watcher-merge-back.test.mjs`. That also keeps one file per run shorter.
- [Test hygiene] The server cases register projects, but the plan does not say how they are removed (`apps/dashboard/AGENTS.md:27`). — suggestion: name `unregister()` in a `finally` or the existing cleanup helper.
- [Fake gh escaping] The step 9 line is written with single backslashes (`/\/pulls$/`). `FAKE_GH` is a template literal and the existing lines use `\\/` (`watcher-helpers.mjs:53,60`). — suggestion: write the regex as the file needs it (`/\\/pulls$/`). The file goes from 795 to 797 lines, which is still under the limit.
- [Vague test] The `mergeBackOrder()` case says "→ api, contracts, tools, web or the D2 order with the contracts repo where its rank puts it and marked". — evidence: plan line 133. — suggestion: give one exact expected list (api, contracts, tools, web by D2) and say what "marked" means (the pure helper keeps the `contracts` flag; the walk gives `skipped`).

### Edge cases the plan should address

- A stale PR list after the POST: `refreshPrList()` returns the read that is in progress (`c.loading`, `gh-lists.mjs:67`). That read can have started before the POST. A second run can then find no PR and POST again. GitHub answers 422 ("A pull request already exists"), and the walk gives `failed: cannot open the PR`. — recommended: after a failed POST, read the PR list again. When the list then has an open PR from `sprint/<name>`, give `open #n`.
- Work that lands on `sprint/<name>` after its merge-back PR merged (for example a ▶ Launch by hand, which 3d-2 D4 does not hold). The newest PR is `MERGED`, so the repo counts as done and the new commits never reach the base branch. — recommended: compare `pr.head` (the head sha at the merge) with `origin/sprint/<name>`. When the branch has non-merge commits after it, give `held: sprint/<name> moved after #n merged`.
- Only merge commits from the base branch on the sprint branch: `rev-list --count` is above 0 although the trees are equal, so a PR with no file change opens. — recommended: also check `git diff --quiet origin/<base> origin/sprint/<name>` (or `merge-tree`) and give `nothing to merge`.
- A lock that is busy at a `pr-merged` event gives `failed: … try again`, and no later event starts the command again. — recommended: the conductor rule says to run `merge-back` again a short time after a `failed: … try again` line.
- The contracts repo whose submodule is not initialized in the frontend's main checkout: the origin read fails, the contracts repo is not found, and it gets a merge-back PR against owner decision 1A. — recommended: take the URL from `.gitmodules`, or give `failed` for that group.
- An open PR to `sprint/<name>` that is not in the newest 200 PRs (`listPrs()` reads 2 pages, `gh-lists.mjs:36`) is not found by D6. — recommended: name this limit, or read open PRs with `base=sprint/<name>` (`listOpenPrs()`).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (3d-2 symbols are not merged yet, as the plan says; `allByBranch`, `submoduleBranch()`, `repoKey()`, `busyOf`/`busySet`, `dashPushNow`, `gh`, `refreshPrList`, `prLists`, `FAKE_GH`, `KNOWN_USES`, `eventLine()`, the `big.length < 10500` budget and the 1200 line limit were checked)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): `dash events` is missing
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [ ] Scope stays inside the goal; no open decision is taken silently: Q1 is written down, but the plan builds A before the answer. The gate is correct, and it must be answered before the push.
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no sign-in exists; not-owner is covered)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)`, `Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json`; no deny rule matches)

```
Update the plan at .plans/20261212-013252-ordered-merge-back.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Limit the D4 "moves" to the plans that this merge really changes. Today planMoveProblems() counts each file of .plans/done/ on the sprint branch that is not in .plans/ on the base branch, and that includes every plan that was done before the fork (about 125 in this repo). Add a baseDone input (.plans/done/ on origin/<base>) and count a move only when .plans/<f> is on origin/<base> or .plans/done/<f> is not on origin/<base>. Or take the candidates from git diff --name-only --diff-filter=A <mb> origin/sprint/<name> -- .plans/done/ and add diff to the D8 command list. Update D4, step 2, step 4 and the unit cases. Add the case: a plan in done on both branches and in neither .plans/ gives no move and no problem. (evidence: plan lines 36, 115, 134; ls .plans/done)

SHOULD FIX:
1. In the end-to-end order case, name the backend repo so that it sorts after the other repo by name (for example zeta-api and acme-web), so the case fails when the role rank is ignored. (evidence: plan line 150)
2. Make step 3 agree with D8 and with the busy-root test. Either list remote get-url as a read-only call before the lock and change the test to "no git call after the origin reads", or read the submodule URL from .gitmodules of origin/<base>. (evidence: plan lines 40, 116, 141; routes-sprints.test.mjs:45,65)
3. Make step 4 agree with D3: after a repo stops, each later repo gets "waits for <project>" with no lock and no git or gh call. Read the PR state before you take the lock, so a merged repo needs no lock. (evidence: plan lines 35, 117)
4. Name 3d-3a (.plans/20261212-013038-sprint-branch-merge.md, dash sprint-merge) in Context. Say that it refuses an ended long sprint, so the D4 (b) hold text stays "merge origin/<base> into sprint/<name> by hand", or add an open item for 3d-3a. (evidence: 3d-3a line 136; parent lines 49-51)
5. List dash events (bin/dash.mjs:157) as a reader of eventLine() under Breaking changes and Contracts. (evidence: plan lines 66, 107)
6. In D5, read .gitmodules from origin/sprint/<name>, or hold when its submodule section differs from origin/<base>. The merged base branch tracks the branch of the sprint's .gitmodules. (evidence: plan line 37; watcher-conditions.mjs:112-118)
7. Put the merge-back server cases in a new features/sprints/watcher-merge-back.test.mjs, and name the cleanup of the registered projects (unregister() in a finally). (evidence: apps/dashboard/AGENTS.md:18,27)
8. Write the step 9 FAKE_GH regex with the backslashes that the template literal needs (/\\/pulls$/), as lines 53 and 60 of watcher-helpers.mjs do.
9. Give one exact expected list in the mergeBackOrder() unit case and say what "marked" means. (evidence: plan line 133)
10. Before the push, get the owner's answer to Q1 and move it under the decisions. Today ownerQuestions() counts it, so dash push refuses the plan and the Waits-for start skips it. (evidence: dash-push.mjs:117, watcher.mjs:218)

ADD THESE EDGE CASES:
- A failed POST because the PR exists already (a stale refreshPrList() read): read the PR list again and give open #n.
- New non-merge commits on sprint/<name> after its merge-back PR merged: hold, do not count the repo as done.
- A sprint branch whose only commits are merges of the base branch: nothing to merge (a tree diff check), no empty PR.
- failed: try again at a pr-merged event: the conductor rule says to run merge-back again a short time later.
- The contracts repo with a submodule that is not initialized in the frontend's main checkout: it must still be found (URL from .gitmodules) or give failed, never a PR.
- An open PR to sprint/<name> that is not in the newest 200 PRs: name the limit or read the open PRs with base=sprint/<name>.

Do not change anything the validation did not flag.
```
