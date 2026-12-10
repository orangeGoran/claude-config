# Plan: The unit suite runs only when it covers a changed file

- **Base**: main
- **Parent**: .plans/20261210-111918-fast-lane-parent.md
- **Tickets**: #73
- **Sprint**: fast-lane

## Goal

Plan 1 of the parent plan "Fast lane". The Final run of the unit suite ("Test (full)") is skipped when no changed file is a file that the unit suite can see. A new project answer `pipeline.unitPaths` (a list of regular expressions in `.claude/bootstrap.json`) gives those paths. A new `suite-mark.mjs` command, `covers full`, reads the answer when it runs. It compares the files changed since the last green full run (the full mark) when there is one, else the change of the branch against the merge base with the base branch. The rule is in the shared `## Unit-suite runs` section of `skill-auto-pipeline`, so it applies in every place that does the Final run: ship, finish Part 4, the end of verify ("stop at verify" mode), the commit ("full" mode), and a Scoped gate that falls back to a full run. It comes after a failed suite result is used and before the Suite cut, so the launcher does not run the suite between sessions for a change the suite cannot see.

A project without `pipeline.unitPaths` keeps today's behaviour: `covers full` exits 2, and the suite runs. After a failed full run of the run (a Final run, a Scoped gate that fell back to one, or a failed suite between sessions), no later Final run skips through `covers full`; a later green run can still be reused with `check full` (a green mark is green evidence).

Evidence: the parent plan, **Findings** (2026-12-10): the full suite of a backend project ran 2 times for a change in `scripts/`, which its "Test (full)" does not read.

Example, end to end (made-up values): the API project `acme-api` (NestJS, Jest with `rootDir: src`) has `pipeline.unitPaths` = `["^src/", "^package\\.json$", "^pnpm-lock\\.yaml$", "^tsconfig\\.json$", "^jest\\.config\\."]` and the version file `package.json`. It runs plan `20261210-090000-stress-patterns`, which changes `scripts/stress/fake-ai/schema-instance.ts`, its spec, a release note in `changelog.d/` and the version in `package.json`.

1. 09:55 — ship Step 3, the Final run. `node .claude/scripts/suite-mark.mjs check full --report <report>` → `no mark: …`, exit 2 (no green run yet). No suite result file.
2. Then `node .claude/scripts/suite-mark.mjs covers full --report <report> --base origin/develop --version-file package.json` → no full mark, so it compares against the merge base: `not covered: 2 changed files, none matches a unit-suite path`, exit 0. (`changelog.d/` is ignored, and `package.json` differs only in its version, so neither counts.) The Timeline gets `final unit-suite run: covers full exit 0 — not covered: 2 changed files, none matches a unit-suite path — skipped`. The PR-body Verification row is `Test (full): skipped — not covered: 2 changed files, none matches a unit-suite path (suite-mark covers)`, and the `Checks:` line counts it under skipped. No Suite cut, no full suite run. (Today: the suite runs between sessions.)
3. 10:02 — finish Part 1 edits a comment in `scripts/stress/fake-ai/schema-instance.ts`. Finish Part 4, the Final run: `check full` exits 2 (no mark), `covers full` exits 0 again → skipped. (Today: the suite runs a second time.)
4. Another plan changes `src/cases/case.service.ts`. Ship: `covers full` prints `covered: src/cases/case.service.ts`, exit 1 → the Final run goes on as today, passes, and records the full mark. Finish Part 1 then edits a comment in `scripts/seed.ts`; finish Part 4: `check full` → `changed: scripts/seed.ts`, exit 1; `covers full` compares since the mark → `not covered: 1 changed files, …`, exit 0 → skipped.

## Context

