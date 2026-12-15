**Validation round:** 1

## Plan validation: 20261215-120100-unit-test-discovery.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Hard rule: Restart after dashboard changes] The plan says "Not touched: no file under `apps/dashboard/` changes" (plan line 35). But the dashboard imports the template file that the plan changes: `apps/dashboard/features/test-line/branch-suite-core.mjs:5` imports `normalizeFailed` from `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs`, and `apps/dashboard/features/test-line/branch-suite.mjs:12` imports `TEST_FILE_RE` from the same file. The rule (AGENTS.md, Hard rules) covers "anything they import". The plan gives a wrong reason and leaves the restart out. — Why it matters: the running service keeps the old module, and the run report has no Open item for the restart. The imported symbols do not change, so the risk is small, but the hard rule is explicit. — Fix: in Hard rules, say that the template `suite-mark.mjs` is imported by `features/test-line/branch-suite.mjs` and `branch-suite-core.mjs`; the run does not restart (worktree); the run report lists `npm run restart` under Open items after the merge. Add these two files to Breaking changes as consumers (they use `normalizeFailed` and `TEST_FILE_RE`, which do not change).

- [Tests: wrong expected output] The selftest helper `repo()` always edits `src/app.js` on the work branch (`skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs:39`), and `src/app.test.js` (line 33) holds the name key `app`. `scopeRepo()` (line 869) uses `repo()`. So in the case "with pipeline.unitTestFiles, only the files the runner finds are scoped" the change has 2 files (`src/app.js`, `src/feature/orders.js`), and the output is `scoped: 1 test files (2 changed files)` with `no test: src/app.js`, not `(1 changed files)` (plan line 106). Without the list the output is 4 test files (`src/app.test.js` too), not 3 (plan lines 106 and 107). Compare the existing case at selftest line 882: `scoped: 2 test files (2 changed files)` after `editOrders`. — Why it matters: the assertions as written fail on correct code; the implementer must guess the right fix. — Fix: in each new scope case, put `src/app.js` back to its base text first (`r.put('src/app.js', 'export const app = 1;\n')`, as selftest line 993 does), so the change is 1 file; then "with the list: 1 test files (1 changed files)" and "without the list: 3 test files" are correct. Or keep the edit and state the real lines (2 changed files; 4 test files without the list; `no test: src/app.js` with the list).

### Non-blocking concerns

- [Tests: flaky case] Plan line 110 says `--file src/feature/orders.spec.js` "with no change to it → exit 0". This is true only when the case does not call `editOrders` (an edit of `src/feature/orders.js` makes `orders.spec.js` a scoped test, so `touched by the change`). — Say "in a repo where only `src/app.js` changed (no `editOrders`)", or reset `src/app.js` too and expect `rerun alone: 1 test files`.
- [Tests: --only tests control] The second half of the `--only tests` case (edit only `src/feature/orders.spec.js` → exit 0) passes with and without the feature. That is fine as a control, but say so; the first half (edit `test/live/orders.live-spec.js` → exit 1) is the part that fails without the feature. Also say the green mark is taken before the edit (mirror `green(r)` of selftest line 1463), so the change since the mark is only the edited file.
- [Tests: AND with e2e] No case proves that a file that matches both `unitTestFiles` and the e2e rule stays out (for example `isUnitTestPath('src/a.e2e-spec.ts', [], [/^src\//])` is false, and one with `e2ePatterns` `[/^src\/it\//]`). Add one assert line to the `isUnitTestPath` case; it proves the lead decision "The list narrows; it does not widen".
- [Tests: helperTests] Step 4 passes the list to `helperTests()`, but no case shows the effect: a changed in-list test file whose name only an out-of-list test file holds is no longer a helper. Add one assert or say that the narrowing there is covered by the shared `isUnitTestPath` rule.
- [Docs: contracts row] Step 9 gives only the description text. The table at `skills/bootstrap-project/references/contracts.md:271-274` has the columns key | type | required | description. Say the row is `| \`pipeline.unitTestFiles[]\` | list | no | … |`.
- [Breaking changes: flaky output] The `not a test file: …` result for an out-of-list file reaches `codex-step.mjs sort` (`templates/core/dot-claude/scripts/codex-step.mjs:494-495`) as `- failed: <file> — not a test file: <file>`. Correct as the plan says; consider one line in the plan that this is intended (the runner did not run that file, so a name in the failure output that is out of the list is a real problem, not a flaky test).
- [Verify: dashboard consumers] Add the test-line tests that import the template (the tests of `apps/dashboard/features/test-line/` that cover `branch-suite-core.mjs`) to How to verify, or say why they are not needed (the imported symbols do not change).
- [Scope: repo copies] The lead decision leaves `.claude/scripts/suite-mark.mjs`, its selftest and `.claude/skills/skill-2-implement/SKILL.md` to a later `/bootstrap-project --upgrade`. Say that the run report lists this upgrade under Open items, so the owner sees it.
- [Docs: SKILL.md sentence] Step 12 inserts "; when `pipeline.unitTestFiles` is set, it also matches one of its patterns" inside the parenthesis "(no `e2e` part, and no match of a pattern of `pipeline.e2ePaths` …)" of `templates/core/dot-claude/skills/skill-2-implement/SKILL.md:38`. The parenthesis is about "not an end-to-end file", so the new rule reads as part of the e2e rule. Put it after the parenthesis: "…`.claude/bootstrap.json`), and, when `pipeline.unitTestFiles` is set, a match of one of its patterns".

### Edge cases the plan should address

