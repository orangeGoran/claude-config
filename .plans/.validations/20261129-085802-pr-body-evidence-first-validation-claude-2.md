**Validation round:** 2

## Plan validation: 20261129-085802-pr-body-evidence-first.md

**Verdict:** APPROVE WITH CHANGES

The round 1 fixes are in the plan, and they are correct: the grep is narrowed, `## Needs you` sits inside part 1, Step 6.5 has item 7, and gate row d is fixed. The two-part split matches plan 1's sheet: `## Needs you` goes in part 1, and `## Decided by policy` plus `## Checked by machines` go in part 2. Two of the new test assertions cannot pass against the text that the plan itself writes, so a run would fail in `/skill-3-test`. Four smaller gaps remain.

### Blocking issues

- [Tests / verify can never pass] The test "The gate rows name Screens" asserts that `between(ship, '## Step 5.5', '## Step 6')` "does not match `**Browser test** section`". The intro of Step 5.5 stays as it is and holds that text: "Run it when the plan has a **Browser test** section that is not `None — <reason>`". This is the same trap as round 1 F1, now in the test. Evidence: `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:271`, plan line 146. Effect: a correct implementation fails the test, and the run stops at test or verify. Fix: assert that the range does not match `PR body's **Browser test** section`.
- [Tests / contradicts own step] The test "No sheet module" asserts that `pr-feedback` (no-sheet render) has "no `## Open points`". Step 6 item 2 of the plan is not gated by `MOD_DECISION_SHEET`, and it writes "the old `## Open points` lines go by kind". That text renders into the no-sheet variant too. Evidence: plan line 125 (Step 6, older-body rule) against plan line 141. The current Step 6 is not gated: `skills/bootstrap-project/templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md:127-130`. Effect: the test fails on a correct implementation. Fix: scope the assertion to `between(fb, '## Step 5', '## Step 6')`, or assert "no `Add one line under \`## Open points\``".

### Non-blocking concerns

- [Contracts / plan 1 consistency] When the sheet has no Needs you item, plan 1 makes the sheet write `Needs you: none.` in place of its list. Evidence: `.plans/20261129-085801-hands-off-decision-policy.md:274`. This plan says the body gets "the sheet's `## Needs you` and `Status:` line and the line `None`" (plan line 113), and the Goal example says `## Needs you` "with the one line `None`" (lines 17, 19). That disagrees with "as the sheet writes it". Suggestion: part 1 copies the sheet's section as it is (with `Needs you: none.`), with no extra `None` line. Fix the Goal example to match.
- [Contracts / fixed names] Plan 1 Step 15 adds a "Fixed names" row to `skills/bootstrap-project/references/contracts.md`. That row says the three sheet sections are "in that order, inside the markers", names `skill-5-ship` Step 5 as the consumer that "pastes the sheet", and names `splitPrBody()` (first `##` section). Evidence: plan 1 line 299; `contracts.md:3` ("A template change that breaks a row here breaks the dashboard"). This plan splits the sheet in the PR body across two marker pairs and adds the `part=2` marker, so the row is wrong after this plan. `contracts.md` is not in Affected files. Suggestion: add `contracts.md` to Affected files, with one step that updates the row. In the PR body the sheet is two marked parts. Part 1 is `## Needs you` and the dashboard reads the first part. Part 2 is `<!-- decision-sheet:start v1 part=2 -->` inside the details block.
- [Tests / ambiguous assertion] The test "No browser test" asserts "no `### <k>.` picture block". In the same render range, the `### Done when` line holds the text "(only when `## Screens` has no `### <k>.` block". Evidence: plan line 119 against line 140. The test "Done when results for a plan without a browser test" even asserts that this text is there (line 143). A plain `includes('### <k>.')` check fails. Suggestion: assert that `### <k>. <the Done when line` is absent.
- [Tests / case mismatch] The test "Summary is the changelog entry" expects `Copy the changelog entry into \`## Summary\` again` (capital C). Step 6 writes "With `@@IF MOD_CHANGELOG@@`: copy the changelog entry into `## Summary` again" (lowercase). Evidence: plan line 125 against line 139. Suggestion: use one spelling in both places.
- [Changelog rule] Step 10 lists `kind`, `scope` and `audience` only. `changelog.d/AGENTS.md:6` says "Every entry has `summary` ... and `internal`". `/changelog-entry` adds them, but the plan step should name them. Also say in the `internal` note that this repo's own rendered copies in `.claude/skills/` (`skill-5-ship`, `skill-auto-pipeline`, `pr-feedback`, `decision-sheet`) still have the old body until a hand copy or `/bootstrap-project --upgrade`. That is the pattern in `changelog.d/20261127-plan-lanes-waiting.yaml:7`, and these copies exist (`ls .claude/skills/`).
- [Wiring list] The Wiring section names the vars that Step 5 uses, but leaves out `MOD_CHANGELOG` and `CHANGELOG_SUMMARY`, which Step 2 also uses. Both exist (`skills/bootstrap-project/scripts/render.mjs:680`, `:683`), so nothing breaks. Suggestion: add both to the list.
- [How to verify] Only the `Browser test` rename has a grep. Add `grep -rn "Open points" skills/bootstrap-project/templates` (expect no output, exit 1). Today it matches `AGENTS.md.tmpl:85`, `skill-5-ship/SKILL.md:260,317,324,326` and `pr-feedback/SKILL.md:124`. The lowercase "open points" in `skill-3-test/SKILL.md:133` is the test summary, not the body, and does not match.
- [Scope vs parent] Parent entry 2 lists five files. Evidence: `.plans/20261127-233245-hands-off-pipeline-parent.md:152`. The plan also changes `decision-sheet/SKILL.md` and `AGENTS.md.tmpl`, and gives the reason (the rename readers). This is fine. Round 1 F12 (the parent text) stays out of scope, as the caller said.