- Parent plan sections: Goal, Findings, Decisions taken by the owner ("Also in the full pipeline"), Plans item 1.
- Builds on: `.plans/done/20261205-220702-smart-re-runs.md` (`covers e2e`, `pipeline.e2ePaths`, `e2ePathsOf()`, `coveredPaths()`) and `.plans/done/20261207-093511-unit-suite-reruns.md` (the Final run, `changeOf()`, `scope full`).
- Decisions taken for this plan: see **Decisions taken for the owner**.
- Open decisions this plan does not take: None.
- Shared files with other open plans (merge hazard; `/merge-parent` resolves a conflict, the later plan keeps the order of this plan): the template `skill-auto-pipeline/SKILL.md` **Unit-suite runs** (#103 `.plans/20261209-025957-finish-without-second-suite.md` step 4 rewrites the **Suite cut** bullet that step 5 here also edits, and adds a finish Suite cut: after the merge, **Covers** stays before every Suite cut, also the finish one); the template `skill-6-finish/SKILL.md` Part 4 item 1 (#103 step 9 appends text after the sentence that step 7 here replaces: keep both); the template `suite-mark.mjs` and `auto-pipeline.sh` (#103, and the plans of #115, #116 and #117 in `.plans/20261208-161147-pipeline-diet-3-parent.md`); `test/bootstrap-project.test.mjs` (#103).

## Decisions taken for the owner

- **Owner (2026-12-10, conductor):** 1A — the fast lane has its own sprint `fast-lane`; 2A — this plan uses the existing issue #73 ("Pipeline runs the full unit suite too often").

- **`covers full` compares since the full mark when there is one, else against the merge base.** The Final run is often the first full run of a run (no mark), and `covers e2e` exits 2 without a mark. Without a mark the question is "can the unit suite see this change at all?", and `changeOf()` against the merge base answers it: the base branch has its own CI, so a suite that sees no changed file tests the same code as the base. With a mark, the suite was green on the tree of the mark, so only the files changed since then (`changedEntries()`, as `covers e2e`) matter; this also skips the finish run after a comment-only fix outside the paths (example step 4).
- **A version-only change of the version file does not count** (the same as `scope full` and the marks): the release note bumps the version in every run, and that bump changes no code.
- **Order in the Final run: `check full` → a usable failed suite result (the Flaky rule) → `covers full` → the Suite cut or the run in the session.** A failed suite result that the launcher left is used before any skip, so a recorded failure is never lost. `covers full` comes before the Suite cut, else the launcher runs the suite between sessions.
- **No skip after a failed full run.** After a failed full run (a Final run, a Scoped gate that fell back to one, or a failed suite between sessions), every later Final run of this run runs the suite (a fix that removes the last covered path must still show a green suite). The state survives a crash and a resume: the **Flaky rule** writes the Timeline line `<gate>: full run failed — fix round` when it does not make a failed run green (before it hands the run to `/skill-3-test` Step 3 item 2a or to the **Fix round**, so every caller writes it), and the **Covers** bullet is skipped when the report has a Timeline line that ends with `full run failed — fix round`, or when the report's newest `suite full between sessions: exit` line is `exit 1` (in "stop at verify" and "full" modes a failed suite result is never used, and the launcher's `start full` deleted the mark, so **Covers** would compare against the merge base and could skip a change that it found covered before the cut). A reuse through `check full` cannot hide a failure: `start full` deletes the mark before each full run (`suite-mark.mjs` `main()`, `start`), so a failed run leaves no mark. Known limit: a crash between the failed run and that Timeline line can still use **Covers** on resume.
- **A skipped unit suite is reported as skipped, with the reason** (the same as a skipped end-to-end suite): Verification row `Test (full): skipped — <its output> (suite-mark covers)`; `run-report.mjs` already counts a row that ends with `(suite-mark covers)` under skipped (`checksLine()`, `result.endsWith('(suite-mark covers)')`).
- **A submodule whose content is not known counts as covered** (exit 1), the same as `covers e2e`.
- **The ignored paths count for `covers full` when a pattern names them.** The marks ignore `.plans/` and `changelog.d/` (`ignored()`), but a project's unit suite can read them (for example a test of the release notes). So `covers full` also matches the ignored paths of the change against the merge base, with or without a mark: a match is covered (exit 1). For this, `covers full` always reads `--base`, so a bad base is always exit 2. This rule is for `covers full` only: `check full` (item 1, the reuse of a green run) keeps today's rule, in which the marks ignore these paths; that reuse is not changed by this plan. A pattern that names `changelog.d/` makes every run covered (each run adds a release note), so such a project never skips.
- **No default list.** An empty or missing answer keeps today's behaviour (exit 2, the suite runs). A wrong list can skip a needed run, so the `pipeline.unitPaths` row of the checklist table "Find these yourself" (`references/checklist.md`) says: list every path the test runner reads, its config, the manifest and the lockfiles; when in doubt, list it.

## Hard rules

- **Restart after dashboard changes.** Not touched: no file under `apps/dashboard/`.
- **No npm dependencies.** `covers full` uses only `RegExp`, `node:fs` and the functions `suite-mark.mjs` has. `package.json` is not changed.
- **Public repo: no private data.** The templates stay generic: the paths come from the answers file; the example answers and the fixtures use `acme-api` values. The evidence names no project.
- **Global rules affect every project.** The change is in `skills/bootstrap-project/` (templates, `render.mjs`, references); projects get it only through their bootstrap upgrade. The root `CLAUDE.md` and other global skills are not touched. A project without the answer keeps today's behaviour.
- **Never stop processes by name.** Not touched: no process is started or stopped except `git`.
- **Tests for logic changes.** `suite-mark.selftest.mjs` gets the `covers full` cases; `test/bootstrap-project.test.mjs` tests the render (`checkParams()`, the Commands row, the skill texts) and runs the rendered self-test.
- **Docs: current state only.** `references/checklist.md` and `references/contracts.md` get rows in their current-state tables; the skills describe the current behaviour; the changelog entry carries the change note.

