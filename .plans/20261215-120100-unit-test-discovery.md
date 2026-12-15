# Plan: Unit test files that the runner finds

- **Base**: main
- **Parent**: `.plans/20261215-120000-codex-test-fallbacks-parent.md`
- **Lane**: full (off: pipeline.fastLane is not set)
- **Tickets**: #310
- **Sprint**: pipeline-diet-3b

## Goal

`suite-mark.mjs` counts a file as a unit test only when the project's "Test (one file)" row can run it. A new optional answer `pipeline.unitTestFiles` in `.claude/bootstrap.json` lists the test files that the unit runner finds, as regular expressions. When it is set, `scope full`, `flaky full` and `scope full --only tests` use it. When it is not set, the behaviour stays as today.

This is child 1 of the parent plan (problem 2). It stops shards that hold only files the runner never runs and that fail with "No tests found". The Claude test session and the Codex test step both use `scope full`, so both gain.

Example, end to end (made-up project, Jest with `rootDir: src` and `testRegex: .spec.ts$`):

1. The project has `src/orders/orders.service.ts`, `src/orders/orders.service.spec.ts`, `test/live/orders.live-spec.ts` and `scripts/orders-check.test.mjs`. All three test files import the service.
2. A plan changes `src/orders/orders.service.ts`.
3. Today: `node .claude/scripts/suite-mark.mjs scope full --base origin/main` prints `scoped: 3 test files (1 changed files)` and the three test files. `check-slot.mjs one` gives Jest a shard with `test/live/orders.live-spec.ts`; Jest prints "No tests found" and exits 1. The Codex test step writes `- failed:` and falls back to Claude.
4. After this plan, with `"unitTestFiles": ["^src/.*\\.spec\\.ts$"]`: the same command prints `scoped: 1 test files (1 changed files)` and only `src/orders/orders.service.spec.ts`. The shard passes.

## Context

- Parent plan sections: `## Findings (2026-12-15)` row 2, `## Child plans in order` item 1.
- Decisions taken for this plan: None asked. The owner prefers that technical choices are taken by the lead. The lead decisions are below.
- Open decisions this plan does not take: the parent's open decision for child 3.
- Lead decisions:
  - **An include list, not an exclude list.** Runners find tests with an include rule (Jest `testRegex` or `testMatch` with `rootDir`, Vitest `include`, the globs of `node --test`, pytest `testpaths`). An include list copies that rule, and a new kind of file that the runner does not find stays out by itself. An exclude list must grow with each new kind.
  - **The list narrows; it does not widen.** A unit test file must still have a test-file name (`TEST_FILE_RE`, `TEST_EXT_RE`), must not be end to end, and must match one pattern of the list. So a wrong pattern can never add a source file as a test.
  - **The name `unitTestFiles`.** `pipeline.unitPaths` already exists and means "the paths the unit suite covers" (source, config, lockfiles). The new name says "test files".
  - **A changed file that is test-shaped but not in the list** is treated like any other file of the change: the scope finds the unit tests that reach it, else it goes on the `no test:` line. This holds also when the file is deleted: the "a deleted test needs no test" rule of `testsOf()` and `scopedTests()` applies only to a deleted file that matches the list (or to any deleted test-shaped file when there is no list, as today). So a deleted out-of-list helper still scopes the in-list tests that import it. `--only tests` counts such a file as "not only test files" (the safe side: the full suite runs).
  - **`pipeline.unitTestFiles: null`** gives `[]` in `suite-mark.mjs` and an error in `render.mjs`, the same as `e2ePaths` and `unitPaths` today.
  - **Only the templates change.** The repo's own copies (`.claude/scripts/suite-mark.mjs`, `.claude/scripts/suite-mark.selftest.mjs`, `.claude/skills/skill-2-implement/SKILL.md`) are not edited by this plan. `/bootstrap-project --upgrade` renders them after the merge, as the plan `.plans/done/20261212-234102-scope-since-green-run.md` did. A headless run cannot write `.claude/`. The run report lists `/bootstrap-project --upgrade` for this repo under Open items.
- The planned `.plans/20261213-002653-bootstrap-suggest-values.md` also edits `skills/bootstrap-project/references/checklist.md` and `skills/bootstrap-project/scripts/render.mjs`. Different rows and functions: the two plans can run in parallel; the second to merge runs `/merge-parent`.

## Hard rules

