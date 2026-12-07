**Validation round:** 2

## Plan validation: 20261207-093511-unit-suite-reruns.md

**Verdict:** NEEDS REWORK

The round 1 design holds: the selection lives in `suite-mark.mjs`, needs only Node built-ins and `git ls-files`, and uses no new allow rule. Four points would still give broken or wrong work if the plan is built as written. Each one has a small fix inside the plan, and none needs a redesign.

### Blocking issues

- [Discrepancy / Docs] The new Commands row `` `node .claude/scripts/suite-mark.mjs covers <e2e|full> --report <report .md>` `` puts a `|` inside a Markdown table cell. — `skills/bootstrap-project/scripts/render.mjs:603` (the row), `test/bootstrap-project.test.mjs:2141-2142` (`// exactly two cells: no "|" inside a cell`, `assert.equal(row.split('|').length, 4, row)`), and `render.mjs:730-731`, which escapes `|` in other rendered cells for this reason. — In GFM, a pipe inside a code span still splits the cell, so the AGENTS.md and README.md Commands table of every upgraded project breaks. The existing test fails, and step 8 cannot "update" it without dropping the guard. The same text appears in step 7 (the `checklist.md:21` table row "names `covers <e2e|full>`"). — Fix: write the row as `covers <suite>`, with `<suite>` explained as "e2e or full" in words, or as two rows (`covers e2e`, `covers full`). Then fix the five-rows count in `checklist.md:75` and `SUITE_MARK_ROWS` to match. Use the same wording in the `checklist.md` row. `USAGE` in the script can keep `<e2e|full>`, because it is not a table.

- [Tests / implementability] As written, the self-test cases contradict the plan's own selection rule and the shared fixture. — Plan Tests §Unit tests vs the Decisions rule ("A key shorter than 3 characters finds no test"; "half or more of all test files" → `too many tests`). The fixture `repo()` (`suite-mark.selftest.mjs:29-41`) always holds `src/app.test.js`, and the work branch always edits `src/app.js`. The contradictions:
  - Case 1: `src/feature/a.js` has the key `a` (1 char), so the rule gives `no test: src/feature/a.js`, exit 1, not exit 0.
  - The folder-key case: `skills/x/SKILL.md` gives the key `x` (1 char), which is again `no test`.
  - Case 1 also has `src/app.js` in the scope (an uncommitted change against the base), whose key `app` finds `src/app.test.js`. The list then has 2 files, not `scoped: 1 test files`.
  - With only 2 test files in the repo, 2 of 2 is "too many tests", so exit 1.

  — The implementer must break either the rule or the tests. Both outcomes are wrong work. — Fix:
  - Use names of 3 or more characters (`src/feature/orders.js`, `skills/alpha/SKILL.md` and `skills/beta/SKILL.md`, `old`, and so on).
  - State that the `covers full` fixture adds enough unrelated test files (for example 8 `test/filler-<n>.test.js` that name nothing of the change), so the half rule does not trigger.
  - State the expected list and count including `src/app.test.js`, or make the fixture's base edit an ignored or `.plans/` path.
  - Add a case for a short key (a changed `src/ab.js` → `no test: src/ab.js`).

- [Edge case / Wiring] Ship's "Test (full)" is not wrapped in `start` / `record`, and no step adds it. Example steps 3 and 4 depend on that wrapping. — `grep -rn "suite-mark.mjs start" skills/bootstrap-project/templates` finds it only in `skill-3-test/SKILL.md:161,164` and `skill-auto-pipeline/SKILL.md:130,133,235,238`. It is not in `skill-5-ship/SKILL.md` Step 3 (`:139`, `:148`). — Example step 3 says ship's full run is "wrapped in `start` / `record`", and step 4 then needs finish's `check full` to print `unchanged since 01:10`. Step 5 only says "any other exit → run 'Test (full)'". If nothing records a mark after ship's merge, finish's `check full` compares with the old regression-gate mark. The merged files (`router.mjs`) then count as changed, `covers full` exits 1, and the full suite runs again. That is the third or fourth full run that the Goal removes. In d614df24 the model wrapped ship's run without being told (`.plans/auto-runs/20261206-151536-handoff-default.md:39`, local), but the template does not ask for it. — Fix: in step 5, the unit flow's full branch is "run 'Test (full)' wrapped in `start` / `record` as the `## Unit-suite gate` (c) says (read that section of `skill-auto-pipeline`)", or copy the `@@IF HAS_VERSION_BUMP@@` / `@@IFNOT@@` start sentences into ship. Add a `bootstrap-project` assertion that ship's unit flow names `start full` and `record full`, and that both render forms carry `--version-file` correctly.

