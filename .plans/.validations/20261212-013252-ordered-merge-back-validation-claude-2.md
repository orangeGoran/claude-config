**Validation round:** 2

## Plan validation: 20261212-013252-ordered-merge-back.md

**Verdict:** APPROVE WITH CHANGES

The round 1 fixes are in the plan, and the checks below found no regressions. Two new blocking gaps remain in the test harness and the wiring. Both have small, clear fixes. Q1 stays an owner question, as the round 1 log decided. This report does not raise it again.

### Blocking issues

- [Edge cases / test harness] The end-to-end tests use `pushRepo()` repos, and every one of those has a local bare origin with no `github.com` in its path. So `proj.issuesUrl` is `''`, `repoOf()` gives null, and D7 gives `failed: no GitHub repo` for every repo. Every e2e case that expects `opened`, `open`, `merged` or `done` fails. Evidence: `apps/dashboard/features/watcher/watcher-helpers.mjs:721-722` (`pushRepo` calls `goRepo`), `watcher-helpers.mjs:553,556` (origin `path.join(tmp, name + '-origin.git')`), `apps/dashboard/routes/registry.mjs:26-29` (`issuesUrlFor()` matches `github\.com[:/]…` on `remote get-url origin`, else `''`), `apps/dashboard/core/groups.mjs:69-71` (`repoOf()`), plan lines 40 and 149. Why it breaks: the e2e file cannot pass as written, and the run would have to redesign the harness. Fix: give the merge-back repos a bare origin whose path ends in `github.com/example/<name>.git`, as `prWorld({ githubPath: true })` does (`watcher-helpers.mjs:473-474`). For example, add a `githubPath` option to `pushRepo()`/`goRepo()`, or a small helper in the new test file. Say that the `ctr` origin and `app`'s `.gitmodules` URL use the same path form, so `repoKey()` matches them. Also add one e2e case: a repo with no GitHub origin gives `failed: no GitHub repo`.
- [Wiring] The new `features/sprints/watcher-merge-back.test.mjs` imports `../watcher/watcher-helpers.mjs`, which is a use of another feature. `KNOWN_USES` needs the pair `'features/sprints/watcher-merge-back.test.mjs': ['watcher']`, as `watcher-sprints.test.mjs` has. Step 6, Affected files and the Wiring table add only the `merge-back.mjs` → `contracts-jump` pair. Evidence: `apps/dashboard/test/features.test.mjs:173` (`'features/sprints/watcher-sprints.test.mjs': ['watcher']`), `features.test.mjs:223-227` (an import that is not listed fails the test), `apps/dashboard/features/sprints/watcher-sprints.test.mjs:2` (imports `../watcher/watcher-helpers.mjs`), plan lines 87, 101 and 119. Why it breaks: the verify command `node --test apps/dashboard/test/features.test.mjs` fails. Fix: add the second pair, with its reason, to step 6, to Affected files and to the Wiring table.

### Non-blocking concerns

