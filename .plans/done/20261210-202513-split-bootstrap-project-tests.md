# Plan: Split test/bootstrap-project.test.mjs into area files

- **Base**: main
- **Parent**: .plans/20261208-161147-pipeline-diet-3-parent.md (item 14a)
- **Tickets**: #129
- **Sprint**: fast-lane
- **Waits for**: claude-config plan 20261210-111919-unit-suite-covers merged
- **Waits for**: claude-config plan 20261210-140356-lane-rules-and-check merged
- **Waits for**: claude-config plan 20261210-142534-fast-run merged

## Goal

`test/bootstrap-project.test.mjs` (5,486 lines on `main` at 7d44a12, `grep -c ""`) is the big file that pipeline runs read most, after `server.mjs` and `page/app.js`: 280 `Read` calls in 32 of the 72 run logs of `.plans/auto-runs/` (node one-liner over the `tool_use` `Read` blocks of `.plans/auto-runs/2*.log`, worktree prefix removed). Each read of a part of it costs context in the session that reads it, and the big-file rule of item 13 now refuses whole reads of it. This plan moves its tests, unchanged, into 11 test files (the old file and 10 new area files) of at most 800 lines each, with one shared helper module, so a step that changes one area reads one small file whole (the big-file rule refuses only files over 800 lines, `BIG_LINES` in `big-file-guard.mjs`).

This serves parent item 14 (**Big files to split**) and the **Later (not a plan yet)** item "Repeated reads inside one step".

Example, end to end:

1. Today a run changes the check-slot rules of the template `auto-pipeline.sh`. Its implement step looks for the check-slot tests in `test/bootstrap-project.test.mjs`, a file of 5,486 lines; the big-file rule refuses a whole read, so the model runs `grep -n`, reads ranges, and often reads the helpers at the top again.
2. After this plan, the check-slot tests are in `test/bootstrap-project-check-slots.test.mjs` (about 720 lines, under the 800-line limit of the rule), and the helpers are in `test/bootstrap-project-helpers.mjs` (about 300 lines). The model reads both whole with no refusal.
3. `npm test` runs the same tests as before (215 on `main` at 7d44a12: `grep -c -E "^test\(" test/bootstrap-project.test.mjs`), now from 11 files.
4. A collector run of the Fleet drawer (`collect-run.mjs`) runs `node --test` on all 11 files in its verify step, as it ran the one file before.

## Context

- Parent plan sections: item 14 (**Big files to split**), **Findings of the compaction check (2026-12-10)**, **Later (not a plan yet)** (repeated reads), item 13 (the big-file rule and its log).
- The big-file read log of item 13 (`~/.claude/pipeline-dashboard/big-file-reads.jsonl`) does not exist yet (`ls ~/.claude/pipeline-dashboard/`): this repo's `.claude/` copies get the hook with the owner's bootstrap upgrade. The ranking of item 14 uses the run logs instead (the table under **Decisions taken for the owner**).
- Decisions taken for this plan: see **Decisions taken for the owner**.
- Open decisions this plan does not take: how plans 14b and 14c keep the rule "Run the server test files one at a time" of `apps/dashboard/AGENTS.md` when they split server test files (parent item 14).

## Decisions taken for the owner