## Contracts

- New CLI command (template script `suite-mark.mjs`): `node .claude/scripts/suite-mark.mjs covers full --report <report .md> --base <ref> [--version-file <path>]`. It reads the list from `<repo root>/.claude/bootstrap.json` → `pipeline.unitPaths`. Then the full mark of the report (`readMark(mark, 'full', false)`): a valid mark → the changed paths are `changedEntries(root, mark)` (since the mark; `--version-file` is not used, `--base` only gives the ignored paths below); no mark file → `changeOf(root, base, versionFile)` (against the merge base; `change` plus `unknown`). It matches each changed path against the list. In both cases it also matches the ignored paths (`.plans/`, `changelog.d/`) that differ from the merge base (`changedPaths(root, mergeBase)` filtered by `ignored()`): a match counts as covered. Exit 0: no changed path matches → `not covered: <n> changed files, none matches a unit-suite path` (also `n` = 0; `n` does not count the ignored paths). Exit 1: one or more match, or a submodule whose content is not known → `covered: <p1>, <p2>, …` (at most 20, `listPaths()`). Exit 2: the list is missing or empty (`no unit-suite paths: pipeline.unitPaths in .claude/bootstrap.json is empty`), the answers file cannot be read or is bad JSON, a pattern is not a valid `RegExp`, a bad mark (a mark file that `readMark()` rejects), a bad base (with or without a mark: the merge base is always computed), usage, or any error. A run never skips the suite on exit 1 or 2. It only reads: it never writes or deletes a mark.
- `covers e2e` does not change (`--report`, the mark, `pipeline.e2ePaths`, no `--base`).
- New exported function of `suite-mark.mjs`: `unitPathsOf(root)` (the same contract as `e2ePathsOf(root)` for `pipeline.unitPaths`). Both become thin wrappers of one private `pathsOf(root, key)`.
- New answers field (`.claude/bootstrap.json`): `pipeline.unitPaths` (list of regular expression texts, optional, default `[]`).
- New Commands row: `Suite mark: covers full (pipeline runs)` | `node .claude/scripts/suite-mark.mjs covers full --report <report .md> --base <ref>`. The existing row `Suite mark: covers (pipeline runs)` keeps `covers e2e` and is renamed `Suite mark: covers e2e (pipeline runs)`.
- No other contract changes. The project has no shared contract source.

## Reference implementation

- Closest existing pattern: `covers e2e` in `suite-mark.mjs` `main()` with `e2ePathsOf()`, `coveredPaths()`, `readMark()` and `changedEntries()`; `scope full` for the compare against the merge base (`changeOf()`, `--base`, `--version-file`); the `checkParams()` rule of `pipeline.e2ePaths`; the end-to-end flow of `skill-5-ship` Step 3 ("Reuse of a green suite") for the Verification row and the `Checks:` count.
- Files read end to end for this plan: `.plans/done/20261205-220702-smart-re-runs.md`; `templates/core/dot-claude/scripts/suite-mark.mjs` (header, constants, `USAGE`, `changedEntries()`, `e2ePathsOf()`, `coveredPaths()`, `changeOf()`, `scopedTests()`, `parseArgs()`, `main()`); `templates/core/dot-claude/scripts/suite-mark.selftest.mjs` (`repo()`, the `covers e2e` cases); `templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md` `## Unit-suite runs`; `templates/core/dot-claude/skills/skill-5-ship/SKILL.md` Step 3 ("Nothing is pushed …", "Reuse of a green suite") and Step 5 (the `Checks:` line rule, the Verification table); `templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md` Part 1 item 8 and Part 4 item 1; `render.mjs` `checkParams()` (`pipeline.e2ePaths` rule) and `buildVars()` `usageRows`; `templates/core/dot-claude/scripts/run-report.mjs` `checksLine()` skipped rule; `references/bootstrap.example.json` `pipeline`; `references/contracts.md` `pipeline.e2ePaths[]` row; `references/checklist.md` the `suite-mark.mjs` row and the `pipeline.e2ePaths` row; `test/bootstrap-project.test.mjs` `SUITE_MARK_ROWS`, the core-script test that runs the rendered self-test, the Unit-suite runs tests and the ship reuse test.
- Mirror:
  - `e2ePathsOf(root)` → `unitPathsOf(root)` (one private `pathsOf(root, key)` under both)
  - `covers e2e` in `main()` → `covers full` in `main()` (the same `readMark()`, `changedEntries()`, `coveredPaths()`, `listPaths()`, the same unknown-submodule rule), plus the `changeOf()` path when there is no mark
  - `checkParams()` rule for `pipeline.e2ePaths` → the same rule for `pipeline.unitPaths`
  - the ship end-to-end flow (`check e2e` → `covers e2e` → skip with `(suite-mark covers)`) → the Final run (`check full` → suite result → `covers full` → skip with `(suite-mark covers)`)
