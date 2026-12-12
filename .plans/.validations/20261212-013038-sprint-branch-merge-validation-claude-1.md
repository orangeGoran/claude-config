**Validation round:** 1

## Plan validation: 20261212-013038-sprint-branch-merge.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The design fits the code: the ctx keys exist, the watcher hook points exist, the root lock pattern matches, and the files stay under 800 lines. Three things are wrong and must change before the run. (1) The end-to-end clean merge cannot give `pushed` with today's `FAKE_GH`. (2) The conflict flow tells the owner to run `/merge-parent`, but the skill stops at once when a merge is already open. (3) The conflict event has no worktree path, so the conductor cannot tell the owner where to go. The other findings are edge cases and smaller fixes.

### Blocking issues

- [Tests / harness] `FAKE_GH` does not give the "no PR" path. The plan says "`FAKE_GH` on `PATH` so `gh pr view` finds no PR" (plan line 145, Harness constraints line 155). — `apps/dashboard/features/watcher/watcher-helpers.mjs:75`: every call that no branch matches (also `gh pr view --json number,baseRefName,labels,state`) prints `{}` and exits 0. — In `skills/merge-parent/merge-parent.mjs:42-49`, `readPr()` then returns a truthy object `{ number: undefined, ... }`. At `publish()` (`merge-parent.mjs:153-156`) `if (pr)` runs `gh pr view undefined --json state --jq .state`, which also prints `{}`, so the script stops with `PR #undefined is {}: no push` and `RESULT: stopped`. The "Daily merge, clean", "Waiting plan" and `dash sprint-merge … exits 0` cases cannot pass. (The conflict case and the up-to-date case do not reach that check.) — Fix: give the sprint tests a `gh` that answers `pr view` with no number the way `test/merge-parent-script.test.mjs:25` does (`no pull requests found for branch "x"` on stderr, exit 1). Do this with a `pr view` branch in `FAKE_GH` (one line; `watcher-helpers.mjs` has 795 lines, so stay under 800) or with a test-local `gh` before `bin` in `PATH`. Add the file to Affected files. Fix the Harness constraints line.

- [Discrepancy / conflict flow] `/merge-parent` cannot finish a merge that is already open. The plan says (Goal line 16, D2, step 9 intro text, step 12 docs) that the owner or a Claude session "runs `/merge-parent`, which resolves the files and finishes with `--finish`". — `skills/merge-parent/SKILL.md:28-30`: step 1 always runs `node SCRIPT $ARGUMENTS`. `merge-parent.mjs:230` stops on an existing `MERGE_HEAD` (`a merge is already in progress …`, exit 1), and SKILL.md step 3 says "do not work around it. Report the reason". — The conflict path is one of the four goals. As written, the owner's `/merge-parent` stops at once, and the conductor tells the owner a step that does not work. Also, `/merge-parent` with no argument picks `develop` or the PR base (`merge-parent.mjs:241-245`), not always the repo's base. — Fix: pick one of these and write it into D2/D5, step 9, step 12 and the event text. (a) Mirror the PR update (`docs/plans-dashboard.md:611`: "the branch stays as it was"). After a `conflicts` result, read the conflict files, then `git merge --abort` in the sprint worktree. The owner runs `/merge-parent <base>` there, and the skill starts the merge again and goes to its exit-2 path. D5 then keys on the saved result plus the base sha, not on `MERGE_HEAD`. (b) Keep the merge open, and tell the owner to resolve the listed files and run `node <SCRIPT> --finish -m "<message>"` (the state file `merge-parent.json` exists, `merge-parent.mjs:270`, so `--finish` works). In both cases, name `<base>` explicitly. `skills/merge-parent/` stays unchanged.

- [Contracts / wrong data] The `sprint-merge-conflict` event has no worktree path, but the conductor must give one. The plan's event shape is `{ sprint, project, base, files }` (Contracts line 60, step 9). The intro tells the conductor to "tell the owner the files and the worktree path" (step 9), and the Goal example quotes a path (line 19). — `apps/dashboard/features/conductor/conductor.mjs:117-156`: `eventLine()` gets only the event fields, so the conductor has no source for the path and would invent one. — Fix: add `worktree: ctx.tilde(wt)` to the event, to `eventLine()` and to its test. Use the same field in `sprint-merge-stopped` (its `reason` already holds it).

