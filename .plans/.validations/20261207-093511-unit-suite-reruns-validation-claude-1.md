**Validation round:** 1

## Plan validation: 20261207-093511-unit-suite-reruns.md

**Verdict:** NEEDS REWORK

TLDR: The `suite-mark.mjs` part (`covers full`, `suitePathsOf()`, `checkParams()`) is sound and mirrors plan 2 well. The `check full` exit 0 reuse after a merge that brought commits is also sound: `changedEntries()` counts every file the merge brought. The problem is the scoped-test rule. It uses `git grep`, and no headless run allows that command (render.mjs leaves it out on purpose), so the step ends as BLOCKED. In TypeScript projects the base-name grep misses the importers and often the file's own spec. In verify, "the files of the change" comes out empty because nothing is committed yet. And ship keeps a sentence that says a retry never reuses "Test (full)".

### Blocking issues

- [Commands / headless allow] The scoped rule runs `git grep -l -F -- <base name>`. No allow rule matches `git grep`: none in `.claude/settings.json` (allow list lines 8–44 have only `git diff*`, `grep *` …), none in `RUN_EXTRA_ALLOW` (`.claude/scripts/auto-pipeline.sh:71`), and none in the fixed run rules (`auto-pipeline.sh:301-327`). The rendered project settings leave it out on purpose: `skills/bootstrap-project/scripts/render.mjs:543` ("No grep: git grep -O starts a program") and `:615` ("No git grep rule: git grep -O starts a program"). — Plan Decisions line 33 and Steps 4 and 5. — Every unattended run that reaches the scoped branch asks for permission and ends BLOCKED. This happens in every project. — Fix: do not add a `git grep` rule. Let `suite-mark.mjs` pick the test files (a new `covers full` output section or a `scoped full` subcommand, Node built-ins only, testable in the self-test). Or use plain `grep -rlF -- <name> <test folders>`, which `Bash(grep *)` allows.