- Deviations:
  - `covers full` falls back to the merge base when there is no mark, while `covers e2e` exits 2 then. Reason: see **Decisions taken for the owner** (the Final run often has no mark).

## Affected files

- `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs` — modified: header (`covers full` and its exit codes; `covers` is no longer "suite e2e only"), `USAGE`, private `pathsOf(root, key)`, exported `unitPathsOf(root)`, `e2ePathsOf(root)` calls `pathsOf()`, `parseArgs()` accepts `covers full`, `main()` runs it.
- `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs` — modified: a `unitRepo()` fixture and the `covers full` cases; the test "covers takes only the suite e2e and no --base or --version-file" gets a new title and its `covers full` line changes (see **Tests**).
- `skills/bootstrap-project/scripts/render.mjs` — modified: `checkParams()` rule for `pipeline.unitPaths`; `usageRows`: the `covers` row renamed `covers e2e`, a new `covers full` row after it.
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md` — modified: `## Unit-suite runs`: **Final run** item 2 gets a **Covers** bullet between **Suite result** and **Suite cut**; the **Flaky rule** writes the `full run failed — fix round` Timeline line when it does not make a run green; **Fix round** says that its Final run skips the **Covers** bullet.
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md` — modified: Step 3 "Nothing is pushed …" exception sentence and "Reuse of a green suite" (the Final run can also skip with `covers full`); Step 5 `Checks:` line rule (a `Test (full)` row that ends with `(suite-mark covers)` counts as skipped too).
- `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md` — modified: Part 4 item 1 names the `covers full` skip next to the `check full` reuse.
- `skills/bootstrap-project/references/checklist.md` — modified: "the eight `suite-mark` rows" in the repo's own command rows row; the `suite-mark.mjs` row names `covers full`; a new "Find these yourself" row for `pipeline.unitPaths`.
- `skills/bootstrap-project/references/contracts.md` — modified: a new row `pipeline.unitPaths[]` after the `pipeline.e2ePaths[]` row.
- `skills/bootstrap-project/references/bootstrap.example.json` — modified: `pipeline.unitPaths` (an `acme-api` example list).
- `test/bootstrap-project.test.mjs` — modified: `SUITE_MARK_ROWS`; `checkParams()` cases; the Unit-suite runs Final run and Fix round test; the ship reuse test (the exact "One exception" assertion and the `Checks:` rule assertion change); the finish Part 4 assertion.
- `docs/roadmap.md` — modified: the "Fast lane" line says plan 1 is built (step 11).
- `.plans/20261210-111918-fast-lane-parent.md` — modified: Plans item 1 points at `.plans/done/20261210-111919-unit-suite-covers.md` and says built (step 11).
- `changelog.d/20261210-unit-suite-covers.yaml` — new: the release note.

`run-report.mjs` is not changed: its skipped rule already matches a row that ends with `(suite-mark covers)`. The sentences of `skill-2-implement` and `skill-3-test` that say the pipeline's final unit-suite run runs "Test (full)" are not changed: they name the place of the suite run, and the Final run section holds the skip rule.

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `covers full` command | `templates/core/dot-claude/scripts/suite-mark.mjs` `main()` | the file (CLI), `unitPathsOf()` | `skill-auto-pipeline` `## Unit-suite runs` Final run calls it as a bare command (ship Step 3, finish Part 4, verify mode, commit mode and the Scoped gate fallback read that section); the self-test imports `unitPathsOf` and runs the CLI | the existing `SUITE_MARK_RULE` (`Bash(node .claude/scripts/suite-mark.mjs *)`) in `allow` and `runExtra` already matches it; one new `usageRows` row; `references/checklist.md` |
| `pipeline.unitPaths` | `.claude/bootstrap.json` of the project | — | `unitPathsOf()` reads it when `covers full` runs | `checkParams()` rule; `references/contracts.md`; `references/checklist.md`; `bootstrap.example.json` |

No model, route, module or queue.

## Breaking changes

