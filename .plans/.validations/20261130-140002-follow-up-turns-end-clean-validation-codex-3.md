## Plan validation (codex): 20261130-140002-follow-up-turns-end-clean.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Control flow] The existing follow-up rule directs the assistant to run checks, commit and push before the new ordered sub-bullets. The plan preserves that text and adds the browser test below it, so the rendered rule can push before the browser test despite the stated order. — `skills/bootstrap-project/templates/core/AGENTS.md.tmpl:90`; `.plans/20261130-140002-follow-up-turns-end-clean.md:111` — Make the existing paragraph delegate to the ordered steps, or otherwise make the sequence unambiguous.
- [Decision-sheet rebuild] The new instruction to preserve boxes a chat ticked conflicts with the existing instruction to remove questions a fix answered. Hands-off plan 1 retains the same removal behavior for items. Adding a later bullet does not establish which rule owns the outcome. — `skills/bootstrap-project/templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md:117`; `.plans/20261129-085801-hands-off-decision-policy.md:318`; `.plans/20261130-140002-follow-up-turns-end-clean.md:127` — Define an explicit exception in the removal rule and account for both merge orders.
- [Browser evidence] The plan permits a follow-up to continue when the browser test cannot run, but still instructs it to post new before/after pictures whenever a screen changed. Those pictures may not exist, and the referenced test workflow treats an unavailable browser test as blocked. — `.plans/20261130-140002-follow-up-turns-end-clean.md:113`; `.plans/20261130-140002-follow-up-turns-end-clean.md:115`; `skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:109` — Specify the outcome when evidence is unavailable, including what remote steps may proceed and what remains open.
- [Retry and idempotency] The retry rule skips a ticket when *any* comment contains the commit SHA. An unrelated comment can contain that SHA, causing required evidence to be skipped. — `.plans/20261130-140002-follow-up-turns-end-clean.md:57`; `.plans/20261130-140002-follow-up-turns-end-clean.md:115` — Give each evidence comment a distinct marker tied to the plan, commit and ticket, and check that marker on retry.

### Non-blocking concerns

- [Concurrent edits] Reading the PR body immediately before editing narrows but does not eliminate the possibility of overwriting a concurrent edit. — `.plans/20261130-140002-follow-up-turns-end-clean.md:60` — State the remaining limitation and how to detect or recover from a conflicting edit.
- [Verification limit] Render assertions cannot prove that a continued session follows the instructions or that GitHub evidence uploads work. — `.plans/20261130-140002-follow-up-turns-end-clean.md:156` — Keep the planned manual session check visible as an open verification item.

### Edge cases the plan should address

- An answer-only turn finds the PR merged or the state check fails: there is no local commit to report.
- One of several ticket posts succeeds and a later post fails: a retry must preserve the successful evidence and post only the missing comments.
- The browser test runs but produces a finding: specify whether it must be fixed before pushing and how an unresolved finding appears in the closing block.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261130-140002-follow-up-turns-end-clean.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the existing follow-up paragraph delegate to the ordered steps, or otherwise ensure it cannot direct a push before the browser test. Account for the waiting plans that edit the paragraph. (evidence: skills/bootstrap-project/templates/core/AGENTS.md.tmpl:90; .plans/20261130-140002-follow-up-turns-end-clean.md:111)
2. Make preservation of a box ticked by a chat follow-up an explicit exception to the rule that removes items answered by a fix. Account for either merge order with hands-off plan 1. (evidence: skills/bootstrap-project/templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md:117; .plans/20261129-085801-hands-off-decision-policy.md:318; .plans/20261130-140002-follow-up-turns-end-clean.md:127)
3. Define what happens when a required browser test cannot run: which remote steps may proceed, how missing pictures are handled, and what the closing block reports. (evidence: .plans/20261130-140002-follow-up-turns-end-clean.md:113; .plans/20261130-140002-follow-up-turns-end-clean.md:115; skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:109)
4. Give evidence comments a distinct marker tied to the plan, commit and ticket, and check that marker before skipping a retry. A SHA alone can occur in an unrelated comment. (evidence: .plans/20261130-140002-follow-up-turns-end-clean.md:57; .plans/20261130-140002-follow-up-turns-end-clean.md:115)

SHOULD FIX:
1. State the remaining concurrent PR-body edit risk and how to detect or recover from it. (evidence: .plans/20261130-140002-follow-up-turns-end-clean.md:60)
2. Keep a continued-session check as an open verification item, since render assertions cannot prove the instructions are followed or uploads work. (evidence: .plans/20261130-140002-follow-up-turns-end-clean.md:156)

ADD THESE EDGE CASES:
- An answer-only turn finds the PR merged or cannot read its state; there is no local commit to report.
- One ticket post succeeds and a later ticket post fails; retry only the missing evidence.
- A browser test produces a finding; define whether it blocks the push and how an unresolved finding is reported.

Do not change anything the validation did not flag.
```