- **Ranking of item 14 (run logs, not the big-file log).** The log of item 13 has no data. The ranking counts the `Read` calls per file in the 72 run logs (`.plans/auto-runs/2*.log`), files over 800 lines only, without `apps/dashboard/server.mjs`, `page/app.js` and `page/app.css` (sprint dashboard-split owns them; `app.css` is its plan 11). Result: `test/bootstrap-project.test.mjs` 280 reads / 32 runs (5,486 lines); `apps/dashboard/test/dashboard.test.mjs` 259 / 43 (7,502); `apps/dashboard/test/watcher.test.mjs` 221 / 32 (6,073); template `auto-pipeline.sh` 185 / 17 (1,346); `apps/dashboard/test/conductor.test.mjs` 131 / 22 (3,466); `skills/bootstrap-project/scripts/render.mjs` 123 / 26 (1,656). Reason: the run logs are the same data that the hook logs, only older; a later plan can re-rank from the log when it has data.
- **One plan per file; this one first.** Reason: one file per PR keeps the move reviewable, and this file has the most reads and no server timing rules (its tests use temp folders only).
- **Pure move: no test changes.** Each test moves with its exact text; only the imports at the top of each file are new. Reason: a split that also changes tests cannot be proven by "the same tests pass".
- **The tail stays in place.** `test/bootstrap-project.test.mjs` keeps its first tests (the core render, verify and upgrade tests), the cross-repo tickets section and its last section (smaller session start). Reason: many open plans add tests to this file (for example `.plans/20261209-132846-ship-by-script.md`, `.plans/20261210-142534-fast-run.md`, `.plans/20261210-111919-unit-suite-covers.md`); a test appended at the end of the file still merges clean, and a test added inside a moved section conflicts once and goes into its new file (`/merge-parent`). The three fast-lane plans wait first (owner decision below).
- **Owner (2026-12-10), 1A: the split runs after the fast-lane plans that add tests to `test/bootstrap-project.test.mjs`.** The plan is in sprint `fast-lane` and waits for #73 (`.plans/20261210-111919-unit-suite-covers.md`), #119 (`.plans/20261210-140356-lane-rules-and-check.md`) and #120 (`.plans/20261210-142534-fast-run.md`) merged (the three `Waits for` lines of the header). Reason: those plans then merge with no conflict, and this split moves their new tests with the rest.
- **The 16,000-byte check stays in `test/bootstrap-project.test.mjs`.** It is in the smaller-session-start section (`test('the pipeline skill: a core of at most 16,000 bytes, …')`), so the sentence of `skills/bootstrap-project/references/contracts.md` that names this file stays true.
- **The copied helpers of other test files stay.** `test/compact-hooks.test.mjs`, `test/big-file-guard.test.mjs` and `test/run-report.test.mjs` have their own copies of `bootstrapRepo()` (and the first two of `pipelineBash()`); their `pipelineBash()` has no empty-HOME rule, so a switch to the shared one changes what `write_run_settings` reads. Their comment "which does not export it" is changed to name the new helper module only; the switch is a later item of the parent (14g). Reason: keep this plan a pure move.
- **At most 800 lines per file (validation round 1).** The plan-lanes section and the fresh-sessions section are each split in two at a test boundary, so every file stays at or under the 800-line limit of the big-file rule and a session can read it whole. Reason: the goal of item 14 is whole reads with no refusal.
- **The collector runs every `test/bootstrap-project*.test.mjs` file.** `collect-run.mjs` finds them with `readdirSync` (no shell glob: `run()` uses no shell). Reason: the verify gate of a collector PR must keep every test.

## Hard rules

- **Restart after dashboard changes.** Not touched: no file of `apps/dashboard/` changes.
- **No npm dependencies.** Only `node:` modules; `package.json` does not change (its `test` glob `test/*.test.mjs` already takes the new files).
- **Public repo: no private data.** The tests move with their made-up data (`acme-api`, `Ana Example`); the new helper module has no data of its own.
- **Global rules affect every project.** Not touched: no change in the root `CLAUDE.md` or in `skills/` text that is linked into `~/.claude/` except `skills/bootstrap-project/scripts/collect-run.mjs`, which runs only in this repo (the Fleet collector).
- **Never stop processes by name.** Not touched: no test starts or stops a server.
- **Tests for logic changes.** The one logic change (`bootstrapTestFiles()` in `collect-run.mjs`) gets a unit case and a run case in `test/bootstrap-collect-run.test.mjs`.
- **Docs: current state only.** `docs/plans-dashboard.md` (collector paragraph) says that the run tests every `test/bootstrap-project*.test.mjs` file, in ASD-STE100, one line per paragraph.

## Contracts

None. No contract of `skills/bootstrap-project/references/contracts.md` changes (its sentence about the 16,000-byte check stays true, see the decision above).

## Reference implementation

- Closest existing pattern: a shared test module that is not a test file: `apps/dashboard/test/pr-image-cases.mjs` (no `.test.mjs` end, so the `npm test` glob does not run it; `pr-images.test.mjs` and `markdown.test.mjs` import its `CASES`).
- Files read end to end: `apps/dashboard/test/pr-image-cases.mjs`; `test/bootstrap-project.test.mjs` lines 1–135 (imports, `bootstrapRepo()`, `webUi`, `EMPTY_HOME`, `pipelineBash()`, `HAS_JQ`, `NO_JQ`) and every `// ----` section comment (`grep -n -E "^// "`); `skills/bootstrap-project/scripts/collect-run.mjs` imports, `VERIFY_TIMEOUT_MS`, `check()` and the verify step; `test/bootstrap-collect-run.test.mjs` `VERIFY_STUB`, `setup()` and the test "a failing test/bootstrap-project.test.mjs fails the run at step verify …"; `package.json` `test` script.
- Mirror: `pr-image-cases.mjs` `export const CASES` → `test/bootstrap-project-helpers.mjs` `export` of each shared helper; `pr-images.test.mjs` `import { CASES } from './pr-image-cases.mjs'` → each area file `import { … } from './bootstrap-project-helpers.mjs'`.
- Deviations: the helper module has top-level side effects (`EMPTY_HOME` is made at import, removed on `process.on('exit')`; `render` is a top-level `await import`), as the old file had. Reason: a pure move; each test process imports the module once.

