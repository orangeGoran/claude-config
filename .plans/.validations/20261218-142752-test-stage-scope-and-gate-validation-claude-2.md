**Validation round:** 2

## Plan validation: 20261218-142752-test-stage-scope-and-gate.md

**Verdict:** NEEDS REWORK

Most round-1 fixes are correct and complete. Two new blocking gaps break the fail-closed promise of the gate, so as written the gate can let a real failure pass. Both fixes are small and local (step 8 and the Tests list).

What I checked from round 1, and it holds:
- `parseResult()` returns the failed-line reason before it reads the `- failed:` lines (template `codex-step.mjs:232-233`, `:256-257`). So a done block with `- failed:` lines gives `tests failed: <files>`.
- `failingTests()` reads only the last summary (`codex-step.mjs:444`). It already drops `file://` (`:449`), so the extra `file://` cut in step 8 does no harm. The `:<line>` cut is needed because `normalizeFailed()` compares whole paths (`suite-mark.mjs:825-841`).
- The check-slot part format is real: `MAX_PATHS = 20` (`check-slot.mjs:159`, `:259`), `[check-slot] shard <i>/<n> exit <c>` (`:1013`), `[check-slot] failing in part` (`:1020`). SIGTERM is handled and sent on to the part groups (`:1121-1127`). `spawnSync` with `timeout` gives `error.code === 'ETIMEDOUT'`.
- F16 was rejected correctly: `codex_step()` runs `rm -f "$last"` before each session (`auto-pipeline.sh:1139`).
- The two remove lists exist (`auto-pipeline.sh:1514`, `:1827`), and the cleanup test counts exactly 2 hits per file (`test/bootstrap-project-codex-steps.test.mjs:327-330`).
- The selftest fixture of **Tests → Unit tests** gives the stated results under rules (a)–(d). I traced each case through `pathTexts()`/`importGraph()`/`testsOf()`. `test/helpers.mjs` is not test-shaped (`TEST_FILE_RE`, `suite-mark.mjs:82`), so it really is a support file.
- Plan 1's `scopeVariants` fixture gives `today` 3 → 2 under the new default (plan 1 line 123: the `'src/'` folder text was the only path to `test/roots.test.mjs`).
- The folder-rule cases of step 4 exist (`suite-mark.selftest.mjs:1047`, `:1062`, `:1075`).

### Blocking issues

- [Edge cases / fail closed] Inside one part, `failingTests()` keys its result by test name (`codex-step.mjs:443`, `:450`: `if (!found.has(name)) found.set(name, place)`). A part holds up to 20 files in one `node --test` run. When two files of the same part each have a failing test with the same name (for example `✖ returns 404`), the second file is silently dropped. It is not "not placed" either, because its name already has a place. Example: file A is a real base failure and file B breaks because of the change, with the same test name. The sort gets only A, A becomes `- base failure:`, and the gate gives `done`. — evidence: `codex-step.mjs:441-456`; plan step 8 ("For each part with a non-zero exit, `failingTests(<part text>)` gives its failing tests"); the Tests case with `✖ adds` puts the two files in two different parts, so it does not cover this. — This breaks the plan's own decision "A run with only some failures placed can never give `done`" (plan line 65). — Fix: in the gate, read the places directly: every `test at <file>:<line>:<col>` line after the part's `✖ failing tests:` line, with no dedup by name. Use `failingTests()` only for the count of failing tests with no place. Add a selftest case: one part (no shard line), exit 1, `✖ adds` in `test/a.test.mjs` and in `test/c.test.mjs` → both files go to the sort.

