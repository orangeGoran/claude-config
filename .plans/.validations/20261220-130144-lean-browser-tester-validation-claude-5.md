**Validation round:** 5

## Plan validation: 20261220-130144-lean-browser-tester.md

**Verdict:** APPROVE WITH CHANGES

Focus of this round: the round 4 fixes F39-F48. F39, F41, F42, F43, F45, F46 and F47 are correct and consistent across Breaking changes, Steps and Tests. F44 is correct for the full pipeline but misses the fast lane. F40 left one old test string, and that string makes the prescribed test fail.

### Blocking issues

- [Tests / F40 leftover] The Step 2.5 test still asks for the string "the tester's `notTested` list is empty". After F40, the prescribed Step 2.5 text does not contain this string. Step 3 now writes "the tester's `notTested` list has no item that starts with `not tested (budget):`" — `.plans/20261220-130144-lean-browser-tester.md:89` (test list) against `.plans/20261220-130144-lean-browser-tester.md:75` (prescribed wording). The test checks `between(t3, '## Step 2.5', '## Step 3')` (`test/bootstrap-project-pr-body.test.mjs:548`). So the test fails against the template text that the plan prescribes. The implementer must then add a sentence that contradicts F40, or change the test without a plan basis. — Fix: remove "the tester's `notTested` list is empty" from the test list on line 89. The list already has "has no item that starts with `not tested (budget):`", which covers the new condition.

### Non-blocking concerns

- [Steps / ambiguity] In Step 3, the second "Add:" ("A round that could not test … does not count as a round …") comes right after the Step 4 (Summary) sentence. An implementer can put it into the Summary bullet. The test reads only the Step 2.5 slice (`test/bootstrap-project-pr-body.test.mjs:548`), so "does not count as a round", "try once more", "the results and findings of round 1 stay" and "not retested (<reason>)" then fail — `.plans/20261220-130144-lean-browser-tester.md:75`. Suggestion: say "Add to item 5: …".
- [Steps / both variants] Step 3 says "the **Browser test** bullet" of Step 4 (Summary). The template has two such bullets, one with tickets and one without (`skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:214`, `:217`). Step 4c names both variants for the sheet, but Step 3 does not. Suggestion: write "both **Browser test** bullets (with tickets and without tickets)".
- [Consistency sweep of F44] The fast lane runs Step 2.5 items 1–6 and only copies the browser-test lines under `## Browser test` (`skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-fast.md:18`). The new `## Open items` line per not-tested item is only in `phase-implement-test.md` (Step 4). When a fast run has the decision-sheet module off, its budget gaps reach no owner-facing line, which is the gap that F44 fixed for the full lane. Suggestion: add the same Open items sentence to `phase-fast.md:18`, or say that the fast lane follows `phase-implement-test.md` item 2 for this. This adds a 10th affected file and changes the lane.
- [Duplicate Needs you items] With the decision sheet on, the sheet makes each `## Open items` entry a Step 3 item (`skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md:50`). Step 4 adds one `browser test incomplete: <item>` Open items line per item, and Step 4c adds a `no rule` Needs you item for the `incomplete` line. So the owner can see the same untested items twice. Suggestion: in Step 4c, say that the sheet merges the `browser test incomplete:` open items into the one Browser test Needs you item.
- [Fallback contract] F45 covers the general-purpose fallback. The other fallback, "When the subagent reports a refused command, run that round yourself" (`skill-3-test/SKILL.md:151`), also has no budget rule, and the plan does not say what list it writes. The rule "the loop reads only the findings" probably applies, but the text says this only for the general-purpose fallback (`.plans/20261220-130144-lean-browser-tester.md:75`). Suggestion: write "The general-purpose fallback and a round that you run yourself write no `not tested (budget):` items".
- [Step 4 wording] The sentence "An incomplete test does not fail the run." is outside the quoted texts of Step 4 (`.plans/20261220-130144-lean-browser-tester.md:76`). It is unclear whether this sentence goes into `phase-implement-test.md`. Suggestion: quote it, or mark it as a note.
- [Scope of rendering] `browser-tester.md` renders in every bootstrapped project, also in a project with no browser test, the same as `lean-reviewer.md`. This is harmless and matches the reference. Mention it in Wiring if it is intended.

