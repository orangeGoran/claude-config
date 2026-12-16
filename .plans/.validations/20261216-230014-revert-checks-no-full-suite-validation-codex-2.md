## Plan validation (codex): 20261216-230014-revert-checks-no-full-suite.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The Codex compatibility rule runs at Step 3, after the older Claude skill’s Step 2 has already rejected checks with a non-unique `find` or a non-production file and applied `--max-checks`. Those checks can be reported as INVALID or omitted instead of NOT RUN. The planned order assertion only checks the baseline bullet, so it cannot establish the claimed compatibility. — `.plans/20261216-230014-revert-checks-no-full-suite.md:80`; `skills/bootstrap-project/templates/modules/test-review/dot-claude/skills/test-review/SKILL.md:37` — Put the Codex replacement before the old Step 2 validation and selection, and test that ordering.
- [Integration] With an older Claude skill, the new Codex rule prevents a full-suite revert check but leaves the old `--fix` instructions in force. Those instructions require running a new or stronger test and do not prohibit the full-suite fallback, so the promised no-full-suite behavior is not established for that compatibility case. — `.plans/20261216-230014-revert-checks-no-full-suite.md:78`; `skills/bootstrap-project/templates/modules/test-review/dot-codex/skills/test-review/SKILL.md:15`; `skills/bootstrap-project/templates/modules/test-review/dot-claude/skills/test-review/SKILL.md:63` — Give Codex an independent `--fix` rule for missing scoped test rows and test it with the older Claude skill.
- [Reporting] A new or stronger test that cannot run is listed only under `## Fixes`; the proposed `Open for a human` line covers NOT RUN checks but does not require an unrun new test to be reported there. A missing behavior can therefore appear fixed without a passing test or a human-facing open item. — `.plans/20261216-230014-revert-checks-no-full-suite.md:78`; `.plans/20261216-230014-revert-checks-no-full-suite.md:79` — Specify that an unrun test remains unverified and is included in the human-facing summary, including the appropriate end-to-end reason.

### Non-blocking concerns

- [Verification] The planned tests inspect rendered text; they cannot prove that a model follows the instructions during a review. The plan states this harness limit. — `.plans/20261216-230014-revert-checks-no-full-suite.md:108` — Keep that limitation visible in the run report.

### Edge cases the plan should address

- A full-suite or `not run:` check with an invalid `find`, a non-production file, or a position beyond `--max-checks`, when Codex reads an older Claude skill — it must still be reported consistently as NOT RUN.
- A newly added end-to-end test with no end-to-end command — its unverified status and the correct missing-row reason must reach the human summary.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code — older Claude skill integration needs the changes above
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
Update the plan at .plans/20261216-230014-revert-checks-no-full-suite.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Put the Codex NOT RUN replacement before the older Claude skill's Step 2 validation and --max-checks selection, and test that ordering. A Step 3 baseline rule is too late to classify checks rejected or excluded in Step 2. (evidence: .plans/20261216-230014-revert-checks-no-full-suite.md:80; skills/bootstrap-project/templates/modules/test-review/dot-claude/skills/test-review/SKILL.md:37)
2. Add an independent Codex --fix rule that forbids the full-suite fallback when the scoped test row is unavailable, including when the Claude skill is older, and test that compatibility. (evidence: .plans/20261216-230014-revert-checks-no-full-suite.md:78; skills/bootstrap-project/templates/modules/test-review/dot-codex/skills/test-review/SKILL.md:15; skills/bootstrap-project/templates/modules/test-review/dot-claude/skills/test-review/SKILL.md:63)
3. Specify that a new or stronger test that was not run remains unverified and is included under Open for a human, with the correct missing-row reason for unit and end-to-end tests. (evidence: .plans/20261216-230014-revert-checks-no-full-suite.md:78; .plans/20261216-230014-revert-checks-no-full-suite.md:79)

SHOULD FIX:
1. Keep the rendered-text test limitation visible in the run report. (evidence: .plans/20261216-230014-revert-checks-no-full-suite.md:108)

ADD THESE EDGE CASES:
- A full-suite or not-run check with an invalid find, a non-production file, or a position beyond --max-checks when Codex reads an older Claude skill.
- A newly added end-to-end test when the end-to-end command is unavailable.

Do not change anything the validation did not flag.
```