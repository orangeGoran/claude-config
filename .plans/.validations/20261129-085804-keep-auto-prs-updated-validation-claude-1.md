**Validation round:** 1

## Plan validation: 20261129-085804-keep-auto-prs-updated.md

**Verdict:** APPROVE WITH CHANGES

The plan matches the code. The symbols it names exist with the shapes it says: `watchProject()` steps 1 to 7, `loadWatch()` blank, `saveWatch()`/`addEvents()` with `fence()`, `LOST_LOCK`, `pipelineLive()`, `isRunning()`, `launches`, `chats`, `localLocks`, `localLocked()`, `chatMessage()`, `refreshPrList()` byBranch, `prsFor()`, `refreshWorktrees()`, `worktreeOf()`, `gitRaw()`, `resolveProject()`, `cleanEntry()`, `openSettings()`, the `/api/registry` routes, the "no imports" test pattern, the `npm test` glob, and `changelog-validate.mjs --base`. The plan agrees with the parent's Q2/Q3 decisions and entry 4. Three gaps give wrong results: a wrong claim about how git merges, a commit step that can fail after a version-conflict fix, and a version file that is not always `package.json`.

### Blocking issues

- [Discrepancy / test soundness] Git does not report a conflict when both sides make the same change. The example says otherwise. — Plan line 17 says #41 (`1.4.0→1.5.0`) merged with `main` (`1.4.0→1.5.0`) "reports conflicts only on the `"version"` lines". Plan line 192 implies the same ("no text conflict this time" for the second merge). — Git's 3-way merge treats an identical change on both sides as resolved, so this merge is clean. The "always check the version" rule still gives `1.6.0`, but no end-to-end case runs the version-conflict path: `classifyConflicts()` → write `conflictSides().ours` → `setVersion()` → stage → commit. That path is the core of Q2 and only has unit tests. — Fix: correct example step 4 ("git merges with no conflict, because both set 1.5.0; the version check still sets 1.6.0"). Add an end-to-end case where the versions really conflict, for example base `1.4.0`, PR A `1.5.0` merged, PR B `1.4.1` (patch). B's merge conflicts on both lock fields, and the expected result is `1.5.1` in `package.json` and both lock fields. Add a second case where the PR changes a dependency line next to the version line, so it ends `stopped` with no push.

- [Wrong result] The staging rule can leave a conflicted file unstaged. Then the commit fails, and the plan reports a false "stopped" and sends a notification. — Plan line 155: "`add -- package.json package-lock.json` for the files that changed". Take a version conflict whose target equals our side, for example the plan's own "PR that jumped" case `1.4.0/1.6.0/1.5.0` → `1.6.0` (line 180). The file gets `ours` and no `setVersion()` change. Is it "changed"? If the implementer says no, the file stays unmerged (`U`), and `git commit` refuses ("you have unmerged files"). — Fix: stage every file that `diff --name-only --diff-filter=U` listed, plus every file that `setVersion()` rewrote. Before the commit, check that `diff --name-only --diff-filter=U` is empty.

- [Wrong result, silent] The version file is a per-project value. It is not always the root `package.json`. — `skills/bootstrap-project/scripts/render.mjs:531` (`clVersionFile = str(p.changelog?.versionFile)`). `skills/bootstrap-project/templates/modules/changelog/dot-claude/scripts/changelog-validate.mjs:29` (`const VERSION_FILE = '@@CHANGELOG_VERSION_FILE@@'`). `.claude/scripts/changelog-validate.mjs:27-29,184-193` (any JSON or TOML file; the check fails with "the version is still <x>"). — Take a project whose version file is `apps/web/package.json` or `pyproject.toml`, and two PRs that set the same version. They merge cleanly (see the first finding). Plan line 151 reads only the root `package.json`, so `targetVersion()` gives `keep`. The script pushes a branch that has the base's version and writes `result: "updated"` with no notification. The PR's changelog check then fails on CI. A real conflict in that file ends as `'other'`, which is safe. — Fix: read `VERSION_FILE` from the project's `.claude/scripts/changelog-validate.mjs` (the line `const VERSION_FILE = '…'`). When it is empty or `package.json`, use the plan's flow. When it is any other file, use that file for the version read and the check. When the plan cannot write that file (TOML, a nested path), give `stopped` with the reason "the version file <f> is not handled". Never push and say `updated`. Add one unit or end-to-end case for this. This stays inside Q2: the owner named `package.json`, and the plan must not push a branch it knows is wrong.

### Non-blocking concerns

