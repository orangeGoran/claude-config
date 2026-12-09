**Validation round:** 1

## Plan validation: 20261209-030705-plan-size-check.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The plan follows the run-report pattern closely. Most of the files, symbols, numbers and commands it names exist as stated. Two things break as written. First, step 7 changes the AGENTS.md pipeline-row sentence, and that breaks an existing assertion in `test/run-report.test.mjs:100`, which the plan says "still passes". Second, the CLI guard in step 1 is not the repo's pattern, and it does not run the CLI on macOS temp paths, so the plan's own render test fails. Both fixes are small.

### Blocking issues

1. [Breaking changes / Tests] Step 7 adds "the plan-size rows" to the pipeline-row sentence. The current text is `... the suite-mark rows, the check-slot row and the run-report rows) only when ...` (`skills/bootstrap-project/templates/core/AGENTS.md.tmpl:120`). `test/run-report.test.mjs:100` asserts the exact substring `'the check-slot row and the run-report rows'`. The natural edit ("the check-slot row, the run-report rows and the plan-size rows") breaks that assertion. The plan says "`test/run-report.test.mjs` still passes (its rows and rules are unchanged; step 9)" (plan lines 99, 112), and its Affected files and Breaking changes sections do not list that test. Fix: give the exact new sentence in step 7. Then either (a) edit `test/run-report.test.mjs:100` to assert `'the run-report rows'` only, and add the test to Affected files, Breaking changes and the shared-files list with plan 3 (plan 3 step 8 edits the same sentence, at `.plans/20261209-024005-compaction-inside-a-step.md:113`, so it has the same problem), or (b) write a sentence that keeps the substring. (a) is better.

2. [Reference implementation / Discrepancy] Step 1 prescribes the guard `import.meta.url === pathToFileURL(process.argv[1]).href`. Every sibling core script uses `if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)))` (`run-report.mjs:850`, `suite-mark.mjs:605`, `check-slot.mjs:599` under `skills/bootstrap-project/templates/core/dot-claude/scripts/`). The plan says nothing about this deviation. The planned guard fails in two cases. (a) On macOS, `os.tmpdir()` is below `/var/folders/...`, a symlink to `/private/var`. Node gives the main module a realpath `import.meta.url`, but `argv[1]` keeps `/var/...`. The two values do not match, so the CLI prints nothing and exits 0. The `test/plan-size.test.mjs` cases that spawn the rendered `plan-size.mjs` in a `mkdtempSync(os.tmpdir())` repo (plan line 109) then fail. A project folder below a symlink has the same failure. (b) When `argv[1]` is undefined (`node -e "import(...)"`), `pathToFileURL(undefined)` throws. Fix: use the realpath guard of `run-report.mjs:850`, and add `node:url` to the list of built-ins in Hard rules (plan line 46).

### Non-blocking concerns

3. [Template placeholders] Step 4 writes the skill text "add the line `Size: ...` to **Context**". The Context heading can be renamed (`PLAN_SECTION_KEYS` includes `context`, `skills/bootstrap-project/scripts/render.mjs:85-86`), and the template already writes `**@@PLAN_CONTEXT@@**` for the same purpose (`skill-1-plan/SKILL.md:37`, tested at `test/bootstrap-project.test.mjs:3876-3879`). Use `**@@PLAN_CONTEXT@@**` in the Step 1, Step 5 and Step 7 texts. `## Affected files` is a fixed heading (not in `PLAN_SECTION_KEYS`), so the parser in `plan-size.mjs` can keep it hard-coded. Add one test case that renders with `planSections: { context: 'Background' }` and finds `**Background**` in the new Step 5 item.

4. [Step precision] Step 5 says "Step 7: after the validation status line". In the template, that line exists twice: in `@@IF MOD_CODEX@@` and in `@@IFNOT MOD_CODEX@@` (`skill-1-plan/SKILL.md:360-365`). If the new item goes inside one branch, a project with the other codex setting does not get it. Say: insert it after the `@@END@@` on line 365 (before "Show the affected files"). Make the step 3 test render with codex on and with codex off, and check that both renders have `Size after validation:`.

5. [Context accuracy] Plan line 31 says plans 4 and 5 "are not written yet" and "may also add a core script row in the same three files". Both now exist in the main checkout (untracked): `.plans/20261209-025957-finish-without-second-suite.md` and `.plans/20261209-030144-blocked-run-state.md`. A grep for `render.mjs`, `AGENTS.md.tmpl`, `checklist.md`, `skill-1-plan` and `run-report.test` finds none of them in either plan. Update the line: plans 4 and 5 share no file with this plan.