- **Restart after dashboard changes.** Applies: the dashboard imports the template `suite-mark.mjs` (`apps/dashboard/features/test-line/branch-suite-core.mjs` imports `normalizeFailed`, `apps/dashboard/features/test-line/branch-suite.mjs` imports `TEST_FILE_RE`). Neither symbol changes, but the run report lists `npm run restart` under Open items (the run is in a worktree and does not restart). How to verify runs the tests of both files.
- **No npm dependencies.** Kept: the change uses `RegExp` and the existing helpers of `suite-mark.mjs`; no package.
- **Public repo: no private data.** Kept: the tests and the docs use made-up paths (`src/orders/…`, `test/live/…`). The templates stay generic; each project gets its value from the interview.
- **Global rules affect every project.** The templates under `skills/bootstrap-project/` reach every project at its next upgrade. The new key is optional, and with no key the behaviour is the same as today, so an upgrade changes nothing until the key is set. The one new sentence in `skill-2-implement` is short and generic.
- **Never stop processes by name.** Not touched: no process starts or stops.
- **Tests for logic changes.** Kept: new cases in the template `suite-mark.selftest.mjs` (run by `test/bootstrap-project-pipeline-skill.test.mjs` and by its own row) and in `test/bootstrap-project-check-slots.test.mjs` for the render validation.
- **Docs: current state only.** Kept: one new row in `references/contracts.md` and in `references/checklist.md`, and the header comment of `suite-mark.mjs`, in ASD-STE100, with no history.

## Contracts

- New optional answer `pipeline.unitTestFiles[]` (list of regular expression texts) in `.claude/bootstrap.json`. Documented in `skills/bootstrap-project/references/contracts.md` and validated in `render.mjs` → `checkParams()` (the loop over `e2ePaths` and `unitPaths`).
- New export `unitTestFilesOf(root)` of `suite-mark.mjs`.
- `isUnitTestPath(p, e2ePatterns)` gets an optional third argument `unitTestPatterns = []`.
- `testsOf(root, paths, e2ePatterns)` gets an optional fourth argument `unitTestPatterns = []`.

## Reference implementation

- Closest existing pattern: `pipeline.e2ePaths` in `suite-mark.mjs`. `e2ePathsOf(root)` reads it through `pathsOf()`, and `isUnitTestPath()`, `testsOf()`, `helperTests()`, `onlyTests()`, `flakyFiles()` and `scopedTests()` pass it on. `render.mjs` validates it, `contracts.md` and `checklist.md` document it, and the selftest proves it in "scope full: end-to-end files (name part e2e, pipeline.e2ePaths) are never scoped unit tests" and "e2ePathsOf: [] for a missing file or field; throws on a list that is not texts".
- Files read end to end: `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs` (header comment, `pathsOf()`, `answersList()`, `generatedSubmodulesOf()`, `e2ePathsOf()`, `unitPathsOf()`, `testShaped()`, `isUnitTestPath()`, `testsOf()`, `scopedTests()`, `helperTests()`, `onlyTests()`, `normalizeFailed()`, `flakyFiles()`); `skills/bootstrap-project/scripts/render.mjs` (the `e2ePaths`/`unitPaths` loop and `generatedSubmodules` check in `checkParams()`); `references/contracts.md` rows `pipeline.e2ePaths[]`, `pipeline.unitPaths[]`, `pipeline.generatedSubmodules[]`; `references/checklist.md` "Find these yourself" rows; `references/bootstrap.example.json` `pipeline`; `test/bootstrap-project-check-slots.test.mjs` (the `unitPaths` validation asserts); `test/suite-mark-graph.test.mjs` (calls `testsOf(ROOT, [p], [])`); the selftest helpers `scopeRepo`, `answers`, `editOrders`, `scope`, `expect`, `outLines`.
- Mirror:
  - `e2ePathsOf()` → `unitTestFilesOf()` (same `pathsOf(root, 'unitTestFiles')`).
  - the `e2ePatterns` argument of `isUnitTestPath()` and `testsOf()` → the new `unitTestPatterns` argument.
  - `const e2ePatterns = e2ePathsOf(root);` in `scopedTests()`, `onlyTests()`, `flakyFiles()` → also `const unitTestPatterns = unitTestFilesOf(root);`.
  - `render.mjs` `for (const key of ['e2ePaths', 'unitPaths'])` → `['e2ePaths', 'unitPaths', 'unitTestFiles']`.
  - the selftest case for e2e files in the scope → a case for files outside `unitTestFiles`.
- Deviations: the list narrows the set (an AND with the name rule), while `e2ePaths` removes files (an AND NOT). Reason: lead decision "The list narrows; it does not widen".