- [Contracts / sibling plan] The unplaced line `- failed: scoped run part <i>/<n> — exit <c>, <k> failing tests not placed (<log>)` is read as a file. `parseResult()` turns it into the reason `tests failed: scoped run part 3/3` (`fileOf`, `codex-step.mjs:253`). Plan 3+4's `codex-step.mjs open` accepts every reason that starts with `tests failed: ` and collects the `- failed:` lines as files with the same `fileOf` rule (`.plans/20261218-140958-test-stage-base-failures-partial-fallback.md:31`, `:108` step 5 (a) and (f)). Then the Claude session runs a partial step. It runs "Test (one file)" with `scoped run part 3/3` as a file, and it trusts the gate run for every other file, while an unknown file failed. This plan's parallel-plan decision (plan line 69) says the two plans fit, but it does not cover this line. — evidence: plan lines 65, 161; `codex-step.mjs:253-257`; plan 3+4 lines 31, 108. — After both plans merge, an unplaced failure gives a partial step that can pass the run with a broken test. — Fix: make an unplaced failure a result-line failure that `open` refuses. For example, set `## Result: failed — scoped failures not placed (part <i>/<n>, exit <c>, <log>)`, and keep the placed files' sort lines in `## Test runs` as evidence. Its reason does not start with `tests failed: `, so `open` gives `full: fallback: …`. Update step 8, step 9 (exit code), the Goal example, the decision "The gate fails closed", and the three Tests cases that expect `- failed: scoped run part …`.

### Non-blocking concerns

- [Cost] `gateCommand` runs the whole scoped list whenever the result line is `## Result: done`, also when the block already has a `- sandbox:` or `- failed:` line. Then `finish` falls back anyway, and the Claude session runs the scope again. The skill always writes end-to-end files as `- sandbox: <file> — end-to-end` (template `pipeline-test/SKILL.md:16`), so this happens on every plan that touches an end-to-end file. — Suggestion: skip the gate (`gate: skipped (block falls back: sandbox or failed line)`, exit 0) when the block has a `- sandbox:` or `- failed:` line.
- [Breaking changes / How to verify] `test/test-line-guard.test.mjs:112-126` reads the rendered `pipeline-test/SKILL.md`. It checks the description regex `limited to the worktree and the test line folder`, `**Test commands.**`, `test line wait` and `never write a \`- failed:\` line for it`. Step 12 rewrites the description with "…", and the file is not in **How to verify**. — Suggestion: add `test/test-line-guard.test.mjs` to step 13's run and to **How to verify**, and say in step 12 that the description keeps "limited to the worktree and the test line folder".
- [Tests] `test/bootstrap-project-run-base.test.mjs:225` has its own `TEST_DONE` with a Codex `- scoped:` line and runs the Codex test phase. It stays green, because the gate replaces that line, but it keeps the old contract. Also, nothing asserts that `gate` gets `--base origin/<want>`. — Suggestion: update that `TEST_DONE` to `- plan tests:`, and in the same case assert that the recorded `gate` argv has ` --base origin/<want> `. The wrapper already records every argv (`:247`).
- [Tests] The comment of `fakeCheckSlot`/`fakeSuiteMark` says "The launcher runs no suite, so a chain test expects no record of them" (`test/bootstrap-project-helpers.mjs:180-181`). That becomes false. Update it in step 13.
- [Scope / every project] Placing failures and the counts rely on the node:test spec reporter (`✖ failing tests:`, `test at`, `ℹ tests`). Node 20/22 print TAP when stdout is not a TTY, and the gate writes to a file. Jest, vitest and pytest print neither format. In those repos, every failing scoped run (also a pure base failure) becomes "not placed" and falls back to Claude, and the `- scoped:` line has no counts. Today Codex sorts those failures itself. This machine runs Node v24.21.0 (spec by default), so this repo is not affected. — Suggestion: state this under the decisions as accepted, fail-closed behavior for non-node:test repos, and also sum TAP `# tests`/`# pass`/`# fail` lines.
- [Behavior] Codex no longer runs the other scoped tests in its fix loop. So when the implement step broke an existing scoped test, the step now always falls back to Claude; today Codex could fix it in the loop. The parent accepts this scope (parent line 43), but the plan does not say it. Add one line under the decisions.
- [Step 8] `openSync(log)` defaults to the flag `'r'`. Name `openSync(log, 'w')` (truncate) and `closeSync` after the call.
- [Step 9 / 11] `CODEX_GATE_TIMEOUT=0` passes the whole-number guard. A `spawnSync` `timeout` of 0 means no limit. Treat 0 as 5400, or document it.
- [Edge] The time in the test line counts toward the gate limit. On a busy machine, the gate can end at the limit while it only waits, and then the full Claude step waits again. Say this in the docs sentence of step 14. `runScope` has no limit (low risk).
- [Step 11] The new `echo "- $(now) — codex test: gate started" >> "$3"` must end with `|| true`, as every write in `codex_step()` does (`auto-pipeline.sh:1152`). The function runs under `set -euo pipefail`.
- [Tests] The gate place cases say "use the repo fixture of the existing `sortFailures` cases (`repoTest`)" with `test/a.test.mjs`. The fixture helper is `sortRepo()` (`codex-step.selftest.mjs:357-366`), and it makes `alpha`, `beta`, `gamma`, `delta` and `notes`, not `a`. With `test/a.test.mjs`, `flakyFiles()` says "not a test file", and the base-failure assertion cannot hold. Name `test/beta.test.mjs` and `sortRepo()`.
- [Breaking changes] The caller list names "the repo `codex-step.mjs`", but the template `codex-step.mjs` also calls `flakyFiles` (`:50`, `:494`). After the flip, plan 1's variant `no-folders` gives the same list as `today`. Say so, or drop it from `scopeVariants()` in step 6.
- [Performance] Under `'ends'`, each `testsOf()` call builds two graphs, so it reads every JS/TS file twice. `sortFailures()` calls `flakyFiles()`, and so `testsOf()`, once per failed file (`codex-step.mjs:494`). Build both edge sets in one read pass of `importGraph()`.
- [Tests] The new proof case "lists each unit test file whose text holds `'AGENTS.md'` as a quoted text" needs a stated detection rule (`pathTexts()` is not exported, and it skips comments and regex literals). A plain regex on the raw text also matches comments, so it can fail when the code is correct. Example: match `'AGENTS.md'`/`"AGENTS.md"` on the text with `//` and `/* */` comments removed.
- [Docs, optional] The template AGENTS.md row "Codex step: mark, check, stays, finish and sort" (checked word for word by `test/codex-step-script.test.mjs:10`) does not name `gate`. `finish` is listed, so `gate` fits there too. If you add it, update that test.
- [Not verified] The probe numbers (155, 6, 167, 20, …) and the claims on this repo (the watcher case through `dashboard-helpers.mjs` as a support file; `AGENTS.md` under a quarter) need the new code. Step 5's run of `test/suite-mark-graph.test.mjs` proves them. Plan 1's code (`opts.folders`, `testWalk`, `cut`, `scopeVariants`) is not in the checkout: `scripts/test-stage-cost.mjs` and `test/test-stage-cost.test.mjs` do not exist yet. Step 1 guards this.

