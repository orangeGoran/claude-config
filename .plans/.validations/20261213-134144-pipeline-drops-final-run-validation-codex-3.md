## Plan validation (codex): 20261213-134144-pipeline-drops-final-run.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Dependency] The second `Waits for` line includes a parenthetical after `merged`, so the dashboard cannot parse it. The watcher requires the whole condition to match `<project> plan <slug> merged`; an unreadable condition keeps the plan from starting — [.plans/20261213-134144-pipeline-drops-final-run.md:8](/Users/gorantubic/Workspace/claude-config/.plans/20261213-134144-pipeline-drops-final-run.md:8), [apps/dashboard/core/watch.mjs:7](/Users/gorantubic/Workspace/claude-config/apps/dashboard/core/watch.mjs:7), [apps/dashboard/core/watch.mjs:35](/Users/gorantubic/Workspace/claude-config/apps/dashboard/core/watch.mjs:35). Replace it with the exact slug once plan 1b exists, and move the explanation outside the condition.

### Non-blocking concerns

- [Verification] Step 12 asks `grep` to find nothing, but a successful absence produces exit code 1. State explicitly that exit 1 with no matches is the expected result and that matches or an execution error fail the check — [.plans/20261213-134144-pipeline-drops-final-run.md:153](/Users/gorantubic/Workspace/claude-config/.plans/20261213-134144-pipeline-drops-final-run.md:153).
- [Dependency] Plan 1b is not yet written, so its eventual implementation and its effect on `scope full` cannot yet be verified. Revalidate these assumptions against the merged plan before implementation — [.plans/20261213-123700-batched-full-suite-parent.md:29](/Users/gorantubic/Workspace/claude-config/.plans/20261213-123700-batched-full-suite-parent.md:29).

### Edge cases the plan should address

- A scoped gate returns exit 1 before a later gate passes — retain the skipped row, as the plan specifies, and confirm the rendered instructions preserve that outcome after a resume.
- The batch runner is delayed or skips a run — the PR row must continue to claim no test result.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile — plan 1b is not yet available to verify.
- [x] Reference implementation mirrored, deviations justified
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
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261213-134144-pipeline-drops-final-run.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace the second Waits for condition with the exact plan 1b slug when it exists, in the form `claude-config plan <slug> merged`. Move the parenthetical explanation outside the condition. The watcher matches the entire condition and treats the current line as unreadable. (evidence: .plans/20261213-134144-pipeline-drops-final-run.md:8; apps/dashboard/core/watch.mjs:7; apps/dashboard/core/watch.mjs:35)

SHOULD FIX:
1. State in Step 12 that grep exit 1 with no matches is the expected result, while matches or an execution error fail the check. (evidence: .plans/20261213-134144-pipeline-drops-final-run.md:153)
2. Revalidate the assumptions about scope full against plan 1b after it is written and merged; its implementation does not yet exist for review. (evidence: .plans/20261213-123700-batched-full-suite-parent.md:29)

ADD THESE EDGE CASES:
- Confirm that a scoped-gate fallback followed by a passing gate retains the skipped row after a resume.
- Ensure that a delayed or skipped batch run does not cause the PR row to claim a test result.

Do not change anything the validation did not flag.
```