## Affected files

- `test/bootstrap-project-helpers.mjs` — new: the shared helpers, exported.
- `test/bootstrap-project.test.mjs` — modified: keeps the core tests, the cross-repo tickets section and the smaller-session-start section; imports the helpers.
- `test/bootstrap-project-run-rules.test.mjs` — new: the sections "run-command allow rules" and "permission gaps".
- `test/bootstrap-project-plan-lanes.test.mjs` — new: the first part of the plan-lanes section: from `// write plans and validation reports into a rendered repo, then run its plan-lanes.mjs` to the end of the test "plan-lanes treats a soft folder entry as soft for every file under it" (about 400 lines).
- `test/bootstrap-project-render-options.test.mjs` — new: the rest of that section: from the test "the validation skills write the report names of their author" to the line before the "pipeline diet" banner (about 420 lines: install prewarm, `--status`, `--rehash`, `--unused`, the placeholder checks, the staging gate, `rules.planSections`, the step gate).
- `test/bootstrap-project-pipeline-skill.test.mjs` — new: the sections "pipeline diet", "suite marks" and "template updates from an upgraded repo".
- `test/bootstrap-project-check-slots.test.mjs` — new: the section "parallel runs, plan 4: check slots".
- `test/bootstrap-project-pr-body.test.mjs` — new: the sections "hands-off plan 1: the decision policy …", "a follow-up turn on an open PR ends clean" and "the PR body leads with the evidence …".
- `test/bootstrap-project-owner-values.test.mjs` — new: the section "owner values: a part that needs a value the answers lack stays off in an upgrade".
- `test/bootstrap-project-finish.test.mjs` — new: the section "hands-off plan 3: the finish step of a "to PR" run (skill-6-finish)".
- `test/bootstrap-project-fresh-sessions.test.mjs` — new: the section "fresh sessions (plan 20261206-151536-handoff-default)" up to the line before the comment `// the document session ends at the suite cut; …` (about 550 lines).
- `test/bootstrap-project-suite-cut.test.mjs` — new: the rest of that section, from the comment `// the document session ends at the suite cut; …` to the line before the "smaller session start" banner (about 305 lines).
- `skills/bootstrap-project/scripts/collect-run.mjs` — modified: new exported `bootstrapTestFiles(wt)`; the verify step runs all of them; the header comment (line "verify   node --test test/bootstrap-project.test.mjs …") and the `## Verify` line of the PR body that `collectBody()` writes ("`node --test test/bootstrap-project.test.mjs` passes in the worktree") name the file set.
- `test/bootstrap-collect-run.test.mjs` — modified: `setup()` removes the other `bootstrap-project-*.test.mjs` files of the clone and can add extra files before the bare origin is made; the comments about the stub (the file header and the comment above `VERIFY_STUB`) name the file set; a unit case for `bootstrapTestFiles()`; a run case with a failing second file.
- `test/compact-hooks.test.mjs`, `test/run-report.test.mjs` — modified: the comments "(a copy of the helper of test/bootstrap-project.test.mjs, which does not export it)" and "(a copy of the helper of test/bootstrap-project.test.mjs)" name `test/bootstrap-project-helpers.mjs` and say why the copy stays (14g). Comment only. (`test/big-file-guard.test.mjs` names `test/compact-hooks.test.mjs` as its source and does not change.)
- `docs/plans-dashboard.md` — modified: the collector paragraph (`runs \`node --test test/bootstrap-project.test.mjs\``) names all `test/bootstrap-project*.test.mjs` files.
- `changelog.d/20261210-split-bootstrap-project-tests.yaml` — new: the changelog entry (`/changelog-entry`).

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| shared test helpers | `test/bootstrap-project-helpers.mjs` | named `export`s | the 11 `test/bootstrap-project*.test.mjs` files | none: `package.json` `test` glob `test/*.test.mjs` takes the new test files and skips the helper module (no `.test.mjs` end) |
| `bootstrapTestFiles()` | `collect-run.mjs` | `export function` | the verify step of `collect-run.mjs`; `test/bootstrap-collect-run.test.mjs` (`C.`) | none |