### Edge cases the plan should address

- The owner ticks a box on GitHub between Step 6 (`gh pr create`) and Step 6.5 item 7 (`gh pr edit --body-file` with the Step 5 file). The edit writes the untouched local body back and loses the tick. Diet 2 item 7.5 has the same risk. Suggestion: item 7 reads the current body (`gh pr view --json body`) and changes only `## After merge`.
- An owner unticks a policy box in part 2 while it is inside `<details>`. GitHub task-list clicks inside a collapsed block cannot be checked locally. The Harness constraints mention rendering only. Add "the boxes in part 2 can be clicked" to the first-run check.
- A PR with more than one changelog file added (for example a rebase that brought another entry). `git diff --diff-filter=A ... -- changelog.d/` lists two files. Say which one `## Summary` copies: the one that the hidden `<!-- changelog-entry: -->` line names, else the newest.
- The Architecture tree when the diff renames the plan into `.plans/done/`. The rule "the plan file is left out" must also cover the `R` line of `git diff --name-status`.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (checked: Step 4/5/5.5/6.5 of skill-5-ship, pipeline line 80 and commit mode item 1, pr-feedback Steps 1/5/6, decision-sheet Step 1 lines 54/57, `AGENTS.md.tmpl:85`, workflow `run: |` script, `splitPrBody()` at `app.js:1979`, test helpers at `test/bootstrap-project.test.mjs:16,112,1102,1104`, `KEYS`/`AUDIENCES`/`LOCALES` in changelog-validate.mjs)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): the `contracts.md` row of plan 1 is missing
- [x] Wiring & registration matches the code (no new file or var; vars exist)
- [x] Scope stays inside the goal; no open decision is taken silently (the owner inputs of 2026-11-29 are recorded)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (N/A: no HTTP API)
- [x] Restart after dashboard changes respected (no `apps/dashboard/` change)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (made-up `acme/web`, `ana-po`)
- [x] Global rules affect every project respected (templates only)
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected: two assertions cannot pass
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source; plan 1 sheet names used)
- [ ] "How to verify" commands are real and can fail: they are real (`npm test` covers `test/*.test.mjs`; changelog-validate is allowed in `.claude/settings.json:35`), but `npm test` cannot pass until the two blocking assertions are fixed

```
Update the plan at .plans/20261129-085802-pr-body-evidence-first.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In the test "The gate rows name Screens", assert that the Step 5.5 range does not match `PR body's **Browser test** section` (not `**Browser test** section`): the Step 5.5 intro "Run it when the plan has a **Browser test** section that is not ..." stays and would fail the test (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:271).
2. In the test "No sheet module", scope the "no `## Open points`" assertion of pr-feedback to `between(fb, '## Step 5', '## Step 6')` (or assert no `Add one line under \`## Open points\``): the ungated Step 6 older-body rule of this plan writes "the old `## Open points` lines" into every render (evidence: plan Step 6; pr-feedback/SKILL.md:127-130).

SHOULD FIX:
1. Part 1 copies the sheet's `## Needs you` section as it is, also when it is empty: plan 1 writes `Needs you: none.` there. Remove "and the line `None`" from the sheet case of Step 2, and fix the Goal example (steps 4 and 6) to match (evidence: .plans/20261129-085801-hands-off-decision-policy.md:274).
2. Add `skills/bootstrap-project/references/contracts.md` to Affected files and add a step: update the "Fixed names" row that plan 1 adds for the sheet sections. In the PR body the sheet is two marked parts: part 1 is `## Needs you` and the dashboard reads the first part, part 2 is `<!-- decision-sheet:start v1 part=2 -->` in the details block (evidence: plan 1 Step 15; contracts.md:3).
3. In the test "No browser test", assert that `### <k>. <the Done when line` is absent, not `### <k>.` alone: the `### Done when` line holds "has no `### <k>.` block" (evidence: plan Step 2 collapsed-block bullet).
4. Use one spelling for "Copy the changelog entry into `## Summary` again" in Step 6 and in its test (evidence: plan Step 6 against the test "Summary is the changelog entry").
5. Step 10: name `summary` and `internal` in the entry (changelog.d/AGENTS.md:6), and say in `internal` that this repo's own `.claude/skills/` copies need a hand copy or `/bootstrap-project --upgrade` (pattern: changelog.d/20261127-plan-lanes-waiting.yaml:7).
6. Add `MOD_CHANGELOG` and `CHANGELOG_SUMMARY` to the var list of Wiring & registration (render.mjs:680, 683).
7. Add to How to verify: `grep -rn "Open points" skills/bootstrap-project/templates` (no output, exit 1 = pass).

ADD THESE EDGE CASES:
- Step 6.5 item 7 reads the current PR body (`gh pr view --json body`) and changes only `## After merge`, so an owner's tick made after Step 6 is not lost.
- First-run check: the boxes of part 2 inside `<details>` can be clicked on GitHub.
- More than one added `changelog.d/` file: `## Summary` copies the one that the `<!-- changelog-entry: -->` line names, else the newest.
- Architecture tree: leave out the rename line of the plan file into `.plans/done/` too.

Do not change anything the validation did not flag.
```