- [Edge cases] D5: the pin of the frontend's `sprint/<name>` is often a commit that the submodule in the main checkout does not have yet. The step fetches only `origin/<branch>` of the submodule, so `merge-base --is-ancestor <pin> origin/<branch>` exits with 128 (unknown commit), not 1. The planned e2e D5 case hits exactly this. `checkSubmodule()` treats an exit other than 0 or 1 as a failure (`apps/dashboard/features/watcher/watcher-conditions.mjs:134-140`), so if the run mirrors it, the case gives `failed: cannot check the submodule` instead of the planned `held`. Suggestion: say that when the pin object is missing after the fetch (`cat-file -e <pin>^{commit}` fails), or the exit is 1, the result is `held: the contracts pin … is not on origin/<branch> yet`. Any other error gives `failed`.
- [Edge cases] D6 filters the `listOpenPrs()` rows only by `baseRefName`. The fake `gh` answers every `pulls?` read with all rows of `list.json`, whatever the `state=` value (`watcher-helpers.mjs:53-59`). So in a test, a MERGED row with base `sprint/demo` (for example a plan PR that merged into the sprint branch) gives a false `held: open PRs to sprint/demo`. Suggestion: also filter `state === 'OPEN'`. It costs nothing in real use and keeps the e2e world realistic.
- [Edge cases] Step 4: `ls-remote --exit-code` gives 2 when the branch is missing. A network or auth error gives 128, and the plan does not say what happens then. If the code treats any non-zero exit as `skipped`, the repo counts as done (D3), and the walk can open the frontend PR before the backend merged. Suggestion: code 2 gives `skipped`; any other non-zero code gives `failed: cannot read origin`.
- [Edge cases] D2 reads `.gitmodules` from the frontend's local `refs/remotes/origin/<base>` before any fetch (the fetch comes later, under the lock, in step 4). When that ref is missing locally, the result is `failed: cannot read .gitmodules of <project>` at every run. Its fetch never happens, because the walk stops before it. Suggestion: when `config --blob` fails, fetch `<base>` of that repo under the root lock and read again. Or name the hand step in the failure text.
- [Edge cases] D4: with `--name-only`, `git merge-tree --write-tree` can list one conflicted path more than once (once per stage in the default format; not verified for `--name-only` in git 2.54). Suggestion: remove duplicates before the cut at 20 paths.
- [Test harness] All e2e cases use the names `svc`, `app` and `ctr`. But `makeRepo()` puts the repo at `tmp/<name>` (`watcher-helpers.mjs:211`), and `goRepo()` runs `git init --bare` at `tmp/<name>-origin.git` (`watcher-helpers.mjs:553-554`). `tmp` is shared by every test of the file, so a second test with the same names collides. Suggestion: give each test its own names (for example `svc1`/`app1`), or build one shared world and reset its refs. The name-order rule must still hold, so the frontend's name sorts before the backend's name.
- [Edge cases] The `sprint-ended` event line does not say if the sprint is short or long (`apps/dashboard/features/conductor/conductor.mjs:151`). The new conductor rule runs `merge-back` at each sprint ended event, so a short sprint gives the 409 `… is short` and `dash` exits 1. This is harmless, but it is noise in the conductor turn. Suggestion: change the rule to "When the owner ends a long sprint (dash ledger shows its kind)", or say that the 409 for a short sprint needs no owner message.
- [Tests] The D4 rename case (an edit of `.plans/p1.md` on `origin/main` merges into `.plans/done/p1.md`) depends on rename detection, which needs at least 50% similarity. With a one-line plan file and a changed line, git sees a modify/delete conflict, not a rename. Suggestion: use a plan file of several lines and edit one line.
- [Scope / dependency] 3d-3b is `not written yet` (parent plan line 51). If 3d-3b sets `branch = sprint/<name>` in the frontend's `.gitmodules` on its sprint branch, D5 holds every frontend merge-back with "set it back", which is a hand step (3d-2 D4 holds plans after End). The decision belongs with Q1, but the plan should name this interaction in Context, so that 3d-3b is written to match.

### Edge cases the plan should address

- The submodule does not have the pin commit after the fetch (exit 128). This is the common case for a pin on the contracts `sprint/<name>`, so it must be `held` and not `failed`.
- `ls-remote` fails with a network or auth error. It must not count as `skipped`, because then the repo would count as done.
- The frontend's local `refs/remotes/origin/<base>` is missing before the walk.
- A repo has no GitHub origin, so `failed: no GitHub repo` (e2e).
- A merged (not open) PR into `sprint/<name>` is in the list that a read with `state=open` gives (the fake does not filter by state).

### Checked and correct