## Breaking changes

- `test/bootstrap-project.test.mjs` loses most of its tests. Consumers (from `grep -rn -l "bootstrap-project.test.mjs" --exclude-dir=.plans --exclude-dir=.git .`): `collect-run.mjs` (verify step, header, prompt) and its test, `docs/plans-dashboard.md`, `references/contracts.md` (stays true), three test comments, and old `changelog.d/` entries (history; not changed). All are in **Affected files**.
- Open plans that name `test/bootstrap-project.test.mjs` in their steps (`grep -rn -l` over `.plans/*.md`) find the moved tests by their unchanged test titles (`grep -rn "<title>" test/`). Their plan texts are not changed here; the PR body lists them under Open points.

## Steps

1. Record the baseline before any edit, in the run report: the summary lines (`# tests`, `# pass`, `# skip`, `# fail`) of `node --test test/bootstrap-project.test.mjs`, and the count of `grep -c -E "^test\(" test/bootstrap-project.test.mjs` (215 on `main` at 7d44a12; the steps compare against this baseline, not a fixed number).
2. New `test/bootstrap-project-helpers.mjs`: a header comment in the style of `pr-image-cases.mjs` (what it holds, who imports it, "not a test file: the npm test glob skips it"). Move the imports it needs and these helpers out of `test/bootstrap-project.test.mjs`, unchanged, each with `export`: `SKILL`, `EXAMPLE`, `node`, `bootstrapRepo`, `webUi`, `EMPTY_HOME` (with its `process.on('exit', …)` line), `pipelineBash`, `HAS_JQ`, `NO_JQ`, `render` (the top-level `await import`). Then, for each other top-level `const`, `let` or `function` of the file: when tests of two or more of the 11 test files (**Affected files**) use it, move it here with `export` too (known today: `readF`, `skillOf`, `PIPELINE_FILES`, `pipelineOf`, `civOn`, `between`, `renderedFiles`, `lanesWith`, `writePlans`, `runLanes`, `CHAIN_SLUG`, `chainReport` (used by `chainSetup()` and by tests of both `fresh-sessions` and `suite-cut`), and the fresh-session fakes and setup that both of those files use, for example `chainSetup`, `fakeClaude`, `fakeCheckSlot`, `fakeSuiteMark`, `CHAIN_FNS`); else it moves with the tests that use it (for example `STEP_FAKE`, which only `suite-cut` uses). A helper that moves into the shared module takes with it every top-level name that its body uses, also when no test file uses that name directly (for example `sleepMs` and `COMPACTION_LINE`, which `chainSetup()` uses); repeat until no moved helper reads a name of a test file. Find the users with `grep -n -w <name>` on the file; a name inside a template string (for example `parent`, `ms`, `args` in `fakeCheckSlot`) is not a use. The helper module imports nothing from a test file.
3. Move each section of **Affected files** into its new file, in the order the sections have today, with the exact text of each test and each section comment. Each new file starts with a 2-line comment (what area, "the tests moved from test/bootstrap-project.test.mjs"), `import { test } from 'node:test';`, `import assert from 'node:assert/strict';`, only the `node:` imports it uses, and one import of the helpers it uses from `./bootstrap-project-helpers.mjs`. A section that today uses `await import('../skills/bootstrap-project/scripts/render.mjs')` inside a test keeps it.
4. Keep in `test/bootstrap-project.test.mjs`: the first comment block, the core tests (from "a fresh render passes every required verify check …" to "verify accepts the read-only PR rules …"), the cross-repo tickets section, and the smaller-session-start section (with `SPLIT_FIXTURES`, `ANCHOR_COUNTS`, `OLD_HEADINGS`, `countOf`, `pipelineFiles`). Replace its moved helpers with one import from `./bootstrap-project-helpers.mjs`.
5. Check the size: `grep -c "" test/bootstrap-project.test.mjs test/bootstrap-project-helpers.mjs test/bootstrap-project-run-rules.test.mjs test/bootstrap-project-plan-lanes.test.mjs test/bootstrap-project-render-options.test.mjs test/bootstrap-project-pipeline-skill.test.mjs test/bootstrap-project-check-slots.test.mjs test/bootstrap-project-pr-body.test.mjs test/bootstrap-project-owner-values.test.mjs test/bootstrap-project-finish.test.mjs test/bootstrap-project-fresh-sessions.test.mjs test/bootstrap-project-suite-cut.test.mjs` prints the line count of each file; each is at most 800. A file over 800 lines moves its last section (or its last tests) into the neighbour file of the same area; never change a test to fit.
6. Run each new file alone with `node --test <file>` and fix only imports (a `ReferenceError` or a missing import) until each passes. Never change a test body. Then run the first command of **How to verify** (all 11 files together). The sums of `# tests`, `# pass` and `# skip` equal the baseline of step 1, and the per-file counts of `grep -c -E "^test\(" test/bootstrap-project*.test.mjs` add up to the step 1 count. Then read each new file next to `git show HEAD:test/bootstrap-project.test.mjs` by section and confirm that each test body is the same text (the count checks cannot see a test that was changed or replaced by a copy of another one).
7. `skills/bootstrap-project/scripts/collect-run.mjs`: new exported `bootstrapTestFiles(wt)` with a doc comment in ASD-STE100: the names in `path.join(wt, 'test')` that match `/^bootstrap-project(-[a-z0-9-]+)?\.test\.mjs$/`, sorted, each as `test/<name>`. It throws `no test/bootstrap-project*.test.mjs file in the worktree` when the list is empty or `test/` is missing (a bare `node --test` would run every test of the worktree). The verify step calls `const files = bootstrapTestFiles(wt);` right after `writeStatus(repo, { step: 'verify' })` (inside the existing `try`, so a throw fails the run with state `failed` and step `verify`, as a failed check does) and `check(wt, ['--test', ...files], VERIFY_TIMEOUT_MS, \`node --test ${files.join(' ')}\`)`. Update the header line `verify   node --test test/bootstrap-project.test.mjs …` and the `## Verify` line of `collectBody()` to say `test/bootstrap-project*.test.mjs`.
8. `test/bootstrap-collect-run.test.mjs`: `setup()` gets a second option `extra` (an object `{ <path in the clone>: <text> }`, default `{}`). After the stub is written: (a) list the clone's `test/` with `readdirSync`, keep the names that match `/^bootstrap-project-[a-z0-9-]+\.test\.mjs$/`, map each to `test/<name>` (git runs in the clone's root), and remove them with `g(repo, 'rm', '-q', '--', ...files)` only when that list is not empty. Both cases run: in the pipeline worktree the new files are not committed yet, so the clone of `ROOT` at HEAD has none (and `git rm` with no path fails); after the merge, HEAD has all 10 and every collect-run test removes them; (b) write each `extra` file and `g(repo, 'add', '--', ...)` it; then the existing commit runs, before the bare origin is made, so the worktree that `collect-run.mjs` makes from `origin/<base>` has the files. The existing failing-verify test keeps its error text. Update the header comment and the comment above `VERIFY_STUB` (they name `test/bootstrap-project.test.mjs` as the stubbed file) to say that the clone keeps only the stub of the `test/bootstrap-project*.test.mjs` files. Add the unit cases and the run case of **Tests**.
9. In `test/compact-hooks.test.mjs` and `test/run-report.test.mjs`, each comment line that says "(a copy of the helper of test/bootstrap-project.test.mjs, which does not export it)" or "(a copy of the helper of test/bootstrap-project.test.mjs)": change it to "(a copy of the helper of test/bootstrap-project-helpers.mjs; kept: see pipeline-diet-3 parent item 14g)". Comment only.
10. `docs/plans-dashboard.md`, collector paragraph: replace "runs `node --test test/bootstrap-project.test.mjs`" with "runs `node --test` on every `test/bootstrap-project*.test.mjs` file".
11. Run `/changelog-entry` for `changelog.d/20261210-split-bootstrap-project-tests.yaml` (team summary: the bootstrap tests are in 11 smaller files; the collector tests all of them).

