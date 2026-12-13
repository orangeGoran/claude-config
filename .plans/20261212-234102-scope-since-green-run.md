# Plan: Scoped tests from the last green full run

- **Base**: main
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

A pipeline run runs the full unit suite less often. Two rules in the template `suite-mark.mjs` and the template `unit-suite.md` make this true:

1. **Scope since the green run.** When a green full run exists (the full mark), `scope full` picks the tests of the files changed since that run, not since the merge base. So a gate after a green run (the regression gate, the decision-sheet test gate, finish Part 1) runs only the tests of its own fixes, and does not fall back to the full suite with "too many tests".
2. **Tests only in the Final run.** When every counted file changed since the green full run is a unit test file, the Final run runs only those test files, not the full suite.

Evidence (run dashboard-keys of 2026-12-12, report `.plans/auto-runs/20261211-181222-dashboard-keys.md`, gitignored): the run did 5 full runs of about 10 minutes each. In finish, the fix changed one test file. `scope full` counted the whole branch since the merge base and gave `too many tests: 168 of 192 test files`, so the finish final run ran the full suite (23:09). A read-only replay of the commits (scratch script, not part of the repo: `git diff --name-only 85e6afb1 8ca219c9` gives 1 file, and the same name-key rule as `testsOf()` picks 1 test file; `bbbd9ae7~1..bbbd9ae7` gives 18 files and 168 of 192 test files) shows that the change since the green run picks 1 test file.

This plan serves the roadmap goal of **Pipeline diet 2** (done; `docs/roadmap.md`): "a full test suite runs again only when a counted file changed since its last green run", and its plan 5 rule "one full unit-suite run per pipeline run". It changes no decision of that parent plan.

## Context

- Parent plan sections: none (no parent plan; `docs/roadmap.md` **Pipeline diet 2** and **Fast lane** lines name the done plans this builds on: `.plans/done/20261207-093511-unit-suite-reruns.md` (Scoped gate, Final run, Flaky rule), `.plans/done/20261210-111919-unit-suite-covers.md` (Covers bullet), `.plans/done/20261209-025957-finish-without-second-suite.md` (finish Part 1 and Part 4)).
- Decisions taken for this plan (owner, 2026-12-12, in the plan chat):
  - 1A — Only "scope since the green run". The phase order stays: no merge of the base before the regression gate. Reason: with the scope since the green run, the regression gate runs scoped tests and the Final run after the ship merge runs the full suite once; a merge before the gate gives the same count and changes the phase order of every project.
  - 2A — The Final run runs only the changed test files when every counted file changed since the green full run is a unit test file. Any other changed file (code, a helper, config) keeps the full run.
- Open decisions this plan does not take:
  - A stricter name-key match (for example `keys.js` in place of `keys`, which also matches `Object.keys`). The replay gives 127 in place of 168 of 192 test files for the whole dashboard-keys branch: still a full run. Not in this plan; not planned.
  - The Fix round after a failed full run still runs the full suite again (a failed run records no mark, so rule 1 has no green run to start from). Not in this plan.