### Non-blocking concerns

- [Ordering] `sprintTick()` returns early. — `apps/dashboard/features/sprints/routes.mjs:517` (`if (!changed && !events.length) return;`) and `:523`. — Step 6 says "calls `merge.mergeTick(group, cache)` after its checkpoint step". If the call goes after line 517, the daily merge runs only on ticks that have checkpoint changes. Say "before the early return at the top of the write block", or call it from the watcher next to `sprints.tick`.
- [AGENTS.md "A background git check takes no lock"] Step 3 reads the conflict files with `ctx.gitIn(wt, ['diff', '--name-only', '--diff-filter=U'])`. `gitIn` has no `GIT_OPTIONAL_LOCKS=0` (`routes/worktrees.mjs:125-130`), and that worktree is the place where the owner's session works. Use `ctx.gitRaw` (`server.mjs:405-409`, which sets `GIT_OPTIONAL_LOCKS: '0'`).
- [Edge: removed worktree] D3/step 2 make the worktree only "when the folder has no `.git`". After a hand `rm -rf` of the folder, git still has the worktree registered: `git worktree add` refuses the path ("missing but already registered"), and `-B` refuses a branch that it thinks is checked out there. The result is then `stopped` every day. Run `git worktree prune` (under the same root lock) before `worktree add`.
- [Edge: `-B` resets a local branch] `git worktree add -B sprint/<name> …` moves an existing local `sprint/<name>` to origin with no check. Unpushed local commits of the owner (for example from the 3d-1 try-out) are then reachable only through the reflog. The command also fails when `sprint/<name>` is checked out in the main checkout. Use `-b` when the local branch is missing. When it exists, require that it is an ancestor of `origin/sprint/<name>`, else `stopped` with a fixed reason.
- [Edge: local merge commit after a refused push] When the push fails (a plan PR merged into `sprint/<name>` during the changelog check), the script keeps the local merge commit (`merge-parent.mjs:179-184`). The next run cannot fast-forward (`merge-parent.mjs:253-256`), so every later run is `stopped` until a person fixes it. Say what the server does. One option: when the local branch is ahead of origin only by merge commits of the base, reset it to `origin/sprint/<name>` under the worktree before the run. Another option: report it with a reason that names this case.
- [Edge: an interrupted merge] A timeout kill (10 min, `execFile`), or a script stop after `merge --no-commit` (`merge-parent.mjs:289` "the merge stays open", `:293`), leaves `MERGE_HEAD` with no `U` files. D5 then reports `conflicts` with an empty `files` list. Report an open merge with no unmerged files as `stopped` (reason: an open merge with no conflict files), not as a conflict.
- [Edge: transient lock is not a stop] Root lock busy gives `stopped` (step 2). That sends a `sprint-merge-stopped` event, and the daily `day` is already written (step 5), so a lock that is busy for a few seconds costs one owner message and a day. Give a busy root "try at the next tick" with no state write and no event.
- [Edge: plan waits forever] D7 compares `origin/sprint/<x>:.plans/<file>` with `origin/<base>:.plans/<file>`. Two cases loop with a merge every 10 minutes. (1) The base blob is missing because the main checkout's `origin/<base>` ref is old: the watcher fetches the base only for go plans with `push` (`features/watcher/watcher.mjs:154-155`). (2) The file was edited on the sprint branch only, so a merge keeps the sprint copy. Fetch `origin/<base>` in the same once-per-tick cache. When the base blob is missing, use another reason and start no merge. When a merge gave `up-to-date` and the blobs still differ, give a reason that tells the owner what to fix.
- [Long merges vs callers] `POST /api/sprint/merge` awaits every repo one after the other, with up to 10 minutes each. `bin/dash.mjs:69-75` uses `fetch` with undici's default 300 s headers timeout, so `dash sprint-merge` prints "cannot reach the dashboard" while the merge goes on. The conductor's Bash tool also has a default timeout of 2 min. Either answer at once with the running state (and let the conductor read the result from the events), or document the limit and keep the per-repo timeout lower.
- [Two dashboards] `mergeWait()` reads an in-memory Map that only the lock holder fills (step 5). A second dashboard on the same HOME shows no hold reason in its go list or plan rows. Say so in the docs, or save the waits in `sprint-merge.json`.
- [Edge: sprint ended mid-merge] A merge that started while the sprint was active still writes its result and sends a conflict event after `sprint-ended`. 3d-4 starts the merge-back at that moment (`.plans/20261129-172836-conductor-parent.md:53`). Before you send events, check the sprint status again, and drop the events of a sprint that is not active.
- [Consistency] `fileWait` accepts "an active or paused long sprint" (step 5). `mergeTick` runs only for active sprints, and the Contracts row ("409 for a sprint that is not long or not active or paused") can be read both ways. A paused sprint's plans are already held by `sprintHold`/`sprintPaused` (`features/conductor/routes.mjs:533`, `features/watcher/watcher.mjs:223`). Pick one rule (active only is simplest) and use it in the route, in `fileWait` and in the tests.
- [slotReason order] Step 8 puts `p.sprintMergeWait` before `p.go.held` in the go branch. `goList()` already puts the merge reason into `held`, after `sprintHold` (step 8, `features/conductor/routes.mjs:575`), so the page would show the merge reason over a stronger `held` (for example "has a run or a worktree"). Use `go.held` for go rows, and `sprintMergeWait` only in the Waits-for branch (`page/js/slot-wait.js:44`).
- [Signature] Step 1 declares `mergeDue(saved, day, project, now)`, but step 5 calls `mergeDue(saved[name], day)` and the rule uses only `saved.day`. Drop the unused parameters.
- [Docs / conductor text] `docs/plans-dashboard.md:703` says "It never merges or changes a repo itself, and its only push is `dash push` of plan files", and the conductor intro keeps the "only push is dash push" rule (3d-2 step 7). After this plan, `dash sprint-merge` makes the server merge and push. Update both lines (keep the phrase that `conductor-pure-conductor.test.mjs` pins).
- [Discoverability] The sprint worktree shows up in the plan list as an outside worktree (`routes/worktrees.mjs:86-90`: every worktree whose branch is not `auto/`), with its sessions and actions. Say so in the docs: the owner can open a chat there for a conflict. Check that no action on that card (Discard, Remove) deletes the sprint worktree while a merge runs.
- [Real changelog check not tested] The test repos have no `changelog-validate.mjs` (Harness line 155). Real group repos have one, and on a sprint branch `--base origin/<base>` can print version or other `x` lines that stop the push (`merge-parent.mjs:166-175`). Add one e2e case with the existing `VALIDATE`/`CV` helpers (`watcher-helpers.mjs:531`), or mark the case as not verified in the report.
- [Test seam] The route test "one background merge start" (Tests, `fileWait`) needs a way to see the start without a real `execFile`. Name the seam (for example an injected `start` function in `sprintMerge(ctx, { load, start })`).
- [Small] Prefer `process.execPath` to `'node'` in `execFile` (the pattern of `merge-parent.mjs:117`), although `ENV.PATH` has the node folder (`server.mjs:218`). A 16 MB `maxBuffer` that overflows kills the script in the middle of a merge. Keep only the tail of stdout (spawn), or use 64 MB as the script itself does (`merge-parent.mjs:24`).
- [Names from 3d-2] 3d-2 builds the Base header walk inside `sprintBaseProblem()` (`.plans/20261212-011209-long-sprint-branches.md:121`), not as an exported reader. Step 5's "3d-2's header reader" needs either a new small export in `sprints.mjs` or a call through `sprintBaseProblem`. The plan's Context already says the run matches the names. Name the expected export.

