**Validation round:** 6

## Plan validation: 20261220-130144-lean-browser-tester.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The round 5 fixes F49-F56 are in the plan and match the template files. Each new test string occurs in the text that the steps ask to write, inside the slice that the test reads. Three gaps remain, and none of them is blocking: (1) one test check cannot fail as written; (2) the sheet can show the finish rerun's untested items twice; (3) the `## Open items` lines can repeat when the Test phase runs again.

### Blocking issues

None.

### Non-blocking concerns

- [Tests / a check that cannot fail] The Tests section says that the rendered Step 4 (Summary) has "incomplete: <k> items not tested" in both Browser test bullets, and that the no-ticket `skill-3-test` has it "in its Browser test bullet" (plan lines 91-92). Step 3 also writes the same string into Step 2.5 item 5 (plan line 76). A check on the whole file therefore passes when the Summary edit is missing. The bullets are the lines that start with `- **Browser test:**` under `## Step 4 — Summary` (`skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:203`, `:214`, `:217`). Suggestion: tell the test to read `between(t3, '## Step 4 — Summary', 'Next:')` and the line that starts with `- **Browser test:**` there, in both fixtures.
- [Duplicate Needs you items after finish] Step 4c adds the ✅ condition "the report has no `incomplete: <k> items not tested` line" (plan line 80). Step 4a writes the `## Finish` line `- browser: needs you (browser test on the merged tree incomplete: <k> items not tested: <items>)` (plan line 78), and that line contains the same substring. The sheet reads `## Finish` (`decision-sheet/SKILL.md:50`) and makes each `needs you (<reason>)` line a Needs you item (`decision-sheet/SKILL.md:222`). So a rebuild in finish Part 4 can make the Browser test line 🔴 with a `no rule` item "items not tested", and also add the `## Finish` item. The owner then sees the same gap twice. This is the same class of duplicate that F55 fixed for `## Open items`. Suggestion: in 4c, write "the `## Browser test` section of the report has no `incomplete: …` line", and say that the `- browser: needs you (…)` line of `## Finish` is the one Needs you item of the merged-tree test.
- [Stale or repeated Open items lines] Step 4 and step 4d each add one `## Open items` line per untested item (plan lines 77 and 81). The Test phase can run again on the same report. This happens after a fast to full fall back, which goes on at `phase-implement-test.md` item 2 after the fast run already ran Step 2.5 (`phase-fast.md:18`, `:64`), and on a resume of the Test phase. The old lines stay, and the sheet counts them, including items that the new run did test. Suggestion: add "replace the earlier `browser test incomplete:` lines of `## Open items`" to both texts.
- [Finish line through the script] The unattended call is `run-report.mjs finish --line '<that line>'` (plan line 78). The script rule allows no `'`, backtick, `$` or `|` in the text (`skill-6-finish/SKILL.md:38`), but `<items>` is free text from the tester. With the `not tested (budget):` prefix in each item, the line also gets nested parentheses inside `needs you (…)`. Suggestion: list the items without the prefix (`<route>, <width>, <check>`). Say that an item with one of these characters is written by hand, as for exit 2, the same as the `q<n>` lines (`skill-6-finish/SKILL.md:91`).
- [Parent decision wording] The parent's owner decision says "a later round retests only the failed and fixed items" (`.plans/20261220-130143-browser-test-diet-parent.md:28`). The plan also sends round 1's budget-untested items to round 2 (plan lines 70, 75, 76). This is a first test, not a retest, so it does not go against the decision. But the plan does not say why. Suggestion: add one line under Context or Decisions that explains the addition.
- [Test location] The finish checks of the new test (plan line 92) belong next to the existing merged-tree browser test in `test/bootstrap-project-finish.test.mjs:98`, and not in the PR-body test file. This is a style point only.
- [Docs, older gap] `skills/bootstrap-project/references/checklist.md:17` lists `.claude/agents/plan-validator.md` in the target state, but not `lean-reviewer.md`. `browser-tester.md` will also be missing. This is optional, and no test reads the list.

### Edge cases the plan should address

- Finish Part 4 rebuilds the sheet after a merged-tree rerun with untested items. The result must be one Needs you item, not two (see above).
- A fast run falls back to full after the browser check, or a Test phase resumes. The `browser test incomplete:` lines must not repeat or go stale.
- An untested item text holds `'`, `$`, a backtick or `|`. The `run-report.mjs finish --line` call must not fail, and nobody may change the text to make it fit.
- The original run is incomplete, and the finish rerun on the merged tree tests everything. The `incomplete` line of `## Browser test` still makes the sheet 🔴. Say whether a full merged-tree round clears it.

### Checks of the round 5 fixes