- Callers that need no edit: the fast lane (`phase-fast.md` items 3 and the regression gate) runs the Scoped gate of `unit-suite.md`, so it gets rule 1 through step 3. The Codex test skill (`templates/modules/codex/dot-codex/skills/pipeline-test/SKILL.md`) runs `scope full` without `--report`: it runs in the test step, before a green full run exists, so the merge-base change is right there.
- After a merge of the base that comes after the green run, the files the merge brought count as changed in the mark mode (they differ from the mark), and do not count in the merge-base mode (today). This is the safe choice: the merged code did not run in the green run.
- Related, not in this plan: the timing tests that fail under load (`watcher-launch-queue.test.mjs`, `routes-launch.test.mjs`, `conductor-conductor-delivery-a.test.mjs`, from-pipeline ticket #210) are fixed in a separate change.
- The repo's own copies (`.claude/scripts/suite-mark.mjs`, `.claude/scripts/suite-mark.selftest.mjs`, `.claude/skills/skill-auto-pipeline/unit-suite.md`, `.claude/skills/skill-5-ship/SKILL.md`, `.claude/skills/skill-6-finish/SKILL.md`) are not edited by this plan. The bootstrap upgrade run renders them from the templates after the merge, as for the last suite-mark change (commit feddb42d changed only the templates).

## Hard rules

- **Restart after dashboard changes.** Not touched: no file in `apps/dashboard/` changes.
- **No npm dependencies.** The script change uses only the Node built-ins that `suite-mark.mjs` already imports.
- **Public repo: no private data.** The templates stay generic. The test fixtures use the made-up repo of `suite-mark.selftest.mjs` (acme-web, Ana Example). The evidence names only the run slug of this repo.
- **Global rules affect every project.** The change is in `skills/bootstrap-project/templates/` and reaches every project through the bootstrap upgrade. The new text is short; it adds one option, one bullet and one sentence per caller. A project with no green full run behaves as today.
- **Never stop processes by name.** Not touched: no process is started or stopped.
- **Tests for logic changes.** The new script logic gets cases in the template `suite-mark.selftest.mjs`; `test/bootstrap-project-pipeline-skill.test.mjs` renders the template and runs that self-test. The skill text gets assertions in `test/bootstrap-project-check-slots.test.mjs`.
- **Docs: current state only.** The script header and the skill text describe the new state; no history. `docs/roadmap.md` gets no new line (this is a small follow-up of done work, with no parent plan).

## Contracts

- `suite-mark.mjs scope full` (a CLI contract of the pipeline skills and the Codex test skill):
  - New optional `--report <report .md>`. With it and an existing full mark (`<report dir>/<slug>-suite-full.json`), the change is the counted paths whose entry differs from the mark (`changedEntries()`); line 1 is `scoped: <k> test files (<n> changed files since the green run at <HH:MM>)`. With it and no mark file: the merge base, as today, and line 1 as today. With it and a bad mark: exit 2 `no mark: <file> (<reason>)` (as `covers full`).
  - New optional `--only tests` (needs `--report`; only `scope` accepts `--only`). Exit 1 `no green run: <mark file>` when the mark file does not exist; exit 1 `not only test files: <list>` when a changed path since the mark is not a unit test file by its name (`isUnitTestPath()`: test-shaped, not end to end by name part or `pipeline.e2ePaths`; this holds for deleted paths too), or when a path under `.plans/` or `changelog.d/` that differs from the merge base matches `pipeline.unitPaths` (the guard of `covers full`); else the normal scope output and exit codes.
  - In the mark mode, the version file is the one of the mark (`mark.versionFile`, as `check full` and `covers full` read it); `--version-file` counts only in the merge-base mode.
  - A bad `--base` is exit 2 in every mode: `scope` runs `git merge-base HEAD <base>` first, also with a mark (as `covers full`).
  - Without `--report`: no change (the Codex test skill `pipeline-test/SKILL.md` keeps it).
- No other contract changes. The Verification row `Test (full): scoped — …` counts as passed in `run-report.mjs` (its rule at `templates/core/dot-claude/scripts/run-report.mjs`: a row result that is not "not available yet", does not start with "skipped" and does not end with "(suite-mark covers)" is passed).

## Reference implementation

- Closest existing pattern: `covers full` in the template `suite-mark.mjs` (`main()`, the `a.cmd === 'covers' && a.suite === 'full'` branch). It already reads the full mark with `readMark()` and takes the change since the mark with `changedEntries()`, or the change against the merge base with `changeOf()` when there is no mark file.
- Files read end to end (the parts named): template `suite-mark.mjs` (header, `changedPaths()`, `baseEntry()`, `changedEntries()`, `readMark()`, `hhmm()`, `listPaths()`, `isUnitTestPath()`, `testShaped()`, `changeOf()`, `testsOf()`, `scopedTests()`, `flakyFiles()`, `parseArgs()`, `main()`); template `suite-mark.selftest.mjs` (helpers `repo()`, `run()`, `start()`, `record()`, `green()`, `expect()`, `scopeRepo()`, `scope()`, `outLines()`, the `scope full` cases and the `covers full, with a mark` case); template `skill-auto-pipeline/unit-suite.md` (whole file); `test/bootstrap-project-check-slots.test.mjs` (the Scoped gate order test and the Final run order test); template `skill-5-ship/SKILL.md` Step 3; template `modules/decision-sheet/.../skill-6-finish/SKILL.md` Part 1 item 8 and Part 4 item 1; template `modules/codex/dot-codex/skills/pipeline-test/SKILL.md`.
- Mirror:
  - `covers full` mark branch (`readMark(mark, 'full', false)`, then `changedEntries(root, r.mark)`, `ALWAYS_CHANGED` for unknown submodules) → the `scope` branch with `--report`.
  - `covers full` "no mark file → `changeOf()`" → `scope` with `--report` and no mark file.
  - The `covers` bullet of the Final run in `unit-suite.md` (its command, its Timeline line, its Verification row, "Exit 1 or 2 → the next bullet") → the new **Tests only** bullet.
- Deviations:
  - `--only tests` is a flag with a value, not a bare flag — `parseArgs()` reads options in pairs; a value keeps that parser.
  - A failed Tests only run turns off **Covers** and **Tests only** for the rest of the run (its own Timeline line), so the next Final run is a full run, unless `check full` (item 1) finds every counted file back at the green tree (then the green run is still true for that tree) — the same rule as after a failed full run (the Flaky rule's `full run failed — fix round` line).
  - A bad mark exits 2 also for a plain scope with `--report` — the same as `covers full`; the gate then falls back to the full run, which is safe.

## Affected files

- `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs` — modified: `scope full` takes `--report` and `--only tests`; `scopedTests()` takes an optional mark; header and USAGE text.
- `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs` — modified: new scope cases; the usage case no longer expects exit 2 for `--report`.
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/unit-suite.md` — modified: the Scoped gate command gets `--report <report>`; the Final run gets the **Tests only** bullet; the Suite cut condition and the section intro name it.
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md` — modified: one sentence in **Reuse of a green suite** for the tests-only Verification row.
- `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md` — modified: Part 4 item 1 names the tests-only case.
- `skills/bootstrap-project/references/checklist.md` — modified: the suite-mark row says `scope full` picks the tests of the change since the green run when there is one.
- `test/bootstrap-project-check-slots.test.mjs` — modified: assertions for the new gate command, the Tests only bullet and its order, and the scope command count (2 → 3) in the version-bump test.
- `changelog.d/20261212-scope-since-green-run.yaml` — new: the release note.

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. The new options are read in `parseArgs()` and `main()` of the same script. The allow rule `Bash(node .claude/scripts/suite-mark.mjs *)` (`render.mjs` `SUITE_MARK_RULE`) already matches the new flags.

## Breaking changes

- `scopedTests(root, base, versionFile)` gets an optional fourth argument `mark` (default `null`): no caller changes. Callers: `main()` of the same file only (`grep -rn "scopedTests" skills .claude` lists only `suite-mark.mjs` and its self-test, which imports `scopedTests` nowhere: its import line names `entryOf, versionlessText, markPath, pendingPath, coveredPaths, e2ePathsOf, unitPathsOf, nameKey, isUnitTestPath, normalizeFailed`).
- `scope full --report` was a usage error (exit 2); now it is valid. The only test that expects the old exit is the self-test case `scope full: usage errors exit 2, and scope writes and deletes no mark` (changed in step 2).
- Callers of `scope full` without `--report` (the Codex test skill, `render.mjs` Commands row `Suite mark: scope (pipeline runs)`) see no change.

## Steps

1. Template `suite-mark.mjs`:
   - `scopedTests(root, base, versionFile, mark = null)`: when `mark` is set, take `entries = changedEntries(root, mark)`; `unknown` = the paths of the entries whose `now` or `want` is in `ALWAYS_CHANGED`; `change` = the other paths. Else `changeOf(root, base, versionFile)` as today. The rest stays. Return also `since: mark ? mark.recordedAt : null`.
   - New exported `onlyTests(root, mark, base)`: returns `null` when every path of `changedEntries(root, mark)` is a unit test file by its name (`isUnitTestPath(p, e2ePathsOf(root))`; it does not look at the disk, so a deleted unit test file passes and a deleted end-to-end file does not), and no path under `.plans/` or `changelog.d/` that differs from the merge base matches `pipeline.unitPaths` (the same `extra` rule as `covers full`: `coveredPaths(changedPaths(root, mb).filter(ignored), unitPathsOf(root))`, with `mb` = `git merge-base HEAD <base>`); else the list of the other paths (those `extra` paths included). Doc comment in ASD-STE100.
   - `parseArgs()`: for `scope`, allow `--report` (optional) and `--only` (value must be `tests`, and needs `--report`); `flaky` keeps "no `--report`". Add `'--only': 'only'` to `names`, and return `{ usage: true }` when `--only` is given to any command other than `scope`.
   - `main()`, the `scope` branch: first `git merge-base HEAD <base>` (a bad base is exit 2 in every mode, as in `covers full`). When `a.report` is set, read the mark with `readMark(mark, 'full', false)` if the mark file exists (bad → exit 2 `no mark: <file> (<reason>)` on stderr). With `a.only === 'tests'`: no mark file → print `no green run: <mark file>` and exit 1; `onlyTests(root, mark, a.base)` gives a list → print `not only test files: <listPaths(list)>` and exit 1. Then `scopedTests(root, a.base, versionFile, markOrNull)`; line 1 adds ` since the green run at <hhmm(since)>` inside the brackets when `since` is set.
   - Header comment (the `scope` paragraph and the usage line) and `USAGE`: `scope full --base <ref> [--version-file <path>] [--report <report .md> [--only tests]]`, and one sentence each for `--report` and `--only tests`. In the header, "scope and flaky take no --report and only read" becomes "flaky takes no --report; scope and flaky only read". In `main()`, the comment "scope and flaky take no --report: only the other commands have a mark" becomes "flaky takes no --report; scope reads the mark only with --report".
2. Template `suite-mark.selftest.mjs` (`scope` helper and `green()` exist):
   - In `scope full: usage errors exit 2, and scope writes and deletes no mark`: replace the two `--report` expectations with: `scope(r, '--only', 'tests')` (no `--report`) → exit 2 usage; `scope(r, '--report', REPORT, '--only', 'all')` → exit 2 usage; after `green(r)`, `scope(r, '--report', REPORT)` → exit 0 and `scope(r, '--report', REPORT, '--only', 'tests')` → exit 0, and after both the mark file and the pending mark are as before.
   - New cases (see **Tests**).
3. Template `unit-suite.md`, **Scoped gate** item 2: both command variants get ` --report <report>` at the end (after `--base origin/<base>` and after `--version-file @@CHANGELOG_VERSION_FILE@@`). Add after the command block: "With a green full run (the full mark of the report), the change is the files changed since that run; with no mark, the change against the merge base."
4. Template `unit-suite.md`, **Final run** item 2: a new bullet **Tests only** between **Covers** and **Suite cut**:
   - Its condition: no suite result was used, **Covers** did not skip, "Test (one file)" is available, and the report has no Timeline line that ends with `full run failed — fix round` or `tests only failed — fix round` (also after a resume).
   - Its command, as two `@@IF HAS_VERSION_BUMP@@` / `@@IFNOT HAS_VERSION_BUMP@@` blocks like the Covers command: `node .claude/scripts/suite-mark.mjs scope full --base origin/<base> --version-file @@CHANGELOG_VERSION_FILE@@ --report <report> --only tests` and `node .claude/scripts/suite-mark.mjs scope full --base origin/<base> --report <report> --only tests`.
   - Text: "Exit 0 → run "Test (one file)" with the printed test files, as in item 2 of the Scoped gate. 0 test files → no run; Timeline `<gate>: tests only — 0 test files, <line 1>`; in the Final run, the Verification row is `Test (full): scoped — only test files changed since the green run at <HH:MM>, 0 to run (suite-mark scope)`. All pass → Timeline `<gate>: tests only — <k> test files, <counts>`; in the Final run, the Verification row is `Test (full): scoped — only test files changed since the green run at <HH:MM> (suite-mark scope)`; it records no mark. A failure → write the Timeline line `<gate>: tests only failed — fix round`, then the **Fix round** (its next Final run uses no **Covers** and no **Tests only**: `check full` reuses the green run only when the fix put every counted file back to the green tree, else the full run). Exit 1 or 2 → Timeline `<gate>: tests only exit <code> — <first line>`, then the next bullet."
   - **Covers**: its condition "the report has no Timeline line that ends with `full run failed — fix round`" adds "or `tests only failed — fix round`".
   - **Suite cut**: "when no suite result was used and **Covers** did not skip" becomes "when no suite result was used, **Covers** did not skip and **Tests only** did not apply (its condition was false, or it exited 1 or 2)".
   - **Fix round**: "(without the **Covers** bullet: after a failed run, the suite runs again)" becomes "(without the **Covers** bullet and without the **Tests only** bullet: after a failed run, the suite runs again)" (it keeps the text `without the **Covers** bullet` that `test/bootstrap-project-check-slots.test.mjs` pins). In the same sentence, "(the failed run recorded no mark, so `check full` does not exit 0)" becomes "(a failed full run recorded no mark, so `check full` does not exit 0; a failed **Tests only** run keeps the green mark, so `check full` exits 0 only when the fix put every counted file back to the green tree)".
   - Tests only needs no "`suite full between sessions: exit 1`" clause (Covers has one): the launcher's `suite-mark.mjs start full` deletes the mark before that suite, so after a failed suite `--only tests` exits 1 with `no green run`. Write this reason in one clause of the bullet, so nobody copies the Covers clause in later.
   - The Tests only bullet does not repeat the sentence "the row can wait in the test line first": it says "as in item 2 of the Scoped gate". `test/bootstrap-project-check-slots.test.mjs` counts that sentence in the pipeline skill (exactly 6).
   - Section intro (first paragraph): "(its **Covers** bullet skips it when no changed file is a unit-suite path)" adds "; its **Tests only** bullet runs only the changed test files when every file changed since the green run is a unit test file".
   - Append to the sentence that step 3 adds (after its command block, outside every `@@IF` block): "After a merge of the base that came after the green run, the merged files count as changed."
   - **Flaky rule**: "from then on, no Final run of this run uses the **Covers** bullet, also after a resume" becomes "from then on, no Final run of this run uses the **Covers** bullet or the **Tests only** bullet, also after a resume".
5. Template `skill-5-ship/SKILL.md`, Step 3, **Reuse of a green suite.**: after the sentence that starts "Else the Final run's **Covers** bullet can skip it" (it ends "counted under skipped in the `Checks:` line."; the e2e sentence later in the paragraph ends the same way), add: "Its **Tests only** bullet can run only the changed test files: the PR-body Verification row is then `Test (full): scoped — only test files changed since the green run at <HH:MM> (suite-mark scope)`." Do not change the sentence "One exception: …" (a test pins it). In the PR-body template of the same file (`### Verification`, the `<command>` row), "(`(suite-mark)` or `(suite-mark covers)`)" becomes "(`(suite-mark)`, `(suite-mark covers)` or `(suite-mark scope)`)".
6. Template `skill-6-finish/SKILL.md`, Part 4 item 1: after "`covers full` exits 0 and nothing runs.", add: "When every file changed since the green run is a unit test file, its **Tests only** bullet runs only those files." (no `—` in the text: a test forbids the em dash in the finish skill).
7. `skills/bootstrap-project/references/checklist.md`, the suite-mark row: "picks the scoped unit tests of the change (`scope full`)" becomes "picks the scoped unit tests of the change since the green full run, or since the merge base when there is none (`scope full`)".
8. `test/bootstrap-project-check-slots.test.mjs` (see **Tests**).
9. Release note `changelog.d/20261212-scope-since-green-run.yaml` with `/changelog-entry`.

## Tests

### Unit tests

Template `suite-mark.selftest.mjs` (rendered and run by `test/bootstrap-project-pipeline-skill.test.mjs`). Fixture: `scopeRepo(ORDERS)` (7 base test files plus `test/orders.test.js`), `green(r)` records the full mark.

- `scope full --report, with a mark: only the files changed since the green run count` — `scopeRepo(ORDERS)`, `editOrders(r)`, `green(r)`; then edit only `src/other.js` and add `test/other.test.js` that names `other` (untracked). `scope(r, '--report', REPORT)` → exit 0, lines `scoped: 1 test files (2 changed files since the green run at <HH:MM>)` (match the line with a regex for the time), `no test: none`, `test/other.test.js`. Without `--report` the same tree lists `src/app.test.js` and `test/orders.test.js` too (the merge-base change). Proves rule 1; fails if the mark is not read.
- `scope full --report, no mark file: the merge base as today` — `scopeRepo(ORDERS)`, `editOrders(r)`, no `green()`: output equals `scope(r)` without `--report` (line 1 has no "since"). Fails if a missing mark is an error.
- `scope full --report: a bad mark exits 2 and deletes no file` — write `{}` to `r.mark()`: exit 2, stderr matches `no mark:`; the file is still there.
- `scope full --report: half or more of the test files since the mark still exits 1` — after `green(r)`, rewrite 4 fillers to name `other` and edit `src/other.js`: exit 1, `too many tests:`.
- `scope full --report: an unregistered nested repository since the mark exits 1 with "unknown submodule"` — mirror of the existing `scope full: an unregistered nested repository exits 1 with "unknown submodule"` case, made after `green(r)`.
- `scope full --only tests: only test files changed since the green run` — after `green(r)`, edit `test/filler1.test.js` and delete `test/filler2.test.js`: exit 0, line 1 `scoped: 1 test files (2 changed files since the green run at …)`, then `test/filler1.test.js`. Fails if a deleted unit test counts as non-test.
- `scope full --only tests: a code file or an e2e file since the green run exits 1` — after `green(r)`, edit `test/filler1.test.js` and `src/other.js`: exit 1, `not only test files: src/other.js`. Three more trees, each made after `green(r)`: `test/login.e2e.test.js` added (e2e by name part); a base file `test/login.e2e.test.js` deleted; a base file `spec/flows/checkout.test.js` deleted with `.claude/bootstrap.json` `{"pipeline":{"e2ePaths":["^spec/flows/"]}}` in the base commit (e2e by `pipeline.e2ePaths`). Each → exit 1 with that path. Fails if an end-to-end file, added or deleted, passes.
- `scope full --only tests: a version-only raise of the version file is not in the change` — after `green(r, '--version-file', 'package.json')`, raise `version` in `package.json` and edit `test/filler1.test.js`; `scope(r, '--report', REPORT, '--only', 'tests', '--version-file', 'package.json')` → exit 0 with `test/filler1.test.js`. A second tree: `green(r)` with no version file, the same raise, the same scope call with `--version-file package.json` → exit 1 `not only test files: package.json` (the mark mode reads the version file of the mark, `mark.versionFile`, as `changedEntries()` does). Mirror of the existing case `scope full: a version-only raise of the version file is not in the change`.
- `scope full --only tests: a .plans/ or changelog.d/ path that pipeline.unitPaths names counts` — base commit with `.claude/bootstrap.json` `{"pipeline":{"unitPaths":["^src/","^changelog\\.d/"]}}`; after `green(r)`, add `changelog.d/x.yaml` and edit `test/filler1.test.js` → exit 1 `not only test files: changelog.d/x.yaml`; a second tree with only `changelog.d/x.yaml` added → exit 1 the same (no 0-file pass). With no `unitPaths`, the same change → exit 0. Mirror of the `covers full` case `covers full: edits under .plans/ and changelog.d/ exit 0, unless a pattern names them (also with a mark)`.
- `scope full --report: a merge of the base after the green run counts the merged files` — `scopeRepo()`, commit the work edit, `green(r)`; on `main` add `src/other.js` changed and `test/other.test.js` naming `other`; merge `main` into `work`: `scope(r, '--report', REPORT)` lists `test/other.test.js`; `scope(r)` without `--report` does not (the existing case `scope full: the files that a merge of the base brought are not in the change`). Pins the safe choice of the Context.
- `scope full --report: a bad --base exits 2 also with a mark` — after `green(r)`: `run(r, 'scope', 'full', '--base', 'no-such-branch', '--report', REPORT)` → exit 2.
- `--only is a usage error outside scope` — `check`, `record`, `start`, `covers full`, `covers e2e` and `flaky full` with `--only tests` → exit 2 with `usage:`.
- `scope full --only tests: no mark file exits 1 with "no green run"` — `scopeRepo()` with no `green()`: exit 1, `no green run:`.
- `scope full --only tests: edits under .plans/ and changelog.d/ only` — after `green(r)`, edit only `.plans/x.md` and `changelog.d/x.yaml`: exit 0, `scoped: 0 test files (0 changed files since …)`.
- Changed case `scope full: usage errors exit 2, and scope writes and deletes no mark` — step 2; scope with `--report` and `--only tests` writes and deletes no mark (compare the mark text before and after, and no pending mark).

Rendered skill text, `test/bootstrap-project-check-slots.test.mjs`:
The default `bootstrapRepo()` renders with a version bump (`package.json`), so the text checks below use parts that both command forms hold (`--report <report>`, `--only tests`); the exact command lines are checked in the version-bump test, which has a bump render (`def`) and a no-bump render (`noBump`).
- In the test `the pipeline checks a suite mark before each full run: test step, regression gate, verify commands, test gate`, the Scoped gate order part: the line of `scoped` that holds `suite-mark.mjs scope full` also holds `--report <report>` (check the line itself: `--report <report>` already appears earlier in item 1, in the `check full` command, so an order check by `indexOf` from the start of the text finds that one), and `scoped` holds `With a green full run (the full mark of the report), the change is the files changed since that run` and `the merged files count as changed`. Fails if step 3 is not done.
- In the test `one full unit-suite run per pipeline run: …`, the Final run part (both renders `def` and `noSheet`): the order is `- **Suite result**` < `- **Covers**` < `- **Tests only**` < `- **Suite cut**`; the Tests only bullet holds `--report <report> --only tests`, `"Test (one file)" is available`, `run "Test (one file)" with the printed test files`, `Test (full): scoped — only test files changed since the green run at <HH:MM> (suite-mark scope)`, `it records no mark`, `0 to run (suite-mark scope)`, `tests only failed — fix round`, `Exit 1 or 2 → Timeline`; the Covers text, taken as `between(final, '- **Covers**', '- **Tests only**')` (today the test ends it at `- **Suite cut**`, which would also take in the Tests only bullet), holds `tests only failed — fix round`; the Suite cut text holds `**Tests only** did not apply`; the Fix round holds `without the **Tests only** bullet`; the Flaky rule holds `the **Covers** bullet or the **Tests only** bullet`. Fails if step 4 is not done or the bullet is out of order.
- In the ship test `ship: "Test (full)" is the Final run after both merge outcomes and in a retry; …`: `reuse` holds `Its **Tests only** bullet can run only the changed test files`, and `between(skillOf(repo, 'skill-5-ship'), '### Verification', '### Code review')` (the PR-body template row, which the new reuse sentence is not part of) holds `(suite-mark scope)`. Fails if step 5 is not done.
- In the same test `one full unit-suite run per pipeline run: …`: the Fix round text holds `a failed **Tests only** run keeps the green mark`; the Tests only bullet holds `deletes the mark before that suite`. The existing count of "the row can wait in the test line first" in the pipeline skill (6, in the test `…` that defines `SLOT_WAIT`) stays as it is.
- In the same test `one full unit-suite run per pipeline run: …`, its skill-6-finish part (the `part4` text, next to the assertion 'Part 4 names the covers full skip'): Part 4 holds `its **Tests only** bullet runs only those files`. Fails if step 6 is not done.
- In the test `the suite-mark start lines take --version-file only with a version bump; no leftover @@`: the scope and flaky command lines are now 3 (`assert.equal(scoped.length, 2, …)` becomes 3: the Scoped gate scope, the Tests only scope, the flaky line). Add: each scope line, trimmed, ends with `--report <report>` plus its closing backtick, or `--report <report> --only tests` plus its closing backtick; with the bump they hold `--version-file package.json --report <report>`; without it they hold `--base origin/<base> --report <report>` and no `--version-file`. Fails if a command is not in `@@IF`/`@@IFNOT` blocks or the order of the flags differs.

### End-to-end tests

None: the repo has no end-to-end suite ("Test (end to end)" is "not available yet").

### Harness constraints

None. The self-test makes real temp git repos; the render test renders the real templates.

### AI output

None.

## Browser test

None — no screen changes; the change is a script and skill text.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one test/bootstrap-project-pipeline-skill.test.mjs
node .claude/scripts/check-slot.mjs one test/bootstrap-project-check-slots.test.mjs
node .claude/scripts/check-slot.mjs one test/bootstrap-project-finish.test.mjs
node .claude/scripts/check-slot.mjs full
grep -n -F -e "--report <report> --only tests" skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/unit-suite.md
node .claude/scripts/changelog-validate.mjs --base origin/main
```
