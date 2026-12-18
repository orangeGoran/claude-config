## Plan validation (codex): 20261218-114812-test-stage-cost-measure.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Tests and signatures] The `importGraph(..., { folders: false })` test puts the options object in the third argument, which is `extra`. The implementation spreads `extra`, so the test would throw instead of checking the option — `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:610`, `.plans/20261218-114812-test-stage-cost-measure.md:108` — pass an explicit third argument, such as `[]`, and put the options in the fourth.
- [Project rules] The plan adds a command to `AGENTS.md` without adding its allow rule to `.claude/settings.json` in the same change — `AGENTS.md:145`, `.plans/20261218-114812-test-stage-cost-measure.md:93` — add the required allow rule and mark the `.claude/` edit “owner, by hand.” Update the affected files and wiring accordingly.

### Non-blocking concerns

- [Graph behavior] Joining single-name string arguments does not by itself prevent folder path texts: `pathTexts()` joins consecutive quoted arguments with `/` — `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:580`, `.plans/20261218-114812-test-stage-cost-measure.md:29` — test the resulting graph edges rather than relying on that assumption.
- [Reference discrepancy] The plan asks for `n/a` with a run-usage reason when a transcript is missing, but `loadSessionUsage()` supplies no such reason and retains log usage — `skills/bootstrap-project/templates/core/dot-claude/scripts/run-usage.mjs:222`, `.plans/20261218-114812-test-stage-cost-measure.md:88` — specify how missing transcripts are detected and what reason is reported.
- [Parent-plan wording] The parent asks for Claude and Codex USD in its plan description, but also says there is no Codex USD rate; the child specifies Codex tokens only — `.plans/20261218-114812-test-stage-cost-parent.md:35`, `.plans/20261218-114812-test-stage-cost-parent.md:48` — reconcile the wording so the expected output is unambiguous.

### Edge cases the plan should address

- A matching Codex rollout without a token count alongside measured rollouts — ensure the aggregate identifies the unmeasured session instead of presenting a partial token total as complete.
- A session transcript missing for only one of several Test sessions — detect and report the incomplete measurement without silently treating it as complete.
- The six PRs’ merge-commit shapes and the example’s expected measurements were not verified in this read-only review. Comparing the script’s output with the retained run records and Git history would verify them after implementation.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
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
Update the plan at .plans/20261218-114812-test-stage-cost-measure.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change the importGraph options test to pass the options as the fourth argument, with an explicit extra-paths third argument such as []. The third argument is currently spread as an iterable. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:610; .plans/20261218-114812-test-stage-cost-measure.md:108)
2. Add the new command’s allow rule to .claude/settings.json in the same change as the AGENTS.md command row. Mark the .claude/ edit “owner, by hand,” and update affected files and wiring. (evidence: AGENTS.md:145; .plans/20261218-114812-test-stage-cost-measure.md:93)

SHOULD FIX:
1. Replace the assumption that path.join() with single-name strings prevents folder links with a test of the resulting graph edges; the graph parser joins adjacent quoted arguments. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:580; .plans/20261218-114812-test-stage-cost-measure.md:29)
2. Specify how the script detects a missing session transcript and produces its n/a reason; loadSessionUsage() itself retains log usage and does not provide that reason. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/run-usage.mjs:222; .plans/20261218-114812-test-stage-cost-measure.md:88)
3. Reconcile the parent’s request for Codex USD with its statement that no Codex USD rate exists, so the planned output is unambiguous. (evidence: .plans/20261218-114812-test-stage-cost-parent.md:35; .plans/20261218-114812-test-stage-cost-parent.md:48)

ADD THESE EDGE CASES:
- A measured Codex rollout and a matching rollout with no token count: identify the unmeasured session and any partial aggregate.
- A missing transcript for only one of several Test sessions: identify the incomplete measurement.
- Verify the six PR merge-commit shapes and expected example measurements against the retained run records and Git history after implementation.

Do not change anything the validation did not flag.
```