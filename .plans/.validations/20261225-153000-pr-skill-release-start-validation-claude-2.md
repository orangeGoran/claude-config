**Validation round:** 2

## Plan validation: 20261225-153000-pr-skill-release-start.md

**Verdict:** APPROVE WITH CHANGES

The fixes of round 1 are in the plan and agree with the parent plan. One test does not prove what the plan says it proves: with the harness that the plan mirrors, the clone in the tests is not shallow.

### Blocking issues

- [Verify step that cannot fail] The tests never use a shallow clone — plan line 26 says that "a shallow clone is enough" and that "an end-to-end test proves" the PR diff; line 82 clones the URL of `origin` with `--depth 1`; line 139 sets no rule for the kind of URL. The mirrored harness has a bare origin at a local path (`test/merge-parent-script.test.mjs:34-36`), and line 131 adds a relative path. Git ignores the depth for a local path: the installed git holds the message "--depth is ignored in local clones; use file:// instead." — So the tests make a full clone. The two-parent commit, the push from a shallow clone and the "one commit" of the contract (line 52) stay untested, and code that needs history passes the tests and fails on GitHub. I do not say that git refuses such a push; the plan's only proof does not test it — Use a `file://` URL for `origin` in the default test setup, keep the plain path only for the relative path test, and check in one test that `git rev-parse --is-shallow-repository` prints `true` when `changelog:release` runs. Add this to Harness constraints.

### Non-blocking concerns

- [Edge case] A version PR with the right version can be in conflict, and a new run does not repair it — plan line 92 makes no commit for "The new version". Example: `develop` is on 1.4.0 and the version PR sets 1.5.0. An old PR that raised its version merges, and `develop` is on 1.4.1. The calculated version is still 1.5.0, so the run gives the link and says to merge, but GitHub shows a conflict on the version line. Each later run gives the same answer. The way out is to close the PR and delete its branch, and no message says so — also read `mergeable`, and make the commit of two parents when it is `CONFLICTING`.
- [Contracts] Step 5 compares the file only as JSON (line 89), but the contract says that only the `version` line changes (line 51), and step 6 accepts only 1 addition and 1 deletion (line 92). A command that also changes the indentation or the last newline passes step 5, and the script opens a PR that its own next run refuses — in step 5, also check that `git diff --numstat -- package.json` gives 1 and 1.
- [Vague step] Step 6 does not name `--head` for `gh pr create` (lines 90-91). `gh` runs in the owner's checkout, and its default head is the current branch there (`gh pr create --help`: "default [current branch]"), so a call without it can open a PR of another branch. The test on line 119 checks only the base — write `--head <branch>`, and check it in the test.
- [Tests] "The temporary folder is empty" (lines 130 and 134) can fail although the clone is deleted. The demo project has no lockfile, so the real npm runs, and npm turns on Node's compile cache (`lib/cli.js:2-5` of the installed npm), which by default is a folder in the temp folder — set `NODE_DISABLE_COMPILE_CACHE=1` in the tests, or check only for folders with the script's own prefix.
- [Tests] "No network" (line 139) is not sure with the real npm: its update check can call the registry (`lib/cli/update-notifier.js`) — set `npm_config_update_notifier=false` in the test environment.
- [Discrepancy] Line 74 says "one more local file read", but step 1 also calls `git ls-remote` (line 78) in each project — correct the sentence, or call it only when `origin/<source>` is not in the checkout or the project is active.
- [Global rules] A project with no release command and a root `package.json` that does not parse now gets a stop (line 80). Today `/pr` opens its PR. The Goal says that each other project works as today (line 9) — name this exception under Breaking changes.
- [Known limits] An npm project keeps its version also in `package-lock.json`, and `/merge-parent` writes both (`skills/merge-parent/merge-parent.mjs:105-123`). The contract here permits only `package.json` (line 48), so the lock file keeps the old version, and a command that writes both gets a stop — add it to the known limits.