- [Scoped rule: wrong selection] "Its test files = … the test files that name its base name" matches the full base name, extension included (`utils.ts`, `SKILL.md`). Two problems follow:
  - (a) Too few tests. In TS/JS projects, imports usually leave out the extension (`from './utils'`), so a grep for `utils.ts` misses every importer and often the file's own `utils.spec.ts`. The scoped run then tests nothing, and the plan's own deviation note warns against that ("a unit-suite skip with no test at all would leave review fixes untested", plan line 62). The parent's audit projects are such api/web projects (parent line 13).
  - (b) Too many tests for common names. In this repo, `SKILL.md` appears in 7 test files (`grep -rlF SKILL.md` over test/ and apps/*/test: bootstrap-collect-run, merge-parent-skill, browser-usability-profile, bootstrap-upgrade-run, bootstrap-project, apps/dashboard/test/dashboard.test.mjs, contracts-jump). One of them is the slow `dashboard.test.mjs`. So example step 2 (plan line 18: "only `node --test test/bootstrap-project.test.mjs`") is wrong for this repo.

  "Kept only the test files" is not defined for a generic template. — Fix: match the stem (base name without extension) as a path segment. Define a test file (for example the repo's "Test (one file)" pattern, or `*.test.*`, `*.spec.*`, `*_test.*`, `test_*.*`, `*.selftest.*`). Add a cap: more than N test files, or 0 test files for a changed source file → run "Test (full)". Put this logic in the script with self-tests (hard rule "Tests for logic changes"), not in prose.

- [Scoped rule: empty set in verify] "The files of the change (`git diff --name-only origin/<base>...HEAD`)" compares commits only. In verify and in the decision-sheet Test gate, the work is not committed yet. Evidence: `skill-auto-pipeline/SKILL.md:107` ("It commits nothing"), and PR #70's Resume line says "the work of finished phases is uncommitted until the Commit phase". New test files are also untracked. So the set is empty, or holds only the plan commit, exactly where the plan says it applies (example step 2, Unit-suite gate (b)). — Fix: take the files of the change from the working tree against the merge base, untracked files included. `suite-mark.mjs` already computes this: `changedPaths(root, mark.base)` (suite-mark.mjs:91-96). Let the script print or use it.

- [Discrepancy / self-contradiction in skill-5-ship] Step 5 drops the "a retry never reuses Test (full)" limit (`skill-5-ship/SKILL.md:139`). But it does not change the "After a merge that brought commits" paragraph, which says "in that retry case, the "Test (full)" reuse of the paragraph above does not apply" (`skill-5-ship/SKILL.md:141`; PR #70 keeps this sentence, diff line 2111). The rendered ship then holds two opposite rules for a retry. `test/bootstrap-project.test.mjs:2293` (`'a retry never reuses "Test (full)"'`) and `:2314` (`'the "Test (full)" reuse of the paragraph above does not apply'`) assert the old text, and Breaking changes does not list them. — Fix: in Step 5, rewrite that sentence (the retry follows the unit flow; only the BLOCKED rule for a changed tracked file stays). List both assertions in Breaking changes and Step 8.

### Non-blocking concerns

- [Breaking changes: tests not listed] `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs:579-586` ("covers takes only the suite e2e …") asserts `covers full` → usage exit 2 (line 583). It must change. `test/bootstrap-project.test.mjs:2210-2245` asserts the regression-gate text (`between(pipe, 'is the regression gate', 'Run every command in the plan')`: "Exit 1 or 2 → run it once", start/record) and the item 5.5 texts that Step 4 moves into the new paragraph. Name both in Breaking changes and Steps 2 and 8.
- [Soundness: confirmed] `check full` exit 0 after a merge that brought commits is sound. `changedEntries()` (suite-mark.mjs:195-204) checks every path of `git diff <mark.base>` against the work tree plus the mark's files. A file the merge brought differs from `baseEntry(mark.base)` or from the mark, so it counts. Only `.plans/`, `changelog.d/` and the masked version field are left out (`ignored()`, line 71). The suite-marks plan says the same (`.plans/done/20261201-163115-suite-marks.md:58`), and the d614df24 report line 44 shows the case: only `.plans/` files merged, check unchanged. One limit remains: a test that reads `changelog.d/` or `.plans/` of the repo is not covered (this repo: `test/old-paths.test.mjs:31` leaves them out). That is plan 1's accepted rule. The plan calls it "changes no result", which is slightly too strong.
- [Edge: zero test files] The rule says "a file with no test is named in the Timeline line" and then "Green → scoped — <n> test files". With n = 0, the gate passes with no test. State that 0 test files → run "Test (full)" (or the cap rule above).
- [Edge: large merge] After a merge of many base commits, `covers full` can list hundreds of paths. With one bare grep per path and one "Test (one file)" call per test, this can take longer than the full suite. Add a cap that falls back to the full run.
- [Scope / plan verification] The "Run every command in the plan's How to verify" bullet: a plan that names `npm test` on purpose gets a scoped run in its place. Say this in the Decisions, or keep the full run for an explicit plan command.
- [Parallel plan] `.plans/20261206-153317-check-slots.md` (open, same `Waits for` on handoff-default) edits the same paragraphs: the auto-pipeline "Run every command" line and item 5.5, ship Step 3's first paragraph, skill-6-finish item 8, contracts.md, checklist.md, bootstrap.example.json, and render.mjs `usageRows` (its lines 101-114, 154). Name it in Context and say which one merges first.
- [Placement] A run procedure inside `## Report protocol` is out of place. PR #70 also puts `## Fresh sessions` before it. A short own section (`## Unit-suite gate`) before `## Phases` is easier for the model to find and for the test to cut with `between()`.
- [Docs / parent] Affected files does not list `docs/roadmap.md` (line 37 names the plans of Pipeline diet 2; after #70: "Four plans … plan 4 … is built") or the parent's item 5 move to `.plans/done/`, as #70 did for plan 4. The owner decision "2A, 2026-12-07" is only in this plan. Add a "Decisions taken by the owner (2026-12-07)" line in the parent (the parent's working-tree change is uncommitted).
- [AGENTS.md row before upgrade] Step 3 edits the root AGENTS.md row to `covers <e2e|full>`. This repo's own `.claude/scripts/suite-mark.mjs` still refuses `full` until the bootstrap upgrade (step 10), so until then the row describes a command that fails here. Name it in step 10, or leave the row to the upgrade render.
- [Example values] "2 min, not 35", "178 pass" and "(11 files)" are illustrations with no measurement. Mark them as examples.

### Edge cases the plan should address

- A changed file with no test and no importer (0 test files) → the scoped run must not pass empty.
- A changed file whose stem is generic (`index.ts`, `SKILL.md`, `README.md`) → the cap or fallback to "Test (full)".
- Imports with no extension (`./utils`) and test files named by the stem (`utils.spec.ts`) → the stem match.
- New untracked test files and uncommitted review fixes in verify → part of the scoped set.
- A deleted changed file → its old importers still name it, so the scoped set runs them; say this.
- A scoped run fails, a fix follows, the gate runs again → the failure budget counts both runs, and the next gate still compares with the last full mark.
- A ship retry with a valid mark recorded after the merge → reuse (consistent with the corrected retry sentence).

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (all exist; the retry sentence of ship :141 is missed)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done) (selftest :583, bootstrap test :2210-2245, :2293, :2314 missing)
- [x] Wiring & registration matches the code (SUITE_MARK_RULE render.mjs:474, settings.json:34, RUN_EXTRA_ALLOW cover `covers full`)
- [x] Scope stays inside the goal; no open decision is taken silently (flaky-rerun decision left open, parent line 55)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no endpoint)
- [x] Restart after dashboard changes respected (no apps/dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the test-file selection is logic, but it lives only in skill prose and has no test)
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (the How to verify commands are fine: `node --test*`, `grep *`, `changelog-validate.mjs*`, `npm test*`; but the run procedure's `git grep` has no allow rule)

```
Update the plan at .plans/20261207-093511-unit-suite-reruns.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Remove `git grep` from the scoped rule. No headless run allows it, and render.mjs leaves it out on purpose ("git grep -O starts a program"). Let suite-mark.mjs pick the scoped test files (Node built-ins, with self-tests), or use plain `grep -rlF -- <name> <test folders>` (allowed by `Bash(grep *)`). (evidence: skills/bootstrap-project/scripts/render.mjs:543, :615; .claude/settings.json allow list; .claude/scripts/auto-pipeline.sh:71)
2. Make the test-file selection exact. Match the stem (base name without extension) so that `./utils` imports and `utils.spec.ts` are found. Define what a test file is. Add a cap and a fallback to "Test (full)" when too many test files match, or when a changed source file has 0 test files. Fix example step 2: `SKILL.md` appears in 7 test files of this repo, among them apps/dashboard/test/dashboard.test.mjs. (evidence: plan lines 18, 33, 62; grep -rlF SKILL.md over test/ and apps/*/test)
3. Take "the files of the change" from the working tree against the merge base, with untracked files (for example from suite-mark.mjs changedPaths(root, mark.base)), not from `git diff --name-only origin/<base>...HEAD`. Verify and the decision-sheet Test gate run before the commit. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:107 "It commits nothing"; suite-mark.mjs:91-96)
4. In Step 5, also rewrite the sentence of "After a merge that brought commits" that says "in that retry case, the "Test (full)" reuse of the paragraph above does not apply", so the retry follows the unit flow. List the assertions at test/bootstrap-project.test.mjs:2293 and :2314 in Breaking changes and Step 8. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:139, :141)

