**Validation round:** 4

## Plan validation: 20261207-093511-unit-suite-reruns.md

**Verdict:** APPROVE WITH CHANGES

Commands that touched a service or the database: none.

### Blocking issues

- [Fix round / commit path] The new **Fix round** (a failed Final run gets fixed, then the Final run runs again) has no commit rule in the three places where the Final run comes after the plan's commit or after `git add`. Evidence:
  - Commit mode: plan step 4 puts the Final run "right before `git commit`" (item 6 sub-item 3), which is after sub-item 2 `git add -- <path> …` (`skill-auto-pipeline/SKILL.md:256-257`). A fix made in the Fix round is not staged, so the one commit holds the unfixed file while the suite mark (work tree) says green.
  - Ship: Step 3 still says "A failing check → stop." (`skill-5-ship/SKILL.md:130`) and "Each failure is a stop, as above." (`:139`); a file that changes after "Already up to date" → `BLOCKED: a check changed <file> on an unchanged tree` (`:152`), which plan step 6 keeps. The plan's decision (plan line 59: "the stop state of the caller (… the ship stop …)") and step 4 say ship fixes the failure. Step 6 does not change the stop sentences and gives no commit for the fix, so either ship never fixes (the decision is not true) or it fixes and pushes a branch without the fix (`git push` pushes commits, not the work tree). `skill-auto-pipeline/SKILL.md:24` also says ship "adds no commit of its own, except the merge commit".
  - Finish Part 4: plan step 7 adds the Final run "with its Fix round" before the body and the push (`skill-6-finish/SKILL.md:116-131`). Finish commits only in Part 1 item 10 and in Part 3 (follow-up commit); Part 4 has no commit, so a Part 4 fix is never pushed, and a resume stops at Step 0 item 4 with `BLOCKED: finish (uncommitted files …)` (`skill-6-finish/SKILL.md:44`). The authorization lists only "one fix commit, one merge commit and one checks commit" for item 7.6 (`skill-auto-pipeline/SKILL.md:21,26`).
  - Why it breaks: the run can push or commit a tree that is not the tree the Final run proved green; CI then fails, or the run blocks on a resume.
  - Fix: (a) commit mode: run the Final run before item 6.1 (`git status --porcelain`), so a fix goes through 6.1 and 6.2 into the one commit; (b) ship: in Step 3 say that a Final-run fix is staged by path and committed as one follow-up commit (for example `fix(<scope>): fix the final unit-suite run`) before the push, that this commit is not the `BLOCKED: a check changed <file>` case, and update `skill-auto-pipeline/SKILL.md:24`; (c) finish Part 4: either commit the fix (and name that commit in the item 7.6 authorization and in the Step 0 resume rules with a `finish part 4: edit` line), or state that a failed Final run in Part 4 makes no fix and goes to `FAILED: finish`. Add a test assertion for the chosen text.

### Non-blocking concerns

