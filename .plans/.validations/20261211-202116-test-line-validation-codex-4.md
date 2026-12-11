## Plan validation (codex): 20261211-202116-test-line.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Affected consumers] The plan changes the “Test (one file)” row to call `check-slot.mjs`, but does not update the Codex test-review replacement, which excludes only the “Test (full)” row because the script writes outside the worktree — [plan:68](/Users/gorantubic/Workspace/claude-config/.plans/20261211-202116-test-line.md:68), [test-review SKILL.md:13](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/modules/test-review/dot-codex/skills/test-review/SKILL.md:13) — Scoped revert checks can now attempt a command that the replacement identifies as unsuitable for its sandbox; a pool error can also invoke the plan’s no-line fallback — Update the Codex replacement and its tests to handle every test row that invokes `check-slot.mjs`.

### Non-blocking concerns

- [Test specification] The wait message counts *waiting* tickets ahead, but the specified test expects one ticket ahead when only a running ticket holds the budget — [plan:57](/Users/gorantubic/Workspace/claude-config/.plans/20261211-202116-test-line.md:57), [plan:164](/Users/gorantubic/Workspace/claude-config/.plans/20261211-202116-test-line.md:164) — Align the fixture or expected count with the message contract.
- [Test specification] The `afterSeq` hook is described as running after the counter write, but the pool-error test uses it after tickets are written — [plan:119](/Users/gorantubic/Workspace/claude-config/.plans/20261211-202116-test-line.md:119), [plan:153](/Users/gorantubic/Workspace/claude-config/.plans/20261211-202116-test-line.md:153) — Specify a separate hook or another way to inject the error after enqueue.

### Edge cases the plan should address

- A Codex revert check using the newly wrapped scoped row — it needs a defined sandbox outcome before the baseline runs.
- A run waiting behind only running tickets — its reported number of tickets ahead must match the stated counting rule.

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
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261211-202116-test-line.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Update the Codex test-review replacement and its tests to handle every test row that invokes check-slot.mjs, including the newly wrapped “Test (one file)” row. Specify the sandbox outcome before the baseline runs. (evidence: .plans/20261211-202116-test-line.md:68; skills/bootstrap-project/templates/modules/test-review/dot-codex/skills/test-review/SKILL.md:13)

SHOULD FIX:
1. Align the wait-line test fixture or expected count with the contract that counts waiting tickets ahead. (evidence: .plans/20261211-202116-test-line.md:57,164)
2. Specify a separate hook or another injection point for a pool error after tickets are written; afterSeq is specified at the counter write. (evidence: .plans/20261211-202116-test-line.md:119,153)

ADD THESE EDGE CASES:
- A Codex revert check uses the newly wrapped scoped row.
- A run waits behind only running tickets and reports the number of waiting tickets ahead.

Do not change anything the validation did not flag.
```