- [Verification] `git diff --check` (plan line 155) has no defined target. Plain `git diff --check` compares the work tree with the index, which is empty after `add`, so the check can never fail. `git diff --cached --check` checks the whole incoming base diff. That diff can have trailing white space, for example Markdown line breaks, which gives a false stop. — Use `git diff --cached --check -- <the files this flow wrote>`, or a direct check for the `^(<<<<<<<|=======|>>>>>>>)` markers in those files.
- [Test harness] The server's commit needs a git identity. — `apps/dashboard/test/watcher.test.mjs:77` sets `GIT_AUTHOR_*`/`GIT_COMMITTER_*` only for the test's own `git()` calls. The server gets `envFor()` (lines 83-90) with no identity. On a machine or CI with no global `user.email`, every update ends `stopped`. — `prWorld()` must run `git config user.name t` and `git config user.email t@example.test` in `root` (worktrees share that config). Also think about `-c commit.gpgsign=false`: an owner with commit signing and a pinentry gets a hung or failed headless commit. If signing must stay, write the result down.
- [Fencing / concurrency] Two servers can work in the same temporary folder. Server A loses the lock during an update, and server B takes the lock while the `prUpdates` entry is still saved. B's step 4 runs `worktree remove --force` on the same `<stateDir>/pr-update/<slug>`, which is A's live worktree, and A's `finally` then removes B's worktree. B can then report a false `stopped` with a notification. — Put the PID in the folder name (`<slug>.<pid>`). Remove a leftover folder only when its PID is dead. Add `fence()` before the run-worktree fast-forward too.
- [Race] The run-worktree fast-forward (plan line 158) runs some seconds after `prUpdateBusy()`. `/api/resume` (`server.mjs:3694-3697`) and `/api/cleanup` (`server.mjs:3699-3702`) do not check `localLocks`, so a run can start in that worktree during the update. — Check `pipelineLive()`, `launches` and the chat again just before `merge --ff-only`, and else give `worktree: 'not moved: a run started'`. Run the fast-forward through `prUpdateGit()` too, so a `post-merge` hook (husky install) does not run. Plan line 43 says "every git call", but step 6 uses plain `fetch`/`merge`.
- [Git] `fetch --quiet origin <base> <branch>` updates `origin/<branch>` only through the configured `remote.origin.fetch`. A single-branch clone does not update `refs/remotes/origin/auto/*`, and `worktree add … origin/<branch>` then fails or uses an old commit. — Use explicit refspecs `+refs/heads/<base>:refs/remotes/origin/<base> +refs/heads/<branch>:refs/remotes/origin/<branch>`. `fetchPr()` (`server.mjs:2362`) already names its refs explicitly.
- [Git] A modify/delete conflict lists the file under `--diff-filter=U`, but the file may not exist in the work tree. Say that a file that cannot be read counts as `'other'`, so the flow does not throw. Also add `-c rerere.enabled=false`: a global rerere can change the conflict text, and the script must not see that text.
- [Wiring] The `refreshWorktrees()` filter compares `w.path` from `git worktree list` with `PR_UPDATE_DIR(proj) + path.sep`. Not verified: git can print a different path form (a realpath) than the one `worktree add` got. — Compare `realpathSync` of both, or compare only the parent-folder name.
- [Context] Plan line 32 says the finish-step plan was "not written when this plan was written". It is written now (`.plans/20261129-085803-pipeline-finish-step.md`). Its line 36 still lists "the watcher start of `--update` (plan 4)" as an open decision, and its line 70 says "plan 4 `--update` uses its parts 3 and 4". That contradicts this plan's "no `--update`" (line 26). `docs/roadmap.md:39` also says "Five plans, none written yet; three owner decisions are open". — Fix the sibling plan and the roadmap line in their own changes, or list them in this plan's Open items. They must not stay in conflict.
- [Test detail] `prRow()` (`watcher.test.mjs:131-135`) sets `headRefName: 'auto/pr-' + n`. The plan's branches `auto/pr-a`… need the `extra` override. `mergeOnOrigin()` must fetch the branch first, because the dashboard pushed to `auto/pr-c` before C merges. If it does not fetch, the scratch clone merges the old `1.5.0` head.
- [Page] Step 10 adds `class="pupd"`, but `apps/dashboard/page/app.css` is not in Affected files. Add a style, or drop the class.
- [Behavior] The `up-to-date` path (plan line 150) skips the version check. A PR that merged the base by hand and still has the base's version stays wrong. This is rare, but say it in the docs paragraph or check the version there too.
- [Load] Each update can take up to about 10 minutes (two 300 s timeouts), up to 3 PRs per project, and all of it runs inside the one tick. That blocks the other projects and their auto-starts for the same time. "Several seconds" is an estimate with no measurement. Think about a smaller cap or a shorter timeout per update.

### Edge cases the plan should address