- A deleted out-of-list test-shaped file (for example `test/live/old.live-spec.ts`). `testsOf()` gives `[]` (`suite-mark.mjs:700`), `scopedTests()` does not put it on the `no test:` line (`suite-mark.mjs:741`), and `onlyTests()` returns it as "not only test files" (the full suite runs). This is safe; state it in the plan, and consider one assert.
- An in-list pattern that also matches an end-to-end file: the e2e rule still wins (AND). See the non-blocking test above.
- `pipeline.unitTestFiles: null`: `answersList()` gives `[]` (`suite-mark.mjs:332`), while `render.mjs` `checkParams()` reports "must be a list of texts" (`render.mjs:270-271` only skips `undefined`). This is the same as `e2ePaths` and `unitPaths` today; no change needed, but the plan can say so.
- A runner that prints a failed file by a short suffix (for example `live/orders.live-spec.ts`) for an out-of-list file: `normalizeFailed()` (`suite-mark.mjs:800-816`) searches only the narrowed `testFiles` and the repo files, so it gives null → `not a test file`. Correct; no change.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (all exist; the expected selftest output is wrong, see blocking 2)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done) (the two dashboard importers of the template are missing)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint; not applicable)
- [ ] Restart after dashboard changes respected (see blocking 1)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no contract source; the new key is documented in contracts.md)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` and `Bash(grep *)` in `.claude/settings.json` lines 25 and 38; no deny rule matches; `check-slot.mjs one` takes several files)

Checks done:

- `isUnitTestPath(p, e2ePatterns)` at `suite-mark.mjs:382`, `testsOf(root, paths, e2ePatterns)` at 662, `scopedTests()` 720, `helperTests(root, tests, e2ePatterns)` 755, `onlyTests()` 778, `flakyFiles()` 823, `pathsOf()` 308, `e2ePathsOf()` 352, `unitPathsOf()` 362: as the plan says.
- `render.mjs` `checkParams()` loop `for (const key of ['e2ePaths', 'unitPaths'])` at line 268: as the plan says; error texts match the asserts of plan line 116.
- `test/bootstrap-project-check-slots.test.mjs:539-544`: the five `unitPaths` asserts exist.
- `test/suite-mark-graph.test.mjs:14` calls `testsOf(ROOT, [p], [])`: the default argument keeps it.
- Selftest helpers `scopeRepo` (869), `answers` (510), `ANSWERS` (509), `editOrders` (874), `scope` (871), `flaky` (872), `expect` (58), `outLines` (873), `green` (51), `onlyTestsScope` (1373): exist.
- `codex-step.mjs` (template) imports only `flakyFiles` (line 50) and calls it at 494: no change needed.
- `checklist.md` "Find these yourself" (line 76), row "The paths the unit suite covers" (84), the `suite-mark.mjs` row (21); `contracts.md` rows 271-274; `bootstrap.example.json` `unitPaths` (191): exist.
- Each new test case, as corrected, fails without the feature (scope count, the live-spec line, the `--only tests` exit 1, the `not a test file` line, the `isUnitTestPath` third argument, the render errors).

```
Update the plan at .plans/20261215-120100-unit-test-discovery.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Correct the Hard rules line "Restart after dashboard changes": the dashboard imports the changed template (apps/dashboard/features/test-line/branch-suite-core.mjs:5 imports normalizeFailed, apps/dashboard/features/test-line/branch-suite.mjs:12 imports TEST_FILE_RE from skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs). Say that the run does not restart (worktree) and that the run report lists `npm run restart` under Open items. Add both files to Breaking changes as consumers whose symbols do not change. (evidence: apps/dashboard/features/test-line/branch-suite-core.mjs:5, branch-suite.mjs:12; AGENTS.md Hard rules)
2. Fix the expected output of the new scope cases. repo() always edits src/app.js (suite-mark.selftest.mjs:39) and src/app.test.js holds the key "app", so today the change has 2 files and the no-list output has 4 test files. In each new scope case, first put src/app.js back to its base text (r.put('src/app.js', 'export const app = 1;\n'), as selftest line 993 does), so "scoped: 1 test files (1 changed files)" with the list and 3 test files without it are correct; or state the real lines (2 changed files, `no test: src/app.js`, 4 test files without the list). (evidence: suite-mark.selftest.mjs:33, 39, 882, 993)

SHOULD FIX:
1. In the flaky case, say that the repo has no editOrders (only src/app.js changed, or nothing after the reset), so src/feature/orders.spec.js is not touched. (evidence: suite-mark.mjs:832-837)
2. In the --only tests case, say that green(r) runs before the edit, and that the in-list edit (exit 0) is a control that also passes without the feature. (evidence: suite-mark.selftest.mjs:1460-1467)
3. Add one assert to the isUnitTestPath case that an in-list file with an e2e name part, or one that matches e2ePatterns, is false. (evidence: suite-mark.mjs:382-384)
4. Add one assert (or one sentence) for helperTests with the list: an in-list changed test that only an out-of-list test names is not a helper. (evidence: suite-mark.mjs:755-768)
5. In step 9, give the full contracts.md row: | `pipeline.unitTestFiles[]` | list | no | … |. (evidence: skills/bootstrap-project/references/contracts.md:271-274)
6. In step 12, put the new rule after the e2e parenthesis, not inside it. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-2-implement/SKILL.md:38)
7. Say that the run report lists `/bootstrap-project --upgrade` of this repo under Open items (the repo copies stay old until then).
8. Add the test-line tests that cover branch-suite-core.mjs to How to verify, or say why they are not needed.

ADD THESE EDGE CASES:
- A deleted out-of-list test-shaped file: no test, not on the `no test:` line, and `--only tests` exits 1 (suite-mark.mjs:700, 741, 784).
- An in-list file that is also end to end stays out (the e2e rule wins).
- `pipeline.unitTestFiles: null`: suite-mark reads [] while render.mjs reports an error, the same as e2ePaths and unitPaths today.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