- [Flaky contract] `flaky full` exit 1 has three reasons but no order. The self-test case `--file src/feature/orders.js` expects `not a test file: …`, yet that path is also in the change (`touched by the change`). Evidence: plan Contracts line 106 vs Tests line 231. Suggestion: state the order (`unknown submodule`, then `not a test file`, then `touched by the change`), as `scope full` does for its reasons (plan line 68).
- [Path normalization on macOS] `normalizeFailed()` maps "an absolute path below the repo root" and `file:///` URLs. On macOS `os.tmpdir()` is below `/var`, a link to `/private/var`, and `git rev-parse --show-toplevel` (used for `root`, `suite-mark.mjs:324`) prints the real path. The self-test case `--file <repo>/test/filler1.test.js` uses `r.dir` (the `/var/...` form), so a plain prefix test fails there. Evidence: the existing self-test already needs `realpathSync` on both sides for a linked folder (`suite-mark.selftest.mjs:422-427`, `suite-mark.mjs:169`). Suggestion: say in step 2 that the root and the given path are compared after `realpathSync` (of the path's folder, when the file can be missing).
- [Fixtures: where the named test files live] Many `scope full` cases say "a test that names X". A test file added on the branch is in the change itself, so it is listed as a changed test file (or, for an e2e file, gets `no test: …` because it is not a unit test file and no test names `orders.e2e-spec`). Then "not listed" cases fail for the wrong reason and "listed" cases pass even when the key match is broken. Affected cases: the e2e case, the version-file case (`a test that names package`), the `.plans/`/snapshot/fixtures case, case 1 (its count `2 changed files` needs `test/orders.test.js` and `src/feature/orders.js` in the base), and the `pipeline.e2ePaths` case (an untracked `.claude/bootstrap.json` is a changed path with no test → exit 1; the e2e self-tests put it in the base for this reason, `suite-mark.selftest.mjs:446`). Suggestion: one sentence in Tests: every file a case names lives in `scopeRepo(extra)` (the base commit) unless the case says "on the branch", and each "not listed" case states its expected exit code (the e2e case can pass with exit 1 `no test` even when the e2e filter is broken).
- [Breaking changes count] Breaking changes says the start-line test will see 1 `suite-mark.mjs start` line in `skill-auto-pipeline`, in `## Unit-suite runs`. Step 4 also adds `node .claude/scripts/suite-mark.mjs start e2e --report <report> --base origin/<base>` (with the version-file block) to the plan-verification bullet, and `startOf()` matches every line with `suite-mark.mjs start` (`test/bootstrap-project.test.mjs:2194`). Evidence: plan line 145 vs line 178. Suggestion: say 2 (one `start full`, one `start e2e`), each with the `--base origin/<base> --version-file package.json\`` ending that the test checks (`:2199`).
- [skill-3-test Step 3 vs 0 scoped files] Step 3 item 3 says "Check … that the count of tests that ran is not 0" and the red flag says "a scoped run ran 0 tests" (`skill-3-test/SKILL.md:171,182`). The scoped gate says "Exit 0 with 0 test files → no run". Suggestion: step 5 excepts `scoped: 0 test files` from item 3 and the red flag (the Timeline line names it). Also `skill-3-test/SKILL.md:104` "Step 3 runs the full suites." becomes wrong with `--report`; reword it in step 5.
- [Stale "merges the base" texts] Plan step 7 changes only the finish description line. `skill-6-finish/SKILL.md:10` ("… opens the backend issues, merges the base branch, and updates the PR") and `templates/core/AGENTS.md.tmpl:72` ("merges `@@BASE_BRANCH@@`, tests again and pushes") still say finish always merges. Suggestion: add both to step 7 / Affected files ("merges the base branch when the PR has a conflict"); step 12 also names this repo's root `AGENTS.md` Workflow line for the owner's upgrade.
- [e2e and snapshot files in the change] A change to an end-to-end spec (`test/orders.e2e-spec.ts`) or a Jest snapshot (`__snapshots__/x.spec.ts.snap`) is not a unit test file and is rarely named by a test, so `scope full` exits 1 `no test` and every scoped gate falls back to a full run (Option A). This is fail-safe, but common in a Jest project. Suggestion: write it as a known limit, or treat an end-to-end file of the change like a deleted test file (needs no unit test; plan 2 covers it).
- [Commit-mode placement wording] "right before `git commit`" (plan line 54 and step 4) should read "before item 6.1" (see the blocking item); the reason "a failed run must not leave a commit" still holds.
- [Owner question] The open question (Option A vs B for `scope full` exit 1 in a scoped gate) is fine as written: the plan follows the owner's words until an answer. It is not taken silently.

### Edge cases the plan should address

- A Final-run fix after the plan's commit (ship, finish Part 4) or after `git add` (commit mode): where the fix goes, so the pushed or committed tree is the tree the run proved green.
- `flaky full` with a path that is both in the change and not a test file: which reason it prints.
- macOS temp and worktree paths below a linked folder (`/var` → `/private/var`): absolute paths and `file:///` URLs from the runner must still map to repo files.
- `scope full` exit 0 with 0 test files in the `skill-3-test` evidence gate (item 3 "count is not 0").
- A change that edits only end-to-end specs or Jest snapshots: a full unit run in every scoped gate.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`changedPaths`, `entryOf`, `baseEntry`, `changedEntries`, `ignored`, `listPaths`, `e2ePathsOf`, `parseArgs`, `main` in `suite-mark.mjs`; report resolution before `try` at `:320`; ship Step 3 sentences at `:132,137,139,146`; finish Part 1 item 8 at `:68`, Part 3 at `:101-114`, Part 4 at `:116-131`; skill-2-implement `:36,68`; render rows `:600-604`; checklist rows `:21,75`; the nine named tests exist at `test/bootstrap-project.test.mjs:1631,2128,2190,2210,2247,2263,2277,2306,3874`)
- [x] Reference implementation mirrored, deviations justified (`covers` branch → read-only `scope`/`flaky`; no `--report`, no `listPaths()` limit, both explained)
- [ ] Breaking changes for changed symbols listed (consumer search done): consumers found; the start-line count in the Breaking changes text is wrong (2, not 1); `AGENTS.md.tmpl:72` and `skill-6-finish/SKILL.md:10` are not listed
- [x] Wiring & registration matches the code (`SUITE_MARK_RULE` in `allow` and `runExtra`, `render.mjs:474,629,661`; "Test (one file)" prefix rule from `allowCmds`, `:609-610`; `Bash(gh pr view*)`, `:624`; dashboard reads `finish part \d` only, `apps/dashboard/server.mjs:514`, and the new Part 3 line still matches)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint; CLI exit codes 0/1/2 are covered)
- [x] Restart after dashboard changes respected (no `apps/dashboard/` file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (templates only, through the upgrade)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source; no new project answer)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)`, `Bash(node .claude/scripts/changelog-validate.mjs*)`, `Bash(npm test*)` in `.claude/settings.json:35,36,44`; no deny rule matches)

```
Update the plan at .plans/20261207-093511-unit-suite-reruns.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Give the Fix round of the Final run a commit path in every caller. Commit mode: run the Final run before item 6.1 (git status), not "right before git commit" (after item 6.2 git add, a fix is not staged). Ship: in step 6, say that a Final-run fix is staged by path and committed as one follow-up commit before the push, that this is not the "BLOCKED: a check changed <file> on an unchanged tree" case, and change "A failing check → stop" / "Each failure is a stop" for the Final run; update skill-auto-pipeline/SKILL.md:24 ("adds no commit of its own"). Finish Part 4: either commit the fix (name it in the item 7.6 authorization at skill-auto-pipeline/SKILL.md:21,26 and in the Step 0 resume rules with a part-4 edit line) or say that a failed Final run in Part 4 makes no fix and goes to FAILED: finish. Add test assertions for the chosen texts. (evidence: skill-auto-pipeline/SKILL.md:21,24,26,256-257; skill-5-ship/SKILL.md:130,139,152; skill-6-finish/SKILL.md:44,116-131)