## Tests

### Unit tests

- `test/bootstrap-collect-run.test.mjs`, new case "bootstrapTestFiles finds every bootstrap-project test file and nothing else": a temp `test/` folder with `bootstrap-project.test.mjs`, `bootstrap-project-b.test.mjs`, `bootstrap-project-a.test.mjs`, `bootstrap-project-helpers.mjs`, `bootstrap-collect-run.test.mjs`, `bootstrap-projects.test.mjs` → `['test/bootstrap-project-a.test.mjs', 'test/bootstrap-project-b.test.mjs', 'test/bootstrap-project.test.mjs']` in `sort()` order. Fails without step 7 (no export).
- Same file, new case "bootstrapTestFiles throws when there is no bootstrap-project test file": a temp folder with an empty `test/` → throws `/no test\/bootstrap-project\*\.test\.mjs file/`; a temp folder with no `test/` → the same error. Fails without the throw of step 7 (an empty list or an `ENOENT`).
- Same file, new case "a failing second bootstrap-project test file fails the run at step verify": `setup({ extra: { 'test/bootstrap-project-zz.test.mjs': <one test 'stub zz: always fails' with assert.fail()> } })` (the file is in the commit before the bare origin is made), run `go(t, ['--no-push'])` with no `FAKE_MODE` → status 1, state `failed`, step `verify`, and the error matches `/node --test test\/bootstrap-project-zz\.test\.mjs test\/bootstrap-project\.test\.mjs failed: 1 failed test: stub zz: always fails/`; no branch, no worktree, no collected line. Fails without step 7 (the old gate runs only `test/bootstrap-project.test.mjs`, the stub passes, and the run commits).
- The moved tests themselves: the 11 files pass alone and together, with the same `# tests`, `# pass` and `# skip` sums as the baseline (step 1, step 6), and the same `^test\(` line count. A lost test or a lost helper shows as a different count or a failure; a changed or duplicated test body is found by the side-by-side read of step 6 and by the `/code-review` of the verify step, not by a count.

