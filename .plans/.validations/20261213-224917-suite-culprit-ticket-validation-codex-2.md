## Plan validation (codex): 20261213-224917-suite-culprit-ticket.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Duplicate side effects] The plan calls for saving `creating` before issuing the GitHub request, and clearing the event before sending it, but does not require either write to succeed before the side effect proceeds. `updateState()` returns `false` on a lost watcher lock or write failure rather than throwing. A failed reservation can therefore lead to a duplicate ticket on catch-up; a failed event clear can lead to a duplicate event. — [.plans/20261213-224917-suite-culprit-ticket.md:163](/Users/gorantubic/Workspace/claude-config/.plans/20261213-224917-suite-culprit-ticket.md:163), [.plans/20261213-224917-suite-culprit-ticket.md:175](/Users/gorantubic/Workspace/claude-config/.plans/20261213-224917-suite-culprit-ticket.md:175), [branch-suite.mjs:128](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/test-line/branch-suite.mjs:128) — Require a successful, fenced state write before each side effect, and test failed writes and lock loss.

- [Recovery] The saved `event` holds only a color, while later suite results overwrite the branch entry and can replace a pending red event with a green event. A queued manual run can start after a report job fails, before the next tick’s catch-up. The red event can be lost, or its eventual payload can describe a later tip rather than the red turn. — [.plans/20261213-224917-suite-culprit-ticket.md:72](/Users/gorantubic/Workspace/claude-config/.plans/20261213-224917-suite-culprit-ticket.md:72), [.plans/20261213-224917-suite-culprit-ticket.md:168](/Users/gorantubic/Workspace/claude-config/.plans/20261213-224917-suite-culprit-ticket.md:168), [branch-suite.mjs:449](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/test-line/branch-suite.mjs:449) — Persist a snapshot or queue for each pending turn and preserve it across later runs; test a failed report followed by a queued red-to-green run.

- [Recovery] Extending `setupFresh()` to the `culprit` phase still measures its grace period from the original suite `startedAt`. A suite lasting more than five minutes reaches the culprit checkout with the grace already expired. After a dashboard restart, recovery can clear the job while an untracked `gitIn()` checkout is still running, allowing another job to use the same worktree. — [.plans/20261213-224917-suite-culprit-ticket.md:151](/Users/gorantubic/Workspace/claude-config/.plans/20261213-224917-suite-culprit-ticket.md:151), [branch-suite.mjs:195](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/test-line/branch-suite.mjs:195) — Track the checkout child or persist a phase-specific start time and fence worktree reuse until it is safe; test a long suite followed by a restart during checkout.

### Non-blocking concerns

- [Time limit] The two-hour check runs only between bisect iterations, while a one-file run may take one hour and checkout or install also takes time. The stated two-hour total is therefore not a strict bound. — [.plans/20261213-224917-suite-culprit-ticket.md:41](/Users/gorantubic/Workspace/claude-config/.plans/20261213-224917-suite-culprit-ticket.md:41), [.plans/20261213-224917-suite-culprit-ticket.md:157](/Users/gorantubic/Workspace/claude-config/.plans/20261213-224917-suite-culprit-ticket.md:157) — Enforce the remaining deadline in each operation or describe the limit as approximate.

- [Verification] The ticket creation flow is specified with fakes; actual GitHub behavior was not verified under the review’s read-only limits. A controlled implementation-run test against a disposable repository would prove that integration. — [.plans/20261213-224917-suite-culprit-ticket.md:242](/Users/gorantubic/Workspace/claude-config/.plans/20261213-224917-suite-culprit-ticket.md:242)

### Edge cases the plan should address

- A reservation or event-clear write returns `false` because the watcher lock was lost or the state file could not be written — external side effects must not proceed.
- A report fails, then an already queued suite turns the branch green — both turn records need their original tip and payload.
- A dashboard restarts during a culprit checkout after the suite has run longer than the setup grace period — another job must not reuse the worktree prematurely.
- The deadline expires during a one-file run or install — the implementation and documentation should agree on the maximum duration.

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
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261213-224917-suite-culprit-ticket.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Require a successful, fenced state write before issuing a ticket creation request or sending an event. Stop the side effect when updateState returns false, and add tests for failed writes and watcher-lock loss. (evidence: .plans/20261213-224917-suite-culprit-ticket.md:163, .plans/20261213-224917-suite-culprit-ticket.md:175, apps/dashboard/features/test-line/branch-suite.mjs:128)
2. Persist each pending turn's event payload as a snapshot or queue, and preserve pending turns across later suite results. Add a test where reporting fails and an already queued run turns the branch green before catch-up. (evidence: .plans/20261213-224917-suite-culprit-ticket.md:72, .plans/20261213-224917-suite-culprit-ticket.md:168, apps/dashboard/features/test-line/branch-suite.mjs:449)
3. Make restart recovery protect a culprit checkout even when the suite started more than five minutes earlier. Track the checkout child or use a phase-specific start time, and test restart during that checkout after a long suite. (evidence: .plans/20261213-224917-suite-culprit-ticket.md:151, apps/dashboard/features/test-line/branch-suite.mjs:195)

SHOULD FIX:
1. Enforce the remaining two-hour deadline in checkout, install and one-file operations, or describe the limit as approximate. (evidence: .plans/20261213-224917-suite-culprit-ticket.md:41, .plans/20261213-224917-suite-culprit-ticket.md:157)
2. Consider a controlled implementation-run test against a disposable GitHub repository for the ticket integration; the current tests use fakes. (evidence: .plans/20261213-224917-suite-culprit-ticket.md:242)

ADD THESE EDGE CASES:
- A reservation or event-clear write returns false because the lock was lost or the state file could not be written.
- Reporting fails, then a queued suite turns the branch green before catch-up.
- Restart during culprit checkout after the original setup grace period has expired.
- The search deadline expires during a one-file run or install.

Do not change anything the validation did not flag.
```