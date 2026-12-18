**Validation round:** 1

## Plan validation: 20261218-140958-test-stage-base-failures-partial-fallback.md

**Verdict:** NEEDS REWORK

Most claims check out against the repo. Symbols, line texts, selftest fixtures and pinned strings exist as stated, and `lane-check plan` prints `full (R1 size: 17 files, limit 4)`. Two findings block the plan. First, the new allow rules go only into the CONFIG block of `auto-pipeline.sh`, and `/bootstrap-project --upgrade` keeps that block, so the rules never reach this repo or the fleet. Second, the same `runExtra` push breaks an existing codex-off rendering test that the "How to verify" command runs.

### Blocking issues

- [Wiring / allow rules] The new rules `Bash(node .claude/scripts/codex-step.mjs sort *)` and `... open *` go only into `runExtra` (step 8). `render.mjs` renders `runExtra` into `RUN_EXTRA_ALLOW`, and that line is inside the CONFIG block of `auto-pipeline.sh` (template line 84; the CONFIG block is lines 63–96). An upgrade keeps the repo's own CONFIG block: see `render.mjs:1353-1354` and `keepConfig()` at `render.mjs:1418-1424`, and `skills/bootstrap-project/SKILL.md:49` ("CONFIG values (... extra run rules ...) are project facts: keep the repo's values"). This repo already shows the effect. `render.mjs:785` and `:789` push `SHIP_READ_RULES` and `LANE_CHECK_RULE` into `runExtra`, but this repo's `.claude/scripts/auto-pipeline.sh:82` `RUN_EXTRA_ALLOW` has neither rule. They reach runs only through `.claude/settings.json:36-39`, which is the shared allow list. So after the upgrade, `sort` and `open` have no allow rule in a headless run here or in the fleet repos. By the plan's own fallback rule, every `open` call then gives the full step and every sort-before-fix gives "the failure stays a failure". The run is safe, but neither goal is met. The "After the merge" line, which says the upgrade brings the rules to `RUN_EXTRA_ALLOW`, is also wrong. — Fix: add the rules to the shared `allow` list in `render.mjs:727-755`, as `SUITE_MARK_RULE` and `CHECK_SLOT_RULE` do. Keep them in `runExtra` only if the codex-off test (next item) is adjusted. Test the rules in the rendered `.claude/settings.json`, as `test/codex-step-script.test.mjs:29-30` tests the selftest rule. Fix the "Decisions taken for the owner" bullet "A new allow rule in the run overlay" and the "After the merge" text to match.
- [Breaking changes / tests] Step 8 pushes `CODEX_STEP_RUN_RULES` into `runExtra` "for every repo". With the codex module off, the rendered `auto-pipeline.sh` then holds `codex-step.mjs` in its `RUN_EXTRA_ALLOW` line. `test/bootstrap-project-codex-steps.test.mjs:367` asserts `assert.doesNotMatch(sh, /"\$cli" exec|codex_step\(\)|codex-step\.mjs/)` on that file, so the test fails. The plan's "How to verify" command runs that test file, and no step or Tests entry handles it. — Fix: apply the fix above (shared allow list only), so the line stays true. If the rules stay in `runExtra`, narrow line 367 so that it skips the `RUN_EXTRA_ALLOW=(` line, and list the change in Steps and Tests.

### Non-blocking concerns