### Edge cases the plan should address

- Worktree folder deleted by hand (stale registration): `git worktree prune` first.
- Local `sprint/<name>` exists with unpushed commits, or is checked out in the main checkout: no silent `-B` reset.
- Push refused after the local merge commit: the next runs cannot fast-forward.
- Timeout kill or a script stop with the merge left open: `MERGE_HEAD` with no conflict files.
- Main checkout's `origin/<base>` is old, or the plan file was edited only on the sprint branch: the 10-minute merge loop.
- A merge that runs longer than 2 or 5 minutes: the conductor Bash timeout and the `dash` fetch headers timeout.
- The sprint ends (and 3d-4 merge-back starts) during a merge.
- Root lock busy for a moment: no event, no lost day.
- Two dashboards: the hold reason exists only in the lock holder; the lock moves during a merge.
- `origin/sprint/<name>` deleted while the sprint is still active: the script's `push` (or `push -u`) would create the branch again (`merge-parent.mjs:177-178`).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (ctx keys `DASH_REPO`, `ENV`, `gitIn`, `gitRaw`, `pipelineBase`, `worktreeOf`, `dashPushNow`, `holdsLock`, `fence`, `addEvents`, `notifyMac`, `groupChatProj` are all in `server.mjs` `CTX` lines 504-513; `goCheck`/`goSeen`/`notNow` at `watcher.mjs:199-230`; `goList` held chain at `conductor/routes.mjs:567-575`; `slotReason` at `slot-wait.js:36-46`; `KNOWN_USES` at `test/features.test.mjs:133`; the 3d-2 names are not merged yet, as the plan says)
- [ ] Reference implementation mirrored, deviations justified (the conflict flow does not match the `/merge-parent` skill; the PR update precedent leaves the branch as it was)
- [x] Breaking changes for changed symbols listed (consumer search done: `goList` held readers, the `slotReason` rows, the fake context of `routes-sprints.test.mjs`)
- [x] Wiring & registration matches the code (no new cross-feature import; consumers use `sprintsNow()`; `dashPushNow()` is called at use time)
- [x] Scope stays inside the goal; no open decision is taken silently (3d-3b and 3d-4 stay out; D1 split is in the parent plan)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (local-only API; no-lock refusal covered)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (`skills/merge-parent/` unchanged)
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the clean-merge e2e cases cannot pass with `FAKE_GH` as it is)
- [ ] Docs: current state only respected (`docs/plans-dashboard.md:703` and the intro's "only push" rule are not updated)
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)` and `Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json:38,41`; no deny rule matches)

```
Update the plan at .plans/20261212-013038-sprint-branch-merge.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the sprint end-to-end tests use a gh that answers `gh pr view` (no PR number) with "no pull requests found for branch" on stderr and exit 1, as test/merge-parent-script.test.mjs:25 does: add a `pr view` branch to FAKE_GH (watcher-helpers.mjs stays under 800 lines) or a test-local gh first in PATH. Add the file to Affected files and fix the Harness constraints line. Today FAKE_GH prints {} with exit 0 (watcher-helpers.mjs:75), so readPr() gives a fake PR and publish() stops with "PR #undefined is {}" (merge-parent.mjs:42-49, 153-156). (evidence: apps/dashboard/features/watcher/watcher-helpers.mjs:75)
2. Fix the conflict flow: /merge-parent stops at once when MERGE_HEAD exists (merge-parent.mjs:230; SKILL.md steps 1 and 3). Choose (a) abort the open merge after reading the conflict files, as the PR update leaves the branch as it was (docs/plans-dashboard.md:611), and tell the owner to run `/merge-parent <base>` in the sprint worktree (then D5 keys on the saved result and the base sha, not on MERGE_HEAD), or (b) keep the merge open and tell the owner to resolve the files and run `node <DASH_REPO>/skills/merge-parent/merge-parent.mjs --finish -m "<message>"`. Always name <base>. Update the Goal, D2, D5, step 9 intro text and step 12 docs. (evidence: skills/merge-parent/SKILL.md:28-30, skills/merge-parent/merge-parent.mjs:230)
3. Add `worktree` (ctx.tilde of the sprint worktree) to the sprint-merge-conflict event (and to sprint-merge-stopped), to its eventLine() text and to the eventLine test, so that the conductor can give the owner the real path. (evidence: apps/dashboard/features/conductor/conductor.mjs:117-156)