- [Global rules / edge case] `TEST_FILE_RE` = `/(^|\/)__tests__\/|[._-](test|spec)\.[^/]+$/` also matches end-to-end specs. Examples are Playwright `e2e/*.spec.ts` and NestJS `test/app.e2e-spec.ts` (`-spec.ts`). The scoped unit run then passes those files to "Test (one file)" (the unit runner). — Plan §Decisions selection rule and step 4(b). `checklist.md:74` says `pipeline.e2ePaths` already lists "the end-to-end test folder". — In a project with an end-to-end suite, the scoped gate runs e2e specs without their services or config, or the unit runner reports "no tests found". The gate fails and counts toward the failure budget, which can end in a FAILED run. The `n` of the half rule also counts files that the unit suite never runs. This template reaches every project through the bootstrap upgrade. — Fix: a test file that matches a `pipeline.e2ePaths` pattern, or that has an `e2e` path segment or name part (`/(^|[/._-])e2e([/._-]|$)/`), is not a unit test file. It is not selected and not counted in `n`. Add a self-test: `e2e/orders.spec.js` that names the changed file is not listed.

### Non-blocking concerns

- [Precision] "when another file in the scope's tree (`git ls-files`) has the same base name" is not clear. Say that it means all tracked files plus untracked files that are not ignored (the same list as the test files), not the scope paths. Also say what happens at the repo root: a root `AGENTS.md` or `README.md` has no parent folder, so its key is empty, which is `no test`, which runs the full suite. That is safe, but it should be written down, because in this repo many merges touch the root `AGENTS.md`.
- [Precision] A deleted test file: the self-test says "a deleted test file is not listed", but it gives no exit code. Under the rule, a deleted test file is a must-test path whose "tests" is itself, and it does not exist, so the result is `no test`, exit 1. Choose one rule and state the exit code. Recommended: a deleted test file needs no test (nothing can run), so it is skipped and the exit is 0.
- [Precision] Say whether `covers full` treats an unknown submodule (`ALWAYS_CHANGED`) as `covered`, as `covers e2e` does (`suite-mark.mjs:356-358`). Say also whether the substring match is case-sensitive.
- [Edge case] Scope paths = `changedPaths()` without the ignored paths. That keeps a version file whose only change is the version (Step 3.5 raises it before finish part 3). Its key `package` can push the set over the half rule, which runs the full suite. Leave out of the scope a path whose `entryOf()` equals its `baseEntry()` (the version-masked compare), or say that this is accepted.
- [Breaking changes, incomplete] `test/bootstrap-project.test.mjs:2318-2319` (the merge-recipe order list) asserts `'- "Test (full)".'`, and step 5 changes that bullet. `:2292` asserts `'after a merge that printed "Already up to date" (Step 2) and with no `<merge>`'` in the reuse paragraph, and step 5 rewrites that opening. `:2267` and `:2282` assert the "One exception" sentence. Name these lines in Breaking changes.
- [Consistency] Ship Step 3 `:134` "One exception: a suite that `suite-mark.mjs check` reports unchanged after an 'Already up to date' merge" stays, while the new "A third:" sentence says the same for `check full` after either merge outcome. Rewrite the first exception, or say that it now covers only the interactive or e2e case. In step 5, also say that the reuse paragraph's opening condition ("after a merge that printed 'Already up to date' (Step 2)") is rewritten for "Test (full)", not only the bracket.
- [Consistency] `skill-auto-pipeline/SKILL.md:136` ("Run every command…") says the e2e run is "wrapped in `start` and `record` as in the regression gate". After step 4 the regression gate no longer holds those sentences. Point that text to `## Unit-suite gate` (c).
- [Discrepancy] Step 7 and Affected files say the `contracts.md` "`suite-mark.mjs` text names `covers <e2e|full>`". `contracts.md` has no separate suite-mark text: only the `pipeline.e2ePaths[]` row at `:145` names `covers e2e`. Name the row that is meant.
- [Precision] The start-line count note ("with one gate section it is 1, plus the one of the `@@IFNOT HAS_VERSION_BUMP@@` twin") is confusing. A rendered skill holds only one twin, so `startOf(def.repo, 'skill-auto-pipeline').length` becomes 1. Write "becomes 1".
- [Imports] `existsSync` is not imported in `suite-mark.mjs:31`. Step 2 should add it, and the Hard rules line should say "only Node built-ins" rather than list two modules (the file also uses `node:crypto`, `node:path`, `node:url`, `node:util`, `node:process`, `node:console`).
- [Tests that pass without the feature] "A merge that brought only `.plans/x.md` → `check full` exit 0" and "`e2ePathsOf()` still returns the e2e list" pass on today's script. They are fine as guards, but idea (2) is proven only by the rendered-text assertions on ship. Say so, or drop the claim "Proves the reuse of idea (2)".
- [Scope of TEST_FILE_RE] Python `test_*.py`, Java `*Test.java` and `tests/` folders are not matched. In those projects every must-test path gets `no test`, which runs the full suite. That is safe, but write it in the `contracts.md` text so that an owner who sets `fullPaths` there knows it gives nothing.
- [Precision] Step 4(b) "one call, or one per file when the row takes one file": the model cannot tell from `node --test <file>` whether the row takes several files. Say "one call with all files; when that call exits with a usage error, one call per file".

### Edge cases the plan should address

