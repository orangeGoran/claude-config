**Validation round:** 2

## Plan validation: 20261218-140958-test-stage-base-failures-partial-fallback.md

**Verdict:** APPROVE WITH CHANGES

The round 1 fixes are correct against the source. I found no blocking issue. Three should-fix items make `open` safer (a fallback line from an older Codex step, open implement lint errors, the shape of a failed Codex block). Two other items prevent a test that is not in "How to verify" from failing (the SLOT_WAIT count) and fix a stale doc row.

### Round 1 fixes checked against the source

- **Shared allow list (C1/C2):** correct. `render.mjs:727-755` is the shared `allow` list (rendered into `.claude/settings.json`), and `'Bash(node --test .claude/scripts/codex-step.selftest.mjs)'` is at `render.mjs:748`. `LANE_CHECK_RULE` is at `render.mjs:563`. `build_allow_rules()` in the template `auto-pipeline.sh:591-606` reads `$REPO/.claude/settings.json` and passes the rules with `--allowedTools` (`auto-pipeline.sh:1351`), so a shared rule reaches every headless session. This repo's `.claude/scripts/auto-pipeline.sh:82` `RUN_EXTRA_ALLOW` has no lane-check rule, and `.claude/settings.json:39` has it, so the claim about `keepConfig()` holds. `runExtra` is unchanged, so the codex-off `auto-pipeline.sh` stays free of `codex-step.mjs` (`test/bootstrap-project-codex-steps.test.mjs:367`).
- **Fallback reasons (C7):** correct. `codex_step()` writes `- <now> — codex test: started` (`auto-pipeline.sh:1152`) and `- <now> — codex hook checks: lint errors in $n files ($lint)` (`:1219`), and `start_session()` writes `- <now> — test engine: codex → claude ($CODEX_REASON)` (`:1330`). `CODEX_REASON` is `timeout`, `quota or rate limit`, `codex exit <n>`, `codex not available`, `mark failed`, `finish exit <n>`, or the first line of `finish` exit 1 (`:1250`). That line is the `parseResult()` reason (`codex-step.mjs:227-262`): `tests failing` from `## Result: failed — tests failing` (the Codex skill, `pipeline-test/SKILL.md:25`), `sandbox: …`, `tests failed: …`, or `incomplete result: …`. Step 5 (a) accepts exactly the three open-work reasons. `rm -f "$last"` at `:1139` runs before the `codex not available` and `mark failed` returns, so a stale block cannot survive those two fallbacks.
- **`filled()` and `fileOf`:** both exist as inner closures of `parseResult()` (`codex-step.mjs:236`, `:253`). `openWork()` must share them or copy their rule, and the plan says "the rule of". That is fine.
- **Base names (X3):** the defect exists. `sortFailures()` has `baseNames.size &&` in the `extra` check (`codex-step.mjs:505`). Step 4 fixes it.
- **Step 3 item 3 (X4):** the quoted text exists word for word (`skill-3-test/SKILL.md:174`). The Step 2 evidence bullet (`:69`) also holds the two pinned phrases.
- **Selftests:** `sortRepo()` (`codex-step.selftest.mjs:357`), the two `sortFailures` cases (`:370`, `:409`), the `sort` process case (`:415`) and the `step` spawn helper (`:34`) all exist. In the suite-mark selftest, `scopeRepo`, `ORDERS`, `filler`, `editOrders` and `flaky` exist (`suite-mark.selftest.mjs:866-874`), and the named case is at `:1688`. `flakyFiles` is not imported yet (`:19`), and the plan says to import it.
- **Other references:** each one exists as stated. They are `flakyFiles(root, base, versionFile, names)` (`suite-mark.mjs:848`; the callers are only `suite-mark.mjs:944`, `codex-step.mjs:494` and the repo copies), the `phase-implement-test.md:27` bullet, the `phase-verify.md:5` text, the `unit-suite.md:22` sentence "A failure counts toward the failure budget; after a fix, the gate runs again from item 1.", the `render.mjs:708` row, the `AGENTS.md` row, the `docs/plans-dashboard.md:516` paragraph, `contracts.md:28`, `checklist.md:26`, the pinned row `test/codex-step-script.test.mjs:10`, the 2-import dashboard use of the template `suite-mark.mjs` (`branch-suite-core.mjs:5`, `branch-suite.mjs:12`), and `TOOL_DONE_RE` (`check-slot.mjs:1033`).
- **Live counts:** `grep -c` on `.plans/auto-runs/20261217-234828-plan-lanes-app-roots-codex-test.txt` gives 44 `- failed:` and 13 `- sandbox:` lines. The block has `## Result: failed — tests failing`, `## Summary`, `## Test runs` with a `- scoped:` line, and `## Lint`. The run report has `codex test: started` at 12:36:12 and the fallback at 14:02:42 (86 min). The plan's numbers are correct.
- **Breaking-change consumer search:** `grep -rn "flakyFiles"` finds no unlisted caller. The new Timeline lines `test step: after codex — …` and `…; not from this change: <n> files` have no parser. `skill-5-ship/SKILL.md:332` reads only the batched lines. The dashboard `core/watch.mjs:125` reads only `(quota or rate limit)`. No test pins the replaced texts of steps 11 to 15.