- [Discrepancy] Goal example: "48 files fail … `- failed: <file> — in the change` for all 48 (`…-codex-test.txt`)". The file `.plans/auto-runs/20261217-234828-plan-lanes-app-roots-codex-test.txt` has 44 `- failed:` lines (lines 21–64) and 13 `- sandbox:` lines (lines 8–20). — Use 44, or name the command that gave 48.
- [Interactive rule lost] Step 12 keeps "the same first two sentences" of `skill-3-test/SKILL.md:69`. The third sentence ("Call it 'not from this change' only with evidence, for example the same failure on `<base ref>` …") goes, and the new text covers only `--report` runs. An interactive run then has no evidence rule. — Keep sentence 3 for runs without `--report`.
- [Codex reads these files] `pipeline-test/SKILL.md:8` tells Codex to "Read `.claude/skills/skill-3-test/SKILL.md` and `.claude/skills/skill-auto-pipeline/unit-suite.md` and follow the test skill". The new unit-suite item 2 rule ("Before a failure counts, sort …") then also applies to Codex. Codex could run the slow serial sort after each gate run of its fix loop, not only after the fix loop (`pipeline-test/SKILL.md:21`). — In step 11, add a sentence to the Codex replacement that says its own sort rule replaces the unit-suite item 2 sort. Or make the unit-suite rule Claude-only (`--report`).
- [Diff filter] Step 12 says "not in the diff (`git diff --name-only origin/<base>...HEAD` and the untracked files of `git status --porcelain`)". In a run, the change is uncommitted until the end, so the three-dot diff misses the modified tracked files. Those files then go to `sort`, which still says "in the change" (`changeOf()` counts uncommitted edits), so this costs a call, not a wrong result. — Use every path of `git status --porcelain` plus the `origin/<base>...HEAD` diff, or give `sort` every failing file and let `flakyFiles()` decide.
- [Fallback reason] `openWork()` reads only the block. When Codex wrote a `## Result: failed — tests failing` block and then exited non-zero, the launcher reason is `codex exit N` (`auto-pipeline.sh` template lines 1226–1233), but `open` gives a partial step. That contradicts the decision "Every other fallback (… codex exit …) runs the full Claude Test step". — Accept and say so, or let the skill also check that the Timeline reason is `tests failing`, `tests failed: …` or `sandbox: …`.
- [Mirror incomplete] The Reference implementation says the rules mirror `LANE_CHECK_RULE` "and their test". The lane-check rule also has a launch-preflight line in `run_commands()` (`auto-pipeline.sh` template line 645) and the preflight test at `test/bootstrap-project-pipeline-skill.test.mjs:614-620`. The plan keeps the launcher unchanged, so it adds no preflight. — Say that this deviation is intentional, or add the preflight line.
- [Docs] `checklist.md:26` says `auto-pipeline.sh` calls `codex-step.mjs` "only with the codex module and a `codex` switch". After this plan, the Claude test skill calls `sort` in every repo. `contracts.md:28` names only `codex-step.mjs finish` as the reader; `open` is a new reader. — Update both in step 17.
- [Test shape] Tests: `main(['open', '--report', …])` prints through `console.log`. The existing CLI cases spawn the script (`step()` in `codex-step.selftest.mjs:34`, the sort case at `:422`). — Use `step('open', …)`, or say how the test captures stdout.
- [Wait marker, not verified] Step 12 runs `sort` in the background and waits with `check-slot.mjs wait`. `sort` captures the child output of `check-slot` (`codex-step.mjs:465-468`), so its own output has no `[check-slot] done:` line. `wait` then ends only on the Bash tool's `[exited with code N]` line (`check-slot.mjs:1033,1044-1049`). This review cannot prove that the Bash tool writes that line to a background output file. A live run proves it.
- [Parallel plans] The sibling plan `.plans/20261218-140959-test-tmp-outside-repo.md` also changes `templates/modules/codex/dot-codex/skills/pipeline-test/SKILL.md` and `test/bootstrap-project-codex-steps.test.mjs`. The Context names only the overlap with plan 1. — Add it, so `/merge-parent` expects it.
- [Parent bookkeeping, for the lead] The plan takes the open decision "may Claude trust the passed Codex runs" (parent `.plans/20261218-114812-test-stage-cost-parent.md:53`; `.plans/20261215-120000-codex-test-fallbacks-parent.md:42`) on the owner's request, and narrows parent item 3 (parent line 37: "and the test files that import a changed file directly"). — Close or move those open-decision bullets, and update item 3 and item 4 in the parent list. `docs/roadmap.md` does not link the test-stage-cost parent (grep finds no `test-stage-cost`).
- [Global templates] The new `## After a Codex fallback` section and `--after-codex` render into every repo, also with the codex module off. — Optional: wrap the section in `@@IF MOD_CODEX@@`, as `phase-verify.md` does.
- [How to verify] When `runExtra` changes, also run `test/bootstrap-project-run-rules.test.mjs` and `test/bootstrap-project.test.mjs`. They print and check `RUN_EXTRA_ALLOW`.

### Edge cases the plan should address