SHOULD FIX:
1. In step 6, call merge.mergeTick() before the early return of sprintTick() (routes.mjs:517 and :523), or from the watcher next to sprints.tick. (evidence: apps/dashboard/features/sprints/routes.mjs:517)
2. Read the conflict files with ctx.gitRaw (GIT_OPTIONAL_LOCKS=0), not ctx.gitIn. (evidence: apps/dashboard/routes/worktrees.mjs:125-130, server.mjs:405-409)
3. Run `git worktree prune` under the root lock before `git worktree add`. Use `-b` when local sprint/<name> is missing. When it exists, require that it is an ancestor of origin/sprint/<name> before any reset, else stopped with a fixed reason. (evidence: plan D3 and step 2)
4. Say what happens after a refused push leaves a local merge commit (the next run cannot fast-forward, merge-parent.mjs:253-256). (evidence: skills/merge-parent/merge-parent.mjs:179-184)
5. Report MERGE_HEAD with no unmerged files (a timeout kill, or a stop at merge-parent.mjs:289/293) as stopped, not as conflicts with an empty list. (evidence: skills/merge-parent/merge-parent.mjs:289)
6. A busy root lock gives "try at the next tick": no state write, no event, no lost day. (evidence: plan step 2 and step 5)
7. In fileWait, fetch origin/<base> too (once per tick). When the base blob is missing, use another reason and start no merge. When a merge was up-to-date and the blobs still differ, give a reason that tells the owner what to fix. (evidence: apps/dashboard/features/watcher/watcher.mjs:154-155)
8. Handle long merges: answer POST /api/sprint/merge at once with the running state, or document the limit (dash fetch headers timeout 300 s, conductor Bash timeout 2 min). (evidence: apps/dashboard/bin/dash.mjs:69-75)
9. Before you send the events, check the sprint status again, and drop the events of a sprint that ended during the merge. (evidence: .plans/20261129-172836-conductor-parent.md:53)
10. Use one sprint-status rule (active only) in the route, in fileWait and in the tests. Make the Contracts 409 text exact. (evidence: plan Contracts line 59, step 5)
11. In slotReason(), use go.held for go rows (goList already holds the merge reason) and sprintMergeWait only in the Waits-for branch. (evidence: apps/dashboard/page/js/slot-wait.js:42-44)
12. Make mergeDue(saved, day) match its call in step 5. (evidence: plan steps 1 and 5)
13. Update docs/plans-dashboard.md:703 and the conductor intro "only push" rule to name dash sprint-merge (keep the phrase that the test pins). (evidence: docs/plans-dashboard.md:703)
14. Say in the docs that the sprint worktree shows as an outside worktree card (routes/worktrees.mjs:86-90), where the owner can open a chat. Check that no card action removes it while a merge runs. (evidence: apps/dashboard/routes/worktrees.mjs:86-90)
15. Add one e2e case with a repo that has changelog-validate.mjs (the VALIDATE/CV helpers), or mark the real changelog check as not verified. (evidence: apps/dashboard/features/watcher/watcher-helpers.mjs:531)
16. Name the test seam for "one background merge start" in the fileWait route test. (evidence: plan Tests, routes-sprints.test.mjs)
17. Use process.execPath for the script, and either keep only the stdout tail or use the script's 64 MB maxBuffer. (evidence: skills/merge-parent/merge-parent.mjs:24, :117)
18. Name the 3d-2 export that step 5 uses for the Base header (3d-2 builds the walk inside sprintBaseProblem). (evidence: .plans/20261212-011209-long-sprint-branches.md:121)

ADD THESE EDGE CASES:
- Worktree folder deleted by hand (stale worktree registration).
- Local sprint/<name> with unpushed commits, or checked out in the main checkout.
- A refused push leaves a local merge commit; later runs cannot fast-forward.
- A timeout kill or a script stop leaves an open merge with no conflict files.
- An old origin/<base> ref in the main checkout, or a plan file edited only on the sprint branch (a 10-minute merge loop).
- A merge longer than the dash and conductor timeouts.
- The sprint ends (3d-4 merge-back starts) during a merge.
- The root lock is busy for a moment.
- Two dashboards: the hold reason exists only in the lock holder.
- origin/sprint/<name> deleted while the sprint is active: the script's push would create it again.

Do not change anything the validation did not flag.
```