## Affected files

- `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs` — modified: `unitTestFilesOf()`, the new argument of `isUnitTestPath()` and `testsOf()`, the callers, the header comment.
- `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs` — modified: new cases.
- `skills/bootstrap-project/scripts/render.mjs` — modified: validate `pipeline.unitTestFiles`.
- `test/bootstrap-project-check-slots.test.mjs` — modified: the validation asserts for `pipeline.unitTestFiles`.
- `skills/bootstrap-project/references/contracts.md` — modified: new row `pipeline.unitTestFiles[]`.
- `skills/bootstrap-project/references/checklist.md` — modified: new "Find these yourself" row; the `suite-mark.mjs` row names the key.
- `skills/bootstrap-project/references/bootstrap.example.json` — modified: an example `unitTestFiles` list.
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-2-implement/SKILL.md` — modified: Step 3 item 3 (the scoped run) names the key.
- `changelog.d/20261215-unit-test-files.yaml` — new: the release note.

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. `unitTestFilesOf()` is read inside `suite-mark.mjs`. `codex-step.mjs` calls `flakyFiles()`, which reads the key itself, so `codex-step.mjs sort` gets the new rule with no change. The allow rule `Bash(node .claude/scripts/suite-mark.mjs *)` (`render.mjs` `SUITE_MARK_RULE`) is unchanged: there is no new flag.

## Breaking changes

- `isUnitTestPath()` and `testsOf()`: the new argument is optional with default `[]`. Consumers: `suite-mark.mjs` itself, the selftest (imports `isUnitTestPath`), `test/suite-mark-graph.test.mjs` (calls `testsOf(ROOT, [p], [])`). All keep their result.
- `flakyFiles()`: same signature; consumer `codex-step.mjs` (template and `.claude/scripts/` copy). With the key set, a failed file outside the list gives `not a test file: …` (exit 1), and `codex-step.mjs sort` writes `- failed:` for it, as it does today for any non-test file.
- `normalizeFailed()` and `TEST_FILE_RE`: unchanged. Consumers `apps/dashboard/features/test-line/branch-suite-core.mjs` and `apps/dashboard/features/test-line/branch-suite.mjs` keep their result.
- A project with no `pipeline.unitTestFiles`: no change.

## Steps

1. In `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs`, after `unitPathsOf()`, add `export function unitTestFilesOf(root) { return pathsOf(root, 'unitTestFiles'); }` with a doc comment in the style of `e2ePathsOf()` ("the test files that the unit runner finds; [] = every unit test file by its name").
2. In the same file, add a module-level function `inUnitList(p, unitTestPatterns)` with a doc comment (true when the list is empty or one pattern matches p). Change `isUnitTestPath(p, e2ePatterns)` to `isUnitTestPath(p, e2ePatterns, unitTestPatterns = [])` and add `&& inUnitList(p, unitTestPatterns)`. Update its doc comment.
3. In the same file, change `testsOf(root, paths, e2ePatterns)` to `testsOf(root, paths, e2ePatterns, unitTestPatterns = [])`, pass the list to its `isUnitTestPath()` call, and change the deleted-test branch `if (!fileSet.has(p) && testShaped(p))` to `if (!fileSet.has(p) && testShaped(p) && inUnitList(p, unitTestPatterns))`. Update its doc comment: "none for a deleted unit test file (a deleted test-shaped file outside pipeline.unitTestFiles is treated like any other path)". Make the same change to the doc comment of `scopedTests()` ("a deleted test file needs none" → "a deleted unit test file needs none").
4. In the same file, in `scopedTests()`, `onlyTests()` and `flakyFiles()`, add `const unitTestPatterns = unitTestFilesOf(root);` after the `e2ePathsOf(root)` line and pass it to each `isUnitTestPath()` and `testsOf()` call. In `scopedTests()`, change the `noTest` exemption `!(testShaped(p) && !existsSync(path.join(root, p)))` to `!(testShaped(p) && inUnitList(p, unitTestPatterns) && !existsSync(path.join(root, p)))`. Change `helperTests(root, tests, e2ePatterns)` to `helperTests(root, tests, e2ePatterns, unitTestPatterns)` and pass it from `onlyTests()`.
5. In the header comment of the same file (the `scope` and `flaky` paragraphs), add one sentence: "A unit test file is a test file by its name that is not end to end and, when pipeline.unitTestFiles of <repo root>/.claude/bootstrap.json is set, matches one of its patterns."
6. In `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs`, add `unitTestFilesOf` to the import and add the test cases of **Tests → Unit tests** below. Use the existing helpers (`scopeRepo`, `editOrders`, `scope`, `expect`, `outLines`, `ANSWERS`) and write the answers file with `JSON.stringify({ pipeline: { unitTestFiles: [...] } })`.
7. In `skills/bootstrap-project/scripts/render.mjs` → `checkParams()`, change the loop `for (const key of ['e2ePaths', 'unitPaths'])` to also hold `'unitTestFiles'`, and update its comment ("suite-mark.mjs reads these lists when it runs").
8. In `test/bootstrap-project-check-slots.test.mjs`, after the `pipeline.unitPaths` asserts, add the same five asserts for `pipeline.unitTestFiles` (not a list, a bad pattern, an empty pattern, a good list, a missing key).
9. In `skills/bootstrap-project/references/contracts.md`, add a row after `pipeline.unitPaths[]` with all four columns, `| pipeline.unitTestFiles[] | list | no | <text> |`, where the text is: "Regular expression texts of the test files that the unit test runner finds (the "Test (one file)" row can run them). `suite-mark.mjs scope full`, `scope full --only tests` and `flaky full` read them when they run: a test file by its name that matches no pattern is not a unit test file. A hand edit counts at once (then `render.mjs <repo> --rehash`). Never an empty pattern. Empty = every test file by its name that is not end to end is a unit test file."
10. In `skills/bootstrap-project/references/checklist.md`, "Find these yourself", add a row after "The paths the unit suite covers": What "The test files the unit runner finds", Fields `pipeline.unitTestFiles`, Where "only when "Test (one file)" is set: the rule of the runner config as regular expressions over the repo path: Jest `rootDir` or `roots` with `testRegex` or `testMatch`, Vitest `include`, the files or globs of the `node --test` script, pytest `testpaths` with `python_files`. Example: Jest `rootDir: src` with `testRegex: .spec.ts$` → `^src/.*\.spec\.ts$`. Start each pattern with `^`; never an empty pattern; check the patterns against the runner's own list (for example `jest --listTests` or `vitest list`): a pattern that matches no test file gives `scoped: 0 test files`, and nothing warns; leave it empty when the runner finds every test-shaped file of the repo". In the row of `.claude/scripts/suite-mark.mjs`, add `pipeline.unitTestFiles` next to `scope full`.
11. In `skills/bootstrap-project/references/bootstrap.example.json`, after `"unitPaths": [...]`, add `"unitTestFiles": ["^src/.*\\.(test|spec)\\.ts$"]` (the example's "Test (one file)" row is `pnpm exec vitest run <file>`; Vitest finds `.test.` and `.spec.` files by default, and the example's `unitPaths` reads `^src/`).
12. In `skills/bootstrap-project/templates/core/dot-claude/skills/skill-2-implement/SKILL.md`, Step 3 item 3, after the closing parenthesis of "not an end-to-end file (no `e2e` part, and no match of a pattern of `pipeline.e2ePaths` in `.claude/bootstrap.json`)", add ", and, when `pipeline.unitTestFiles` is set, it matches one of its patterns".
13. Run `/changelog-entry` and add `changelog.d/20261215-unit-test-files.yaml`.

## Tests

### Unit tests

In `suite-mark.selftest.mjs` (template), each with made-up files. The fixture: `scopeRepo()` with `src/feature/orders.js`, `src/feature/orders.spec.js`, `test/live/orders.live-spec.js` and `scripts/orders.test.mjs`; each test imports `src/feature/orders` by its relative path. `scopeRepo()` edits `src/app.js` on the branch and `src/app.test.js` names it, so each scope case first puts `src/app.js` back to its base text (`r.put('src/app.js', 'export const app = 1;\n')`, as the case "a changed test file is listed itself; a deleted file finds its test; a deleted test needs none" does). The six filler tests name no key, so they are never scoped. "Answers" means the `.claude/bootstrap.json` file passed in the `scopeRepo({ ..., [ANSWERS]: ... })` argument, so it is in the base commit and is not a changed file. "Same answers" is `unitTestFiles: ['^src/.*\\.spec\\.js$']`. Each case makes its own repo.

- **scope full: with pipeline.unitTestFiles, only the files the runner finds are scoped.** Same answers. Put `src/app.js` back, then `editOrders(r)`. Expect exit 0 and exactly `['scoped: 1 test files (1 changed files)', 'no test: none', 'src/feature/orders.spec.js']`. Without the feature, line 1 says 3 test files.
- **scope full: with no pipeline.unitTestFiles, or with `unitTestFiles: []`, all three test files are scoped** (today's behaviour stays). Two fresh repos: one with no answers file, one with `unitTestFiles: []`. In each: put `src/app.js` back, `editOrders(r)`, expect `scoped: 3 test files (1 changed files)`.
- **scope full: a changed file outside the list is not listed as a test itself.** Same answers; put `src/app.js` back, edit `test/live/orders.live-spec.js`. Expect exit 0, `test/live/orders.live-spec.js` is not on a test line, and line 2 is `no test: test/live/orders.live-spec.js`. Without the feature it is listed as its own test.
- **scope full: a deleted out-of-list helper still scopes the in-list test that imports it.** Fixture plus `test/live/helper.live-spec.js`, which `src/feature/orders.spec.js` imports. Same answers; put `src/app.js` back, delete `test/live/helper.live-spec.js`. Expect exit 0 and `src/feature/orders.spec.js` on a test line. Without the change of the deleted-test branch, the output has 0 test files.
- **scope full: an in-list file that is also end to end stays out.** Answers `unitTestFiles: ['^src/']` and a file `src/feature/orders.e2e-spec.js` that imports the module; after `editOrders(r)` it is not on a test line. A guard only: the existing e2e name rule already keeps it out, so it passes also without the feature.
- **scope full --only tests: a changed file outside the list exits 1.** Same answers. Put `src/app.js` back before `green(r)`, so the mark holds it (mirror "scope full --only tests: a code file or an e2e file since the green run exits 1"); then edit `test/live/orders.live-spec.js`; expect exit 1 with `not only test files:` and the path. A second repo, same order: `green(r)`, then edit only `src/feature/orders.spec.js`; expect exit 0 (a control: it passes also without the feature).
- **scope full --only tests: a changed in-list test that only an out-of-list test names is not a helper.** Same answers; put `src/app.js` back, `green(r)`, then edit `src/feature/orders.spec.js` in a repo where only `test/live/orders.live-spec.js` holds the text `orders.spec`; expect exit 0. Without the feature `helperTests()` counts it as a helper and exits 1.
- **flaky full: a file outside the list is "not a test file".** Same answers; put `src/app.js` back and make no other edit (no `editOrders`). `--file test/live/orders.live-spec.js` → exit 1, `not a test file: test/live/orders.live-spec.js`. `--file src/feature/orders.spec.js` → exit 0, `rerun alone: 1 test files`.
- **unitTestFilesOf: [] for a missing file or field; throws on a list that is not texts and on a bad pattern, with `pipeline.unitTestFiles` in the message** (mirror the `e2ePathsOf` case).
- **isUnitTestPath: the third argument narrows.** `isUnitTestPath('src/a.spec.ts', [], [/^src\//])` true; `isUnitTestPath('test/live/a.live-spec.ts', [], [/^src\//])` false; `isUnitTestPath('src/a.ts', [], [/^src\//])` false (not a test name); `isUnitTestPath('test/live/a.live-spec.ts', [])` true (no list).

In `test/bootstrap-project-check-slots.test.mjs`:

- `pipeline.unitTestFiles = 'x'` → `pipeline.unitTestFiles must be a list of texts`; `['(']` → `pipeline.unitTestFiles: "(" is not a valid regular expression`; `['']` → `pipeline.unitTestFiles: an empty pattern matches every path`; `['^src/']` → no error; deleted → no error.

`test/suite-mark-graph.test.mjs` stays as it is and must pass (the default argument).

### End-to-end tests

- None: the repo has no end-to-end suite ("Test (end to end)" is "not available yet"), and the change adds no endpoint.

### Harness constraints

None. The selftest makes temporary git repos, which cover every path of the change.

### AI output

None.

## Browser test

None — no screen changes; the change is a script and its docs.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs test/bootstrap-project-check-slots.test.mjs test/suite-mark-graph.test.mjs test/bootstrap-project-pipeline-skill.test.mjs apps/dashboard/features/test-line/branch-suite-core.test.mjs apps/dashboard/features/test-line/branch-suite.test.mjs
grep -n "unitTestFiles" skills/bootstrap-project/references/contracts.md
grep -n "unitTestFiles" skills/bootstrap-project/references/checklist.md
grep -n "unitTestFiles" skills/bootstrap-project/scripts/render.mjs
grep -n "unitTestFiles" skills/bootstrap-project/templates/core/dot-claude/skills/skill-2-implement/SKILL.md
```
