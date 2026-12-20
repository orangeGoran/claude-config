**Validation round:** 2

## Plan validation: 20261220-135508-stale-tests-after-direct-commits.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues
- [How to verify] The production-code guard compares against the moving ref `origin/main`: `git diff --quiet origin/main -- . ':(exclude,glob)**/*.test.mjs' ':(exclude).plans'` (plan line 126). `git diff <commit>` compares that commit with the working tree. All worktrees share `refs/remotes/origin/main`. That ref moves when any fetch runs during the run: the ship merge of this run or of a parallel run (`git fetch origin <base>`, .claude/scripts/auto-pipeline.sh:494), the conductor's `dash push`, or the other lead chats. After main gains a commit that changes a non-test file, the check exits 1 even though the branch changed only test files. The result is a false red verify, and the run may then try to "fix" it. The fix: compare against the merge base, in two bare calls that the headless run allows. First run `git merge-base origin/main HEAD`, which is allowed by `Bash(git merge-base*)` at .claude/settings.json:13. Then run `git diff --quiet <that hash> -- . ':(exclude,glob)**/*.test.mjs' ':(exclude).plans'`, which is allowed by `Bash(git diff*)` at .claude/settings.json:8. This result is correct before the commit, after the commit and after a merge of main.

### Non-blocking concerns
- [Steps 1-2, placement] Both edits compile as written. `const LEFTOVER = /@@[A-Z][A-Z0-9_ ]*@@/;` is a plain local in the test callback, and `assert` is already imported in both files (test/run-report.test.mjs:5, test/ship-script.test.mjs:2). The self-assert uses only string literals, so it needs no repo. The words "before the loop" are ambiguous in test/run-report.test.mjs. There, the `walk(repo)` loop (line 121) is inside the `for (const { repo } of [on, noTickets])` loop (line 106), and in ship-script the `renderedFiles` loop (line 114) is inside `for (const repo of [on.repo, off.repo])` (line 107). Suggest: put the constant and the self-assert at the top of each test body, before `bootstrapRepo()` (run-report.test.mjs:103, ship-script.test.mjs:101). Then they run once, and they do not depend on a slow repo setup.
- [Steps 1-2, pattern] The pattern is the same as render.mjs:1205, verify.mjs:205 and upgrade-run.mjs:58. The comment should name all three (or say "render.mjs and verify.mjs"), not only renderText(). The only `@@` in the template self-test is `@@ -0,0 +1 @@` at skills/bootstrap-project/templates/core/dot-claude/scripts/review-patch.selftest.mjs:67. A space follows the opening `@@`, so the pattern does not match it. Confirmed.
- [Step 7] The scope is bounded correctly: change only asserts that the root-cause commits of Context made stale, report other failures, and do not change production code. No finding.
- [How to verify, one at a time] The four check-slot calls are allowed by `Bash(node .claude/scripts/check-slot.mjs *)` (.claude/settings.json:38 and RUN_EXTRA_ALLOW in auto-pipeline.sh:82), and no deny rule matches them. `one` takes more than one file (check-slot.mjs:189, 1205 `sequential = a.suite === 'one'`). Only the first call has 3 files, and of those, only routes-conductor is under apps/dashboard/. routes-conductor.test.mjs does not start a server: grep finds no `server.mjs`, `spawn` or `listen(`. So the first call does not break the rule "Run the server test files one at a time" (apps/dashboard/AGENTS.md:36). The other three files start servers, and each one has its own call. OK.
- [How to verify, deny rules] The git diff line does not contain `--ou` or `--ext`, so the deny rules at .claude/settings.json:64 and :67 do not match it. `.claude/settings.local.json` and `.plans/auto-runs/` are not tracked (`git ls-files` gives nothing), so the run's own files do not show in the diff.

### Edge cases the plan should address
- origin/main moves during the run (a parallel merge, then a fetch). The non-test guard must not count the files that main changed (see the blocking issue).

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (spot-checked: run-report.test.mjs:121, ship-script.test.mjs:114, shadowRoutes order in shadow-run.mjs:284/289, render.mjs:1205)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (tests only)
- [x] Wiring & registration matches the code (no new wiring)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no endpoint changes)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (all allowed; the git diff guard can give a false failure)

```
Update the plan at .plans/20261220-135508-stale-tests-after-direct-commits.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In How to verify, replace the line `git diff --quiet origin/main -- . ':(exclude,glob)**/*.test.mjs' ':(exclude).plans'` with two calls: `git merge-base origin/main HEAD`, then `git diff --quiet <that hash> -- . ':(exclude,glob)**/*.test.mjs' ':(exclude).plans'`. Update the sentence after the block so it says that the diff compares against the merge base. Reason: origin/main is shared by all worktrees and moves when any fetch runs (auto-pipeline.sh:494). After a parallel merge, the old line exits 1 for files that main changed. (evidence: plan line 126; .claude/settings.json:8,13)

SHOULD FIX:
1. In steps 1 and 2, put the LEFTOVER constant and its self-assert at the top of the test body, before bootstrapRepo(), not "before the loop". The leftover loop is inside the repo loop (test/run-report.test.mjs:106/121, test/ship-script.test.mjs:107/114).
2. In the step 1 comment, name verify.mjs (line 205) and upgrade-run.mjs (line 58) next to render.mjs (line 1205). They use the same pattern.

ADD THESE EDGE CASES:
- origin/main moves during the run: the non-test guard must not count the files that main changed.

Do not change anything the validation did not flag.
```
