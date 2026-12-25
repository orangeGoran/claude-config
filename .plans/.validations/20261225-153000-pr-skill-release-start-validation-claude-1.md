**Validation round:** 1

## Plan validation: 20261225-153000-pr-skill-release-start.md

**Verdict:** APPROVE WITH CHANGES

The design matches the parent plan, the paths and symbols are real, and the two child plans share no file. One step does not work as written: the cleanup on SIGINT and SIGTERM.

### Blocking issues

- [Discrepancy / unsafe work] Step 2 deletes the clone "also on SIGINT and SIGTERM", but the plan mirrors `run()`, which is synchronous — plan line 75 (step 2) and line 53 (mirror of `run()`); `skills/merge-parent/merge-parent.mjs:24` uses `spawnSync`, and lines 367-380 run the whole script with no await — Node calls a signal handler only from the event loop, and `spawnSync` blocks it. A registered handler also removes the default "stop the process" action. So a SIGTERM to the script during the install does not stop it: when the child ends, the synchronous code continues, pushes the branch and opens the PR, after the user stopped the run. This follows from the documented Node behaviour; it was not run here. The skill gives the script a limit of 10 minutes, so a stop from outside is a real case. No test in the plan covers it — Run the children with async `spawn` and keep the running child, as `.claude/scripts/revert-checks.mjs:135-155` does: the handler stops the child, deletes the folder, and exits with 130 or 143. State it under Deviations, and add a test that sends SIGTERM during a slow fake install and checks: no push, no `gh pr create`, an empty `TMPDIR`.

### Non-blocking concerns

- [Edge case] "One, and its branch has the new version" (plan line 85) does not look at `files`; only the "another version" case does (line 86). An open version PR with the right version and one more changed file is then given to the user as the PR to merge, against the Goal (line 9) — check `files` for each kept PR before the version is compared.
- [Vague step] Line 85 reads `package.json` of the PR branch, but the fetch of that branch comes only in line 86 — move the fetch (`--depth 1` with an explicit refspec) before the comparison.
- [Vague step] "The same files" (line 84) is not defined. When the base moved between a failed PR step and the next run, the trees differ although the old branch changed only `package.json`, so the user must delete the branch by hand — define the comparison as equal tree ids, and say that a moved base gives the stop. Or make the two-parent commit there too, when the branch changed only `package.json`.
- [Tests] The mirrored harness sets `GIT_AUTHOR_*` and `GIT_COMMITTER_*` (`test/merge-parent-script.test.mjs:13-14`). These win over the config, so step 7 (identity from the owner's checkout) stays untested — do not pass them to the script; set `user.name` and `user.email` in the demo checkout only, and check the author. Say what the script does when the values are missing (a stop with the reason).
- [Tests] The submodule test needs `protocol.file.allow=always` in the environment, because git refuses local submodules by default (`test/merge-parent-script.test.mjs:15-16`) — add it to Harness constraints.
- [Tests] No test for a relative `origin` path (step 2), a failed fetch or a `package.json` that is not a JSON object (step 1), or a base that is the default branch because origin has no `develop` (Context) — add one short test for each.
- [Contracts] The clone is shallow, has one branch and no tags, and the install skips lifecycle scripts. The contract (lines 46-49) says only that the command fetches what it needs — write these three facts into the contract in `SKILL.md`, so a project's command does not depend on them.
- [Docs] `README.md:100` says that `/pr` "Opens a pull request from one branch into another." The new behaviour for `staging` is not there, and README is not in Affected files — add a short clause, or say why not.
- [References] `gh` works in the checkout, and the push goes to `origin`. In a checkout with a second remote, `gh` can select the other repo — name the folder in which `gh` runs, and give `--repo` from the `origin` URL, or list this as a known limit.

### Edge cases the plan should address

- A stop (SIGTERM, Ctrl-C) during the install, and between the push and `gh pr create` — the next run must find the pushed branch and continue.
- An old version PR in which a person also changed another field of `package.json` — `files` shows only `package.json`, and the two-parent commit takes the source's file, so that change is lost with no message.
- The command's output contains a line of three backticks — it closes the code block in the PR body.
- The checkout has a git setting that a new clone does not get (`core.sshCommand` or a credential helper in the repo's own config) — the clone fails; the stop must show git's reason.

### Checked and correct

- `merge-parent.mjs` has `run()`, `say()`, `stop()`, `must()` and the `RESULT:` line, exports nothing, and runs when it is loaded (lines 22-36, 367-380). The two mirrored test files exist.
- The allow rules have the form of `skills/merge-parent/SKILL.md:5`. The installed skill folder is a link to `skills/pr/` as a whole.
- Base selection (`develop`, else the default branch) is the one of `merge-parent.mjs:289-292`.
- Child plan 1 lists none of this plan's files.
- `VERSION_FILE` is empty (`.claude/scripts/changelog-validate.mjs:32`), so no version raise is right.
- `node .claude/scripts/lane-check.mjs plan <plan>` prints `full (off: pipeline.fastLane is not set)`, so the full lane is right.
- `.claude/settings.json:38` and `:53` allow all three verify commands, and no deny rule matches them.

### Not verified

- The two-parent commit from a shallow clone "was tried on a test repo" (line 26): the plan names no command or output. The planned end-to-end test proves it.
- The exit code through `pnpm run` and `npm run`: the plan uses fake tools in the tests. One run with the real tools would prove it.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [ ] Reference implementation mirrored, deviations justified (the synchronous `run()` does not fit the signal cleanup)
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no HTTP endpoint)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (no test for the signal cleanup)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

```
Update the plan at .plans/20261225-153000-pr-skill-release-start.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the stop on SIGINT and SIGTERM work: run the children with async spawn and keep the running child; the handler stops the child, deletes the clone folder and exits with 130 or 143, so nothing is pushed after a stop. Name it under Deviations, mirror runChecks(), and add a SIGTERM test (no push, no gh pr create, empty TMPDIR). (evidence: plan step 2; skills/merge-parent/merge-parent.mjs:24; .claude/scripts/revert-checks.mjs:135-155)

SHOULD FIX:
1. Check `files` of each kept version PR before the version comparison, also when the version is right. (evidence: plan lines 85-86)
2. Fetch the PR branch before its package.json is read. (evidence: plan lines 85-86)
3. Define "the same files" as equal tree ids, and say what happens when the base moved. (evidence: plan line 84)
4. In the tests, do not pass GIT_AUTHOR_* and GIT_COMMITTER_* to the script; check the identity from the checkout's config, and define the stop when it is missing. (evidence: test/merge-parent-script.test.mjs:13-14)
5. Add protocol.file.allow=always to Harness constraints. (evidence: test/merge-parent-script.test.mjs:15-16)
6. Add tests: relative origin path, failed fetch, package.json that is not an object, no develop on origin. (evidence: plan steps 1 and 2)
7. Write into the contract: the clone is shallow with one branch and no tags, and the install runs no lifecycle scripts. (evidence: plan lines 46-49)
8. Update the /pr row of README.md, or say why not. (evidence: README.md:100)
9. Name the folder and the repo that gh uses. (evidence: plan step 6)

ADD THESE EDGE CASES:
- A stop between the push and gh pr create
- An old version PR with another changed field in package.json
- Three backticks in the command's output
- A git setting that is only in the checkout's own config

Do not change anything the validation did not flag.
```