- F49: the Step 2.5 test now asks that "the tester's `notTested` list is empty" is absent (plan line 91). Step 3 writes "has no item that starts with `not tested (budget):`" (plan line 76). They match.
- F50: "write no `not tested (budget):` items", "a round that you run yourself after a refused command" and "that such a round 2 did not report as tested stays" are all in the text of step 3, inside item 5, so they are inside `between(t3, '## Step 2.5', '## Step 3')` (`test/bootstrap-project-pr-body.test.mjs:548`). They match.
- F51 / 4d: the anchor "Copy its lines under `## Browser test`" exists in `phase-fast.md:18`, inside `@@IF HAS_BROWSER_TEST@@`. No test asserts the old sentence. The test strings "incomplete: <k> items not tested" and "browser test incomplete: <item>" occur only in the new text, so the check can fail. Affected files now has 10 entries, and the Lane line says 10. They match.
- F52 / 4a: Part 3 item 6 exists (`skill-6-finish/SKILL.md:136`). `run-report.mjs finish --line` takes any `- <key>: <text>` line and replaces the line of the same key (`templates/core/dot-claude/scripts/run-report.mjs:183-195`), so `- browser:` is idempotent on a resume. The sheet makes a `needs you (<reason>)` line of `## Finish` a Needs you item (`decision-sheet/SKILL.md:222`). The step matches the code, but see the duplicate concern above.
- F53: "Add to item 5:" sends the blocked-round text to item 5, inside the Step 2.5 slice.
- F54: both Summary bullets exist (`skill-3-test/SKILL.md:214`, `:217`), but see the test-slice concern above.
- F55: the anchor "each open item is an item of Step 3" exists (`decision-sheet/SKILL.md:50`), and the test string "they are the one Needs you item of the Browser test line" is in the text of step 4c.
- F56: "An incomplete browser test does not fail the run." is now inside the quoted text of step 4.
- Other anchors (checked word for word): "a new subagent (Agent tool, `model: "sonnet"`, in the foreground)" and "the URL of the old code (@@APP_URL@@) and of the new code from item 2" (`skill-3-test/SKILL.md:151`), "stop and report `BLOCKED — browser test (<reason>)`" (`:123`), the three item 5 phrases (`:164`), "In-scope findings still open after 3 rounds" and the copy list (`phase-implement-test.md:15`), "any other finding goes on the Open line" (`follow-ups.md:10`), both ✅ rules and the `no rule` texts (`decision-sheet/SKILL.md:225`, `:228`), and both "Browser test: read …" sentences (`:56`, `:59`).
- Consumer search: no other test asserts "3 rounds", "Sonnet subagent", "Copy its lines under", "any other finding goes on the Open line" or the sheet's ✅ text. `test/bootstrap-project-finish.test.mjs:103` checks only strings that stay.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified (`lean-reviewer.md` frontmatter and sections; the extra tools are explained)
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (core agents render every file; `subagent_type` is the same pattern as `skill-4-verify/SKILL.md:147`)
- [x] Scope stays inside the goal; no open decision is taken silently (the hard stop, the replay round and the diff facts stay open)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: not applicable (no endpoint)
- [x] Restart after dashboard changes respected (no `apps/dashboard/` file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (`skills/browser-usability-test/` does not change)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected (no doc names the round count; `docs/` checked)
- [x] Contracts respected (none)
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run. Both commands use the "Test (one file)" row, with the allow rule `Bash(node .claude/scripts/check-slot.mjs *)` (`.claude/settings.json:38`, and `RUN_EXTRA_ALLOW` in `.claude/scripts/auto-pipeline.sh:83`), and no deny rule matches them. One planned check cannot fail (the Summary bullet, see above).
- [x] Release note step present (step 7, `/changelog-entry`)

```
Update the plan at .plans/20261220-130144-lean-browser-tester.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In Tests, make the Summary checks read only the Browser test bullet: the line that starts with `- **Browser test:**` inside `between(t3, '## Step 4 — Summary', 'Next:')`, in the webUi fixture and in the no-ticket fixture. Step 2.5 item 5 holds the same string, so a check on the whole file cannot fail (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:203, :214, :217; plan lines 76, 91, 92).
2. In step 4c, change the ✅ condition to "the `## Browser test` section of the report has no `incomplete: <k> items not tested` line", and add that the `- browser: needs you (…)` line of `## Finish` (step 4a) is the one Needs you item of the merged-tree test, not a second one. Add a test string for it (evidence: decision-sheet/SKILL.md:50, :222; plan lines 78, 80).
3. In step 4 and step 4d, add "replace the earlier `browser test incomplete:` lines of `## Open items`", so that a Test phase that runs again (a fast to full fall back, a resume) leaves no stale or repeated lines (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-fast.md:18, :64).
4. In step 4a, list the items without the `not tested (budget):` prefix (`<route>, <width>, <check>`). Say that a line whose items hold `'`, a backtick, `$` or `|` is written by hand, as for exit 2 (evidence: skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:38, :91).
5. Add one line under Context that says why round 2 also tests the budget-untested items of round 1: they are a first test, not a retest. The parent decision says "retests only the failed and fixed items" (evidence: .plans/20261220-130143-browser-test-diet-parent.md:28).

ADD THESE EDGE CASES:
- Finish Part 4 rebuilds the sheet after a merged-tree rerun with untested items: one Needs you item, not two.
- A fast to full fall back or a Test resume after untested items: no stale or repeated `browser test incomplete:` lines.
- An untested item text holds a quote, `$`, a backtick or `|`: the finish line is still written.
- The original run is incomplete, and the merged-tree rerun tests everything: say whether the sheet's Browser test line stays 🔴.

Do not change anything the validation did not flag.
```
