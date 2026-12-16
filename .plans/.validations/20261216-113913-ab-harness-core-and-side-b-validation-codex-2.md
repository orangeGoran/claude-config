## Plan validation (codex): 20261216-113913-ab-harness-core-and-side-b.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Test-line integration] Side B removes `.claude/`, including the repository’s test-line command, while leaving `AGENTS.md`, which directs tests through that command. Its fresh `HOME` and environment also omit `CHECK_SLOT_DIR`, so a separately invoked test-line script would use a different pool from the sampler and the machine-wide line. Tests can therefore fail to start or run outside the shared budget, and ticket metrics can be wrong. — [.plans/20261216-113913-ab-harness-core-and-side-b.md:107](/Users/gorantubic/Workspace/claude-config/.plans/20261216-113913-ab-harness-core-and-side-b.md:107), [.plans/20261216-113913-ab-harness-core-and-side-b.md:127](/Users/gorantubic/Workspace/claude-config/.plans/20261216-113913-ab-harness-core-and-side-b.md:127), [.claude/scripts/check-slot.mjs:176](/Users/gorantubic/Workspace/claude-config/.claude/scripts/check-slot.mjs:176) — Specify how B can run the required test commands through the same machine-wide pool without restoring agent rules, and test that integration.
- [Failure handling] The all-or-nothing decision promises that any failure leaves no final sandbox, but the implementation explicitly leaves one after a remote-add or push failure. A retry then refuses the incomplete sandbox. — [.plans/20261216-113913-ab-harness-core-and-side-b.md:41](/Users/gorantubic/Workspace/claude-config/.plans/20261216-113913-ab-harness-core-and-side-b.md:41), [.plans/20261216-113913-ab-harness-core-and-side-b.md:104](/Users/gorantubic/Workspace/claude-config/.plans/20261216-113913-ab-harness-core-and-side-b.md:104) — Make publication atomic or specify safe rollback after rename, including a failure-and-retry test.
- [Concurrency] A stale lock is removed and reacquired without an atomic stale-lock claim. Two callers can both inspect the old lock; one can remove the other’s newly acquired lock, allowing a run and cleanup to overlap. — [.plans/20261216-113913-ab-harness-core-and-side-b.md:105](/Users/gorantubic/Workspace/claude-config/.plans/20261216-113913-ab-harness-core-and-side-b.md:105) — Specify a race-safe stale-lock recovery protocol and test competing recovery and cleanup.
- [Run finalization] The plan promises a result commit, metrics and lock release in every case, but does not define handling for failures in worktree setup, result commit, metrics writing or sampler startup. A failure can leave a live lock or a run without its required result. — [.plans/20261216-113913-ab-harness-core-and-side-b.md:133](/Users/gorantubic/Workspace/claude-config/.plans/20261216-113913-ab-harness-core-and-side-b.md:133) — Define ownership and error handling for each finalization step, ensure lock release in a `finally` path, and test injected failures.

### Non-blocking concerns

- [Verification limit] The plan’s claims about the owner’s settings, GitHub PRs and real Claude isolation were not verified: the skill prohibits reading owner settings, authenticated requests and live tests. The owner’s proposed real run can verify login and tool-rule behavior; PR metadata needs an authorized read outside this review. — [.plans/20261216-113913-ab-harness-core-and-side-b.md:21](/Users/gorantubic/Workspace/claude-config/.plans/20261216-113913-ab-harness-core-and-side-b.md:21)
- [Measurement] Sampling every five seconds can miss short-lived processes and test tickets; the plan records sampler failures but the declared metrics shape has no `missed` field. Preserve that information so a report can distinguish zero load from an incomplete measurement. — [.plans/20261216-113913-ab-harness-core-and-side-b.md:36](/Users/gorantubic/Workspace/claude-config/.plans/20261216-113913-ab-harness-core-and-side-b.md:36), [.plans/20261216-113913-ab-harness-core-and-side-b.md:124](/Users/gorantubic/Workspace/claude-config/.plans/20261216-113913-ab-harness-core-and-side-b.md:124)
- [Reference discrepancy] `parseLog()` skips subagent lines when building events, but it processes result lines before that skip. Clarify the claimed behavior so the metrics implementation does not assume all subagent lines are discarded. — [.plans/20261216-113913-ab-harness-core-and-side-b.md:64](/Users/gorantubic/Workspace/claude-config/.plans/20261216-113913-ab-harness-core-and-side-b.md:64), [.claude/scripts/run-usage.mjs:133](/Users/gorantubic/Workspace/claude-config/.claude/scripts/run-usage.mjs:133)

### Edge cases the plan should address

- A process dies after creating a lock but before writing valid JSON — stale-lock recovery must handle an empty or malformed lock safely.
- A result commit or metrics rename fails after Claude exits — the run must remain diagnosable and must not permanently block cleanup.
- Two prepares for the same ticket finish at nearly the same time — only one complete sandbox should be published.
- A test ticket starts and ends between sampler ticks — the report should identify ticket counts as sampled lower bounds.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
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
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261216-113913-ab-harness-core-and-side-b.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify how side B runs the repository’s required test commands through the same machine-wide test-line pool without restoring agent rules. Account for the removed .claude/ scripts, fresh HOME and omitted CHECK_SLOT_DIR, and test the integration. (evidence: .plans/20261216-113913-ab-harness-core-and-side-b.md:107, .plans/20261216-113913-ab-harness-core-and-side-b.md:127, .claude/scripts/check-slot.mjs:176)
2. Reconcile all-or-nothing prepare with failures after rename: make publication atomic or specify safe rollback, and test remote-add or push failure followed by a successful retry. (evidence: .plans/20261216-113913-ab-harness-core-and-side-b.md:41, .plans/20261216-113913-ab-harness-core-and-side-b.md:104)
3. Specify race-safe stale-lock recovery and test competing recovery and cleanup, so a caller cannot remove another caller’s newly acquired lock. (evidence: .plans/20261216-113913-ab-harness-core-and-side-b.md:105)
4. Define failure handling for setup, sampler startup, result commit and metrics writing; ensure lock release through a finally path and test injected failures. (evidence: .plans/20261216-113913-ab-harness-core-and-side-b.md:133)

SHOULD FIX:
1. Preserve sampler failures in the metrics contract so zero load can be distinguished from an incomplete measurement. (evidence: .plans/20261216-113913-ab-harness-core-and-side-b.md:36, .plans/20261216-113913-ab-harness-core-and-side-b.md:124)
2. Clarify that parseLog skips subagent lines when building events but processes result lines before that skip. (evidence: .plans/20261216-113913-ab-harness-core-and-side-b.md:64, .claude/scripts/run-usage.mjs:133)

ADD THESE EDGE CASES:
- An empty or malformed lock after a process dies during lock creation.
- A result commit or metrics rename failure after Claude exits.
- Two prepares completing for the same ticket at nearly the same time.
- A test ticket that starts and ends between sampler ticks.

Do not change anything the validation did not flag.
```