- `suite-mark.mjs` `parseArgs()`: `covers full` was a usage error (exit 2) and is now a command. Consumers: the self-test test "covers takes only the suite e2e and no --base or --version-file" (`run(r, 'covers', 'full', '--report', REPORT)` expects usage), changed in step 3; no skill text calls `covers full` today (`grep -rn "covers full" skills/` finds none before this plan).
- The Commands row label `Suite mark: covers (pipeline runs)` becomes `Suite mark: covers e2e (pipeline runs)`. Consumers: `render.mjs` `usageRows`, `test/bootstrap-project.test.mjs` `SUITE_MARK_ROWS` (changed in steps 4 and 8); each project's rendered `AGENTS.md`/`README.md` (changes with its upgrade). No skill and nothing in `apps/` reads the row by its label.
- `skill-5-ship` Step 3: the exact "One exception" sentence changes. Consumer: `test/bootstrap-project.test.mjs` ship reuse test (`step3.includes('One exception: unattended with `--report`, …')`), updated in step 8. Step 5: the sentence "The `Test (end to end)` row that ends with `(suite-mark covers)` (Step 3) counts as skipped too." changes; its assertion is updated in step 8.
- The Final run item numbers do not change (the **Covers** bullet goes inside item 2). The Fresh sessions rule that says "from item 1" and the Scoped gate item 3 ("→ the full run of the **Final run** below") stay true; the Scoped gate fallback now also gets the **Covers** bullet.
- A project with `pipeline.unitPaths` set skips the Final run for a change outside those paths. A project without it keeps today's behaviour.

## Steps