### Blocking issues

None.

### Non-blocking concerns

- [Edge case / correctness] Step 5 (a) takes the last `test engine: codex → claude (…)` line of the report, but it does not check that this line comes after the last `codex test: started` line. Evidence: `codex_step()` keeps the `last` file when the hook check fails (`auto-pipeline.sh:1193-1194`, `CODEX_RESULT=failed`, no fallback line, chain ends `FAILED: test`). Example: Codex test step 1 falls back (`tests failing`). On a resume, Codex test step 2 runs and its hook check refuses a change under `.claude/`. The owner resumes, and the session passes `--after-codex` because of the old fallback line. `open` then gives a partial step from the block of the refused step. Suggestion: add to (a) "the fallback line must come after the last `codex test: started` line, else `full: stale fallback line`". The `codex not available` fallback (no started line) still gives `no result block`, because `rm -f "$last"` ran. Add a selftest case for it.
- [Edge case / correctness] Step 5 (b) checks only the lint errors after the last `codex test: started`. A `codex hook checks: lint errors …` line of an earlier Codex implement step with no `codex lint fixed` line makes the same Claude session fix code files first (`phase-implement-test.md:26`, "This also holds after a fallback"). The Codex test evidence is then stale, and only the model's own judgement in step 12 (3) ("a lint fix") sends it to the Scoped gate. Suggestion: also have `open` refuse when the report has any lint-errors line and no `codex lint fixed` line (`full: lint errors open`). Note that `codex lint fixed` is written by the session into the Timeline section, while the launcher lines are appended at the end of the file (see the live report: launcher lines at lines 91-92, under `## Implementation`). So "has any" is safer than "later in the file".
- [Contracts] The partial path needs `## Summary`, `## Test runs` with `- scoped:`, and `## Lint` in a `## Result: failed — tests failing` block. Today `pipeline-test/SKILL.md:25` asks only for the Result line in that case, and the "Last message" template (`:57-69`) shows only the done block. The live block happened to have all sections. Suggestion: in step 11, add one sentence: "A `## Result: failed — tests failing` block keeps `## Summary`, `## Test runs` (with the `- scoped:` line and all sort lines) and `## Lint`". Pin it in `test/bootstrap-project-codex-steps.test.mjs`. Without it, the partial step depends on the Codex model's habit.
- [Tests not in How to verify] `test/bootstrap-project-check-slots.test.mjs:99-100` counts the phrase "the row can wait in the test line first" (`SLOT_WAIT`, `:16`) per skill: `skill-3-test` 2, and skill-auto-pipeline (with `unit-suite.md`) 3. Step 12 (3) runs "Test (one file)" with no background rule, so the implementer will probably copy the standard sentence, which adds a 3rd phrase. The AGENTS.md rule says to start each test row in the background. Suggestion: in step 12 (3) say "in the background, as Step 2a item 1 says" (no new copy of the phrase), or update the count and add this test file to steps 16 and How to verify.
- [Docs] `checklist.md:26` says "`auto-pipeline.sh` calls it, only with the codex module and a `codex` switch". After this plan, `skill-3-test` and `unit-suite.md` call `sort` and `open` in every repo. Step 17 only adds `open` to the row. Suggestion: change the end of the row to "`auto-pipeline.sh` calls mark, check, stays and finish (codex module); the Claude test sessions call sort and open in every repo".
- [Scope of the sort] Step 12 passes "every still-failing test file" to `sort`. `flakyFiles()` counts only unit test files (`suite-mark.mjs:852`), so an end-to-end file gets `- failed: <file> — not a test file: …`. That is safe (it stays a failure), but it adds a confusing line. Suggestion: "each still-failing unit test file (an end-to-end failure stays a failure)".
- [Cost] The Risk names only the Codex step time. The same cost applies to the Claude sessions: before the first fix, every failing file that is not in the diff runs alone and then on the base. Example: a change that breaks 30 direct importers costs 60 single-file runs before the first fix. Suggestion: name it in the Risk bullet (the parent's plan 2 lowers it).
- [Contract detail] The `open` output does not say what happens when one file has both a `- failed:` and a `- sandbox:` line, or the same line twice. Suggestion: dedupe by file, with `failed` winning, so line 1's `<k>` counts each file once.

### Edge cases the plan should address

- A fallback line from an older Codex test step, with the result block of a newer step that the hook check refused. Matters because `open` would trust a tree that the launcher refused.
- Implement-step lint errors still open when the test step falls back. Matters because the Claude session changes code files before `/skill-3-test` runs, so the Codex scoped run is no longer evidence.
- A Codex `tests failing` block with only the Result line. Matters because the partial step then never triggers. That is safe, but the plan's goal is lost.
- Branch run with no test names (a load crash) and a base run with names. Today `sortFailures()` writes `- base failure:` (`codex-step.mjs:507-508`, `what = lastLine`). This is mostly covered because node:test names a file that failed to load, but a runner that prints no names would hide a regression. A one-line test, or a note in the decision, would close it.
- The Codex step timeout kills `sort` while its base worktree exists. The `finally` block never runs, and `git worktree prune` cannot remove an entry whose folder is still there. This already happens today, but this plan makes it more likely (Risk: 86 of 90 minutes used). Suggestion: name it in Risk, or let `sort` prune stale `codex-base-*` worktrees at its start.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently (the parent plan records the owner decision of 2026-12-18)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint: N/A)
- [x] Restart after dashboard changes respected (listed under Open items, because the dashboard imports the template `suite-mark.mjs`)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (only `skills/bootstrap-project/references/*.md` and templates; short, generic)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source; the new `open` output is defined in Contracts)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` at `.claude/settings.json:38`, `Bash(grep *)` at `:25`; no deny rule matches; the test runner goes through the test line). Gap: `test/bootstrap-project-check-slots.test.mjs` is not in the list (see concern 4).

```
Update the plan at .plans/20261218-140958-test-stage-base-failures-partial-fallback.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In step 5 (a), make openWork() also require that the last `test engine: codex → claude (…)` line comes after the last `codex test: started` line, else `full: stale fallback line`. Add the reason to Contracts and a selftest case: an old fallback line, then a newer `codex test: started` line with no fallback line after it, and a good result block → full. (evidence: auto-pipeline.sh:1193-1194 keeps the result file when the hook check fails; :1330 writes the fallback line only on fallback)
2. In step 5 (b), also refuse a partial step when the report has any `codex hook checks: lint errors` line and no `codex lint fixed` line (`full: lint errors open`), because the session fixes implement-step lint files before /skill-3-test runs. Add a selftest case for an implement-step lint line before `codex test: started`. (evidence: phase-implement-test.md:26; launcher lines are appended at the end of the report, the session's lines go into the Timeline section)
3. In step 11, add to the Codex pipeline-test skill: "A `## Result: failed — tests failing` block keeps `## Summary`, `## Test runs` (with the `- scoped:` line and every sort line) and `## Lint`." Pin the sentence in test/bootstrap-project-codex-steps.test.mjs. (evidence: pipeline-test/SKILL.md:25 and :57-69 ask for the sections only in the done block)
4. In step 12 (3), say the "Test (one file)" run starts in the background "as Step 2a item 1 says", and do not copy the sentence "the row can wait in the test line first". Or update the count in test/bootstrap-project-check-slots.test.mjs:99 and add that file to step 16 and How to verify. (evidence: test/bootstrap-project-check-slots.test.mjs:16, :99-100)
5. In step 17, also change the end of the checklist.md codex-step row: auto-pipeline.sh calls mark, check, stays and finish (codex module); the Claude test sessions call sort and open in every repo. (evidence: skills/bootstrap-project/references/checklist.md:26)
6. In step 12, pass only the still-failing unit test files to `codex-step.mjs sort` (an end-to-end failure stays a failure). (evidence: suite-mark.mjs:852 counts only unit test files)
7. In the Risk bullet of Context, add the Claude-side cost: before the first fix, each failing file that is not in the diff runs alone and then on the base. (evidence: plan step 12 sort rule)
8. In Contracts and step 5 (f), dedupe the open files by path (`failed` wins over `sandbox`), so `<k>` counts each file once.

ADD THESE EDGE CASES:
- An old fallback line with the result block of a newer Codex test step that the hook check refused → full.
- Implement-step lint errors still open at the test fallback → full.
- A Codex `tests failing` block with only the Result line → full (`incomplete result: ## Summary`), already covered by (d); name it in Tests.
- Branch run with no test names and a base run with names: say in the decision whether it stays a base failure, and add one sort test case.
- A Codex step timeout during `sort` leaves its base worktree registered: name it in Risk, or prune stale `codex-base-*` worktrees at the start of `sort`.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
