## Plan validation (codex): 20261215-124858-test-workers-offer-queue.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The shared reservation helper must restore a queued part to `wait` and clear `p.job` when the tree check fails or `withdraw()` fails. The current offer path already has `p.state = 'wait'` before those branches, but the new queued path enters the helper with `p.state = 'queued'`. Copying the branches as specified can leave the part queued after its job was cancelled, blocking further offers or local progress. — `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1322`, `.plans/20261215-124858-test-workers-offer-queue.md:116` — Specify the state and ID cleanup for both failure branches, and test them through the queued path.

- [Parent plan] The child specifies a 60-second queue lifetime, while its parent specifies 15 seconds. The child explains the change, but does not update the parent, so the two plans prescribe different behavior. — `.plans/20261213-231135-test-workers-parent.md:35`, `.plans/20261215-124858-test-workers-offer-queue.md:27` — Reconcile the parent with the 60-second decision before implementation.

### Non-blocking concerns

- [Edge cases] `done()` has separate success and refusal returns, and `cancel()` has early returns. The instruction to call `match()` “at the end” should identify every branch that releases held cores. — `apps/dashboard/features/test-workers/book.mjs:167`, `.plans/20261215-124858-test-workers-offer-queue.md:109` — Specify matching after both successful and refused jobs and after cancellation of a held job.

### Edge cases the plan should address

- A queued job becomes reserved while its local ticket starts or disappears — cancellation and ticket ownership must produce only one execution.
- A queued job becomes reserved, but the tree changes or ticket withdrawal fails — the wrapper must cancel the reservation and leave the queued state.
- A worker refuses a running job while another job is queued — the released cores should trigger matching.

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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261215-124858-test-workers-offer-queue.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify that the shared reservation helper restores a queued part to wait and clears p.job when the tree check fails or withdrawal fails. Add tests for both failure branches through the queued path. The current offer path has already restored wait before entering those branches, while the queued path has not. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1322; .plans/20261215-124858-test-workers-offer-queue.md:116)
2. Reconcile the parent plan's 15-second queue lifetime with this plan's 60-second decision before implementation. (evidence: .plans/20261213-231135-test-workers-parent.md:35; .plans/20261215-124858-test-workers-offer-queue.md:27)

SHOULD FIX:
1. Specify that matching runs after every branch that releases held cores, including both successful and refused jobs and cancellation of a held job. (evidence: apps/dashboard/features/test-workers/book.mjs:167; .plans/20261215-124858-test-workers-offer-queue.md:109)

ADD THESE EDGE CASES:
- A queued job becomes reserved while its local ticket starts or disappears; prove cancellation and ticket ownership produce only one execution.
- A queued job becomes reserved but its tree check or ticket withdrawal fails; prove the reservation is cancelled and the queued state is cleared.
- A worker refuses a running job while another job is queued; prove the released cores trigger matching.

Do not change anything the validation did not flag.
```