- Identical version changes on both sides (clean merge) and different ones (conflict): both need an end-to-end case. Why: only the clean path is tested today.
- A project whose `VERSION_FILE` is not the root `package.json`. Why: the script pushes a branch that fails the changelog check, and reports `updated`.
- A conflicted file whose resolved content equals our side. Why: the file stays unstaged, and the commit fails.
- Two servers in the same HOME during a lock takeover. Why: they share the temporary folder path.
- A resume or cleanup clicked during an update. Why: `/api/resume` and `/api/cleanup` ignore `localLocks`.
- A single-branch clone, a modify/delete conflict, rerere, commit signing. Why: each gives a false stop or a git error.
- No git identity on the machine (tests and CI). Why: every commit fails.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (example step 4 is wrong about git, see Blocking 1)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: the lock texts are used nowhere else; `/api/registry` GET passes the field through)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (only `/api/registry` changes; same guard as today)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the version-conflict path has no end-to-end case; Blocking 1)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261129-085804-keep-auto-prs-updated.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Correct example step 4: when both sides set 1.5.0, git merges with no conflict (an identical change on both sides is resolved). The "always check the version" rule still sets 1.6.0. Fix the wording of the "owner's chain" test to match. Add an end-to-end case with a real version conflict: base 1.4.0, PR A 1.5.0 merged, PR B 1.4.1. B gets 1.5.1 in package.json and in both lock fields. Add one case where a dependency line next to the version line conflicts, and the result is "stopped" with no push. (evidence: plan lines 17, 192; git 3-way merge behavior)
2. In step 6.5, stage every file that `git diff --name-only --diff-filter=U` listed plus every file that setVersion() rewrote, not only "the files that changed". Before the commit, check that no file is unmerged. (evidence: plan line 155; the "PR that jumped" case at plan line 180 resolves to our side with no rewrite)
3. Handle the per-project version file. Read VERSION_FILE from the project's .claude/scripts/changelog-validate.mjs. When it is empty or "package.json", use the current flow. When it is another file, read and check the version there. When the script cannot write it, give result "stopped" with the reason "the version file <f> is not handled". Never push and report "updated" with the base's version. Add a test for this. (evidence: skills/bootstrap-project/scripts/render.mjs:531; skills/bootstrap-project/templates/modules/changelog/dot-claude/scripts/changelog-validate.mjs:29; .claude/scripts/changelog-validate.mjs:184-193)

SHOULD FIX:
1. Define the whitespace check: `git diff --cached --check -- <the files this flow wrote>`, or a direct check for conflict markers in those files. Plain `git diff --check` cannot fail after `add`. (evidence: plan line 155)
2. In prWorld(), set user.name and user.email in the root repo config, so the server's commit works without a global identity. Decide about `-c commit.gpgsign=false`. (evidence: apps/dashboard/test/watcher.test.mjs:77, 83-90)
3. Put the PID in the temporary folder name (<slug>.<pid>). Remove only leftovers whose PID is dead. Call fence() before the run-worktree fast-forward. (evidence: apps/dashboard/server.mjs:1957-1964, 2311-2316)
4. Before `merge --ff-only` in the run worktree, check pipelineLive, launches and the chat again (/api/resume and /api/cleanup ignore localLocks). Run the fetch and the merge through prUpdateGit(). (evidence: apps/dashboard/server.mjs:3694-3702)
5. Fetch with explicit refspecs (+refs/heads/<x>:refs/remotes/origin/<x>) for the base and the branch. (evidence: apps/dashboard/server.mjs:2362 fetchPr pattern)
6. Treat a conflicted file that cannot be read (modify/delete) as 'other'. Add -c rerere.enabled=false to the merge. (evidence: plan lines 152-153)
7. Compare realpaths in the refreshWorktrees() filter. (evidence: apps/dashboard/server.mjs:1736-1740)
8. Fix the stale context: the finish-step plan exists, and its lines 36 and 70 still name `--update`. docs/roadmap.md:39 says "none written yet". Update them, or list them under Open items. (evidence: plan line 32; .plans/20261129-085803-pipeline-finish-step.md:36,70; docs/roadmap.md:39)
9. Test helpers: pass headRefName through prRow's extra argument. mergeOnOrigin() must fetch the branch before it merges. (evidence: apps/dashboard/test/watcher.test.mjs:131-135)
10. Add app.css to Affected files for the .pupd class, or drop the class. (evidence: plan step 10)
11. Say what the up-to-date path does with a wrong version. Measure or bound the time one update takes inside the tick, or lower the timeouts or the cap. (evidence: plan lines 48, 150)

ADD THESE EDGE CASES:
- Identical version change on both sides (clean merge) and a different one (conflict), both end to end
- A project whose VERSION_FILE is not the root package.json
- A conflicted file whose resolved content equals our side
- Two servers in one HOME during a lock takeover (shared temporary folder)
- Resume or cleanup clicked during an update
- A single-branch clone, a modify/delete conflict, rerere on, commit signing on
- No global git identity (tests, CI)

Do not change anything the validation did not flag.
```