- `server.mjs:504-507` `CTX` has `gh`, `refreshPrList`, `PR_JQ` (getter), `listOpenPrs`, `repoOf` and `dashPushNow` (→ `features.conductor.push`, which gives `busyOf`/`busySet`: `apps/dashboard/features/conductor/dash-push.mjs:45-46,227`).
- `gh-lists.mjs:31-33` `PR_JQ` has `headRefName`, `headRefOid`, `baseRefName`, `state`; `listOpenPrs()` (`:51-64`) reads every page and fails closed; `refreshPrList()` (`:65-84`) keeps one PR per head, so the deviation in the Reference implementation section is justified.
- `contracts-jump.mjs:56,79` exports `submoduleBranch(gitmodules, subPath)` (it takes the file text, so `show <ref>:.gitmodules` is needed; `show` is in the D8 list) and `repoKey(url)`.
- `watcher-conditions.mjs:100-142` `checkSubmodule()` is private, reads the pin on `origin/<base>`, and falls back to `origin/HEAD`, as D5 says.
- `conductor.mjs:117-125` `eventLine()` PR case; `core/watch.mjs:75` events have `branch`; `bin/dash.mjs:157` `dash events` prints `eventLine()`; `SPRINT_NAME_RE` (`sprints.mjs:6`) caps a name at 40 characters, so `sprint/<name>` is at most 47 characters.
- `conductor-pure-conductor.test.mjs:80` (`<= 1200`) and `:141` (`< 10500` intro budget with the comment list).
- `bin/dash.mjs:176` `refused()`, `:389` `COMMANDS`, `:36` `USAGE` and the header usage at `:19`.
- `watcher-helpers.mjs` has 795 lines (`wc -l`); `FAKE_GH` at `:44-76` has the `pulls?` branch that step 9 joins to.
- `routes-sprints.test.mjs:17,65,94-97` (the NEEDS scan reads only `routes.mjs` today, and missing keys get `never(k)`): step 5 and the Tests section extend it.
- `.github/workflows/decision-sheet.yml:39` skips a body with no sheet marker.
- `docs/plans-dashboard.md` has `## The conductor` (line 701) and `## Sprints` (line 774).
- Allow rules: `Bash(node --test*)` and `Bash(node .claude/scripts/check-slot.mjs *)` are in `.claude/settings.json` `permissions.allow` (lines 38 and 41). No deny rule matches.
- Hard rules: the restart is listed under Open items, no npm dependencies, made-up names, no global files changed, stops by PID, tests for the logic, docs in the current state. Respected.
- Not verified (not merged yet): the 3d-2 names (`sprintBranch()`, `kind`, `sprintBranchName()`, its bootstrap reader, its SPRINTS_NEEDS keys). Step 1 reads them first. Proof: read the merged 3d-2 code before the run.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (the existing ones do; the 3d-2 symbols are not merged yet; the e2e harness has no GitHub-shaped origin)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `eventLine` in `dash.mjs:157` and the conductor batch)
- [ ] Wiring & registration matches the code (the `KNOWN_USES` pair of the new test file is missing)
- [x] Scope stays inside the goal; no open decision is taken silently (Q1 stays open, as round 1 decided)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no sign-in exists; there is a not-owner refusal)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261212-013252-ordered-merge-back.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the e2e repos GitHub-shaped: pushRepo()/goRepo() origins are tmp/<name>-origin.git, so issuesUrlFor() gives '' and repoOf() null, and D7 gives "failed: no GitHub repo" for every repo. Give the merge-back repos a bare origin at tmp/github.com/example/<name>.git (as prWorld({ githubPath: true }) does), for example with a githubPath option on pushRepo()/goRepo() or a helper in the new test file. Say that ctr's origin and app's .gitmodules URL use the same path form. Add an e2e case: a repo with no GitHub origin gives "failed: no GitHub repo". (evidence: apps/dashboard/features/watcher/watcher-helpers.mjs:553,556,473-474; apps/dashboard/routes/registry.mjs:26-29; apps/dashboard/core/groups.mjs:69-71)
2. Add the KNOWN_USES pair 'features/sprints/watcher-merge-back.test.mjs': ['watcher'] (the new test imports ../watcher/watcher-helpers.mjs), with its reason, to step 6, Affected files and the Wiring table. (evidence: apps/dashboard/test/features.test.mjs:173,223-227)

SHOULD FIX:
1. D5 and step 4: when the pin commit is not in the submodule after the fetch (cat-file -e fails, or merge-base exits 128), or merge-base --is-ancestor exits 1, give the "not on origin/<branch> yet" hold; any other error gives "failed: cannot check the submodule <path>". (evidence: apps/dashboard/features/watcher/watcher-conditions.mjs:125-140)
2. D6: filter the listOpenPrs() rows by state === 'OPEN' as well as baseRefName (the fake gh returns every list.json row for a state=open read). (evidence: apps/dashboard/features/watcher/watcher-helpers.mjs:53-59)
3. Step 4: ls-remote exit 2 gives skipped; any other non-zero exit gives "failed: cannot read origin" (else a network error counts as done).
4. D2: when config --blob of refs/remotes/origin/<base>:.gitmodules fails, fetch <base> of that repo under the root lock and read again, or name the hand step in the failure text (the walk never reaches that repo's fetch).
5. D4: remove duplicate paths from the merge-tree conflict list before the cut at 20.
6. Tests: use different repo names in each e2e test (makeRepo uses tmp/<name>; goRepo runs git init --bare at tmp/<name>-origin.git), and keep the frontend's name before the backend's name. (evidence: apps/dashboard/features/watcher/watcher-helpers.mjs:211,553-554)
7. Step 7: run merge-back at the sprint ended event only for a long sprint (the event line does not say the kind), or say that the 409 for a short sprint needs no owner message. (evidence: apps/dashboard/features/conductor/conductor.mjs:151)
8. Tests: in the D4 rename case, use a plan file of several lines and edit one line, so that git detects the rename.
9. Context: name the interaction with 3d-3b (not written yet): if it sets branch = sprint/<name> in the frontend's .gitmodules, D5 holds every frontend merge-back. (evidence: .plans/20261129-172836-conductor-parent.md:51)

ADD THESE EDGE CASES:
- The pin commit is missing in the submodule after the fetch: this is held, not failed.
- ls-remote fails with a network or auth error: this is not skipped.
- The frontend's local refs/remotes/origin/<base> is missing before the walk.
- A repo has no GitHub origin, so "failed: no GitHub repo".
- A merged PR into sprint/<name> is in a state=open read of the fake.

Do not change anything the validation did not flag.
```