6. [Parent wording] Parent Plans item 6 (`.plans/20261208-161147-pipeline-diet-3-parent.md:112`) says the skill "proposes a split by size". Before validation, this plan splits without asking (Decisions, line 39). The reason (the existing Scope rule says "split ... without asking", `skill-1-plan/SKILL.md:22`) is good, but the plan does not name the difference from the parent wording. Add one sentence to Context. This is not an open decision of the parent (its Open decisions say "None yet").

7. [Output edge] With 1 decimal, 40,001 bytes prints `size: 40.0 KB (bar 40 KB); ... over: size`, and 40,000 bytes prints `40.0 KB ... over: no`. The output is correct, but the line looks wrong. Either say so in Contracts, or print the bytes as well (`size: 40.0 KB (40001 bytes, bar 40 KB)`). Add the 40,000 / 40,001 CLI lines to the self-test, so the format is fixed.

8. [Parser edges] `plannedFiles` does not say how it handles: CRLF line endings (`## Affected files\r`, `- ` lines with `\r`); a `## Affected files` heading inside a fenced code block (a plan that quotes the skill template); two `## Affected files` sections (take the first, or merge them); a backticked first token with a `.` that is not a path (for example a version `v1.2`). Say what each case does: strip `\r`, skip fenced blocks, take the first section. Add at least the CRLF case and the fenced-heading case to the self-test.

9. [`.plans/` paths] The parser counts `.plans/...` entries of Affected files (the parent plan, `.plans/.validations/<base>-*`). `plan-lanes.mjs` drops them (`resolveName`, `plan-lanes.mjs:223`). For the size of a change, counting them is acceptable, because they are in the PR. Say it in the Decisions line on planned files, so that the implementer does not copy the `plan-lanes` filter. Make the self-test assert it.

10. [Measured numbers] Checked: `find .plans/done -maxdepth 1 -name "*.md" -size +40000c` gives 32 files, and `.plans/done` has 77 `*.md` files. `wc -c` gives 54051, 51804 and 41501 bytes, as the plan states. None of the 32 is a `-parent.md` file, so "(parent plans included)" means only that the 77 include parent plans. Reword it, for example "(the 77 include parent plans; none of the 32 is one)".

11. [Wiring table] Line 83 says `usageRows` and `allow` are "Exported by". They are local `const`s inside `buildVars()` (`render.mjs:624`, `render.mjs:653`), and the rendered values go out through `COMMANDS_TABLE` (`render.mjs:890`) and the settings file. Write "local in `buildVars()`; rendered via `COMMANDS_TABLE` and `settings.json`".