- A `- failed: <file> — not a test file: <file>` line (the sort output for a name that is no test file, `codex-step.selftest.mjs:428`) or a `- failed: <file> — sort exit 2: …` line in the block. `openWork()` would list it as an open file, and "Test (one file)" would get a source file. Give `full` or skip such files.
- Open files that are only end-to-end `- sandbox:` files when "Test (end to end)" is "not available yet" (this repo; the live block has 13 such lines). Step 12 does not say what runs then.
- 0 open unit test files and 0 test files written by the session: Step 3 must run nothing and write the Timeline line, not call "Test (one file)" with no files.
- Run time: the live Codex step used 86 of 90 min, and the sort now runs up to 44 files one after the other (and on the base when a file fails again). A timeout loses the whole Codex result (`full: no result block`). Say this in the report line, or put a limit on the number of files that the sort runs.
- A resume of the after-codex Claude session: `codex-test.txt` still exists (it is deleted only at a new Codex step or launch), so `open` gives the same files again. That is fine, but say that the files that this session already fixed run again.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (except the count 48, which is 44)
- [ ] Reference implementation mirrored, deviations justified (lane-check preflight not mirrored, and not named as a deviation)
- [ ] Breaking changes for changed symbols listed (consumer search done): `test/bootstrap-project-codex-steps.test.mjs:367` is not listed
- [ ] Wiring & registration matches the code (declared, exported, imported, registered): the run rule's registration point does not survive an upgrade
- [x] Scope stays inside the goal; no open decision is taken silently (taken on the owner's request and recorded; the parents need updating)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run: the commands are real and allowed (`.claude/settings.json:25,38`), but as planned the run fails at `test/bootstrap-project-codex-steps.test.mjs:367`

```
Update the plan at .plans/20261218-140958-test-stage-base-failures-partial-fallback.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Put the rules Bash(node .claude/scripts/codex-step.mjs sort *) and Bash(node .claude/scripts/codex-step.mjs open *) into the shared allow list of render.mjs (the allow array, render.mjs:727-755, as SUITE_MARK_RULE and CHECK_SLOT_RULE), not only into runExtra. RUN_EXTRA_ALLOW lives in the CONFIG block of auto-pipeline.sh (template lines 63-96), which /bootstrap-project --upgrade keeps (render.mjs:1353-1354, 1418-1424; SKILL.md:49). This repo's .claude/scripts/auto-pipeline.sh:82 lacks the SHIP_READ_RULES and LANE_CHECK_RULE that runExtra got, and has them only through .claude/settings.json:36-39. Test the rules in the rendered .claude/settings.json (as test/codex-step-script.test.mjs:29-30), and fix the decision "A new allow rule in the run overlay" and the "After the merge" text. (evidence: .claude/scripts/auto-pipeline.sh:82, render.mjs:785-789)
2. Keep test/bootstrap-project-codex-steps.test.mjs:367 green: it asserts that a codex-off auto-pipeline.sh has no "codex-step.mjs". With item 1 (shared allow list only) it stays true. If the rules stay in runExtra, narrow that assertion so it skips the RUN_EXTRA_ALLOW line, and list the change in Steps, Tests and Breaking changes. (evidence: test/bootstrap-project-codex-steps.test.mjs:367; template auto-pipeline.sh:84)

SHOULD FIX:
1. Correct the count in the Goal example: the live block has 44 "- failed:" lines and 13 "- sandbox:" lines, not 48. (evidence: .plans/auto-runs/20261217-234828-plan-lanes-app-roots-codex-test.txt:8-64)
2. In step 12, keep the third sentence of the skill-3-test bullet ("Call it 'not from this change' only with evidence …") for runs without --report. (evidence: skill-3-test/SKILL.md:69)
3. In step 11, say that the Codex sort rule replaces the new unit-suite item 2 sort, because Codex reads skill-3-test and unit-suite.md. Or make the unit-suite rule apply only with --report. (evidence: pipeline-test/SKILL.md:8,21)
4. In step 12, take the "not in the diff" list from every path of git status --porcelain plus the origin/<base>...HEAD diff, or give sort every failing file. (evidence: suite-mark.mjs:856 changeOf counts uncommitted edits)
5. Say how openWork treats a block after a "codex exit N" fallback, or check the Timeline reason in the skill. (evidence: template auto-pipeline.sh:1226-1233)
6. Name the missing launch-preflight line for the new rules as an intentional deviation from LANE_CHECK_RULE, or add it to run_commands(). (evidence: template auto-pipeline.sh:635-645; test/bootstrap-project-pipeline-skill.test.mjs:614-620)
7. In step 17, update checklist.md:26 ("only with the codex module") and add codex-step.mjs open as a reader in contracts.md:28.
8. Test the open command with a spawned process (step('open', …)), not main() in-process. (evidence: codex-step.selftest.mjs:34,422)
9. In Context, name the overlap with .plans/20261218-140959-test-tmp-outside-repo.md (pipeline-test SKILL.md template, test/bootstrap-project-codex-steps.test.mjs).
10. Add test/bootstrap-project-run-rules.test.mjs and test/bootstrap-project.test.mjs to How to verify when runExtra changes.

ADD THESE EDGE CASES:
- A "- failed: <file> — not a test file: …" or "— sort exit 2: …" line in the block: openWork gives full, or skips the file.
- Open files that are only end-to-end sandbox files while "Test (end to end)" is "not available yet".
- 0 open unit test files and no new test files: Step 3 runs nothing and writes its Timeline line.
- The serial sort of many files can push the Codex step past its 90-minute limit; say what happens, or put a limit on it.
- A resume of the after-codex session runs the same open files again.

Do not change anything the validation did not flag.
```