1. `suite-mark.mjs`: header: `covers` becomes two lines, `covers e2e --report <report .md>` and `covers full --report <report .md> --base <ref> [--version-file <path>]`, with the exit codes of **Contracts**; the `covers` paragraph says that `covers full` reads `pipeline.unitPaths` and compares since the full mark, or against the merge base when there is no mark. Add the `covers full` line to `USAGE`. Move the body of `e2ePathsOf(root)` into a private `pathsOf(root, key)` (the messages name `pipeline.<key>`); `e2ePathsOf(root)` returns `pathsOf(root, 'e2ePaths')`; add `export function unitPathsOf(root)` returning `pathsOf(root, 'unitPaths')`, with a doc comment in ASD-STE100.
2. `suite-mark.mjs` `parseArgs()`: accept `covers` with suite `e2e` (as today: `--report` only) or `full` (`--report` and `--base` required, `--version-file` optional, no `--file`); any other suite → usage. `main()`: for `covers full`, `patterns = unitPathsOf(root)`; empty → `no unit-suite paths: pipeline.unitPaths in .claude/bootstrap.json is empty` on stderr, exit 2. Then `mb = oneLine(git(['merge-base', 'HEAD', a.base], root))` (a bad base throws → exit 2) and `extra = coveredPaths(changedPaths(root, mb).filter((x) => ignored(x)), patterns)` (the ignored paths that a pattern names). Then: when the mark file does not exist → `{ change, unknown } = changeOf(root, a.base, normalVersionFile(a.versionFile))`, `hit` = `coveredPaths(change, patterns)` plus `unknown`, `n` = `change.length + unknown.length`; else `r = readMark(mark, 'full', false)` (a bad mark → `no mark: …` on stderr, exit 2), `entries = changedEntries(root, r.mark)`, `hit` = `coveredPaths(entries.map((x) => x.p), patterns)` plus the paths whose `now` or `want` is in `ALWAYS_CHANGED`, `n` = `entries.length`. In both cases add `extra` to `hit`. Without duplicates, sorted; print and exit as in **Contracts**. The `catch` branch already deletes a mark only for `start` and `record`.
3. `suite-mark.selftest.mjs`: add a fixture `unitRepo(unitPaths)`: `repo()` with `.claude/bootstrap.json` (`{ "pipeline": { "unitPaths": … } }`) in the base commit, and `src/app.js` put back to its base text on the work branch (`repo()` edits it). Add the `covers full` cases of **Tests**. Rename the test "covers takes only the suite e2e and no --base or --version-file" to "covers: e2e takes no --base or --version-file; full needs --report and --base; any other suite is a usage error", and change its line `run(r, 'covers', 'full', '--report', REPORT)` to `run(r, 'covers', 'unit', '--report', REPORT)` (still usage, exit 2). Run `node --test skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs`.
4. `render.mjs` `checkParams()`: turn the `pipeline.e2ePaths` rule into a loop over `['e2ePaths', 'unitPaths']`, with the same three messages for each key (`pipeline.<key> must be a list of texts`, `pipeline.<key>: an empty pattern matches every path`, `pipeline.<key>: "<x>" is not a valid regular expression`). `buildVars()` `usageRows`: rename the `covers` row to `| Suite mark: covers e2e (pipeline runs) | \`node .claude/scripts/suite-mark.mjs covers e2e --report <report .md>\` |` and add after it `| Suite mark: covers full (pipeline runs) | \`node .claude/scripts/suite-mark.mjs covers full --report <report .md> --base <ref>\` |`.
5. `skill-auto-pipeline/SKILL.md` `## Unit-suite runs`, **Final run** item 2: "First the two cases of a run with fresh sessions:" becomes "First these cases, in this order:". In the **Suite result** bullet, "Any other case (…) → the ordinary path below." becomes "Any other case (…) → the next bullet." (so an unusable result goes to **Covers**). Between the **Suite result** bullet and the **Suite cut** bullet, add a bullet **Covers** (when no suite result was used, the report has no Timeline line that ends with `full run failed — fix round`, and the report's newest `suite full between sessions: exit` line, if any, is not `exit 1`): "Run `node .claude/scripts/suite-mark.mjs covers full --report <report> --base origin/<base> --version-file @@CHANGELOG_VERSION_FILE@@`" inside `@@IF HAS_VERSION_BUMP@@`, and the same without `--version-file` inside `@@IFNOT HAS_VERSION_BUMP@@` (the pattern of the `scope full` lines). "Write the Timeline line `<gate>: covers full exit <code> — <its output (stdout or stderr)>`. Exit 0 → no full run (also for a Scoped gate that fell back to it): the line ends with `— skipped`; in the Final run, the Verification row is `Test (full): skipped — <its output> (suite-mark covers)`. Exit 1 or 2 → the next bullet." The **Suite cut** bullet starts "(with `--fresh-sessions=all`, when no suite result was used and **Covers** did not skip)". **Flaky rule**: add one sentence right after its header "(after a failed full run, before `/skill-3-test` Step 3 item 2a):", so it comes before every hand-over of the rule ("The run failed, as today, when: …" and "A file fails again, or exit 1 or 2 → `/skill-3-test` Step 3 item 2a decides"): "When this rule does not make the run green, first write the Timeline line `<gate>: full run failed — fix round` (once per failed run); from then on, no Final run of this run uses the **Covers** bullet, also after a resume." **Fix round**: after "then do the Final run again" add "(without the **Covers** bullet: after a failed run, the suite runs again)".
6. `skill-5-ship/SKILL.md` Step 3: the exception sentence becomes "One exception: unattended with `--report`, "Test (full)" is the Final run of `skill-auto-pipeline` `## Unit-suite runs`: it reuses a green run that `suite-mark.mjs check full` reports unchanged, or skips a suite that `suite-mark.mjs covers full` reports not covered, after either merge outcome and in a retry, and reruns flaky files alone (below)." In "Reuse of a green suite", after the `check full` exit 0 sentence add: "Else the Final run's **Covers** bullet can skip it: the PR-body Verification row is then `Test (full): skipped — <its output> (suite-mark covers)`, counted under skipped in the `Checks:` line." Step 5: "The `Test (end to end)` row that ends with `(suite-mark covers)` (Step 3) counts as skipped too." becomes "A `Test (full)` or `Test (end to end)` row that ends with `(suite-mark covers)` (Step 3) counts as skipped too."
7. `skill-6-finish/SKILL.md` Part 4 item 1: "When no counted file changed since the green run of the ship, `check full` exits 0 and nothing runs." becomes "When no counted file changed since the green run of the ship, `check full` exits 0 and nothing runs; when no file changed since that run (or, with no green run, since the merge base) is a unit-suite path, `covers full` exits 0 and nothing runs."
8. `test/bootstrap-project.test.mjs`: add and update the tests of **Tests** → render. Run `node --test test/bootstrap-project.test.mjs`.
9. `references/checklist.md`: the "The repo's own command rows" row says "the eight `suite-mark` rows" (was "seven"); the `suite-mark.mjs` row adds "decides whether the unit suite sees the change (`covers full`, `pipeline.unitPaths`)"; a new "Find these yourself" row after the `pipeline.e2ePaths` row: "The paths the unit suite covers | `pipeline.unitPaths` | only when "Test (full)" is set: the folders the unit test runner reads (its `rootDir`, `roots`, `include` or `testMatch`), its config file, the manifest and the lockfiles, the build config it uses (for example `tsconfig.json`), as regular expressions; never an empty pattern (it matches every path); when in doubt, list the path (a missing path skips a needed run); a lockfile that the version bump changes (for example `package-lock.json`) makes every run covered, which is safe but never skips; a pattern that names `.plans/` or `changelog.d/` counts there too (one that names `changelog.d/` makes every run covered, because each run adds a release note); empty keeps the Final run after every change". `references/contracts.md`: a row `pipeline.unitPaths[]` | list | no | "Regular expression texts of the paths the unit suite ("Test (full)") covers, including its config, the manifest and the lockfiles. `suite-mark.mjs covers full` reads them when it runs, so a hand edit counts at once (then `render.mjs <repo> --rehash`, so the dashboard does not show a bootstrap update); it matches the files changed since the green full run, or the change against the merge base when there is none (a version-only change of the version file does not count); the Final run skips "Test (full)" when no changed file matches. Never an empty pattern. Empty = the suite always runs". `references/bootstrap.example.json`: add `"unitPaths": ["^src/", "^package\\.json$", "^pnpm-lock\\.yaml$", "^tsconfig\\.json$", "^jest\\.config\\."]` to `pipeline`, after `e2ePaths`.
10. Add the release note with `/changelog-entry` (`changelog.d/20261210-unit-suite-covers.yaml`, `audience: internal`; the developer note says that projects get it with their bootstrap upgrade and must fill `pipeline.unitPaths` to get the skip); run `node .claude/scripts/changelog-validate.mjs --base origin/main`.
11. `docs/roadmap.md` "Fast lane" line: "plan 1 (… `.plans/20261210-111919-unit-suite-covers.md`) is written" becomes "plan 1 (… `.plans/done/20261210-111919-unit-suite-covers.md`) is built". The parent plan's Plans item 1 points at `.plans/done/20261210-111919-unit-suite-covers.md` and says "built".
12. The PR body lists under Open points: fill `pipeline.unitPaths` in each project (owner, in the upgrade interview, or by a hand edit of `.claude/bootstrap.json` and then `render.mjs <repo> --rehash`; the owner-values flow asks only for the `OWNER_VALUES` keys of `render.mjs`, and this optional list is not one), and check the first pipeline run of an upgraded project with the answer (its Timeline must show `covers full exit 0 — <output> — skipped` for a change outside the paths, and `covers full exit 1` for a change inside). This repo's own `.claude/scripts/` and `.claude/skills/` copies, and the renamed `Suite mark: covers e2e` row and the new `covers full` row of its root `AGENTS.md` Commands table, come with its bootstrap upgrade (owner, by hand). Not steps of the run.

## Tests

### Unit tests

`suite-mark.selftest.mjs`, fixture `unitRepo(["^src/", "^package\\.json$"])` (step 3: the base commit holds the answers file and `package.json` with `"version": "1.0.0"`; the work branch starts with no change):

No mark (compare against the merge base):

- the branch edits `scripts/tool.js` → `covers full --report <r> --base main` exits 0 and prints `not covered: 1 changed files, none matches a unit-suite path`.
- the branch edits `src/app.js` → exit 1 and prints `covered: src/app.js`.
- the branch adds an untracked `src/new.js` → exit 1 and lists it.
- the branch changes only the version of `package.json` to `1.0.1`, with `--version-file package.json` → exit 0 with `0 changed files`; the same change without `--version-file` → exit 1 and lists `package.json`.
- edits only under `.plans/` and `changelog.d/` → exit 0 (no pattern names them).
- with `unitPaths` `["^src/", "^changelog\\.d/"]`: the branch adds `changelog.d/x.yaml` → exit 1 and lists it (an ignored path that a pattern names counts).
- an unregistered nested repository `vendor/tool/` → exit 1 (its content is not known).

With a full mark:

- the branch edits `src/app.js`, `start full` and `record full` (a green run), then edits `scripts/tool.js` → `check full` exits 1, and `covers full` exits 0 with `not covered: 1 changed files, …` (`src/app.js` changed against the base but not since the mark).
- the same, then edits `src/other.js` → exit 1 and lists only `src/other.js`.
- a bad mark (`v: 2`) → exit 2 with `no mark:`; the mark file is still there.
- with `unitPaths` `["^src/", "^changelog\\.d/"]`: a green mark, then the branch adds `changelog.d/x.yaml` → exit 1 and lists it (the ignored path counts also with a mark).
- a valid mark and `--base no-such-ref` → exit 2 (the base is always read).

Errors:

- an answers file with `"unitPaths": []`, with no `pipeline` key, or no answers file → exit 2 with `no unit-suite paths`.
- an answers file with bad JSON, or with the pattern `"("` → exit 2.
- an answers file that has only `e2ePaths` → `covers full` exits 2 (the lists are separate); with only `unitPaths`, `covers e2e` still exits 2 with `no end-to-end paths`.
- `covers full` with no `--base`, or with no `--report` → usage, exit 2; `covers unit --report r.md` → usage, exit 2.
- a bad base (`--base no-such-ref`) with no mark → exit 2.
- after each `covers full` call, the mark file and the pending file are as they were before (it only reads).
- `unitPathsOf(dir)`: `[]` for a missing file or field; throws for `"unitPaths": "^src/"` and for `[1]`; returns the `RegExp` list for a valid answer. `e2ePathsOf(dir)` keeps its messages (`pipeline.e2ePaths is not a list of texts`).

Each case fails without the feature (no `covers full` command, a match on every path, a version bump that counts, a compare against the base when a mark exists, or a skip with no list).

`test/bootstrap-project.test.mjs`:

- `SUITE_MARK_ROWS`: the `covers` row is `| Suite mark: covers e2e (pipeline runs) | …covers e2e… |`, and a new row `| Suite mark: covers full (pipeline runs) | \`node .claude/scripts/suite-mark.mjs covers full --report <report .md> --base <ref>\` |` follows it; the core-script test still finds every row in AGENTS.md and README.md, each with two cells, and still runs the rendered self-test (now with the `covers full` cases).
- `checkParams()`: `pipeline.unitPaths: "x"`, `["("]` and `[""]` each give the matching `pipeline.unitPaths: …` error; `["^src/"]` and no field give none. The `pipeline.e2ePaths` cases still pass.
- The Unit-suite runs Final run test (`between(units, '- **Final run**', '- **Flaky rule**')`): the **Covers** bullet holds `covers full --report <report> --base origin/<base>` (with `--version-file` in a render with a version file, without it in a render without one), the Timeline line `<gate>: covers full exit <code> — <its output>`, "the line ends with `— skipped`", and the row `Test (full): skipped — <its output> (suite-mark covers)`; in the text, `**Suite result**` comes before `**Covers**`, and `**Covers**` comes before `**Suite cut**`; the Suite cut bullet holds "**Covers** did not skip"; the **Covers** bullet's condition names "full run failed — fix round" and "`suite full between sessions: exit` line, if any, is not `exit 1`"; in `between(units, '- **Flaky rule**', '- **Fix round**')`, the Timeline line `<gate>: full run failed — fix round` comes before "The run failed, as today" and before "`/skill-3-test` Step 3 item 2a decides" (not the bare "item 2a": the rule's header already holds it); the **Fix round** text (after `- **Fix round**`) holds "without the **Covers** bullet"; no rendered file has a leftover `@@`. The Scoped gate assertion "→ the full run of the **Final run** below" still passes.
- The ship reuse test: the new "One exception" sentence (with `covers full`) replaces the old exact assertion; the "Reuse of a green suite" paragraph holds the **Covers** sentence; the `Checks:` rule sentence is "A `Test (full)` or `Test (end to end)` row that ends with `(suite-mark covers)` (Step 3) counts as skipped too."
- The finish Part 4 text (rendered with the decision-sheet module): item 1 holds "`covers full` exits 0 and nothing runs".

