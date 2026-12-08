## Plan validation (codex): 20261208-162759-bookkeeping-by-script.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Resume safety] The plan writes Part 1 results only after the commit. The existing recovery path for a crash after the commit expects those results to already be in `## Finish`; it cannot reconstruct which items were fixed or needed the owner. — `.plans/20261208-162759-bookkeeping-by-script.md:127`; `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:39` — A crash can leave an incomplete report and rebuild the PR body without the results. Write the results before the commit, then add the hash and Timeline lines after it; test both interruption points.

- [Owner decisions] The fallback list does not include a live box that has no match in the new sheet, despite the plan’s stated fallback for an unmatchable box. Replacing the sheet parts can silently remove an owner’s tick, untick, or answer. — `.plans/20261208-162759-bookkeeping-by-script.md:32` and `:56`–`:58`; `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:121` — Define a safe treatment for unmatched live boxes, including intentionally resolved items, and test that owner decisions are preserved or cause a fallback.

- [Missing behavior] The successful `pr-body` path only adds `q<n>` questions to Findings. The existing finish step also requires backend-gap items with no backend route to appear there and the release rule to appear under After merge; the plan says to perform only the evidence-link work after script success. — `.plans/20261208-162759-bookkeeping-by-script.md:63` and `:131`; `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:126` — Implement or explicitly retain those two updates and add tests.

- [Verification state] The script changes Verification rows and replaces the sheet’s machine-check results while keeping `Checks:` unchanged. The ship contract derives that line from those results, so the rebuilt body can report all checks passed when its current rows say otherwise. — `.plans/20261208-162759-bookkeeping-by-script.md:64`–`:65`; `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:292` — Recalculate the line using the existing counting rules, or require the finish step to update it after the script succeeds; test changed pass, fail and skipped results.

### Non-blocking concerns

- [Verification] The real `gh pr view` execution path is intentionally untested; the self-test uses `--live`. — `.plans/20261208-162759-bookkeeping-by-script.md:164` — Add a safe stubbed CLI test for successful and failed reads, or retain this as a clearly stated limitation.
- [Concurrency] Temp-file rename prevents partial reads but does not prevent two report writers from overwriting one another’s updates. — `.plans/20261208-162759-bookkeeping-by-script.md:50` — State the single-writer assumption or add coordination.

### Edge cases the plan should address

- A crash immediately before or after the Part 1 commit — recovery must retain each result and associate fixed results with the commit.
- A live checkbox disappears or changes text in the rebuilt sheet — preserve the owner’s decision or fall back safely.
- A new backend-gap item has no configured backend route, or a release-coupling item is added — the rebuilt body must carry the required action.
- A changed Verification row or machine-check result changes the aggregate check status — the visible `Checks:` line must agree.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261208-162759-bookkeeping-by-script.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Write Part 1 results to ## Finish before the commit, then add the commit hash and Timeline lines afterward. Specify and test recovery for interruptions before and after the commit. (evidence: .plans/20261208-162759-bookkeeping-by-script.md:127; skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:39)
2. Define safe handling for live boxes absent from the rebuilt sheet, including intentionally resolved items. Preserve the owner's decision or fall back, and test unmatched ticks, unticks and answer notes. (evidence: .plans/20261208-162759-bookkeeping-by-script.md:32; .plans/20261208-162759-bookkeeping-by-script.md:56; skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:121)
3. Preserve the existing finish behavior that puts backend-gap items with no backend route under Findings and the release rule under After merge. Add tests for the successful script path. (evidence: .plans/20261208-162759-bookkeeping-by-script.md:63; .plans/20261208-162759-bookkeeping-by-script.md:131; skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:126)
4. Recalculate the Checks line after changing verification rows or machine-check results, or require the finish step to update it after script success. Test pass, fail and skipped results against the existing counting rules. (evidence: .plans/20261208-162759-bookkeeping-by-script.md:64; skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:292)

SHOULD FIX:
1. Add a safe stubbed test for successful and failed gh pr view reads, or retain the untested live path as a stated limitation. (evidence: .plans/20261208-162759-bookkeeping-by-script.md:164)
2. State the single-writer assumption for report updates or add coordination to prevent concurrent writes from losing changes. (evidence: .plans/20261208-162759-bookkeeping-by-script.md:50)

ADD THESE EDGE CASES:
- A crash immediately before or after the Part 1 commit.
- A live checkbox disappears or changes text in the rebuilt sheet.
- A backend-gap item has no configured backend route, or a release-coupling item is added.
- Verification or machine-check results change the aggregate Checks status.

Do not change anything the validation did not flag.
```