SHOULD FIX:
1. State the order of the flaky full exit-1 reasons (unknown submodule, then not a test file, then touched by the change), so the self-test case --file src/feature/orders.js (in the change and not a test file) has one defined answer. (evidence: plan Contracts line 106, Tests line 231)
2. In step 2, compare the repo root and an absolute or file:/// path after realpathSync; on macOS the temp folder is below /var -> /private/var and git rev-parse --show-toplevel prints the real path. (evidence: suite-mark.mjs:169,324; suite-mark.selftest.mjs:422-427)
3. In Tests, say that every file a scope/flaky case names lives in scopeRepo(extra) (the base commit) unless the case says "on the branch", put .claude/bootstrap.json in the base for the e2ePaths case, and give the expected exit code of each "not listed" case. (evidence: suite-mark.selftest.mjs:446; plan Tests lines 206, 216, 218, 219)
4. In Breaking changes, the start-line test sees 2 lines in skill-auto-pipeline (start full in ## Unit-suite runs and the new start e2e in the plan-verification bullet), not 1. (evidence: test/bootstrap-project.test.mjs:2194,2204; plan step 4 line 178)
5. In step 5, except "scoped: 0 test files" from skill-3-test Step 3 item 3 ("count of tests that ran is not 0") and from the red flag "a scoped run ran 0 tests", and reword "Step 3 runs the full suites." (evidence: skill-3-test/SKILL.md:104,171,182)
6. Add skill-6-finish/SKILL.md:10 and templates/core/AGENTS.md.tmpl:72 ("merges the base branch" / "merges @@BASE_BRANCH@@, tests again") to step 7 and Affected files, and name this repo's root AGENTS.md Workflow line in step 12. (evidence: those lines)

ADD THESE EDGE CASES:
- A change that edits only end-to-end specs or Jest snapshots: scope full exits 1 "no test" and each scoped gate runs the full suite; write it as a known limit or let an end-to-end file of the change need no unit test.
- scope full exit 0 with 0 test files in the skill-3-test evidence gate.

Do not change anything the validation did not flag.
```

.plans/.validations/20261207-093511-unit-suite-reruns-validation-claude-4.md
