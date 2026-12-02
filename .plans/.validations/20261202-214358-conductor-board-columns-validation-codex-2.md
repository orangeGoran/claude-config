## Plan validation (codex): 20261202-214358-conductor-board-columns.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Tests] The `boardItems()` test expects `full: false` for 199 issues and 2 pull requests, but D3 sets `full` when `gh` returns 201 items, before filtering pull requests. The specified implementation and test cannot both pass — [.plans/20261202-214358-conductor-board-columns.md:41](/Users/gorantubic/Workspace/claude-config/.plans/20261202-214358-conductor-board-columns.md:41), [.plans/20261202-214358-conductor-board-columns.md:128](/Users/gorantubic/Workspace/claude-config/.plans/20261202-214358-conductor-board-columns.md:128) — change that expected value to `full: true`, or change the fixture to contain fewer than 201 items.

### Non-blocking concerns

- [Reference discrepancy] The reference section places `validBoard()` in `board.mjs`, while the affected-files and wiring sections place it in `conductor.mjs` — [.plans/20261202-214358-conductor-board-columns.md:75](/Users/gorantubic/Workspace/claude-config/.plans/20261202-214358-conductor-board-columns.md:75), [.plans/20261202-214358-conductor-board-columns.md:80](/Users/gorantubic/Workspace/claude-config/.plans/20261202-214358-conductor-board-columns.md:80) — align the reference section with the intended placement.
- [Verification] The sprint interfaces and the reported GitHub CLI output cannot be verified against a merged implementation or a live board within this review’s limits. The plan’s base check covers the sprint symbols; verifying the actual CLI output and behavior requires the plan’s run after 3c merges — [.plans/20261202-214358-conductor-board-columns.md:33](/Users/gorantubic/Workspace/claude-config/.plans/20261202-214358-conductor-board-columns.md:33), [.plans/20261202-214358-conductor-board-columns.md:109](/Users/gorantubic/Workspace/claude-config/.plans/20261202-214358-conductor-board-columns.md:109).

### Edge cases the plan should address

- A failed `gh` read whose output contains sensitive text or a URL query — `ghProblem()` returns the first line of otherwise unrecognized output, and the new route returns that text to its caller. Specify safe error handling and a test for this case. [apps/dashboard/server.mjs:2163](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:2163)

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
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261202-214358-conductor-board-columns.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the 199-issues-plus-2-pull-requests test agree with D3: expect full: true, or use fewer than 201 total gh items. (evidence: .plans/20261202-214358-conductor-board-columns.md:41, .plans/20261202-214358-conductor-board-columns.md:128)

SHOULD FIX:
1. Correct the Reference implementation section to place validBoard() in conductor.mjs, consistent with the affected-files and wiring sections. (evidence: .plans/20261202-214358-conductor-board-columns.md:75, .plans/20261202-214358-conductor-board-columns.md:80)

ADD THESE EDGE CASES:
- A failed gh read whose output contains sensitive text or a URL query: specify safe error handling and test that the response does not expose it. (evidence: apps/dashboard/server.mjs:2163)

Do not change anything the validation did not flag.
```