**Validation round:** 2

## Plan validation: 20261129-085804-keep-auto-prs-updated.md

**Verdict:** APPROVE WITH CHANGES

TLDR: Most of the round 1 fixes hold up against the code. Two are wrong or incomplete. First, one new e2e case cannot work with the fake `gh`. Second, the plan reads an empty `VERSION_FILE` the opposite way from the script it copies. There are also some smaller gaps: the event is written late, a temporary worktree can be left behind, and the run worktree is fast-forwarded to a ref that the push may not update.

Note: `main` moved during this review (PR #15, insights ledger, `6d29e53`). The line numbers below are for the current `main`. The plan finds places by symbol, so the shift does not hurt it.

### Round 1 fixes: what I checked

- `prBases` is saved with the PR state: correct. `watchProject()` step 1 saves `next.prs` in one `saveWatch()` before any pull (`apps/dashboard/server.mjs:2175-2177`). Putting `next.prBases` in before that save puts the queue in the same write.
- `listOpenPrs()` with `PR_JQ`: correct. `PR_JQ` maps `state` to `OPEN`/`MERGED`/`CLOSED` (`server.mjs:1629-1630`), and `prsToUpdate()` filters on `'OPEN'`. The PR check before the push reads the raw REST `state` (`"closed"`), and the plan compares with lower-case `closed`, which is consistent.
- The lock comes first, and the three handlers answer 409: this is possible as written. `/api/launch` (`server.mjs:3652`), `/api/resume` (`:3718`) and `/api/cleanup` (`:3723`) have the project and the slug(s) before their action. The page's `post()` alerts `output` for any answer (`apps/dashboard/page/app.js:3099-3102`), and all three buttons call `post()` (`app.js:852`, `:860`, `:3112`, `:3138`). The cleanup at `app.js:3246` uses `answer()` directly; the plan should check that this path also shows `output`. A launch started before the lock is caught by `launches.get(key)?.state === 'starting'` (`server.mjs:783`).
- The version file per project: partly wrong, see B2.
- Staging all conflicted files, then `diff --diff-filter=U` must be empty: correct.
- Explicit fetch refspecs: correct, but the fast-forward after the push still depends on a ref that the push may not update (S3).
- The PR check before the push with `delay-pr-<n>`: the fake `gh` waits first and reads `pr-<n>.json` after the wait (`apps/dashboard/test/watcher.test.mjs:51-52`), so writing `pr-41.json` during the delay works.
- `stopHint(kind)` and `kind` on the event: consistent with step 8 (step 7 notification).
- New e2e cases: the "failed open-PR list" case cannot work as written (B1).

### Blocking issues

- [Tests / How to verify] The case "PR update: a failed open-PR list keeps the queue" cannot pass as written — `apps/dashboard/test/watcher.test.mjs:42-43` (`fail-list` fails every `/pulls?` call, also the `sort=updated` read of `readUpdatedPrs()` at `server.mjs:2148-2150`); plan step 8 runs step 3b in the same tick as step 1 (`server.mjs:2172-2196`) — The merge is seen and the queue runs in one tick, so there is no moment "after the merge is seen" to add `fail-list` before `listOpenPrs()` runs. `auto/pr-b` gets updated, and the assertion "no PR changed" fails. If `fail-list` is added before the merge, the merge is never seen. — Add a new fake `gh` file, for example `fail-open-list`, that fails only a `/pulls?` call with `state=open`. Update the FAKE_GH comment block (`watcher.test.mjs:27-32`), list the FAKE_GH change under Affected files and Harness constraints, and create the file before the merge.
- [Discrepancy / wrong data] An empty `VERSION_FILE` means "no version check", not "root `package.json`" — `skills/bootstrap-project/templates/modules/changelog/dot-claude/scripts/changelog-validate.mjs:27-29` ("Empty: no version check.") and `:184` (`if (VERSION_FILE) {`); this repo renders `const VERSION_FILE = '';` (`.claude/scripts/changelog-validate.mjs:29`) — The plan bases the rule on "the changelog check of each project checks exactly that file", but then reads an empty value the opposite way. Take a project that left the version file empty on purpose (it does not version) but whose root `package.json` has a `version` that a PR changes. That project would get version bumps pushed by the dashboard. — In `versionFileOf()`, give a separate result for an empty value (for example `''` → "no version file": merge only, no version check), and keep `package.json` only for a missing script or no match. Add the unit cases (`const VERSION_FILE = '';` → no version) and update the "The version file is the project's own" decision bullet.

### Non-blocking concerns

- [Existing pattern / lost stop] The `pr-update` events (and the stop notification) are written only in step 7 (`server.mjs:2277-2288`), but `updateQueuedPrs()` has already deleted the queue entry and saved `watch.json`. When steps 4 to 6 throw, the owner never hears about a stopped PR, and the entry is gone. Step 1 has the same problem and solves it with "written now: the PR state is saved already, so an error in a later step must not lose them" (`server.mjs:2187-2188`). — Call `addEvents()` for the 3b events right after `updateQueuedPrs()`, and send their notifications there (the step 7 loop does not see events that were spliced out).
- [Leak] The temporary folder is `<slug>.<pid>`, and step 4 removes only the folder of the current PID. After a crash or a restart in the middle of an update, the old `<slug>.<oldpid>` checkout stays on disk, and its `.git/worktrees/<name>` entry stays in the project (`worktree prune` keeps it while the folder exists). — At the start of `updateQueuedPrs()`, remove each `PR_UPDATE_DIR(proj)/*.<pid>` whose PID is not alive (`pidAlive()` exists), then run `worktree prune`.
- [Correctness] Plan step 6.6 fast-forwards to `origin/<branch>` and says "the push updated `origin/<branch>`". A push updates the remote-tracking ref only when a fetch refspec matches. That is the same single-branch or custom-refspec case the decision "Every fetch names its refs" guards against. In that case, `merge --ff-only origin/<branch>` merges the old ref and still says `moved`. — Fast-forward to the pushed `sha` (`merge --ff-only <sha>`). The worktree shares the object store.
- [Stale config] Step 6.1 reads `changelog-validate.mjs` from the main checkout's working tree. That tree can be on another branch or behind: `pullRoot()` pulls only when it is on the base (`server.mjs:1797-1798`). — After the fetch, read it from `origin/<base>` with `git show`.
- [Endpoint access] The table lists only `/api/registry`, but `/api/launch`, `/api/resume` and `/api/cleanup` get a new 409 answer. — Add a row for each of the three (same access as today, new 409 while the lock is held).
- [Test sync] The case "a PR closed during the update … the lock blocks a launch" does not say how the test knows that the lock is held. A `POST /api/launch` that comes too early really launches (the PIPE_SCRIPT logs it), and then the update waits as busy. — Wait for `pulls/41 ` in `calls.log` before the POST, as the fencing case does (`watcher.test.mjs:815-816`). Also assert 409 for `/api/cleanup`.
- [Transient failures] A fetch or push that fails for a passing reason (network, "cannot lock ref" while a run fetches in the same repo) is `stopped`. The entry is dropped and the owner gets a notification. — Consider keeping the entry for the next tick on a `git fetch failed` (the 24-hour limit still applies). Keep `stopped` for conflicts, version problems and a refused push.
- [Queue age] "An entry that exists gets the new `after` and keeps its `at`": a PR that was busy for 20 hours and is queued again by a new merge is dropped 4 hours later. — Reset `at` on a new merge, or give the reason for keeping it.
- [Forks] An open PR from a fork whose head branch is called `auto/…` passes `prsToUpdate()`. The fetch and push then go to `origin`, not to the fork. `PR_JQ` has no head repo field. — In `listOpenPrs()`, add `headRepo: .head.repo.full_name, baseRepo: .base.repo.full_name` to its own jq, and skip a row whose two values are not the same.
- [Headless signing] The decision "the owner's git config stays" treats a signing failure as `stopped`. An interactive signer (a Touch ID or agent prompt) does not fail: it blocks the watcher tick until the git timeout. — Give `commit` an explicit short timeout, and say so in the decision.
- [Big repos] Each PR does a full `worktree add` checkout. `gitRaw()` defaults to 60 s (`server.mjs:2344`), and steps 4 and 5 give no timeout for `worktree add` or `merge`. A repo with Git LFS also downloads LFS objects on the checkout. — Give explicit timeouts, and consider `GIT_LFS_SKIP_SMUDGE=1` in `prUpdateGit()`.
- [Notification noise] A project whose version file is not a `package.json` (for example `pyproject.toml`) gets a "stopped" notification for every open PR after every merge. — Consider one notification per project per merge, or no queue at all for such a project (with an event).
- [Step size] Step 6 has about 15 sub-steps. Each part is clear, but the whole is far longer than 2 to 5 minutes. Consider splitting it into 6a (guard, fetch, worktree verdict), 6b (temporary worktree and merge), 6c (version) and 6d (commit, PR check, push, fast-forward).

### Edge cases the plan should address

- `mergeBase` has no version, but `head` and `base` both have one (the base added the version file after the PR branched off): `stepKind(undefined, head)` is `null`, so the error text says "version is not x.y.z: undefined". Give it its own reason text.
- Lockfile v1 (`lockfileVersion: 1`, no `packages`): `setVersion()` with `[[], ['packages', '']]` must skip the missing path and not throw. Add a unit case.
- More than 1000 open PRs on one base: say whether page 10 being full counts as "every page was read" or as a failed read.
- A run worktree that is "not moved" after the push (a chat started meanwhile): its next Push from the dashboard is refused as a non-fast-forward. Say in the docs paragraph that the owner pulls first.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (by symbol; `main` moved during the review, and the plan cites no line numbers)
- [x] Reference implementation mirrored, deviations justified (except the empty `VERSION_FILE`, B2)
- [x] Breaking changes for changed symbols listed (consumer search done: the 409 callers are only in `app.js`; `/api/events` has no reader in the page, Shipyard or the scout; `saveGroups()` and `saveLaunchers()` keep `autoUpdatePrs`)
- [x] Wiring & registration matches the code
- [x] Scope stays inside the goal; no open decision is taken silently (parent Q2/Q3 followed; Q2 "notify the owner" option taken)
- [ ] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no 409 case for `/api/cleanup`; B1)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no contract source; shapes listed)
- [ ] "How to verify" commands are real and can fail (all real, including the `changelog.d/AGENTS.md:8` command; the watcher case of B1 cannot pass as written)