### Edge cases the plan should address

- A fast run with the decision-sheet module off reaches the budget. Its untested items need an owner-facing line (see the concerns above).
- The session runs a round itself after a refused command. The loop must not wait for `not tested (budget):` items that this round never writes.
- With the decision-sheet module on, an incomplete test must not show twice in Needs you (the Open items lines and the Browser test item).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`skill-3-test/SKILL.md` Step 2.5 lines 123/151/164, Summary 214/217; `phase-implement-test.md:15`; `skill-6-finish/SKILL.md:136`; `follow-ups.md:10`; `decision-sheet/SKILL.md:56/59/225/228`; `skill-5-ship/SKILL.md` Step 5.5 at 370 and the Findings form at 309; the test at `test/bootstrap-project-pr-body.test.mjs:544` and the no-ticket fixture at :489; `lean reviewer renders` at `test/bootstrap-project.test.mjs:710`; `notTested` is a string list, `compare.mjs:40`)
- [x] Reference implementation mirrored, deviations justified (lean-reviewer frontmatter and sections; the extra tools are explained)
- [x] Breaking changes for changed symbols listed (consumer search done: no other test asserts "3 rounds", "Sonnet subagent", "URL of the old code" or the sheet ✅ text; no rendered-file list or file count of `.claude/agents/`)
- [x] Wiring & registration matches the code (core templates render every file; `subagent_type` is the same pattern as lean-reviewer)
- [x] Scope stays inside the goal; no open decision is taken silently (hard stop and replay round stay open)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope — not applicable (no endpoint)
- [x] Restart after dashboard changes respected (no `apps/dashboard/` file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (`skills/browser-usability-test/` unchanged; template changes reach a project only after an upgrade)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected (no doc names the round count; checked `docs/`)
- [x] Contracts respected (none)
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (both commands are the "Test (one file)" row with the allow rule `Bash(node .claude/scripts/check-slot.mjs *)`, `.claude/settings.json:38`, and no deny rule matches; but the Step 2.5 test as written cannot pass, see the blocking issue)
- [x] Release note step present (step 7, `/changelog-entry`)

```
Update the plan at .plans/20261220-130144-lean-browser-tester.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Tests, in the Step 2.5 test list, remove the string "the tester's `notTested` list is empty". After F40, Step 3 writes "the tester's `notTested` list has no item that starts with `not tested (budget):`", and the test already checks that string. (evidence: .plans/20261220-130144-lean-browser-tester.md:89, :75; test/bootstrap-project-pr-body.test.mjs:548)

SHOULD FIX:
1. In Step 3, change the second "Add:" (the sentence that starts "A round that could not test") to "Add to item 5:", so that it stays inside the Step 2.5 slice that the test reads. (evidence: .plans/20261220-130144-lean-browser-tester.md:75)
2. In Step 3, name both Summary bullets: "both **Browser test** bullets of Step 4 (with tickets and without tickets)". (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:214, :217)
3. Give the fast lane the Open items line per not-tested item (phase-fast.md item that copies the browser-test lines), or state why it is not needed. Update Affected files and the Lane line when a file is added. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-fast.md:18)
4. In Step 4c, say that the sheet merges the `browser test incomplete:` open items into the one Browser test Needs you item, so that the owner does not see them twice. (evidence: skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md:50)
5. In Step 3, extend the fallback sentence: "The general-purpose fallback and a round that you run yourself (a refused command) write no `not tested (budget):` items". (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:151)
6. In Step 4, quote "An incomplete test does not fail the run." as text to add, or mark it as a note. (evidence: .plans/20261220-130144-lean-browser-tester.md:76)

ADD THESE EDGE CASES:
- A fast run with the decision-sheet module off reaches the budget.
- The session runs a round itself after a refused command (no budget list).
- An incomplete test with the decision sheet on is not shown twice in Needs you.

Do not change anything the validation did not flag.
```