### Edge cases the plan should address

- Two failing tests with the same name in two files of one part. Today one of them is lost (blocking item 1).
- An unplaced failure while plan 3+4's partial step is merged (blocking item 2).
- A Codex block with `## Result: done` and a `- sandbox:` line (always, when the plan touches an end-to-end file). The gate run is wasted.
- `CODEX_GATE_TIMEOUT=0`, and a limit that ends while the run only waits in the test line.
- A repo whose "Test (one file)" row is not node:test spec output (TAP on Node 20/22 without a TTY, Jest, pytest). Every failure falls back.
- The upgrade window: the launcher and `codex-step.mjs` come from `$REPO` (`auto-pipeline.sh:1136`), and the skill comes from the worktree (`origin/main`). An old skill with a new launcher runs the scope twice (safe). A new skill with an old launcher always falls back (`incomplete result: - scoped: line`). One upgrade commit keeps the window short. Name it under **After the merge**.

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (plan 1's symbols are not merged yet; `repoTest` should be `sortRepo` for the sort fixture)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): `test/test-line-guard.test.mjs` and `test/bootstrap-project-run-base.test.mjs` are missing
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no HTTP endpoint)
- [x] Restart after dashboard changes respected (`branch-suite-core.mjs:5`, `branch-suite.mjs:12` import the template; restart under Open items)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (templates only; fleet wave per the parent)
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (missing: the same-name-in-one-part case)
- [x] Docs: current state only respected
- [ ] Contracts respected (the unplaced `- failed:` line breaks the Codex result contract that plan 3+4's `open` reads)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` and `Bash(grep *)` in `.claude/settings.json`; no deny rule matches)

```
Update the plan at .plans/20261218-142752-test-stage-scope-and-gate.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 8, do not take the places from failingTests(): it keys by test name (template codex-step.mjs:443-450), so a second file with the same failing test name in the same part is dropped and the gate can give done. Read every `test at <file>:<line>:<col>` line after the part's `✖ failing tests:` line directly, with no dedup by name; use failingTests() only to count failing tests with no place. Add a selftest case: one part (no shard line), exit 1, `✖ adds` in test/a.test.mjs and in test/c.test.mjs → both files go to the sort. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/codex-step.mjs:441-456; plan line 65)
2. Do not write an unplaced failure as a `- failed: scoped run part <i>/<n> — …` line: parseResult() turns it into `tests failed: scoped run part 3/3`, and plan 3+4's `codex-step.mjs open` accepts that reason, lists the text as a file, and runs a partial step that trusts the gate run. Make an unplaced failure set the result line to a failed reason that `open` refuses, for example `## Result: failed — scoped failures not placed (part <i>/<n>, exit <c>, <log>)`, and keep the sort lines of the placed files. Update the decision "The gate fails closed", the parallel-plan decision, step 8, step 9 (exit code), the Goal example and the three Tests cases that expect `- failed: scoped run part …`. (evidence: codex-step.mjs:253-257; .plans/20261218-140958-test-stage-base-failures-partial-fallback.md:31 and step 5 at :108)

SHOULD FIX:
1. In step 9, skip the gate (exit 0, `gate: skipped (block falls back: sandbox or failed line)`) when the done block already has a `- sandbox:` or `- failed:` line; the skill always lists end-to-end files as `- sandbox:`. (evidence: templates/modules/codex/dot-codex/skills/pipeline-test/SKILL.md:16)
2. Add test/test-line-guard.test.mjs to the step 13 run and to How to verify, and in step 12 keep "limited to the worktree and the test line folder" in the description. (evidence: test/test-line-guard.test.mjs:112-126)
3. In step 13, update TEST_DONE of test/bootstrap-project-run-base.test.mjs to `- plan tests:`, assert that the recorded gate argv has ` --base origin/<want> `, and update the comment of fakeCheckSlot/fakeSuiteMark ("The launcher runs no suite …"). (evidence: test/bootstrap-project-run-base.test.mjs:225,247; test/bootstrap-project-helpers.mjs:180-181)
4. In step 8, name openSync(log, 'w') and closeSync; in steps 9 and 11, treat CODEX_GATE_TIMEOUT=0 as 5400 (a spawnSync timeout of 0 is no limit); in step 11, end the new echo with `|| true`. (evidence: auto-pipeline.sh:1079,1152)
5. In Tests, name the sortRepo() fixture and test/beta.test.mjs for the place cases (the fixture has no test/a.test.mjs). (evidence: codex-step.selftest.mjs:357-366)
6. Add decisions: (a) placing and counts need node:test spec output, so TAP (Node 20/22 without a TTY), Jest, vitest or pytest repos fall back on every failure (fail closed); also sum the TAP `# tests/# pass/# fail` lines; (b) Codex no longer fixes other scoped tests in its loop, so a broken existing scoped test always falls back to Claude.
7. In Breaking changes, name the template codex-step.mjs as a flakyFiles caller, and say that plan 1's `no-folders` variant now equals `today` (or drop it in step 6).
8. In step 3, build the full and the import-only edges in one read pass of importGraph() (flakyFiles runs testsOf once per failed file in sortFailures). (evidence: codex-step.mjs:494)
9. In the AGENTS.md proof case, state how "holds 'AGENTS.md' as a quoted text" is found (strip comments first), so the case cannot fail on a comment.

ADD THESE EDGE CASES:
- Two failing tests with the same name in two files of one part.
- An unplaced failure with plan 3+4's partial step merged.
- A done block with a `- sandbox:` line: no gate run.
- CODEX_GATE_TIMEOUT=0, and a limit that ends while the run only waits in the test line.
- A repo whose one-file row does not give node:test spec output.
- The upgrade window: launcher from $REPO, skill from the worktree (old skill + new launcher runs the scope twice; new skill + old launcher always falls back).

Do not change anything the validation did not flag.
```