```
Update the plan at .plans/20261129-085804-keep-auto-prs-updated.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the e2e case "a failed open-PR list keeps the queue" possible. Add a fake gh file (for example fail-open-list) that fails only a /pulls? call with state=open. Create it before the merge. List the FAKE_GH change under Affected files and Harness constraints, and in the FAKE_GH comment block. (evidence: apps/dashboard/test/watcher.test.mjs:42-43 fails every /pulls? call, also readUpdatedPrs; step 3b runs in the same tick as step 1, apps/dashboard/server.mjs:2172-2196)
2. Treat an empty VERSION_FILE as "no version file" (merge only, no version check), as changelog-validate.mjs does. Keep root package.json only for a missing script or no match. Update versionFileOf(), the decision bullet "The version file is the project's own" and the unit cases (const VERSION_FILE = ''; gives no version). (evidence: skills/bootstrap-project/templates/modules/changelog/dot-claude/scripts/changelog-validate.mjs:27-29 and :184; .claude/scripts/changelog-validate.mjs:29)

SHOULD FIX:
1. Write the pr-update events right after updateQueuedPrs() and send their stop notifications there, because the queue entry is already deleted and saved. (evidence: server.mjs:2187-2188 "written now" pattern; step 7 at :2277-2288)
2. At the start of updateQueuedPrs(), remove each PR_UPDATE_DIR(proj)/*.<pid> folder whose PID is not alive, then run worktree prune. (evidence: plan step 6.4 cleans only the current PID's folder)
3. Fast-forward the run worktree to the pushed sha (merge --ff-only <sha>), not to origin/<branch>. A push does not update the tracking ref with a custom refspec. (evidence: plan step 6.6; the decision "Every fetch names its refs")
4. Read VERSION_FILE from origin/<base> (git show after the fetch), not from the main checkout's working tree. (evidence: server.mjs:1797-1798 pulls only when the checkout is on the base)
5. Add Endpoint access rows for /api/launch, /api/resume and /api/cleanup (new 409). (evidence: server.mjs:3652, :3718, :3723)
6. In the lock e2e case, wait for "pulls/41 " in calls.log before the POSTs, and also assert 409 for /api/cleanup. (evidence: watcher.test.mjs:815-816)
7. Keep the queue entry for the next tick on a git fetch failure (the 24-hour limit still applies), instead of stopped plus a notification.
8. Reset `at` when a new merge queues a PR again, or give the reason for keeping it.
9. Skip fork PRs: read head and base repo names in listOpenPrs() with its own jq. (evidence: server.mjs:1629-1630 PR_JQ has no head repo)
10. Give explicit timeouts to commit (an interactive signer blocks), worktree add and merge. Consider GIT_LFS_SKIP_SMUDGE=1 in prUpdateGit(). (evidence: server.mjs:2344 default 60000 ms)
11. Split step 6 into smaller steps.

ADD THESE EDGE CASES:
- mergeBase has no version but head and base have one: give it its own reason text.
- Lockfile v1 with no "packages": setVersion() skips the missing path (unit case).
- More than 1000 open PRs on one base: say what a full page 10 means.
- A run worktree that was not moved: the next dashboard Push is refused; the docs say to pull first.
- A project whose version file is not a package.json: one notification per merge, not one per PR.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