### End-to-end tests

- None: the project has no end-to-end suite ("Test (end to end)" is "not available yet" in `AGENTS.md`), and no endpoint changes.

### Harness constraints

- None. The moved tests use temp folders only, so 11 files that `node --test` runs in parallel do not share a path (`grep -n -E "homedir\(\)|process\.env\.HOME"` on the old file finds none; each test sets its own `HOME`). The full suite in **How to verify** proves that the parallel files pass together with the rest. Risk: the fresh-session chain tests wait for a background block with a time limit (`chainSetup()`); with more files in parallel the machine is busier. A timeout there on the full run is a finding for the report, not a reason to change the test in this plan.

### AI output

None.

## Browser test

None — no screen changes; the change is test files, one script of the Fleet collector and one doc paragraph.

## How to verify

```bash
node --test test/bootstrap-project.test.mjs test/bootstrap-project-run-rules.test.mjs test/bootstrap-project-plan-lanes.test.mjs test/bootstrap-project-render-options.test.mjs test/bootstrap-project-pipeline-skill.test.mjs test/bootstrap-project-check-slots.test.mjs test/bootstrap-project-pr-body.test.mjs test/bootstrap-project-owner-values.test.mjs test/bootstrap-project-finish.test.mjs test/bootstrap-project-fresh-sessions.test.mjs test/bootstrap-project-suite-cut.test.mjs
grep -c -E "^test\(" test/bootstrap-project.test.mjs test/bootstrap-project-run-rules.test.mjs test/bootstrap-project-plan-lanes.test.mjs test/bootstrap-project-render-options.test.mjs test/bootstrap-project-pipeline-skill.test.mjs test/bootstrap-project-check-slots.test.mjs test/bootstrap-project-pr-body.test.mjs test/bootstrap-project-owner-values.test.mjs test/bootstrap-project-finish.test.mjs test/bootstrap-project-fresh-sessions.test.mjs test/bootstrap-project-suite-cut.test.mjs
grep -c "" test/bootstrap-project.test.mjs test/bootstrap-project-helpers.mjs test/bootstrap-project-run-rules.test.mjs test/bootstrap-project-plan-lanes.test.mjs test/bootstrap-project-render-options.test.mjs test/bootstrap-project-pipeline-skill.test.mjs test/bootstrap-project-check-slots.test.mjs test/bootstrap-project-pr-body.test.mjs test/bootstrap-project-owner-values.test.mjs test/bootstrap-project-finish.test.mjs test/bootstrap-project-fresh-sessions.test.mjs test/bootstrap-project-suite-cut.test.mjs
node --test test/bootstrap-collect-run.test.mjs
node --test test/compact-hooks.test.mjs test/run-report.test.mjs
grep -n "bootstrap-project\*.test.mjs" docs/plans-dashboard.md
grep -n "bootstrap-project\*.test.mjs" skills/bootstrap-project/scripts/collect-run.mjs
node .claude/scripts/check-slot.mjs full
```

The first line fails when a test fails or a file is missing, and its summary shows the `# tests`, `# pass` and `# skip` of the step 1 baseline. The second line prints one count per file; the counts add up to the step 1 count. The third line prints one line count per file; each is at most 800. Each `grep -n` line fails (exit 1) when its file lacks the new text.
