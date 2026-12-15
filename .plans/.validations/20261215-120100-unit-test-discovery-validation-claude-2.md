**Validation round:** 2

## Plan validation: 20261215-120100-unit-test-discovery.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The round-1 fixes are in and correct. I traced each of the 10 selftest cases through the real `testsOf()`, `scopedTests()`, `onlyTests()`, `helperTests()`, `flakyFiles()`, `importGraph()` and `nameKey()`. Each case gives the output the plan states, and each case that claims to fail without the feature does fail. Nothing is blocking. Some fixture wording can still give a wrong exact count (where the answers file lives, how case 2 gets a repo without the list, and the `src/app.js` reset in the `--only tests` cases). Also, the example value does not match the example's Vitest runner.

### Blocking issues

- None.

### Non-blocking concerns

- [Tests / exact output] The plan does not say that the answers file must be in the base commit. Step 6 says "write the answers file with `JSON.stringify(...)`", and the fixture text says only "Answers `unitTestFiles: [...]`". When the file is written after `scopeRepo()` (with `r.put`), it is an untracked changed path. Case 1 then prints `scoped: 1 test files (2 changed files)` and `no test: .claude/bootstrap.json` (the name key `bootstrap` is in no test), and the exact `deepEqual` fails. Evidence: `suite-mark.selftest.mjs:508` ("the base commit holds the answers file (an untracked one would count as a changed path)"), `suite-mark.selftest.mjs:29-38` (`repo(extra)` commits `extra` on main). Suggestion: say "pass it as `scopeRepo({ ...FIXTURE, [ANSWERS]: JSON.stringify({ pipeline: { unitTestFiles: [...] } }) })`, so the base commit holds it".
- [Tests / exact output] Case 2 says "the same repo scopes all three test files: `scoped: 3 test files (1 changed files)`". When the case deletes the answers file of the case-1 repo, the deleted `.claude/bootstrap.json` is a second changed path, so line 1 is `(2 changed files)`. When it does not put `src/app.js` back, line 1 is `4 test files (2 changed files)`. Evidence: `suite-mark.mjs:399-410` (`changeOf`), `suite-mark.selftest.mjs:39`. Suggestion: "a second `scopeRepo()` with the same four files and no answers file; put `src/app.js` back, then `editOrders(r)`".
- [Tests / ordering] The fixture paragraph says "each scope case first puts `src/app.js` back". For the `--only tests` cases (cases 6 and 7), a reset *after* `green(r)` makes `src/app.js` differ from the mark. It is then on the `not only test files:` list, so the control (exit 0) and case 7 (exit 0) fail. Evidence: `green()` at `suite-mark.selftest.mjs:51-56` records the edited `src/app.js` (`repo()` line 39); `onlyTests()` at `suite-mark.mjs:778-788` puts every non-test path that changed since the mark into `other`. Suggestion: for cases 6 and 7, say "no reset of `src/app.js` (the mark holds it), or reset it before `green(r)`".
- [Tests / answers] Cases 6 and 7 do not say "Same answers". Without the list, case 6 exits 0 and case 7 exits 1, which is the "without the feature" result. Suggestion: add "Same answers" to both.
- [Tests / guard] Case 5 ("an in-list file that is also end to end stays out") passes also without the feature: `E2E_PART_RE` already removes the file (`suite-mark.mjs:83`, `:383`). It is a guard for the "narrows, does not widen" rule, and it fails only when an implementation ORs the list in. Suggestion: label it a guard, as the plan does for the `--only tests` control.
- [Example value] Step 11 adds `"unitTestFiles": ["^src/.*\\.spec\\.ts$"]` to `bootstrap.example.json`. But the example's "Test (one file)" row is Vitest (`bootstrap.example.json:24` `"testScoped": "pnpm exec vitest run <file>"`). The default Vitest include finds both `.test.` and `.spec.` files. A reader who copies the example may leave runnable tests out of the scope. Codex round 2 made the same point. Suggestion: use `"^src/.*\\.(test|spec)\\.ts$"`, or use the Jest example only in the checklist row.
- [Docs] The contracts row (Step 9) says "`scope full`, `scope full --only tests` and `flaky full` read them". The header comment sentence (Step 5) goes into "the `scope` and `flaky` paragraphs". Also say in the header that a deleted test-shaped file outside the list is no longer exempt (it scopes the tests that reach it, else `no test:`). The current text at `suite-mark.mjs:716-717` ("a deleted test file needs none") becomes partly untrue. Suggestion: update the `scopedTests()` doc comment (`suite-mark.mjs:713-719`) and the `testsOf()` doc comment ("none for a deleted test file", `:655-656`) to "a deleted unit test file (by the list)".
- [Steps] Steps 2 and 3 both change `isUnitTestPath()`: Step 2 inlines the list check, and Step 3 replaces it with `inUnitList()`. This is harmless but redundant. Suggestion: Step 2 adds `inUnitList()` at module level (it is used in `testsOf()` and in `scopedTests()`, so it cannot live inside `testsOf()`).