### Edge cases the plan should address

- A signal while the child still writes files — deleting the folder before the child has ended can fail or leave files. Wait for the child's `close`, then delete.
- A line of three backticks in the command's output — it closes the code block in the PR body (open since round 1).
- A git setting that is only in the checkout's own config, for example `core.sshCommand` — the clone does not get it. The stop must show git's reason (open since round 1).
- A branch such as `team/develop` on an origin with no `develop` — `git ls-remote origin develop` also matches it. Use the full name `refs/heads/develop`, as `merge-parent.mjs:290` does.

### Checked and correct

- Round 1: F1 to F12 are in the plan. The rule for another source is in the parent plan (lines 17-18).
- `run()`, `stop()`, `must()`, `say()` and the `RESULT:` line exist (`merge-parent.mjs:22-36`, `:379`). The async `spawn()` with a kept child exists (`revert-checks.mjs`, `runSlot()` and `runChecks()`). `parseVersion()` is exported and accepts only x.y.z (`apps/dashboard/core/pr-update.mjs`).
- `~/.claude/skills/pr` is a link to the whole `skills/pr/` folder, and the allow rules have the form of `skills/merge-parent/SKILL.md:5`.
- The `/pr` row is at `README.md:100`. Child plan 1 lists none of this plan's files.
- `VERSION_FILE` is empty in `.claude/scripts/changelog-validate.mjs`, so no version raise is right.
- `lane-check.mjs plan` prints "full (off: pipeline.fastLane is not set)". The full lane is right; the reason "R6" in the header is not what the tool gives.
- `.claude/settings.json:38` and `:53` allow the verify commands, and no deny rule matches.

### Not verified

- That a push of the two-parent commit from a shallow clone works, and that GitHub shows only `package.json`. The `file://` test proves the first; one real version PR proves the second.
- That `pnpm run` gives the exit code of the script (1 or 2) to the caller. The tests use a fake pnpm. One run with the real pnpm proves it.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (the `ls-remote` call and the stop on a broken `package.json` are not named)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no HTTP endpoint)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (one exception to name, see above)
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the shallow clone is not tested)
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (real and allowed; the shallow case cannot fail)
- [x] Release note step present (or `no-changelog` justified)

```
Update the plan at .plans/20261225-153000-pr-skill-release-start.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the end-to-end tests use a shallow clone: use a file:// URL for origin in the default test setup (git ignores --depth for a local path), keep a plain path only for the relative path test, and check in one test that `git rev-parse --is-shallow-repository` prints true when changelog:release runs. Add this to Harness constraints. (evidence: plan lines 26, 82, 139; test/merge-parent-script.test.mjs:34-36)

SHOULD FIX:
1. When the open version PR has the right version but GitHub says it is CONFLICTING, make the commit of two parents. Add a test. (evidence: plan line 92)
2. In step 5, also require 1 added and 1 deleted line in package.json (git diff --numstat). (evidence: plan lines 51, 89, 92)
3. Write `--head <branch>` for gh pr create in step 6, and check it in the test. (evidence: plan lines 90-91, 119)
4. Set NODE_DISABLE_COMPILE_CACHE=1 and npm_config_update_notifier=false in the test environment, so the temp folder check and "no network" hold with the real npm. (evidence: plan lines 130, 134, 139)
5. Correct Breaking changes: step 1 also calls git ls-remote, and a project with a broken root package.json now gets a stop. (evidence: plan lines 74, 78, 80)
6. Add package-lock.json to the known limits: its version field is not updated. (evidence: plan line 48; skills/merge-parent/merge-parent.mjs:105-123)

ADD THESE EDGE CASES:
- A signal while the child still writes: wait for its close, then delete the folder
- Three backticks in the command's output
- A git setting that is only in the checkout's own config: the stop shows git's reason
- A branch team/develop on an origin with no develop: use refs/heads/develop

Do not change anything the validation did not flag.
```