### End-to-end tests

None — this change adds or changes no endpoint of the dashboard API, and the repo has no end-to-end command ("Test (end to end)" is "not available yet").

### Harness constraints

The skill texts are instructions for a model; a unit test can only assert that the rendered text holds the commands and their order (Suite result → Covers → Suite cut; no Covers in the Fix round). Whether a real run skips the unit suite is checked after the upgrade on the first pipeline run of a project with `pipeline.unitPaths` (Open point): its Timeline must show `final unit-suite run: covers full exit 0 — <output> — skipped` for a change outside the paths, and a run with a change inside must show `covers full exit 1` and the suite run. A failed suite result between sessions (used, or not used in "stop at verify" and "full" modes, where the `exit 1` line of the launcher stops **Covers**) and a Fix round are text-only here; the first real one is checked by its Timeline. A resume after a crash inside a Fix round (or inside a `/skill-3-test` item 2a fix) finds the `full run failed — fix round` Timeline line and does not use **Covers**; a crash between the failed run and that line is the known limit of the decision. The compare with no mark trusts the base branch tip to be green (its own CI).

### AI output

None.

## Browser test

None — the change has no screen: it changes a template script, the render and skill texts.

## How to verify

```bash
node --test skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs
node --test test/bootstrap-project.test.mjs
grep -n "suite-mark.mjs covers full" skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md
grep -n "covers full" skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md
grep -n "covers full" skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md
node .claude/scripts/changelog-validate.mjs --base origin/main
node .claude/scripts/check-slot.mjs full
```