### Edge cases the plan should address

- An empty list `unitTestFiles: []`: `inUnitList()` returns true, so the behaviour is the same as a missing key. Add one assert, for example `isUnitTestPath('test/live/a.live-spec.ts', [], [])` is true, or a scope run with `[]` that gives 3 test files. Codex round 2 asked for the same assert.
- A list that matches no existing test file (a wrong pattern): every changed source file goes to `no test:`, and `scope full` prints `scoped: 0 test files`. The skills then run nothing for that change. This is the safe-but-silent side of the "narrows" rule. Add one sentence to the checklist row: "check the pattern against the runner's own list (for example `jest --listTests`)".
- A runner that prints a failed file by a path relative to its `rootDir` (Jest `rootDir: src` prints `orders/orders.service.spec.ts`). `normalizeFailed()` still finds it by its path end within the narrowed `testFiles` (`suite-mark.mjs:814-815`). No change is needed, but the narrowed list makes a unique path end more likely. This is fine.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`e2ePathsOf`/`unitPathsOf`/`pathsOf`/`answersList` `suite-mark.mjs:308-364`; `isUnitTestPath` `:382`; `testsOf` `:662`, deleted-test branch `:700`; `scopedTests` `noTest` exemption `:741`; `helperTests` `:755`; `onlyTests` `:778`; `flakyFiles` `:823`; `render.mjs:268` loop; `bootstrap-project-check-slots.test.mjs:539-544`; `contracts.md:273`; `checklist.md:84` and `:21`; `bootstrap.example.json:191`; template `skill-2-implement/SKILL.md:38`; `suite-mark-graph.test.mjs:14`)
- [x] Reference implementation mirrored, deviations justified (AND vs AND NOT, explained)
- [x] Breaking changes for changed symbols listed (consumer search done: `isUnitTestPath`/`testsOf` only in suite-mark, its selftests and `test/suite-mark-graph.test.mjs`; `flakyFiles` in both `codex-step.mjs` copies at `:494`; `normalizeFailed`/`TEST_FILE_RE` in the two dashboard files)
- [x] Wiring & registration matches the code (no new wiring; `SUITE_MARK_RULE` at `render.mjs:536` is unchanged)
- [x] Scope stays inside the goal; no open decision is taken silently (the parent's only open decision is child 3)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: n/a (no endpoint); the render validation covers each error class
- [x] Restart after dashboard changes respected (listed under Open items)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (optional key; no key = today's behaviour)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` at `.claude/settings.json:38`, `Bash(grep *)` at `:25`; no deny rule matches; `check-slot.mjs one` takes several files, `check-slot.mjs:149`)

```
Update the plan at .plans/20261215-120100-unit-test-discovery.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In Tests -> Unit tests and Step 6, say that the answers file goes into the base commit: scopeRepo({ ...files, [ANSWERS]: JSON.stringify({ pipeline: { unitTestFiles: [...] } }) }). An answers file written after scopeRepo() is an untracked changed path, and case 1 then prints "(2 changed files)" and "no test: .claude/bootstrap.json". (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs:508, :29-38)
2. In case 2, say "a second scopeRepo() with the same four files and no answers file; put src/app.js back, then editOrders(r)". Do not reuse the case-1 repo: a deleted answers file adds a changed path. (evidence: suite-mark.mjs:399-410)
3. In cases 6 and 7 (--only tests), add "Same answers", and say that src/app.js is not put back after green(r) (or is put back before it). A reset after green(r) puts src/app.js on the "not only test files:" line and breaks both exit-0 asserts. (evidence: suite-mark.selftest.mjs:39, :51-56; suite-mark.mjs:778-788)
4. Label case 5 (in-list e2e file) as a guard that also passes without the feature. (evidence: suite-mark.mjs:83, :383)
5. In Step 11, use an example value that matches the example's Vitest row, for example "^src/.*\\.(test|spec)\\.ts$". (evidence: skills/bootstrap-project/references/bootstrap.example.json:24)
6. In Steps 3-4, also update the doc comments of testsOf() ("none for a deleted test file") and scopedTests() ("a deleted test file needs none") to "a deleted unit test file (in the list, when it is set)". Make inUnitList() a module-level function, because scopedTests() uses it too. (evidence: suite-mark.mjs:655-656, :716-717)

ADD THESE EDGE CASES:
- unitTestFiles: [] behaves as a missing key (one assert: isUnitTestPath('test/live/a.live-spec.ts', [], []) is true).
- A list that matches no test file gives "scoped: 0 test files" and every changed file on "no test:". In the checklist row, say "check the pattern against the runner's own list (for example jest --listTests)".

Do not change anything the validation did not flag.
```