- A changed path at the repo root whose base name is not unique (`AGENTS.md`, `README.md`): the empty folder key gives `no test`, which runs the full suite. This matters because most merges in this repo touch these files.
- A deleted test file and a deleted helper: the exit code must be defined.
- End-to-end spec files that `TEST_FILE_RE` matches: they must not reach the unit runner.
- A version-only change of the version file in the scope paths.
- A must-test path that is a submodule whose content is not known: `covered`, as in e2e.
- A test file path with spaces in the printed list: the gate must quote it in the bare command.
- A second fix round after a scoped pass: the must-test set grows against the same full mark, so the half rule may switch to a full run. That is expected and could be written in the gate text.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (contracts.md "suite-mark text" does not exist; the row text breaks the table)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done) (missing `test/bootstrap-project.test.mjs:2142`, `:2292`, `:2318-2319`)
- [ ] Wiring & registration matches the code (ship's full run has no `start` / `record`)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [ ] Global rules affect every project respected (e2e specs are picked as unit tests in other projects)
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the self-test cases contradict the rule)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`node --test*`, `grep *`, `node .claude/scripts/changelog-validate.mjs*`, `npm test*` in `.claude/settings.json`; no deny rule matches)

```
Update the plan at .plans/20261207-093511-unit-suite-reruns.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Remove the "|" from every Markdown table cell that the plan adds: write the Commands row "Suite mark: covers (pipeline runs)" as `node .claude/scripts/suite-mark.mjs covers <suite> --report <report .md>` with "(e2e or full)" in words, or as two rows; use the same wording in the checklist.md suite-mark row; fix the row count in checklist.md:75 and SUITE_MARK_ROWS if you add a row. USAGE in the script may keep <e2e|full>. (evidence: test/bootstrap-project.test.mjs:2141-2142, render.mjs:603, render.mjs:730)
2. Rewrite the covers full self-test cases so they match the rule and the shared fixture: use names of 3+ characters (src/feature/orders.js, skills/alpha/SKILL.md and skills/beta/SKILL.md); add enough unrelated filler test files that the half rule does not trigger; account for the fixture's edited src/app.js and src/app.test.js in the expected list and count (or exclude them); add a case for a key shorter than 3 characters → "no test". (evidence: suite-mark.selftest.mjs:29-41; plan Decisions selection rule)
3. In step 5, wrap ship's unit-flow full run in `start full` / `record full` (as the Unit-suite gate (c) says, with the HAS_VERSION_BUMP twins), so finish's `check full` can reuse it; add a bootstrap-project assertion for it. (evidence: skill-5-ship/SKILL.md:139,148 have no start/record; plan example steps 3-4)
4. Exclude end-to-end test files from the unit test file set and from n: a test file that matches a pipeline.e2ePaths pattern or has an "e2e" path segment or name part (/(^|[/._-])e2e([/._-]|$)/) is not selected; add a self-test with e2e/orders.spec.js. (evidence: plan TEST_FILE_RE; checklist.md:74)

SHOULD FIX:
1. Define the base-name uniqueness list (all tracked plus untracked, not ignored files) and the root-level case (no parent folder → empty key → no test). (evidence: plan Decisions selection rule)
2. Give the exit code for a deleted test file (recommended: skipped, no "no test", exit 0). (evidence: plan Tests "a deleted test file is not listed")
3. State that covers full treats ALWAYS_CHANGED submodules as covered, as covers e2e does, and whether the key match is case-sensitive. (evidence: suite-mark.mjs:356-358)
4. Leave out of the scope paths a path whose entry equals its base entry (a version-only raise), or state that this is accepted. (evidence: suite-mark.mjs:91-96, :195-204)
5. Add test/bootstrap-project.test.mjs:2267, :2282, :2292 and :2318-2319 to Breaking changes. (evidence: those lines)
6. Rewrite ship's "One exception" sentence and the reuse paragraph's opening condition for "Test (full)", not only the bracket. (evidence: skill-5-ship/SKILL.md:134, :139)
7. Point "wrapped in start and record as in the regression gate" in the "Run every command" bullet to the Unit-suite gate (c). (evidence: skill-auto-pipeline/SKILL.md:136)
8. Fix step 7: contracts.md has no separate suite-mark text; name the pipeline.e2ePaths[] row or drop the item. (evidence: contracts.md:145)
9. Write "the start-line count becomes 1" in Breaking changes. (evidence: test/bootstrap-project.test.mjs:2204)
10. Add existsSync to the node:fs import in step 2; reword the Hard rules line to "only Node built-ins". (evidence: suite-mark.mjs:31)
11. Say in contracts.md that TEST_FILE_RE does not match test_*.py, *Test.java or tests/ folders, so fullPaths gives no scoped runs there.
12. Step 4(b): one call with all files; one per file only when that call fails with a usage error.

ADD THESE EDGE CASES:
- Root-level non-unique base names (AGENTS.md, README.md) → full run
- Deleted test file and deleted helper → defined exit code
- e2e spec files never reach the unit runner
- Version-only change of the version file in the scope
- Unknown submodule → covered
- Test file paths with spaces → quoted in the bare command
- A growing must-test set across fix rounds can switch to a full run (expected)

Do not change anything the validation did not flag.
```