12. [Not verified] The ticket `orangeGoran/claude-config#105` and the open from-pipeline issue list (#83, #84, #85, #95, #100) were not checked (no `gh` call in this review). Proof: `gh issue view 105` and `gh issue list --label from-pipeline --state open`.

### Edge cases the plan should address

- CRLF plan file: the heading match and the column-0 `- ` match must still work. Otherwise a Windows-edited plan says `planned files: unknown`.
- `## Affected files` inside a fenced block that comes before the real section: the parser takes the wrong section.
- An empty `## Affected files` section (heading, no items): it must print `planned files: 0`, not `unknown`. Add this case to the self-test.
- A plan path with spaces, or a path that is a directory: `cannot read <path>: <reason>`, exit 2 (directory → EISDIR). Add the directory case.
- `--max-kb 0`, `--max-kb -1`, `--max-kb 1.5`, a flag with no value (`--max-kb` last): all exit 2, as "whole numbers > 0" requires.
- A partial upgrade (skill updated, script missing): the `Size: not measured (<reason>)` path. Only the text is tested, which is acceptable (Harness constraints).

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (all exist; the guard pattern and "plans 4 and 5 not written yet" are wrong)
- [ ] Reference implementation mirrored, deviations justified (the CLI guard deviates silently, finding 2)
- [ ] Breaking changes for changed symbols listed (consumer search done) (`test/run-report.test.mjs:100` is missing, finding 1)
- [x] Wiring & registration matches the code (declared, exported, imported, registered). Core scripts are copied with the folder; `COMMANDS_TABLE` feeds both `AGENTS.md.tmpl:118` and `templates/core/README.md:17`. Wording nit in finding 11.
- [x] Scope stays inside the goal; no open decision is taken silently (wording difference from the parent, finding 6)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: not applicable, no endpoint
- [x] Restart after dashboard changes respected (no dashboard change)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (root CLAUDE.md and skills/ global folders untouched; the change is in the bootstrap templates)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run. `Bash(node --test*)`, `Bash(grep *)` and `Bash(node .claude/scripts/changelog-validate.mjs*)` are in `.claude/settings.json:25,37,45`; no deny rule matches; `.claude/scripts/changelog-validate.mjs` exists. `node --test test/run-report.test.mjs` fails today after step 7 (finding 1), so it can fail.

Answers to the briefing questions:
- Measured numbers: correct (finding 10).
- `.plans/` handling: counted on purpose, but this is not stated (finding 9).
- `@@…@@` placeholders: the new skill text must use `@@PLAN_CONTEXT@@` (finding 3) and must sit outside the MOD_CODEX branches (finding 4). `plan-size.mjs` must hold no `@@`, because `test/run-report.test.mjs:101` fails on any leftover `@@` in a rendered file.
- README.md rendering: correct. `templates/core/README.md:17` holds `@@COMMANDS_TABLE@@`, so new rows show up in both files. `test/run-report.test.mjs:56` proves the same thing for run-report.
- CLI guard: wrong (finding 2).
- Tests that pass without the feature: the negative `RUN_EXTRA_ALLOW` assertion passes alone, but it is grouped with positive assertions. No standalone empty test was found.
- No test asserts the full allow list or the full Commands table. `bootstrap-project.test.mjs:654` filters only push and PR rules, and `:2240` checks `'the check-slot row'`, which stays.
- Shared files with plan 3: `render.mjs` (`usageRows`, `allow`), `AGENTS.md.tmpl` (the pipeline-row sentence) and `checklist.md` are named correctly. `test/run-report.test.mjs` is missing (finding 1). No `Waits for` line is needed: there is no code dependency, only text conflicts in the same lines.

```
Update the plan at .plans/20261209-030705-plan-size-check.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Give the exact new pipeline-row sentence in step 7. Add test/run-report.test.mjs to Affected files and Breaking changes: its line 100 asserts the substring 'the check-slot row and the run-report rows', and adding "the plan-size rows" breaks it. Change that assertion to 'the run-report rows' (or keep the substring on purpose), and name this test as a shared file with plan 3, which edits the same sentence. Drop the claim that run-report.test.mjs is "unchanged". (evidence: skills/bootstrap-project/templates/core/AGENTS.md.tmpl:120, test/run-report.test.mjs:100, .plans/20261209-024005-compaction-inside-a-step.md:113)
2. In step 1, replace the CLI guard with the repo pattern `if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)))`. The planned `import.meta.url === pathToFileURL(process.argv[1]).href` does not match on macOS temp folders (/var vs /private/var), so the render test's CLI cases print nothing. It also throws when argv[1] is undefined. Add node:url to the built-ins in Hard rules. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:850, suite-mark.mjs:605, check-slot.mjs:599)

SHOULD FIX:
1. In the new skill texts of steps 3 to 5, write **@@PLAN_CONTEXT@@**, not **Context**. Add a render test with planSections.context = 'Background'. (evidence: skills/bootstrap-project/scripts/render.mjs:85-86, skill-1-plan/SKILL.md:37, test/bootstrap-project.test.mjs:3876-3879)
2. In step 5, put the Step 7 item after the @@END@@ of the IFNOT MOD_CODEX block, not inside either branch. Test it with codex on and off. (evidence: skill-1-plan/SKILL.md:360-365)
3. Update Context: plans 4 and 5 are now written (.plans/20261209-025957-finish-without-second-suite.md, .plans/20261209-030144-blocked-run-state.md), and neither touches render.mjs, AGENTS.md.tmpl, checklist.md or skill-1-plan. (evidence: grep of both plan files)
4. Add one Context sentence: the parent item 6 says "proposes a split", but before validation this plan splits without asking, because of the existing Scope rule. (evidence: .plans/20261208-161147-pipeline-diet-3-parent.md:112, skill-1-plan/SKILL.md:22)
5. Fix the output for 40,001 bytes, which prints "40.0 KB ... over: size": add the bytes to the line, or document the behaviour. Test the CLI lines at 40,000 and 40,001 bytes. (evidence: plan Contracts line 55)
6. Say that .plans/ paths in Affected files are counted on purpose, unlike the plan-lanes resolveName() filter. (evidence: plan-lanes.mjs:223)
7. Reword "(parent plans included)": none of the 32 files above 40 KB is a parent plan. (evidence: find .plans/done -maxdepth 1 -name "*.md" -size +40000c)
8. In the Wiring table, usageRows and allow are locals of buildVars(), rendered through COMMANDS_TABLE and settings.json; they are not exports. (evidence: render.mjs:624, 653, 890)

ADD THESE EDGE CASES:
- A CRLF plan file: strip \r before the heading and list matches (self-test case).
- A "## Affected files" heading inside a fenced code block: skip fenced blocks (self-test case).
- Two "## Affected files" sections: take the first.
- An empty Affected files section: prints "planned files: 0", not "unknown".
- The plan path is a directory: exit 2 with "cannot read <path>: <reason>".
- --max-kb 0, -1, 1.5, and a flag with no value: exit 2.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
