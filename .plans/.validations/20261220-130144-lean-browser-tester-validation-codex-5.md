## Plan validation (codex): 20261220-130144-lean-browser-tester.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Result handling] A fallback in round 2 can hide round 1’s untested items. The plan says the fallback does not follow the agent’s not-tested rules and that, after a fallback round, the loop reads only findings — [.plans/20261220-130144-lean-browser-tester.md:74]( /Users/gorantubic/Workspace/claude-config/.plans/20261220-130144-lean-browser-tester.md:74), [.plans/20261220-130144-lean-browser-tester.md:75](/Users/gorantubic/Workspace/claude-config/.plans/20261220-130144-lean-browser-tester.md:75). If the fallback does not finish every carried-over check, the run can lose the incomplete result. Keep the prior budget items until each is confirmed tested, including when a fallback or refused-command recovery runs.

- [Integration] The finish rerun’s incomplete result has no durable path into the rebuilt decision sheet. The plan says to write a Needs you item “with the new findings,” but does not name a report line or tell the sheet how to consume it — [.plans/20261220-130144-lean-browser-tester.md:77](/Users/gorantubic/Workspace/claude-config/.plans/20261220-130144-lean-browser-tester.md:77); finish rebuilds the sheet from the report and old sheet at [skill-6-finish/SKILL.md:146](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:146). Persist the count and items in a named report location, define how the sheet reads them on rebuild and resume, and test that path.

- [Affected consumer] The plan adds incomplete items to `## Open items` only in the full pipeline’s Test phase — [.plans/20261220-130144-lean-browser-tester.md:76](/Users/gorantubic/Workspace/claude-config/.plans/20261220-130144-lean-browser-tester.md:76). The fast lane calls Step 2.5 directly and copies its lines only to `## Browser test` — [phase-fast.md:18](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-fast.md:18). With the decision-sheet module off, Ship takes owner items from the report’s open items — [skill-5-ship/SKILL.md:293](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:293) — so the incomplete check can be absent from the PR’s owner-facing section. Add the equivalent fast-lane propagation and cover the module-off case.

- [Tests] The planned rendered-text test requires the phrase “the tester’s `notTested` list is empty,” although the planned loop explicitly permits non-budget entries to remain — [.plans/20261220-130144-lean-browser-tester.md:89](/Users/gorantubic/Workspace/claude-config/.plans/20261220-130144-lean-browser-tester.md:89), [.plans/20261220-130144-lean-browser-tester.md:75](/Users/gorantubic/Workspace/claude-config/.plans/20261220-130144-lean-browser-tester.md:75). A literal positive rule would contradict the intended behavior. Remove that assertion or make its negation explicit, and assert the budget-prefix condition.

### Non-blocking concerns

- [Evidence] The parent plan’s transcript measurements cannot be verified by repository reading: its raw data is outside the repo — [.plans/20261220-130143-browser-test-diet-parent.md:13](/Users/gorantubic/Workspace/claude-config/.plans/20261220-130143-browser-test-diet-parent.md:13). The underlying transcripts and the stated deduplication and counting method would be needed to verify the baseline.
- [Verification] The two planned test commands are real, use the test line, and have an allow rule at [.claude/settings.json:38](/Users/gorantubic/Workspace/claude-config/.claude/settings.json:38). They were not run because this review is limited to reading.

### Edge cases the plan should address

- A round 1 budget item remains untested after a round 2 fallback or refused-command recovery — preserve it as incomplete until a test confirms it ran.
- A finish rerun stops at the budget, then the session resumes or the sheet is rebuilt — retain the merged-tree incomplete item and its details.
- A fast run with the decision-sheet module off reaches the budget — carry each incomplete item into the report and the PR.
- Ordinary `notTested` notes remain after all budget items are tested — do not start another round solely for those notes.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261220-130144-lean-browser-tester.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Preserve round 1 budget items through a round 2 general-purpose fallback or refused-command recovery. Remove an item only when that check is confirmed tested, and report any remaining items as incomplete. Add a test for this transition. (evidence: .plans/20261220-130144-lean-browser-tester.md:74 and :75)
2. Specify a durable report location for the finish rerun’s incomplete count and items, and specify how the decision sheet reads them on rebuild and resume. Test the propagation into the rebuilt sheet. (evidence: .plans/20261220-130144-lean-browser-tester.md:77; skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:146)
3. Add fast-lane propagation of incomplete browser-test items to the report’s Open items and the owner-facing PR result, including when the decision-sheet module is off. Add the affected template and a test. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-fast.md:18; skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:293)
4. Remove or explicitly negate the test assertion that the entire notTested list is empty. Assert that no budget-prefixed item remains instead, while allowing ordinary report notes. (evidence: .plans/20261220-130144-lean-browser-tester.md:75 and :89)

SHOULD FIX:
1. State that the transcript baseline is not independently verified by the repository review and identify the transcripts and counting method needed to verify it. (evidence: .plans/20261220-130143-browser-test-diet-parent.md:13)

ADD THESE EDGE CASES:
- A round 2 fallback or refused-command recovery leaves a round 1 budget item untested.
- A finish rerun reaches its budget, then the run resumes or rebuilds the decision sheet.
- A fast run reaches its budget with the decision-sheet module off.
- Ordinary notTested notes remain after every budget item has been tested.

Do not change anything the validation did not flag.
```