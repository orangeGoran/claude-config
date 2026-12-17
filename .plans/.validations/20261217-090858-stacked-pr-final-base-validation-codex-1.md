## Plan validation (codex): 20261217-090858-stacked-pr-final-base.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Merge guard] A missing report or missing `Stacked on` line permits the merge, even though the PR may be stacked — [.plans/20261217-090858-stacked-pr-final-base.md:96](/Users/gorantubic/Workspace/claude-config/.plans/20261217-090858-stacked-pr-final-base.md:96), [parent plan:35](/Users/gorantubic/Workspace/claude-config/.plans/20261216-101615-stacked-plans-parent.md:35) — losing or failing to read the local report bypasses the required merge-order guard and can merge an unmerged parent’s code. Specify a reliable way to identify stacked PRs when the report is unavailable, and refuse when their parent cannot be established; cover the failure in tests.
- [Verification] `grep -c` exits with status 1 when it finds zero matches, which is the intended successful result — [.plans/20261217-090858-stacked-pr-final-base.md:141](/Users/gorantubic/Workspace/claude-config/.plans/20261217-090858-stacked-pr-final-base.md:141) — the verification command fails on the desired state and exits successfully when the unwanted text exists. Replace it with an allowed bare command or test that exits zero only when the text is absent.
- [Signature] `stackHoldText(parent)` receives only one argument, but its null case must include the parent number — [.plans/20261217-090858-stacked-pr-final-base.md:95](/Users/gorantubic/Workspace/claude-config/.plans/20261217-090858-stacked-pr-final-base.md:95), [.plans/20261217-090858-stacked-pr-final-base.md:96](/Users/gorantubic/Workspace/claude-config/.plans/20261217-090858-stacked-pr-final-base.md:96) — a null value carries no number, so the specified error cannot be produced by that signature. Specify the number as an explicit argument and update the calls and tests.

### Non-blocking concerns

- [Owner decision] The closed-parent message says “from its base,” while D4 specifies the actual final base — [.plans/20261217-090858-stacked-pr-final-base.md:95](/Users/gorantubic/Workspace/claude-config/.plans/20261217-090858-stacked-pr-final-base.md:95), [parent plan:32](/Users/gorantubic/Workspace/claude-config/.plans/20261216-101615-stacked-plans-parent.md:32). Pass and display the final base, or explain the deviation.
- [Error handling] The plan specifies bad JSON handling for the parent read but not for the child head read — [.plans/20261217-090858-stacked-pr-final-base.md:96](/Users/gorantubic/Workspace/claude-config/.plans/20261217-090858-stacked-pr-final-base.md:96). Specify a refusal for malformed or incomplete responses and test it.

### Edge cases the plan should address

- A report exists but cannot be read, is truncated, or belongs to a later run of the same slug — the merge guard needs a dependable association between the PR and its parent.
- GitHub returns valid JSON with missing or unexpected parent state fields — an unknown state must not permit a merge.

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
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261217-090858-stacked-pr-final-base.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify a reliable way to identify a stacked PR and its parent when the local run report is missing or unreadable; refuse a merge when the parent cannot be established, and add tests. The current plan permits the merge in this case, contrary to the required merge order. (evidence: .plans/20261217-090858-stacked-pr-final-base.md:96; .plans/20261216-101615-stacked-plans-parent.md:35)
2. Replace the grep -c verification with an allowed bare command or test that exits zero when the unwanted text is absent and nonzero when it is present. grep -c returns 1 for the intended zero-match result. (evidence: .plans/20261217-090858-stacked-pr-final-base.md:141; .claude/settings.json:25)
3. Give stackHoldText an explicit parent-number argument for its null case, and update its calls and tests consistently. A null parent cannot supply the number required in the refusal text. (evidence: .plans/20261217-090858-stacked-pr-final-base.md:95; .plans/20261217-090858-stacked-pr-final-base.md:96)

SHOULD FIX:
1. Include the actual final base in the closed-parent message as D4 specifies, or explain the deviation. (evidence: .plans/20261217-090858-stacked-pr-final-base.md:95; .plans/20261216-101615-stacked-plans-parent.md:32)
2. Specify and test a refusal for malformed or incomplete child-head responses. (evidence: .plans/20261217-090858-stacked-pr-final-base.md:96)

ADD THESE EDGE CASES:
- A report is unreadable, truncated, or belongs to a later run of the same slug.
- A parent response is valid JSON but has missing or unexpected state fields.

Do not change anything the validation did not flag.
```