SHOULD FIX:
1. List the self-test at suite-mark.selftest.mjs:579-586 (line 583 asserts `covers full` → usage) and the test at test/bootstrap-project.test.mjs:2210-2245 (regression gate and item 5.5 texts) in Breaking changes, Step 2 and Step 8.
2. Name the open plan .plans/20261206-153317-check-slots.md in Context (it edits the same paragraphs) and say which one merges first.
3. Put the Unit-suite gate in its own section before `## Phases`, not inside `## Report protocol`.
4. Add docs/roadmap.md (Pipeline diet 2 line, plan 5) and the parent plan's item 5 to Affected files. Record the 2026-12-07 owner decision in the parent.
5. Say how the "Run every command in the plan's How to verify" bullet treats an explicit "Test (full)" command (scoped or full).
6. Say that the root AGENTS.md row describes a command that this repo's own .claude/scripts/suite-mark.mjs only accepts after the bootstrap upgrade (step 10).
7. Soften "changes no result" for the `check full` exit 0 reuse: tests that read changelog.d/ or .plans/ are not counted (plan 1's rule).

ADD THESE EDGE CASES:
- 0 test files found for a changed source file → run "Test (full)".
- A generic stem (index.ts, SKILL.md, README.md) or a large merge → cap, then "Test (full)".
- Imports with no extension and stem-named spec files.
- Uncommitted review fixes and new untracked test files in verify.
- A deleted changed file (its old importers still run).
- A failed scoped run, a fix, and the gate again (failure budget; the comparison stays with the last full mark).

Do not change anything the validation did not flag.
```
